// The reader only needs Canvas 2D for type metrics. Even after a GPU reset
// the library on disk, the working copy and their export paths are intact.
import { t } from "../i18n.js";
import { coverFontRuns, createBook, insertManuscript } from "../state/schema.js";
import { isManuscript } from "../state/manuscript.js";
import { manuscriptTitle, reviewManuscript } from "./manuscript.js";
import { ensureFonts } from "../data/fonts.js";
import { readTrail, temporaryReading } from "../state/reading.js";
import { exportFolio, importFolio } from "./archive.js";
import { createReadingUi } from "./reader.js";
import { h, pickFile, confirmDialog } from "./dom.js";
import { drawCoverThumb } from "./thumbs.js";
import { readLastBook, rememberBook, rememberRoom } from "./library.js";

export function readingLibrary({ store, engine, openCatalog, studio, audio, reloadConfirmed }) {
  const main = document.querySelector("#experience");
  if (main.classList.contains("is-recovering")) return;
  main.classList.add("is-recovering");
  main.classList.remove("is-quiet", "is-reading", "mode-detail");
  // Do not discard a draft note, or a confirmation about one.
  for (const sheet of document.querySelectorAll("dialog[open]:not(.journal, #leaf-reader, #confirm-dialog, .archive)")) {
    sheet.close();
  }
  audio.dispose();
  store.flush();
  studio?.detachReader();
  const { readPlain } = studio || createReadingUi({ book: () => null, engine });
  const panel = document.querySelector("#static-fallback");
  const control = (id, label, onclick, strong = false) => h("button", {
    id: "recovery-" + id, type: "button", text: t(label), onclick,
    class: strong ? "pill-button pill-button--solid" : "link-button"
  });
  let selected = Math.max(0, store.indexOf(readLastBook()));
  const sample = createBook({ presetId: "crane", title: t("Moonrise"), author: "Folio Atelier" });
  const jacket = h("canvas", { width: 600, height: 900, "aria-hidden": "true" });
  const title = h("h2", { id: "fallback-title" });
  const detail = h("p", { id: "fallback-status" });
  const warning = h("p", { role: "status" });
  const read = control("read", "Read", () => readPlain(store.books[selected]), true);
  const browse = control("catalog", "Catalogue", () => openCatalog({
    from: selected, plain: true,
    onChoose({ book, index, hit }) {
      selected = index;
      render();
      readPlain(book, hit);
    }
  }));
  const backup = control("export", "Export all", () => exportFolio(store.books, {
    room: engine.room, selection: selected, incomplete: Boolean(store.readError)
  }));
  const restore = control("import", "Import", async () => {
    const file = await pickFile(document.querySelector("#import-file"));
    if (!file || store.frozen) return;
    if (isManuscript(file.name)) {
      const parsed = await reviewManuscript(file, "Add to shelf");
      if (!parsed || store.frozen) return;
      const volume = createBook({ title: manuscriptTitle(file, parsed), presetId: "crane" });
      insertManuscript(volume, parsed.sections, { fresh: true });
      if (store.add(volume)) {
        selected = store.indexOf(volume.id);
        render();
      }
      return;
    }
    const result = await importFolio(file, store, { selectedIndex: selected });
    if (!result) return;
    selected = result.index + result.selected;
    if (result.room) {
      engine.setRoom(result.room);
      rememberRoom(engine.room);
    }
    render();
  });
  const reload = control("reload", "Retry 3D", async () => {
    if ((!await store.readyToYield() || temporaryReading()) && !await confirmDialog({
      title: t("Reload without saving?"),
      text: t("Some changes only exist in this tab. Export a copy before reloading."),
      accept: t("Reload")
    })) return;
    reloadConfirmed();
  });
  panel.replaceChildren(h("div", { class: "recovery-desk" },
    h("div", { class: "recovery-art" }, jacket),
    h("div", { class: "recovery-copy" },
      h("p", { class: "eyebrow", text: "Folio Atelier" }), title, detail, warning,
      h("div", { class: "recovery-actions" }, read, browse, backup, restore, reload)
    )));
  function updateWarning() {
    warning.hidden = !store.hasFailedSaves && !store.readError && store.persistent;
    warning.textContent = t(store.hasFailedSaves ? "Some changes only exist in this tab. Export a copy before reloading."
      : store.deferredDrafts ? "The library could not be read. Unsaved drafts are kept until it loads again."
        : store.readError ? "Some books could not be read. Their original files are unchanged."
          : "This browser is not letting the atelier save. Books made now last until the tab closes; export them to keep them.");
  }
  function render() {
    const book = store.books[selected];
    if (book && store.persistent) rememberBook(book.id);
    title.textContent = book?.title || t("Text view");
    detail.textContent = t(book ? "3D is unavailable. You can still read, take notes and export your books."
      : "3D is unavailable. Import a book or manuscript to read it here.");
    read.hidden = browse.hidden = backup.hidden = !book;
    read.disabled = !book?.pages.length;
    read.textContent = t(book && readTrail(book.id).place?.index ? "Resume" : "Read");
    restore.className = book ? "link-button" : "pill-button pill-button--solid";
    updateWarning();
    const draw = () => drawCoverThumb(jacket, store.books[selected] || sample, draw);
    draw();
    ensureFonts(coverFontRuns(book || sample)).then((loaded) => { if (loaded) draw(); });
  }
  store.on("save-state", updateWarning);
  document.querySelector("#leaf-reader").addEventListener("close", render);
  document.addEventListener("keydown", (event) => {
    if (store.frozen || document.querySelector("dialog[open]")) return;
    if (event.key === "/" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k")) {
      event.preventDefault();
      if (store.books.length) browse.click();
    }
  });
  render();
  if (!document.querySelector("dialog[open]")) (read.hidden || read.disabled ? restore : read).focus({ preventScroll: true });
}
