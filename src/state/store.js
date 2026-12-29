// The library: an ordered list of books with change events, autosave and
// per-book undo / redo.

import { perf } from "../perf.js";
import { debounce, deepClone } from "../util.js";
import { normalizeBook, SCHEMA_VERSION } from "./schema.js";
import * as storage from "./storage.js";

const HISTORY_LIMIT = 80;
const COALESCE_MS = 700;
// A long uninterrupted typing or dragging session must not postpone every
// write until the user stops. Keep the short trailing save for the last edit,
// and checkpoint frequently enough to keep the uncommitted window small.
const SAVE_PAUSE_MS = 350;
const SAVE_INTERVAL_MS = 500;
// Synchronous uncommitted draft mirror in localStorage: only held until
// IndexedDB confirms the latest revision, and capped in size so large books
// never block typing frames.
const DRAFT_PREFIX = "folio-atelier-draft-";
const DRAFT_LIVE_MAX_CHARS = 48000;
const DRAFT_UNLOAD_MAX_BYTES = 524288;
const DRAFT_LIVE_INTERVAL_MS = 120;
// The order of the books on the shelf (a list of ids). Books not in it go
// after, oldest first.
const ORDER_KEY = "folio-atelier-order";

function readOrder() {
  try {
    const order = JSON.parse(localStorage.getItem(ORDER_KEY));
    return Array.isArray(order) ? order : [];
  } catch (error) {
    return [];
  }
}

function estimateBookChars(book) {
  let chars = (book.title?.length || 0) + (book.subtitle?.length || 0) + (book.author?.length || 0);
  const pages = book.pages;
  if (Array.isArray(pages)) {
    for (let i = 0; i < pages.length; i += 1) {
      const page = pages[i];
      chars += (page.text?.length || 0) + (page.title?.length || 0) + (page.heading?.length || 0);
    }
  }
  return chars;
}

function writeDraftRecord(book, { live = false } = {}) {
  if (storage.benchmarkShelf || typeof localStorage === "undefined") return false;
  if (live && estimateBookChars(book) > DRAFT_LIVE_MAX_CHARS) return false;
  try {
    const payload = JSON.stringify({ id: book.id, savedAt: book.updatedAt || Date.now(), book });
    if (payload.length > DRAFT_UNLOAD_MAX_BYTES) return false;
    localStorage.setItem(DRAFT_PREFIX + book.id, payload);
    return true;
  } catch (error) {
    return false;
  }
}

function clearDraftRecord(id) {
  if (storage.benchmarkShelf || typeof localStorage === "undefined") return;
  try { localStorage.removeItem(DRAFT_PREFIX + id); } catch (error) { /* private mode */ }
}

function hasDraftRecords() {
  if (storage.benchmarkShelf || typeof localStorage === "undefined") return false;
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(DRAFT_PREFIX)) return true;
    }
  } catch (error) {
    return false;
  }
  return false;
}

function readDraftRecords() {
  if (storage.benchmarkShelf || typeof localStorage === "undefined") return [];
  const drafts = [];
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(DRAFT_PREFIX)) keys.push(key);
    }
    for (const key of keys) {
      try {
        const parsed = JSON.parse(localStorage.getItem(key));
        if (parsed && typeof parsed.id === "string" && parsed.book && typeof parsed.book === "object") {
          drafts.push({ key, ...parsed });
        } else {
          localStorage.removeItem(key);
        }
      } catch (error) {
        try { localStorage.removeItem(key); } catch (ignore) { /* private mode */ }
      }
    }
  } catch (error) {
    return [];
  }
  return drafts;
}

