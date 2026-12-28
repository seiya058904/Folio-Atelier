// Shared by the studio and the shelf. A complete backup, a book for a
// friend and a recovery copy have deliberately different defaults.
import { t } from "../i18n.js";
import { packFolio, unpackFolio } from "../state/folio.js";
import { hasTrail, readTrail, saveTrail } from "../state/reading.js";
import { toggle } from "./controls.js";
import { downloadBlob, h, toast } from "./dom.js";

function transfer(label) {
  const controller = new AbortController();
  const title = h("h2", { id: "archive-title", role: "status" });
  const detail = h("p", { class: "sheet__text", id: "archive-detail" });
  const form = h("div", { class: "sheet__form", dataset: { scroll: "" } });
  const dialog = h("dialog", {
    class: "sheet sheet--small archive", "aria-labelledby": title.id, "aria-describedby": detail.id
  }, form);
  const cancel = h("button", { class: "link-button", type: "button", text: t("Cancel"),
    onclick: () => dialog.close() });
  dialog.onclose = () => {
    clearTimeout(timer);
    controller.abort();
    dialog.remove();
  };
  function draw(label, text = "", actions = [], control = null) {
    title.textContent = t(label);
    detail.textContent = text;
    detail.hidden = !text;
    form.replaceChildren(h("header", { class: "sheet__header" }, title), detail);
    if (control) form.append(control);
    if (actions.length) form.append(h("footer", { class: "sheet__footer" }, ...actions));
    form.scrollTop = 0;
  }
  function progress(label, writing = false) {
    dialog.oncancel = writing ? (event) => event.preventDefault() : null;
    draw(label, "", writing ? [] : [cancel]);
    if (dialog.open) dialog.focus();
  }
  progress(label);
  // Keep the shelf inert, without flashing a panel for a small local file.
  dialog.classList.add("is-brief");
  const reveal = () => dialog.classList.remove("is-brief");
  const timer = setTimeout(reveal, 230);
  document.body.append(dialog);
  dialog.showModal();
  return {
    signal: controller.signal,
    progress,
    get closed() { return !dialog.open; },
    close() { dialog.close(); },
    async ask(label, text, accept, control) {
      if (!dialog.open) return false;
      reveal();
      return new Promise((resolve) => {
        dialog.addEventListener("close", () => resolve(false), { once: true });
        const yes = h("button", { class: "pill-button pill-button--solid", type: "button",
          text: t(accept), onclick: () => resolve(true) });
        draw(label, text, [cancel, yes], control);
        cancel.focus({ preventScroll: true });
      });
    }
  };
}

export async function exportFolio(books, { room, selection, incomplete = false } = {}) {
  if (!books.length) return false;
  const ui = transfer("Exporting…");
  try {
    let personal = false;
    if (room && books.some((book) => hasTrail(readTrail(book.id)))) {
      const control = toggle({ label: "Include reading records", value: false, onChange: (on) => { personal = on; } });
      if (!await ui.ask("Export library",
        t("Reading records include your place, favorites, bookmarks and notes. Only include them in a private copy."),
        "Export", control)) return false;
      ui.progress("Exporting…");
    }
    const { payload, missing } = await packFolio(books, { room, personal, selection, signal: ui.signal });
    if (ui.closed) return false;
    const partial = incomplete || missing > 0;
    if (partial && !await ui.ask("Incomplete copy", [
      incomplete && t("Some books could not be read."),
      missing && t("Missing pictures: {count}.", { count: missing }),
      t("Save the available content in a separate file?")
    ].filter(Boolean).join(" "), "Save partial copy")) return false;
    const stem = room ? (personal ? "folio-library-private" : "folio-library")
      : books[0].title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "book";
    const name = partial ? stem + "-partial" : stem;
    downloadBlob(new Blob([JSON.stringify(payload)], { type: "application/json" }), name + ".folio");
    toast(t("Exported {name}.folio", { name }));
    return !partial;
  } catch (error) {
    if (!ui.closed) toast(t("Could not prepare the file. Please try again."));
    return false;
  } finally {
    ui.close();
  }
}

export async function importFolio(file, store, engine) {
  const ui = transfer("Checking file…");
  let writing = false;
  try {
    const plan = await unpackFolio(JSON.parse(await file.text()), ui.signal);
    const { books, pictures, missing, skipped, personal, library } = plan;
    if (ui.closed || store.frozen) return;
    if (library || missing) {
      const summary = [
        t("New copies: {count}. Your existing books will stay on the shelf.", { count: books.length }),
        personal.size && t("This file includes private reading records."),
        skipped && t("Unreadable books: {count}.", { count: skipped }),
        missing && t("Missing pictures: {count}.", { count: missing })
      ].filter(Boolean).join(" ");
      const roomSettings = plan.room;
      const room = roomSettings && store.books.length ? toggle({
        label: "Use the room from this file", value: false,
        onChange: (on) => { plan.room = on ? roomSettings : null; }
      }) : null;
      if (room) plan.room = null;
      if (!await ui.ask(skipped || missing ? "Incomplete copy" : "Restore library",
        summary, skipped || missing ? "Import available content" : "Add to shelf", room)) return;
    }
    if (ui.closed || store.frozen) return;
    ui.progress("Adding to shelf…", true);
    writing = true;
    const index = store.books.length ? engine.selectedIndex + 1 : 0;
    if (!await store.append(books, pictures, index)) return;
    let saved = true;
    for (const [id, trail] of personal) {
      if (!saveTrail(id, trail, trail.time)) saved = false;
    }
    toast(!saved ? t("Reading changes are only kept for this visit.")
      : library ? t("Imported {count} books.", { count: books.length })
        : t("Imported “{title}”.", { title: books[0].title }));
    return { ...plan, index };
  } catch (error) {
    if (!ui.closed) toast(t(writing
      ? "Could not save these books. No copies were added. Check available space and retry."
      : "That file is not a Folio Atelier book."), 4600);
  } finally {
    ui.close();
  }
}
