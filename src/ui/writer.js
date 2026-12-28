// Write against the live physical spread. The editor uses the usual autosave
// and history, while the focused field retains its native caret and IME.
import { t } from "../i18n.js";
import { sourceOffset, locateAnchor } from "../state/reading.js";
import { textArea, textField } from "./controls.js";
import { h, icon, ICONS } from "./dom.js";

const kinds = new Set(["chapter", "poem", "body", "letter", "part"]);
export const canWrite = (page) => kinds.has(page.type);

export function writeAlongside({ engine, store, volume, page, at, onFinish }) {
  const main = document.querySelector("#experience");
  const sections = volume.pages.filter(canWrite);
  const saveState = h("span", { class: "writer-save" });
  const label = h("span", { class: "writer-book", text: volume.title });
  const count = h("span");
  const folio = h("span");
  const position = h("span", { "aria-live": "polite" });
  const contents = h("section", { class: "writer-contents" });
  const step = (direction, caption) => h("button", {
    type: "button", class: "round-button", "aria-label": t(caption), title: t(caption),
    onclick: () => show(current + direction)
  }, icon(ICONS.chevron));
  const previous = step(-1, "Previous section");
  const next = step(1, "Next section");
  const finish = h("button", {
    class: "pill-button", type: "button", text: t("Done"), onclick: () => dialog.close()
  });
  const dialog = h("dialog", { id: "writer", "aria-label": t("Writing desk") },
    h("header", {}, h("div", {}, label, saveState), finish),
    h("nav", {}, previous, position, next),
    contents,
    h("footer", {}, count, folio)
  );
  let area, current, frame = 0, caretFrame = 0, composing = false;

  // Browsers preserve scrollTop across a rotation, even when the lines
  // now wrap at a very different width. Measure only when the desk changes.
  function revealCaret() {
    if (caretFrame) return;
    caretFrame = requestAnimationFrame(() => {
      caretFrame = 0;
      if (!dialog.open || area !== document.activeElement || composing) return;
      const pos = area.selectionDirection === "backward" ? area.selectionStart : area.selectionEnd;
      if (!pos || pos === area.value.length) {
        area.scrollTop = pos ? area.scrollHeight : 0;
        return;
      }
      const measure = area.cloneNode(false);
      measure.removeAttribute("id");
      measure.inert = true;
      measure.style.cssText = "position:absolute;visibility:hidden;height:1px;padding:0;overflow:hidden";
      measure.style.width = area.clientWidth + "px";
      measure.value = area.value.slice(0, pos) + "\u200b";
      area.after(measure);
      const y = measure.scrollHeight;
      measure.remove();
      const line = parseFloat(getComputedStyle(area).lineHeight);
      if (y < area.scrollTop + line || y > area.scrollTop + area.clientHeight) {
        area.scrollTop = Math.max(0, y - area.clientHeight * .6);
      }
    });
  }

  function updateStatus() {
    const status = store.saveStatus(volume.id);
    const failed = status === "error" || !store.persistent;
    saveState.classList.toggle("has-failed", failed);
    saveState.textContent = t(failed ? "Not saved — kept for this visit only" : status === "saving" ? "Saving…" : "Saved");
  }

  // An edit can move the caret to another physical page twice (first as
  // typed, then after new typefaces arrive). Re-evaluate on each pagination.
  function follow() {
    if (frame || composing || !dialog.open) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!dialog.open || !engine.available || composing) return;
      const source = sections[current];
      const end = area.selectionDirection === "backward" ? area.selectionStart : area.selectionEnd;
      const offset = sourceOffset(source, area.value.slice(0, end));
      const index = locateAnchor(engine.pagination, { source: source.id, offset: Math.max(0, offset - 1) });
      if (index < 0) return;
      const state = engine.pageState;
      if (!state.open || state.spread !== Math.ceil(index / 2)) engine.goToPage(index);
      folio.textContent = t("Page {range} of {count}", { range: index + 1, count: engine.pagination.length });
    });
  }

  function show(index, caret = 0) {
    const section = sections[index];
    if (!section) return;
    current = index;
    composing = false;
    const title = section.type === "letter" ? "salutation" : section.type === "body" ? "heading" : "title";
    const change = (key) => (value) => {
      store.update(volume.id, () => { section[key] = value; }, {
        dirty: ["pages"], key: "page-" + section.id + "-" + key
      });
      if (key === "text") {
        counter();
        follow();
      }
    };
    const heading = textField({
      label: section.type === "letter" ? "Salutation" : "Heading",
      value: section[title], placeholder: section.type === "letter" ? "Salutation" : "Heading", onInput: change(title)
    });
    const text = textArea({
      label: "Text", value: section.text, onInput: change("text"),
      placeholder: section.type === "poem" ? "One line of verse per line. Leave an empty line between stanzas."
        : "Write here. The text continues onto new pages as it grows."
    });
    area = text.querySelector("textarea");
    contents.replaceChildren(heading, text);
    function counter() {
      const length = area.value.replace(/[\s\uDC00-\uDFFF]/g, "").length;
      count.textContent = t(length === 1 ? "1 character" : "{count} characters", { count: length.toLocaleString() });
    }
    counter();
    updateStatus();
    position.textContent = t("Section {n} of {total}", { n: current + 1, total: sections.length });
    previous.disabled = current === 0;
    next.disabled = current === sections.length - 1;
    for (const event of ["click", "keyup", "select", "selectionchange"]) area.addEventListener(event, follow);
    area.addEventListener("compositionstart", () => { composing = true; });
    area.addEventListener("compositionend", () => { composing = false; follow(); });
    area.setSelectionRange(caret, caret);
    area.focus({ preventScroll: true });
    revealCaret();
    follow();
  }

  function reframe() {
    if (!dialog.open) return;
    const viewport = window.visualViewport;
    const height = Math.min(window.innerHeight, viewport?.height || window.innerHeight);
    const top = viewport?.offsetTop || 0;
    dialog.style.setProperty("--available", height + "px");
    dialog.style.setProperty("--view-top", top + "px");
    dialog.classList.toggle("is-shallow", height < 420);
    dialog.classList.toggle("is-compact", height < 290);
    const width = window.innerWidth - dialog.offsetWidth;
    const below = width < 10;
    const roomHeight = below ? height - dialog.offsetHeight : height;
    engine.setProofRoom({ width: below ? window.innerWidth : width, height: roomHeight, top });
    revealCaret();
  }

  const observers = ["saving", "saved", "save-state"].map((name) => store.on(name, updateStatus));
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      dialog.close();
    }
  });
  dialog.addEventListener("close", () => {
    observers.forEach((off) => off());
    cancelAnimationFrame(frame);
    cancelAnimationFrame(caretFrame);
    window.removeEventListener("resize", reframe);
    window.visualViewport?.removeEventListener("resize", reframe);
    window.visualViewport?.removeEventListener("scroll", reframe);
    dialog.remove();
    main.classList.remove("is-writing");
    engine.setProofRoom(null);
    store.flush();
    onFinish(sections[current].id, area.selectionEnd);
  }, { once: true });
  main.append(dialog);
  main.classList.add("is-writing");
  dialog.showModal();
  engine.focusView("pages");
  reframe();
  window.addEventListener("resize", reframe);
  window.visualViewport?.addEventListener("resize", reframe);
  window.visualViewport?.addEventListener("scroll", reframe);
  show(sections.indexOf(page), at);
  return { follow };
}
