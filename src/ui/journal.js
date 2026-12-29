// The contents card, bookmarks and private commonplace book. The notes
// never travel with a shared edition. A plain-text copy is an explicit act.
import { t } from "../i18n.js";
import { clipAnchor, locateAnchor } from "../state/reading.js";
import { textArea, textField } from "./controls.js";
import { ICONS, confirmDialog, downloadBlob, h, icon } from "./dom.js";
import { pageWords } from "./leaf.js";

const plain = (value) => value.replace(/\s+/g, " ").trim();
const searchKey = (value) => value.normalize("NFKC").toLowerCase();
const folio = (index) => t("Page {n}", { n: index + 1 });
const title = (item) => item.label || t("Page");

function tool(id, key, action, kind = "") {
  return h("button", { type: "button", id: id || null, text: t(key), class: "journal-action " + kind, onclick: action });
}

export function createJournal({ book, engine, trail, save, jump, openClip, feedback, refresh }) {
  const index = h("dialog", { id: "reading-index", class: "sheet journal", "aria-labelledby": "index-title" });
  const pad = h("dialog", { id: "reading-note", class: "sheet journal", "aria-labelledby": "note-title" });
  document.querySelector("#experience").append(index, pad);
  const excerpts = new WeakMap();
  const words = (item) => {
    if (!excerpts.has(item)) excerpts.set(item, plain(pageWords(book(), item)));
    return excerpts.get(item);
  };
  const locate = (place) => locateAnchor(engine.pagination, place.text ? clipAnchor(engine.pagination, place) : place);
  let tab, nav, field, body, message, copy, result, pagination, limit;

  function go(position, place = null) {
    index.close();
    if (place?.note !== undefined) openClip(place, position);
    else jump(position, place);
  }

  function row(position, { snippet, anchor, note, aside } = {}) {
    const item = engine.pagination[position];
    const current = engine.pageState;
    const number = item ? String(position + 1).padStart(2, "0") : "—";
    const text = item ? title(item) : t("Page removed");
    const active = item && (current.index === position || (!anchor && item.source === engine.pagination[current.index]?.source));
    return h("li", { class: "journal-row" },
      h("button", {
        type: "button", class: "journal-jump", disabled: !item,
        "aria-current": active ? "page" : null,
        dataset: { page: position }, onclick: () => go(position, anchor)
      },
      h("span", { class: "journal-number", text: number }),
      h("span", { class: "journal-entry" },
        h("strong", { text }),
        snippet && h("span", { text: snippet }),
        note && h("em", { text: note })
      )),
      aside
    );
  }

  function drawContents() {
    const query = searchKey(plain(field.value));
    const matches = [];
    const selected = /^#?\d+$/.test(query) ? Number(query.replace("#", "")) - 1 : -1;
    const pages = engine.pagination;
    if (pages[selected]) matches.push({ position: selected, snippet: words(pages[selected]) });
    pages.forEach((item, position) => {
      if (position === selected) return;
      if (!query) {
        if (pages[position - 1]?.source === item.source) return;
        matches.push({ position });
        return;
      }
      const snippet = words(item);
      const found = searchKey(snippet).indexOf(query);
      if (found < 0 && !searchKey(title(item)).includes(query)) return;
      matches.push({ position, snippet: found > 14 ? "…" + snippet.slice(found - 14) : snippet });
    });
    const current = pages[engine.pageState.index];
    const target = matches.findIndex(({ position }) => pages[position].source === current?.source);
    if (!query && target >= limit) limit = target + 30;
    const nodes = matches.slice(0, limit).map(({ position, snippet }) => {
      const physical = pages[position];
      return row(position, { snippet: (snippet ?? words(physical)).slice(0, 100) });
    });
    if (limit < matches.length) nodes.push(h("li", {}, tool("index-more", "Show more", () => {
      const prior = limit;
      limit += 60;
      drawContents();
      body.children[prior]?.querySelector("button")?.focus({ preventScroll: true });
    })));
    body.replaceChildren(...nodes);
    result.textContent = matches.length ? "" : t("No matching pages");
    if (!query) body.querySelector("[aria-current]")?.scrollIntoView({ block: "center" });
  }

  function drawShelf() {
    const { marks, clips } = trail();
    const list = [...marks, ...clips].map((anchor) => ({ anchor, position: locate(anchor) }));
    list.sort((a, b) => (a.position < 0 ? Infinity : a.position) - (b.position < 0 ? Infinity : b.position));
    body.replaceChildren(...list.map(({ anchor, position }) => {
      if (anchor.note !== undefined) {
        return row(position, {
          anchor, snippet: anchor.text, note: anchor.note,
          aside: tool("", "Edit note", () => edit(anchor), "subtle")
        });
      }
      const remove = h("button", {
        class: "read-tool", type: "button", title: t("Remove bookmark"), "aria-label": t("Remove bookmark"),
        onclick: () => {
          if (!save({ marks: marks.filter((entry) => entry !== anchor) })) message.textContent = t("Reading changes are only kept for this visit.");
          refresh();
          drawShelf();
          nav.lastElementChild.focus();
        }
      }, icon(ICONS.trash));
      const item = engine.pagination[position];
      return row(position, { anchor, snippet: item ? words(item).slice(0, 100) : "", aside: remove });
    }));
    copy.hidden = !list.length;
    result.textContent = list.length ? "" : t("Bookmark a page or select a passage in text view to keep it here.");
  }

  function downloadNotes() {
    const { marks, clips } = trail();
    const lines = [book().title, book().author, "", t("Bookmarks and notes")];
    for (const anchor of [...marks, ...clips]) {
      const at = locate(anchor);
      const heading = at < 0 ? t("Page removed") : folio(at) + " · " + title(engine.pagination[at]);
      lines.push("", heading);
      if (anchor.text) lines.push("“" + anchor.text + "”");
      if (anchor.note) lines.push(anchor.note);
    }
    const name = book().title.slice(0, 80).replace(/[^\p{L}\p{N}]+/gu, "-") || "book";
    downloadBlob(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/plain;charset=utf-8" }), name + "-notes.txt");
  }

  function show(next) {
    tab = next;
    limit = 60;
    pagination = engine.pagination;
    Array.from(nav.children).forEach((button, i) => button.setAttribute("aria-pressed", String(i === tab)));
    copy.hidden = !tab;
    field.parentElement.hidden = Boolean(tab);
    message.textContent = tab ? t("Private to this browser · not included in shared books") : "";
    body.scrollTop = 0;
    if (tab) drawShelf();
    else drawContents();
  }

  function open(saved = false) {
    if (index.open) return;
    const heading = h("h2", { id: "index-title", text: book().title });
    const close = h("button", { class: "read-tool", type: "button", "aria-label": t("Close"),
      onclick: () => index.close() }, icon("M3 3l10 10M13 3 3 13"));
    nav = h("div", { class: "journal-tabs" },
      tool("index-chapters", "Contents", () => show(0)),
      tool("index-saved", "Bookmarks and notes", () => show(1))
    );
    const search = textField({ label: "Search this book", placeholder: "Find text or go to a page", onInput: () => {
      limit = 60;
      body.scrollTop = 0;
      drawContents();
    } });
    field = search.querySelector("input");
    field.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Enter") {
        // Closing restores focus to the opener before the key's default
        // activation. Consume it here or the index immediately reopens.
        event.preventDefault();
        body.querySelector("button")?.click();
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        body.querySelector("button")?.focus();
      }
    });
    copy = tool("export-notes", "Export notes", downloadNotes);
    message = h("p", { class: "journal-hint" });
    result = h("p", { class: "journal-info", role: "status" });
    body = h("ol", { class: "journal-list", dataset: { scroll: "" } });
    index.replaceChildren(h("header", {}, heading, close), nav, search, result, body, h("footer", {}, message, copy));
    index.showModal();
    show(saved ? 1 : 0);
    nav.children[tab].focus({ preventScroll: true });
  }

  function edit(clip) {
    if (pad.open) return;
    const isNew = !trail().clips.includes(clip);
    const page = locate(clip);
    const heading = h("h2", { id: "note-title", text: page < 0 ? t("Page removed") : folio(page) });
    const quote = clip.text && h("blockquote", { text: clip.text, dataset: { scroll: "" } });
    const saveNote = tool("save-note", "Save note", () => {
      const clips = [...trail().clips];
      const position = clips.indexOf(clip);
      const replacement = { ...clip, note: input.value.trim() };
      if (position < 0) clips.push(replacement);
      else clips[position] = replacement;
      const ok = save({ clips });
      pad.close();
      if (index.open) drawShelf();
      else feedback(ok ? t("Saved in bookmarks and notes") : t("Reading changes are only kept for this visit."));
      if (!ok) {
        if (!index.open) { open(); show(1); }
        message.textContent = t("Reading changes are only kept for this visit.");
      }
    }, "primary");
    const check = () => { saveNote.disabled = !clip.text && !input.value.trim(); };
    const note = textArea({ label: "Your note", value: clip.note, placeholder: "What stays with you?", onInput: check });
    const input = note.querySelector("textarea");
    check();

    const cancel = async () => {
      if (input.value === clip.note || await confirmDialog({
        title: t("Discard this edit?"), text: t("Changes to this note will be lost."), accept: t("Discard")
      })) pad.close();
    };
    const erase = async () => {
      if (!await confirmDialog({ title: t("Delete note?"), text: t("The passage and note will be removed from this device."), accept: t("Delete") })) return;
      const ok = save({ clips: trail().clips.filter((item) => item !== clip) });
      pad.close();
      if (index.open) {
        drawShelf();
        if (!ok) message.textContent = t("Reading changes are only kept for this visit.");
      } else {
        feedback(ok ? t("Deleted note") : t("Reading changes are only kept for this visit."));
      }
    };
    pad.oncancel = (event) => { event.preventDefault(); cancel(); };
    pad.replaceChildren(heading, quote || "", note,
      h("p", { class: "journal-hint", text: t("Private to this browser · not included in shared books") }),
      h("footer", {}, !isNew && tool("delete-note", "Delete", erase, "danger"),
        tool("cancel-note", "Cancel", cancel), saveNote)
    );
    pad.showModal();
    input.focus();
  }

  return {
    open, edit,
    get active() { return index.open || pad.open; },
    reflow() {
      if (index.open && pagination !== engine.pagination) show(tab);
    },
    close() {
      if (pad.open) pad.close();
      if (index.open) index.close();
    }
  };
}
