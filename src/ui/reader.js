// Shared controls for the physical spread and selectable, single-page type.
import { t } from "../i18n.js";
import { anchorAt, clipAnchor, inkLength, locateAnchor, readTrail, saveTrail } from "../state/reading.js";
import { paginate } from "../textures/pages.js";
import { h, icon, toast } from "./dom.js";
import { typeset } from "./leaf.js";
import { createJournal } from "./journal.js";
import { takeBookplate } from "./bookplate.js";

const paths = {
  plate: "M1 3h14v10H1zM1 6l7 3 7-3M6 6h4",
  shelf: "M2 3h2.5v10H2zM6.5 3v10m2-9 2.6-.7 2.9 9.5-2.8.7z",
  list: "M2 3.5h1M6 3.5h8M2 8h1M6 8h8M2 12.5h1M6 12.5h8",
  mark: "M4 2h8v12l-4-3.2L4 14Z",
  book: "M8 4Q5 2 1.5 3.2v9.2q3.5-1.2 6.5.8 3-2 6.5-.8V3.2Q11 2 8 4v9",
  left: "m10.5 3-5 5 5 5", right: "m5.5 3 5 5-5 5",
  moon: "M13.8 9.6a6 6 0 0 1-7.4-7.4 6 6 0 1 0 7.4 7.4Z",
  pen: "m2 14 1-4L11.5 1.5l3 3L6 13Zm8-11 3 3M3 10l3 3",
  type: "M1 12.5 5 3l4 9.5M2.3 9.4h5.4M10.8 7.2c3-1 3.5.3 3.5 1.6v3.6M14.3 9c-6-.1-4.6 5.8 0 2.5"
};

function label(button, message) {
  button.setAttribute("aria-label", message);
  button.title = message;
}

function button(id, glyph, key, click, caption = false) {
  const control = h("button", { id, type: "button", class: "read-tool", onclick: click },
    paths[glyph] ? icon(paths[glyph]) : h("b", { text: glyph, "aria-hidden": "true" }),
    caption && h("span", { text: t(key) }));
  label(control, t(key));
  return control;
}

const PREFS = "folio-atelier-type";
function settings() {
  let data;
  try { data = JSON.parse(localStorage.getItem(PREFS)); } catch (error) { /* default type */ }
  return {
    size: Number.isInteger(data?.size) && data.size >= 16 && data.size <= 36 ? data.size : 20,
    dark: typeof data?.dark === "boolean" ? data.dark : null
  };
}

function clipping(area) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!area.contains(range.commonAncestorContainer)) return null;
  const text = selection.toString().trim();
  if (!text) return null;
  const flow = area.querySelector(".folio-lines");
  if (!flow?.contains(range.startContainer)) return { text, within: 0 };
  const leading = document.createRange();
  leading.selectNodeContents(flow);
  leading.setEnd(range.startContainer, range.startOffset);
  return { text, within: inkLength(leading.toString()) };
}

// Locate a clipped sentence even when a new line or page break divides it.
// Only decorate the selectable copy, never modify the printed book.
function reveal(area, passage, within = 0, heading = false) {
  if (!passage) return;
  const body = heading ? area : area.querySelector(".folio-lines") || area;
  const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let whole = "";
  while (walk.nextNode()) {
    const node = walk.currentNode;
    const start = whole.length;
    whole += node.data.replace(/\s/g, "");
    nodes.push({ node, start, end: whole.length });
  }
  const wanted = passage.replace(/\s/g, "");
  let start = whole.indexOf(wanted, within);
  if (start < 0) start = whole.indexOf(wanted);
  if (start < 0 && within < whole.length && wanted.startsWith(whole.slice(within))) start = within;
  if (start < 0) return;
  const end = start + wanted.length;
  for (const part of nodes) {
    if (part.end <= start || part.start >= end || part.start === part.end) continue;
    const { node } = part;
    let at = part.start;
    let from = -1, to = 0;
    for (let i = 0; i < node.length; i++) {
      if (/\s/.test(node.data[i])) continue;
      if (from < 0 && at >= start) from = i;
      if (++at <= end) to = i + 1;
    }
    if (from < 0 || to <= from) continue;
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    range.surroundContents(h("mark"));
  }
  area.querySelector("mark")?.scrollIntoView({ block: "center" });
}

