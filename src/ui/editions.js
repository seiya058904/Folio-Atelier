import { SPECIMENS } from "../data/presets.js";
import { createEdition } from "../data/editions.js";
import { ensureFonts } from "../data/fonts.js";
import { coverFontRuns } from "../state/schema.js";
import { getLang, t } from "../i18n.js";
import { pad } from "../util.js";
import { h, icon, ICONS } from "./dom.js";
import { drawCoverThumb } from "./thumbs.js";

/** Read a chapter without adding anything to the user's library or reading history. */
export function previewEditions(index, collection, keep) {
  const canvas = h("canvas", { width: 480, height: 720, "aria-hidden": "true" });
  const number = h("span", { class: "edition-number" });
  const title = h("h2", { id: "edition-title", "aria-live": "polite", "aria-atomic": "true" });
  const chapter = h("h3");
  const prose = h("p", { class: "edition-prose" });
  const extract = h("article", { class: "edition-extract", tabIndex: 0 }, chapter, prose);
  const present = h("small", { text: t("On your shelf") });
  const showOverflow = () => {
    extract.classList.toggle("has-more", extract.scrollTop + extract.clientHeight + 1 < extract.scrollHeight);
  };
  const size = new ResizeObserver(showOverflow);
  size.observe(extract);
  size.observe(prose);
  extract.addEventListener("scroll", showOverflow, { passive: true });
  const control = (id, name, path, action) => h("button", {
    type: "button", id, class: id === "edition-close" ? "icon-button" : "round-button",
    "aria-label": t(name), onclick: action
  }, icon(path));
  let edition;
  const add = h("button", {
    id: "edition-add", type: "button", class: "pill-button pill-button--solid",
    onclick() {
      if (!dialog.open) return;
      dialog.close();
      keep(edition);
    }
  });
  const dialog = h("dialog", {
    class: "sheet editions", "aria-labelledby": "edition-title",
    onclose() { size.disconnect(); dialog.remove(); },
    onkeydown(event) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      show(event.key === "ArrowRight" ? 1 : -1);
    }
  },
  h("div", { class: "edition-art" }, canvas),
  h("div", { class: "edition-copy" },
    h("header", {}, h("span", { text: t("Letters from the Light") }),
      control("edition-close", "Close", "m3 3 10 10M3 13 13 3", () => dialog.close())),
    title, extract,
    h("footer", {},
      control("edition-prev", "Previous book", "M10 3.5 5.5 8l4.5 4.5", () => show(-1)),
      number, control("edition-next", "Next book", ICONS.chevron, () => show(1)),
      h("div", {}, present, add)
    )
  ));
  document.body.append(dialog);
  function show(delta) {
    index = (index + delta + SPECIMENS.length) % SPECIMENS.length;
    const book = edition = createEdition(SPECIMENS[index], getLang());
    const first = book.pages.find((page) => page.type === "chapter");
    const owned = collection.some((copy) => copy.title === book.title && copy.author === book.author
      && copy.pages.some((page) => page.type === "chapter" && page.text === first.text));
    present.hidden = !owned;
    add.textContent = owned ? t("Add another copy") : t("Add & read");
    number.textContent = pad(index + 1) + " / " + pad(SPECIMENS.length);
    title.replaceChildren(book.title, h("span", { text: book.author }));
    chapter.textContent = first.title;
    prose.textContent = first.text;
    extract.scrollTop = 0;
    showOverflow();
    dialog.style.setProperty("--cloth", book.material.color);
    const paint = () => {
      if (dialog.open && edition === book) drawCoverThumb(canvas, book, paint);
    };
    paint();
    ensureFonts(coverFontRuns(book)).then((loaded) => { if (loaded) paint(); });
  }
  dialog.showModal();
  show(0);
}
