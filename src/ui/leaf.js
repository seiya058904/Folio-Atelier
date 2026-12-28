// A second, selectable setting of exactly one physical page. It shares
// pagination, imprints, chapter names and motifs with the printed book.
import { readImage } from "../state/images.js";
import { paragraphs } from "../state/reading.js";
import { paintPage, printed } from "../textures/pages.js";
import { drawMotif, hasMotif } from "../textures/motifs.js";
import { t } from "../i18n.js";
import { h } from "./dom.js";

function ornament(book, motif, large = false) {
  const canvas = h("canvas", {
    class: large ? "folio-glyph is-large" : "folio-glyph", width: 420, height: 420, "aria-hidden": "true"
  });
  const name = hasMotif(motif) ? motif : book.front.motif.key;
  const ctx = canvas.getContext("2d");
  drawMotif(ctx, hasMotif(name) ? name : "fleur", {
    cx: 210, cy: 210, size: 192, text: book.title, alpha: 1, color: "#966326", lineWidth: 4.2
  });
  return canvas;
}

function plate(book, page) {
  if (!page.image) return ornament(book, page.motif, true);
  const picture = h("img", { class: "folio-plate", alt: page.caption || t("Plate") });
  readImage(page.image).then((image) => {
    if (image) picture.src = image.src;
    else picture.replaceWith(h("span", { text: t("Image unavailable") }));
  });
  return picture;
}

const text = (tag, value, style = "") => value ? h(tag, { class: style, text: value }) : null;
const head = (value) => text("h2", value);
const label = (value) => text("p", value, "folio-small");
const verse = (entry) => entry.type === "verse";

function flow(entry) {
  return h("div", { class: "folio-lines" }, paragraphs(entry).map((part) => {
    if (part === null) return h("hr");
    return h("p", { text: part });
  }));
}

export function typeset(book, entry, jump) {
  const { page = {}, type } = entry;
  const words = printed(book);
  const sigil = () => ornament(book);
  const body = () => {
    switch (type) {
      case "halftitle": return head(book.title);
      case "title":
        return [label(book.series), head(book.title), text("p", book.subtitle), h("hr"),
          text("p", book.author), sigil(), label(page.imprint || "Folio Atelier")];
      case "part":
        return [sigil(), label(words.part(entry.number)), head(entry.title), h("hr"), text("p", page.text)];
      case "chapter":
        return [sigil(), label(words.chapter(entry.number)), head(entry.title), h("hr"), flow(entry)];
      case "text": case "verse":
        return [head(entry.heading), flow(entry)];
      case "letter":
        return [entry.first && text("p", page.date, "folio-signed"), entry.first && head(page.salutation),
          flow(entry), entry.last && text("p", page.signoff, "folio-signed")];
      case "epigraph":
        return [entry.first && sigil(), flow(entry), entry.last && text("p", page.attribution, "folio-signed")];
      case "quote": case "dedication":
        return [sigil(), text("blockquote", page.text), text("p", page.attribution, "folio-signed")];
      case "exlibris":
        return [label(words.zh ? "藏书票  ·  EX LIBRIS" : "EX LIBRIS"), ornament(book, page.motif, true),
          head(page.owner || book.author || "Folio Atelier"), text("p", page.note), label(page.edition)];
      case "plate": return [plate(book, page), text("p", page.caption)];
      case "contents":
        return [head(entry.heading), entry.chapters.length ? entry.chapters.map((row) =>
          h("button", { class: "folio-row", type: "button", onclick: () => jump(row.page - 1) },
            h("span", { text: row.part ? words.part(row.number) : words.numeral(row.number) }),
            h("span", { text: row.title }), h("span", { text: row.page }))
        ) : text("p", words.emptyContents)];
      case "colophon":
        return [entry.first && sigil(), label(words.colophon), flow(entry)];
      case "notebook": {
        const canvas = h("canvas", { class: "folio-rules", width: 768, height: 1152, "aria-label": entry.label, role: "img" });
        paintPage(book, entry, entry.folio - 1, { canvas, context: canvas.getContext("2d"), commit() {} });
        return canvas;
      }
      default: return label(entry.label);
    }
  };
  return h("article", {
    class: "folio-page", lang: words.zh ? "zh-CN" : "en", dataset: { type },
    "aria-label": entry.label
  }, body());
}

// Only this side of a long letter belongs in search and the index preview.
export function pageWords(book, entry) {
  const page = entry.page || {};
  const items = [];
  if (entry.type === "title") items.push(book.series, book.title, book.subtitle, book.author, page.imprint);
  if (entry.type === "halftitle") items.push(book.title);
  if (entry.type === "exlibris") items.push(page.owner || book.author, page.note, page.edition);
  if (entry.type === "letter") {
    if (entry.first) items.push(page.date, page.salutation);
  }
  if (entry.lines) items.push(...paragraphs(entry));
  else items.push(page.text, page.caption, page.attribution);
  if (entry.last) items.push(page.signoff, page.attribution);
  return items.filter(Boolean).join(verse(entry) ? "\n" : " ");
}
