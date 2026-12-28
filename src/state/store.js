// The library: an ordered list of books with change events, autosave and
// per-book undo / redo.

import { perf } from "../perf.js";
import { debounce, deepClone } from "../util.js";
import { normalizeBook, SCHEMA_VERSION } from "./schema.js";
import * as storage from "./storage.js";

const HISTORY_LIMIT = 80;
const COALESCE_MS = 700;
// A long uninterrupted typing or dragging session must not postpone every
// write until the user stops. Keep the short trailing save for the last edit.
const SAVE_PAUSE_MS = 450;
const SAVE_INTERVAL_MS = 2500;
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

export function createStore() {
  const listeners = new Map();
  const books = [];
  const unresolved = new Map();
  const history = new Map(); // bookId -> { undo: [], redo: [], lastKey, lastAt }
  const pending = new Map(), failed = new Set(), removing = new Set();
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
    // Only the latest revision of this particular volume can set its
    // status. A successful save of a neighbour cannot clear its warning.
    const token = ++revision;
    pending.set(id, token);
    const write = storage.saveBook(deepClone(book));
    writes.add(write);
    write.then(
      () => {
        writes.delete(write);
        if (pending.get(id) !== token) return;
        pending.delete(id);
        if (failed.delete(id)) emit("save-state", { id, ok: true });
        emit("saved", { book, persistent });
      },
      (error) => {
        writes.delete(write);
        if (pending.get(id) !== token) return;
        pending.delete(id);
        failed.add(id);
        emit("save-state", { id, ok: false, error });
      }
    );
  };

  const savers = new Map();
  const scheduleSave = (book) => {
    if (frozen || removing.has(book.id)) return;
    if (!savers.has(book.id)) {
      savers.set(book.id, debounce(() => {
        const current = books.find((candidate) => candidate.id === book.id);
        if (current) persist(current);
      }, SAVE_PAUSE_MS, SAVE_INTERVAL_MS));
    }
    pending.set(book.id, ++revision);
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
    scheduleSave(book);
    emit("change", { book, dirty: ["all"], restored: true });
    emit("history", { id: book.id });
  };

  return {
    books,

    /** Why the library could not be read at start-up, if it could not. */
    readError: null,

    get persistent() {
      return persistent;
    },

    get hasFailedSaves() { return failed.size > 0; },
    get frozen() { return frozen; },

    saveStatus(id) {
      return pending.has(id) ? "saving" : failed.has(id) ? "error" : "saved";
    },

    retry() {
      for (const id of failed) {
        const book = this.get(id);
        if (book && !pending.has(id)) persist(book);
      }
    },

    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(listener);
      return () => listeners.get(event).delete(listener);
    },

    async init() {
      let stored = [];
      persistent = await storage.isPersistent();
      try {
        stored = await storage.loadBooks();
      } catch (error) {
        // Not the same as an empty library: say so rather than greet a new reader.
        this.readError = error || new Error("unreadable");
        stored = [];
      }
      stored.forEach((value) => {
        try {
          const book = value?.version > SCHEMA_VERSION ? null : normalizeBook(value);
          if (!book || book.id !== value.id) throw new Error("Unreadable volume");
          books.push(book);
        } catch (error) {
          // Keep the original record, its order and its images untouched.
          this.readError = error;
        }
      });
      const rank = new Map(readOrder().map((id, index) => [id, index]));
      if (this.readError) {
        const known = new Set(books.map((book) => book.id));
        for (const [id, index] of rank) if (!known.has(id)) unresolved.set(index, id);
      }
      books.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || (a.createdAt || 0) - (b.createdAt || 0));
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

    flush() {
      if (!frozen) savers.forEach((saver) => saver.flush());
    },

    async readyToYield() {
      this.flush();
      await Promise.allSettled([...writes]);
      return !frozen && (persistent || !books.length) && !removing.size
        && !writes.size && !pending.size && !failed.size;
    },

    /** Stop writing: another tab now owns the library. Pending saves are dropped. */
    freeze() {
      frozen = true;
      savers.forEach((saver) => saver.cancel());
    }
  };
}