export function createReadingUi({ book: bound, engine }) {
  // If the canvas cannot open, the same typesetting and notes still work
  // with a plain copy. Keep the 3D rig completely out of that path.
  let plain = null;
  const book = () => plain?.volume || bound();
  const layout = {
    get pagination() { return plain?.pages || engine.pagination; },
    get pageState() { return plain?.state || engine.pageState; }
  };
  const tools = document.querySelector("#reading-tools");
  const leaf = h("dialog", { id: "leaf-reader", class: "sheet reading-sheet" });
  document.querySelector("#experience").append(leaf);
  const prefs = settings();
  const current = () => layout.pageState.index;
  const trail = () => readTrail(book().id);
  const here = () => anchorAt(layout.pagination, current());
  const marker = () => trail().marks.find((mark) => {
    const index = locateAnchor(layout.pagination, mark);
    if (leaf.open) return index === current();
    return index >= 0 && Math.ceil(index / 2) === layout.pageState.spread;
  });
  let home, contents, focus, ribbon, insert, pageMark, paper, leafBody, status, smaller, larger, night, note, prev, next;
  let entry, remembered, selected, highlight, warned = false;
  let hintTimer = 0;
  const hint = h("div", { class: "leaf-hint", hidden: true, role: "status" });
  function feedback(message) {
    if (!leaf.open) return toast(message, 1800);
    hint.textContent = message;
    hint.hidden = false;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { hint.hidden = true; }, 1900);
  }
  const save = (changes) => {
    const saved = saveTrail(book().id, changes);
    if (!saved && !warned) {
      warned = true;
      feedback(t("Reading changes are only kept for this visit."));
    }
    return saved;
  };

  function jump(index, anchor = null) {
    if (index < 0 || index >= layout.pagination.length) return;
    highlight = null;
    if (plain) {
      plain.state.index = index;
      const point = anchorAt(plain.pages, index);
      if (anchor?.source === point.source) point.offset = anchor.offset;
      save({ place: point });
      showPage();
    } else engine.goToPage(index, anchor);
  }

  function openClip(clip, index) {
    const place = clipAnchor(layout.pagination, clip);
    jump(index, place);
    showPassage({ passage: clip.text, place });
  }

  const journal = createJournal({ book, engine: layout, trail, save, jump, openClip, feedback, refresh: updateMark });
  const outline = () => journal.open();
  const makeMark = (id) => button(id, "mark", "Add bookmark", toggleMark);

  function updateMark() {
    if ((!plain && tools.hidden) || !book()) return;
    const marked = Boolean(marker());
    for (const control of [ribbon, pageMark]) {
      if (!control) continue;
      label(control, t(marked ? "Remove bookmark" : "Add bookmark"));
      control.setAttribute("aria-pressed", String(marked));
    }
  }

  function toggleMark() {
    if (!here()) return;
    const found = marker();
    const { marks } = trail();
    const ok = save({ marks: found ? marks.filter((mark) => mark !== found) : [...marks, here()] });
    updateMark();
    feedback(ok ? t(found ? "Bookmark removed" : "Bookmarked on this device") : t("Reading changes are only kept for this visit."));
  }

  function setType(write = false) {
    const dark = prefs.dark ?? (engine.room.light === "night");
    leaf.classList.toggle("is-midnight", dark);
    leaf.style.setProperty("--reading-size", prefs.size + "px");
    night.setAttribute("aria-pressed", String(dark));
    smaller.disabled = prefs.size <= 16;
    larger.disabled = prefs.size >= 36;
    if (write) {
      try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (error) { /* session only */ }
    }
  }

  function sizeBy(amount) {
    const range = Math.max(1, paper.scrollHeight - paper.clientHeight);
    const fraction = paper.scrollTop / range;
    prefs.size = Math.min(36, Math.max(16, prefs.size + amount));
    setType(true);
    paper.scrollTop = fraction * (paper.scrollHeight - paper.clientHeight);
    status.textContent = t("Type size {n}", { n: prefs.size });
  }

  function showPage() {
    if (!leaf.open || (!plain && tools.hidden)) return;
    const state = layout.pageState;
    const item = layout.pagination[state.index];
    if (!item || !book()) return;
    if (entry !== item) {
      const preserve = entry?.source === item.source && entry?.folio === item.folio;
      entry = item;
      selected = null;
      label(note, t("Add a note"));
      note.classList.remove("has-selection");
      leafBody.replaceChildren(typeset(book(), item, jump));
      if (!preserve) paper.scrollTop = 0;
      // Late fonts can repaginate the book after the search result has
      // opened. Reapply the ink to the newly typeset page at the same anchor.
      if (highlight && locateAnchor(layout.pagination, highlight.place) === current()) {
        const { passage, place, heading } = highlight;
        reveal(leafBody, passage, Math.max(0, place.offset - here().offset), heading);
      }
      const page = t("Page {range} of {count}", { range: state.index + 1, count: state.pages });
      status.textContent = item.label + "  ·  " + page;
      leaf.querySelector(".leaf-folio").textContent = (state.index + 1) + " / " + state.pages;
      leaf.style.setProperty("--progress", String((state.index + 1) / state.pages));
      prev.disabled = !state.index;
      next.disabled = state.index >= state.pages - 1;
    }
    updateMark();
  }

  function annotate() {
    if (!here()) return;
    const { text = "", within = 0 } = (leaf.open && selected) || {};
    journal.edit({ ...anchorAt(layout.pagination, current(), within), text, note: "" });
  }

  function readText() {
    if (leaf.open || !here()) return;
    entry = null;
    pageMark = makeMark("leaf-mark");
    status = h("span", { class: "sr-only", role: "status", "aria-live": "polite" });
    night = button("leaf-night", "moon", "Night reading", () => {
      prefs.dark = !leaf.classList.contains("is-midnight");
      setType(true);
    });
    smaller = button("leaf-smaller", "A−", "Smaller text", () => sizeBy(-2));
    larger = button("leaf-larger", "A+", "Larger text", () => sizeBy(2));
    prev = button("leaf-prev", "left", "Previous page", () => jump(current() - 1));
    next = button("leaf-next", "right", "Next page", () => jump(current() + 1));
    note = button("leaf-note", "pen", "Add a note", annotate);
    // Keep the text selection through the press. Keyboard activation uses
    // the stored selection as well.
    note.addEventListener("mousedown", (event) => event.preventDefault());
    leafBody = h("div", { class: "leaf-body" });
    paper = h("div", { class: "leaf-scroll", tabIndex: 0, dataset: { scroll: "" } }, leafBody);
    leaf.setAttribute("aria-label", t("Text view"));
    leaf.replaceChildren(
      h("header", { class: "leaf-header" },
        button("leaf-close", plain ? "shelf" : "book", plain ? "Library" : "Back to the book", () => leaf.close(), true),
        h("span", { class: "leaf-title", text: book().title }),
        button("leaf-contents", "list", "Contents and notes", outline),
        pageMark, note),
      paper, status, hint,
      h("footer", { class: "leaf-footer" },
        smaller, larger, night,
        h("div", { class: "leaf-turn" }, prev, h("span", { class: "leaf-folio" }), next))
    );
    setType();
    leaf.showModal();
    showPage();
    paper.focus({ preventScroll: true });
  }

  leaf.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    jump(current() + (event.key === "ArrowLeft" ? -1 : 1));
  });
  let touch;
  leaf.addEventListener("pointerdown", (event) => {
    touch = event.isPrimary && event.pointerType === "touch" && paper?.contains(event.target)
      && !selected && !event.target.closest("button")
      ? { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp } : null;
  });
  leaf.addEventListener("pointercancel", () => { touch = null; });
  leaf.addEventListener("pointerup", (event) => {
    const start = touch;
    touch = null;
    if (start?.id !== event.pointerId || selected || event.timeStamp - start.time > 640) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) >= Math.max(56, Math.abs(event.clientY - start.y) * 1.7)) {
      jump(current() + (dx < 0 ? 1 : -1));
    }
  });
  leaf.addEventListener("close", () => {
    if (leaf.open) return;
    highlight = null;
    selected = null;
    entry = null;
    if (plain) {
      plain = null;
      return;
    }
    if (!tools.hidden && engine.readingMode) {
      updateMark();
      focus.focus({ preventScroll: true });
    }
  });
  document.addEventListener("selectionchange", () => {
    if (!leaf.open || !leafBody || journal.active) return;
    selected = clipping(leafBody);
    label(note, t(selected ? "Save selection" : "Add a note"));
    note.classList.toggle("has-selection", Boolean(selected));
  });

  function update(state) {
    if (plain || !engine.available || tools.hidden || !book()) return;
    const enabled = Boolean(state.right || state.left);
    focus.disabled = contents.disabled = !state.pages;
    ribbon.disabled = !enabled;
    insert.hidden = !!state.spread || !book().structure.pocket.show || !book().structure.pocket.card;
    tools.style.setProperty("--progress", String(state.pages ? (state.index + 1) / state.pages : 0));
    if (state.readingPlace && enabled) {
      const place = { ...state.readingPlace, index: state.index, total: state.pages };
      if (remembered !== state.readingPlace || place.total !== trail().place?.total || place.index !== trail().place?.index) {
        save({ place });
        remembered = state.readingPlace;
      }
    }
    updateMark();
    if (leaf.open) showPage();
    journal.reflow();
  }

  function display(on) {
    tools.hidden = !on;
    for (const controls of document.querySelectorAll(".masthead, .audio-controls")) controls.inert = on;
    const sound = document.querySelector("#audio-switches");
    if (!on || !book()) {
      document.querySelector("#audio-controls label").before(sound);
      remembered = null;
      journal.close();
      if (leaf.open) leaf.close();
      return;
    }
    home = button("reader-home", "shelf", "Shelf", () => engine.closeDetail(), true);
    contents = button("reader-index", "list", "Contents and notes", outline);
    focus = button("reader-type", "type", "Text view", readText, true);
    ribbon = makeMark("reader-mark");
    insert = button("reader-insert", "plate", "Take out bookplate", () => takeBookplate(book(), engine));
    insert.setAttribute("aria-keyshortcuts", "P");
    contents.setAttribute("aria-keyshortcuts", "I");
    focus.setAttribute("aria-keyshortcuts", "T");
    ribbon.setAttribute("aria-keyshortcuts", "B");
    tools.replaceChildren(h("div", { class: "reading-home" }, home, sound), h("strong", { text: book().title }),
      h("div", { class: "reading-menu" }, focus, contents, ribbon, insert));
    update(engine.pageState);
  }

  function handle(action) {
    if (tools.hidden || journal.active || leaf.open) return;
    if (action === "notes") journal.open(true);
    if (action === "pen") annotate();
    if (action === "mark") toggleMark();
    if (action === "plate") takeBookplate(book(), engine);
    if (action === "type") readText();
    if (action === "index") outline();
  }

  function showPassage({ clip, passage, place, heading }) {
    if (clip) return journal.edit(clip);
    if (!here()) return;
    highlight = { passage, place, heading };
    entry = null;
    if (!leaf.open) readText();
    else showPage();
  }

  function readPlain(volume, hit) {
    const pages = paginate(volume);
    if (!pages.length) return toast(t("This book has no pages."));
    const place = hit?.clip ? clipAnchor(pages, hit.clip) : hit?.place || readTrail(volume.id).place;
    plain = { volume, pages, state: { index: 0, pages: pages.length } };
    jump(Math.max(0, locateAnchor(pages, place)), place);
    readText();
    if (hit) showPassage(hit);
  }

  function detach() {
    // A note can already be open on top of the text page. Leave it exactly
    // as typed, with its original pagination, through a lost WebGL context.
    if (book() && engine.pagination.length && (leaf.open || journal.active)) {
      plain = { volume: book(), pages: engine.pagination, state: { ...engine.pageState } };
    }
  }

  return { display, update, handle, showPassage, readPlain, detach };
}