export function createStore() {
  const listeners = new Map();
  const books = [];
  const unresolved = new Map();
  const history = new Map(); // bookId -> { undo: [], redo: [], lastKey, lastAt }
  const pending = new Map(), failed = new Set(), removing = new Set();
  const inFlight = new Map(), resave = new Set(), draftAt = new Map();
  const writes = new Set();
  let revision = 0;
  // False when the browser gives no IndexedDB: books then live for this visit only.
  let persistent = true;
  // Set when another tab took the library over: this one must stop writing.
  let frozen = false;

  const emit = (event, payload) => {
    listeners.get(event)?.forEach((listener) => listener(payload));
  };

  const saveOrder = () => {
    if (frozen || !persistent) return;
    try {
      const ids = books.map((book) => book.id);
      for (const [index, id] of unresolved) ids.splice(index, 0, id);
      localStorage.setItem(ORDER_KEY, JSON.stringify(ids));
    } catch (error) {
      // Private mode: the order is kept for this visit only.
    }
  };

  const persist = (book) => {
    const id = book.id;
    if (frozen || removing.has(id)) return;
    // Serialize writes per volume so concurrent IndexedDB transactions never
    // pile up or resolve out of order. A newer edit arriving mid-flight simply
    // marks the volume for one immediate follow-up write on completion.
    if (inFlight.has(id)) {
      resave.add(id);
      if (!pending.has(id)) pending.set(id, ++revision);
      emit("saving", { book });
      return;
    }
    // Only the latest revision of this particular volume can set its
    // status. A successful save of a neighbour cannot clear its warning.
    const token = ++revision;
    pending.set(id, token);
    resave.delete(id);
    emit("saving", { book });
    const write = storage.saveBook(deepClone(book));
    writes.add(write);
    inFlight.set(id, write);
    write.then(
      () => {
        writes.delete(write);
        if (inFlight.get(id) === write) inFlight.delete(id);
        if (resave.delete(id)) {
          const latest = books.find((candidate) => candidate.id === id);
          if (latest && !frozen && !removing.has(id)) {
            persist(latest);
            return;
          }
        }
        if (pending.get(id) !== token) return;
        pending.delete(id);
        clearDraftRecord(id);
        draftAt.delete(id);
        if (failed.delete(id)) emit("save-state", { id, ok: true });
        emit("saved", { book, persistent });
      },
      (error) => {
        writes.delete(write);
        if (inFlight.get(id) === write) inFlight.delete(id);
        if (resave.delete(id)) {
          const latest = books.find((candidate) => candidate.id === id);
          if (latest && !frozen && !removing.has(id)) {
            persist(latest);
            return;
          }
        }
        if (pending.get(id) !== token) return;
        pending.delete(id);
        failed.add(id);
        emit("save-state", { id, ok: false, error: error || new Error("Save failed") });
      }
    );
  };

  const savers = new Map();
  const scheduleSave = (book, { mirror = true } = {}) => {
    if (frozen || removing.has(book.id)) return;
    if (!savers.has(book.id)) {
      savers.set(book.id, debounce(() => {
        const current = books.find((candidate) => candidate.id === book.id);
        if (current) persist(current);
      }, SAVE_PAUSE_MS, SAVE_INTERVAL_MS));
    }
    pending.set(book.id, ++revision);
    if (mirror && persistent) {
      const now = performance.now();
      const last = draftAt.get(book.id) || 0;
      if (now - last >= DRAFT_LIVE_INTERVAL_MS) {
        if (writeDraftRecord(book, { live: true })) draftAt.set(book.id, now);
      }
    }
    emit("saving", { book });
    savers.get(book.id)();
  };

  const track = (id) => {
    if (!history.has(id)) history.set(id, { undo: [], redo: [], lastKey: null, lastAt: 0 });
    return history.get(id);
  };

  const restore = (book, snapshot) => {
    Object.keys(book).forEach((property) => { delete book[property]; });
    Object.assign(book, JSON.parse(snapshot));
    book.updatedAt = Date.now();
    scheduleSave(book);
    emit("change", { book, dirty: ["all"], restored: true });
    emit("history", { id: book.id });
  };

  return {
    books,

    /** Why the library could not be read at start-up, if it could not. */
    readError: null,

    /** Whether local drafts were kept unopened because the library read failed. */
    deferredDrafts: false,

    get persistent() {
      return persistent;
    },

    get hasFailedSaves() { return failed.size > 0; },
    get frozen() { return frozen; },

    saveStatus(id) {
      return pending.has(id) ? "saving" : failed.has(id) ? "error" : "saved";
    },

    retry() {
      if (frozen) return;
      for (const id of [...failed]) {
        const book = this.get(id);
        if (!book || removing.has(id)) continue;
        const saver = savers.get(id);
        if (saver && pending.has(id) && !inFlight.has(id)) {
          saver.flush();
        } else {
          persist(book);
        }
      }
    },

    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(listener);
      return () => listeners.get(event).delete(listener);
    },

    async init() {
      let stored = [];
      let loadFailed = false;
      this.deferredDrafts = false;
      persistent = await storage.isPersistent();
      try {
        stored = await storage.loadBooks();
      } catch (error) {
        // Not the same as an empty library: say so rather than greet a new reader.
        this.readError = error || new Error("unreadable");
        loadFailed = true;
        stored = [];
      }
      const corruptIds = new Set();
      stored.forEach((value) => {
        try {
          const book = value?.version > SCHEMA_VERSION ? null : normalizeBook(value);
          if (!book || book.id !== value.id) throw new Error("Unreadable volume");
          books.push(book);
        } catch (error) {
          // Keep the original record, its order and its images untouched.
          this.readError = error;
          if (typeof value?.id === "string") corruptIds.add(value.id);
        }
      });
      // Recover any uncommitted draft captured before a sudden reload or crash.
      // When the library read itself failed, keep local drafts untouched until
      // a subsequent load can verify them against the stored records.
      // Never overwrite an unreadable database record, and commit recovered
      // drafts back into IndexedDB before clearing their local journal entry.
      const recovered = [];
      if (persistent && loadFailed) {
        this.deferredDrafts = hasDraftRecords();
      } else if (persistent) {
        for (const draft of readDraftRecords()) {
          if (corruptIds.has(draft.id)) continue;
          let candidate = null;
          try {
            if (!(draft.book?.version > SCHEMA_VERSION)) candidate = normalizeBook(draft.book);
          } catch (error) { /* invalid draft */ }
          if (!candidate || candidate.id !== draft.id) {
            clearDraftRecord(draft.id);
            continue;
          }
          const existingIndex = books.findIndex((item) => item.id === draft.id);
          const existing = existingIndex >= 0 ? books[existingIndex] : null;
          const draftTime = Number(draft.savedAt) || candidate.updatedAt || 0;
          const existingTime = existing ? (existing.updatedAt || existing.createdAt || 0) : -1;
          if (!existing) {
            books.push(candidate);
            recovered.push(candidate);
          } else if (draftTime >= existingTime && JSON.stringify(candidate) !== JSON.stringify(existing)) {
            books[existingIndex] = candidate;
            recovered.push(candidate);
          } else {
            clearDraftRecord(draft.id);
          }
        }
      }
      const rank = new Map(readOrder().map((id, index) => [id, index]));
      if (this.readError) {
        const known = new Set(books.map((book) => book.id));
        for (const [id, index] of rank) if (!known.has(id)) unresolved.set(index, id);
      }
      books.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || (a.createdAt || 0) - (b.createdAt || 0));
      recovered.forEach((book) => persist(book));
      return books;
    },

    get(id) {
      return books.find((book) => book.id === id) || null;
    },

    indexOf(id) {
      return books.findIndex((book) => book.id === id);
    },

    add(book, index = books.length) {
      if (frozen) return null;
      books.splice(index, 0, book);
      persist(book);
      saveOrder();
      emit("add", { book, index });
      return book;
    },

    async append(volumes, pictures, index = books.length) {
      if (frozen) throw new Error("Library already moved");
      const write = storage.appendLibrary(deepClone(volumes), pictures);
      writes.add(write);
      try { await write; } finally { writes.delete(write); }
      if (frozen) return false;
      books.splice(index, 0, ...volumes);
      saveOrder();
      volumes.forEach((book, i) => emit("add", { book, index: index + i }));
      return true;
    },

    async remove(id) {
      if (frozen || removing.has(id) || !this.get(id)) return null;
      removing.add(id);
      savers.get(id)?.cancel();
      resave.delete(id);
      clearDraftRecord(id);
      draftAt.delete(id);
      // Wait for any in-flight put of this volume so it cannot land after delete.
      if (inFlight.has(id)) await inFlight.get(id).catch(() => {});
      try {
        await storage.deleteBook(id);
      } catch (error) {
        removing.delete(id);
        if (pending.has(id)) scheduleSave(this.get(id));
        throw error;
      }
      removing.delete(id);
      const index = books.findIndex((book) => book.id === id);
      if (frozen || index < 0) return null;
      const [book] = books.splice(index, 1);
      pending.delete(id);
      if (failed.delete(id)) emit("save-state", { id, ok: true });
      history.delete(id);
      savers.delete(id);
      saveOrder();
      emit("remove", { book, index });
      return book;
    },

    /** Move a book to another place on the shelf. */
    move(id, index) {
      if (frozen) return;
      const from = books.findIndex((book) => book.id === id);
      if (from < 0) return;
      const to = Math.max(0, Math.min(books.length - 1, index));
      if (to === from) return;
      const [book] = books.splice(from, 1);
      books.splice(to, 0, book);
      saveOrder();
      emit("move", { book, from, to });
    },

    /**
     * Mutate a book in place. `dirty` names the parts that changed so the 3D
     * rig repaints only what it must. Edits sharing a `key` within a short
     * window collapse into one undo step (slider drags, typing).
     */
    update(id, mutate, { dirty = ["all"], key = null, record = true } = {}) {
      if (frozen || removing.has(id)) return;
      const book = this.get(id);
      if (!book) return;
      perf.edit();
      if (record) {
        const entry = track(id);
        const now = performance.now();
        const coalesce = key && entry.lastKey === key && now - entry.lastAt < COALESCE_MS;
        if (!coalesce) {
          entry.undo.push(JSON.stringify(book));
          if (entry.undo.length > HISTORY_LIMIT) entry.undo.shift();
        }
        entry.redo.length = 0;
        entry.lastKey = key;
        entry.lastAt = now;
      }
      mutate(book);
      book.updatedAt = Date.now();
      scheduleSave(book);
      emit("change", { book, dirty, interactive: Boolean(key) });
      emit("history", { id });
    },

    canUndo(id) {
      return Boolean(history.get(id)?.undo.length);
    },

    canRedo(id) {
      return Boolean(history.get(id)?.redo.length);
    },

    // A cancelled stroke must leave no footprint in either direction.
    // The history holds immutable strings, so shallow copies suffice.
    gesture(id) {
      const token = Symbol();
      const entry = track(id);
      const undo = entry.undo.slice(), redo = entry.redo.slice();
      return {
        token,
        cancel: () => {
          const book = this.get(id);
          if (frozen || !book || removing.has(id) || entry.lastKey !== token) return;
          const snapshot = entry.undo.at(-1);
          Object.assign(entry, { undo, redo, lastKey: null });
          restore(book, snapshot);
        }
      };
    },

    step(id, direction) {
      if (frozen || removing.has(id)) return false;
      const book = this.get(id);
      const entry = history.get(id);
      if (!book || !entry) return false;
      const from = direction < 0 ? entry.undo : entry.redo;
      const to = direction < 0 ? entry.redo : entry.undo;
      if (!from.length) return false;
      to.push(JSON.stringify(book));
      entry.lastKey = null;
      restore(book, from.pop());
      return true;
    },

    flush({ syncDraft = false } = {}) {
      if (frozen) return;
      if (syncDraft && persistent) {
        for (const id of new Set([...pending.keys(), ...failed])) {
          if (removing.has(id)) continue;
          const book = this.get(id);
          if (book) writeDraftRecord(book, { live: false });
        }
      }
      savers.forEach((saver) => saver.flush());
    },

    async readyToYield() {
      this.flush();
      while (writes.size) await Promise.allSettled([...writes]);
      return !frozen && (persistent || !books.length) && !removing.size
        && !writes.size && !pending.size && !failed.size;
    },

    /** Stop writing: another tab now owns the library. Pending saves are dropped. */
    freeze() {
      frozen = true;
      resave.clear();
      savers.forEach((saver) => saver.cancel());
    }
  };
}
