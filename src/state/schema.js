// BookSpec: the single serialisable description of a user's book.
// Everything the 3D rig and the page painters need is derived from this.

import { deepClone, derivePalette, hashSeed, luminance, mixHex, uid } from "../util.js";
import { EDGE_PAINTINGS, FOILS, LAYOUTS, MATERIALS, getFoil, getPreset } from "../data/presets.js";
import { getLang, t } from "../i18n.js";
import { artworkFrame, coverArtwork } from "./artwork.js";

export const SCHEMA_VERSION = 2;

/** Standard trim: one shared hardcover format for every book. */
export const BOOK_FORMAT = Object.freeze({ width: 1.06, height: 1.59, depth: 0.27 });
export const BOOK_BLOCK = Object.freeze({
  ...BOOK_FORMAT,
  pageWidth: BOOK_FORMAT.width - 0.074,
  pageHeight: BOOK_FORMAT.height - 0.068,
  pageDepth: BOOK_FORMAT.depth - 0.026
});

// Trim sizes keep the 2 : 3 board (every cover painter is laid out on it) and
// scale the whole book; `bulk` makes the block thinner or thicker.
export const TRIMS = [
  { id: "pocket", label: "Pocket", note: "Fits a coat pocket", scale: 0.8 },
  { id: "crown", label: "Crown octavo", note: "A slim novel", scale: 0.91 },
  { id: "standard", label: "Standard", note: "A5-ish, the default", scale: 1 },
  { id: "large", label: "Large", note: "Royal octavo, a generous hardback", scale: 1.15 },
  { id: "folio", label: "Folio", note: "Grand collector monograph", scale: 1.24 }
];

export function trimScale(book) {
  return (TRIMS.find((trim) => trim.id === book.structure?.trim) || TRIMS[2]).scale;
}

// Restore only missing basic attributes. A preset's first layer may be a
// bottom-anchored blurb, a second foil or a hidden line. None of these
// optional treatments should spread to unrelated stored or custom lines.
function restoreText(layer, defaults) {
  const template = defaults.find((item) => item.id === layer.id) || defaults[0];
  const result = { ...layer };
  for (const key of ["id", "source", "text", "show", "font", "size", "weight", "italic", "tracking",
    "upper", "align", "x", "y", "width", "lineHeight", "finish", "color", "orient"]) {
    if (!(key in result) && key in template) result[key] = template[key];
  }
  return result;
}

/** Structure defaults: also used to fill stored books. */
export function defaultStructure(color = "#1d1813") {
  return {
    trim: "standard",
    bulk: 1,
    band: { show: false, color: mixHex(color, "#111111", 0.6) },
    penLoop: { show: false, color: mixHex(color, "#111111", 0.6) },
    // Board corners at the fore-edge: square, or rounded like a notebook.
    corners: "square",
    clasp: { show: false, metal: "brass", style: "single" },
    pocket: { show: false, card: true, owner: "", note: "", edition: "", stock: "ivory" },
    slipcase: { show: false, color: mixHex(color, "#111111", 0.35), label: true }
  };
}

export const CLASP_METALS = [
  { id: "brass", label: "Brass", color: "#c7a052" },
  { id: "copper", label: "Copper", color: "#c87046" },
  { id: "rose", label: "Rose gold", color: "#dfb0a4" },
  { id: "silver", label: "Silver", color: "#c9ccd1" },
  { id: "iron", label: "Iron", color: "#3a3936" }
];

export const PAGE_TYPES = [
  { id: "halftitle", label: "Half-title", note: "The title alone" },
  { id: "title", label: "Title page", note: "Title, subtitle, author" },
  { id: "exlibris", label: "Bookplate", note: "Framed Ex Libris ownership plate" },
  { id: "dedication", label: "Dedication", note: "A short line, centred" },
  { id: "epigraph", label: "Epigraph", note: "A short quotation before the text" },
  { id: "contents", label: "Contents", note: "Built from your chapters" },
  { id: "part", label: "Part title", note: "Divides the book into parts" },
  { id: "chapter", label: "Chapter opener", note: "Number, title, opening text" },
  { id: "body", label: "Body text", note: "Flows across pages" },
  { id: "poem", label: "Verse", note: "Keeps your line breaks" },
  { id: "letter", label: "Letter", note: "Dated correspondence or journal entry" },
  { id: "quote", label: "Pull quote", note: "A large quotation" },
  { id: "plate", label: "Plate", note: "Image or ornament with caption" },
  { id: "colophon", label: "Colophon", note: "Notes on the edition" },
  { id: "notebook", label: "Notebook", note: "Ruled, dotted, grid, Cornell, staff or vertical sheets" },
  { id: "blank", label: "Blank", note: "An empty page" }
];

// Starter words for new pages, in the language the interface is using.
const WORDS = {
  en: {
    dedication: "For those who keep making.",
    contents: "Contents",
    chapter: "A New Chapter",
    part: "Part Title",
    quote: "A book is a place you can return to.",
    epigraph: "We read to know we are not alone.",
    poem: "A line of verse\nand then another,\nkept exactly as you break them.",
    firstChapter: "The Empty Room",
    secondChapter: "What Comes Next",
    firstQuote: "Make the thing you wish you had found on the shelf.",
    letterSalutation: "Dear Reader,",
    letterBody: "The lamp is lit and the desk is quiet. Write a dated note, a journal entry, or a letter you mean to keep inside these covers.",
    letterSignoff: "Yours,",
    opening: [
      "Every book begins as an empty room. There is a table, a window, and the particular quiet that comes before anything has been decided. This page is that room: replace these lines with your own.",
      "Write the way you would speak to one attentive reader. Leave the long explanations for later chapters, and let the first paragraphs do only what first paragraphs must \u2014 open the door, and make it easy to step inside.",
      "***",
      "When the text grows longer than a single page it continues onto the next one by itself, so you can simply keep writing. Add chapters, quotations and plates from the page list, and drag them into the order you want."
    ].join("\n\n")
  },
  zh: {
    dedication: "\u732e\u7ed9\u6240\u6709\u4ecd\u5728\u52a8\u624b\u521b\u9020\u7684\u4eba\u3002",
    contents: "\u76ee\u5f55",
    chapter: "\u65b0\u7684\u4e00\u7ae0",
    part: "\u5377\u540d",
    quote: "\u4e66\u662f\u4e00\u4e2a\u53ef\u4ee5\u4e00\u518d\u56de\u53bb\u7684\u5730\u65b9\u3002",
    epigraph: "\u8bfb\u4e66\uff0c\u662f\u4e3a\u4e86\u77e5\u9053\u6211\u4eec\u5e76\u4e0d\u5b64\u5355\u3002",
    poem: "\u4e00\u884c\u8bd7\n\u53c8\u4e00\u884c\uff0c\n\u6309\u4f60\u65ad\u53e5\u7684\u6837\u5b50\u7559\u5728\u7eb8\u4e0a\u3002",
    firstChapter: "\u7a7a\u623f\u95f4",
    secondChapter: "\u63a5\u4e0b\u6765",
    firstQuote: "\u53bb\u505a\u90a3\u672c\u4f60\u5e0c\u671b\u5728\u4e66\u67b6\u4e0a\u9047\u89c1\u7684\u4e66\u3002",
    letterSalutation: "\u89c1\u5b57\u5982\u6664\uff1a",
    letterBody: "\u53f0\u706f\u521d\u4e0a\uff0c\u4e66\u6848\u5b89\u9759\u3002\u5728\u6b64\u8bb0\u4e0b\u4e00\u5c01\u624b\u672d\u3001\u4e00\u5219\u65e5\u8bb0\uff0c\u6216\u662f\u4e00\u6bb5\u60f3\u957f\u4e45\u5939\u5728\u4e66\u9875\u91cc\u7684\u8bdd\u3002",
    letterSignoff: "\u8c28\u4e0a",
    opening: [
      "\u6bcf\u4e00\u672c\u4e66\u90fd\u4ece\u4e00\u95f4\u7a7a\u623f\u95f4\u5f00\u59cb\u3002\u4e00\u5f20\u684c\u5b50\uff0c\u4e00\u6247\u7a97\uff0c\u8fd8\u6709\u4e00\u5207\u5c1a\u672a\u51b3\u5b9a\u4e4b\u524d\u90a3\u79cd\u7279\u522b\u7684\u5b89\u9759\u3002\u8fd9\u4e00\u9875\u5c31\u662f\u90a3\u95f4\u623f\u95f4\uff1a\u628a\u8fd9\u51e0\u884c\u5b57\u6362\u6210\u4f60\u81ea\u5df1\u7684\u3002",
      "\u50cf\u5bf9\u4e00\u4f4d\u4e13\u5fc3\u7684\u8bfb\u8005\u8bf4\u8bdd\u90a3\u6837\u53bb\u5199\u3002\u957f\u7bc7\u7684\u89e3\u91ca\u7559\u7ed9\u540e\u9762\u7684\u7ae0\u8282\uff0c\u5f00\u5934\u7684\u51e0\u6bb5\u53ea\u505a\u5f00\u5934\u8be5\u505a\u7684\u4e8b\u2014\u2014\u63a8\u5f00\u95e8\uff0c\u8ba9\u4eba\u613f\u610f\u8d70\u8fdb\u6765\u3002",
      "***",
      "\u6587\u5b57\u8d85\u8fc7\u4e00\u9875\u65f6\u4f1a\u81ea\u52a8\u7eed\u5230\u4e0b\u4e00\u9875\uff0c\u6240\u4ee5\u53ea\u7ba1\u5199\u4e0b\u53bb\u3002\u5728\u9875\u9762\u5217\u8868\u91cc\u6dfb\u52a0\u7ae0\u8282\u3001\u5f15\u6587\u548c\u56fe\u7248\uff0c\u518d\u62d6\u52a8\u5b83\u4eec\u6392\u6210\u4f60\u60f3\u8981\u7684\u987a\u5e8f\u3002"
    ].join("\n\n")
  }
};
const words = () => WORDS[getLang()] || WORDS.en;

const PAGE_DEFAULTS = {
  halftitle: () => ({}),
  title: () => ({ imprint: "" }),
  exlibris: () => ({ owner: "", note: "", edition: "No. 01", motif: "" }),
  dedication: () => ({ text: words().dedication }),
  epigraph: () => ({ text: words().epigraph, attribution: "" }),
  contents: () => ({ heading: words().contents }),
  part: () => ({ title: words().part, text: "" }),
  chapter: () => ({ title: words().chapter, text: "" }),
  body: () => ({ heading: "", text: "" }),
  poem: () => ({ title: "", text: words().poem }),
  letter: () => ({ date: "", salutation: words().letterSalutation, text: words().letterBody, signoff: words().letterSignoff }),
  quote: () => ({ text: words().quote, attribution: "" }),
  plate: () => ({ image: null, motif: "", caption: "", bleed: false }),
  colophon: () => ({ text: "" }),
  // `count` pages ruled with lines, dots, grid, Cornell, staff or vertical rules.
  notebook: () => ({ ruling: "lined", count: 4 }),
  blank: () => ({})
};

/** True for a page that still shows the starter words a new book comes with. */
export function isStarterPage(page) {
  return Object.values(WORDS).some((w) => (
    (page.type === "chapter" && page.title === w.firstChapter && page.text === w.opening)
    || (page.type === "chapter" && page.title === w.secondChapter && !page.text)
    || (page.type === "quote" && page.text === w.firstQuote && !page.attribution)
  ));
}

export function createPage(type, fields = {}) {
  const kind = typeof type === "string" && Object.hasOwn(PAGE_DEFAULTS, type) ? type : "blank";
  return { id: uid("pg"), ...PAGE_DEFAULTS[kind](), ...fields, type: kind };
}

export function defaultPages() {
  const w = words();
  return [
    createPage("halftitle"),
    createPage("blank"),
    createPage("title"),
    createPage("dedication"),
    createPage("contents"),
    createPage("blank"),
    createPage("chapter", { title: w.firstChapter, text: w.opening }),
    createPage("quote", { text: w.firstQuote, attribution: "" }),
    createPage("chapter", { title: w.secondChapter, text: "" }),
    createPage("colophon")
  ];
}

// A newly bound manuscript needs no fictional dedication or sample copy.
// In an existing volume only unchanged examples may give up their places.
export function insertManuscript(book, sections, { fresh = false } = {}) {
  const pages = sections.map(({ kind, title, text }) => kind === "body"
    ? createPage("body", { heading: "", text }) : createPage(kind, { title, text }));
  if (!pages.length) return null;
  if (fresh) {
    book.pages = [createPage("title"), createPage("contents"), ...pages, createPage("colophon")];
  } else {
    const start = book.pages.findIndex(isStarterPage);
    const at = start >= 0 ? start : book.pages.length - Number(book.pages.at(-1)?.type === "colophon");
    book.pages = [...book.pages.slice(0, at), ...pages, ...book.pages.slice(at).filter((page) => !isStarterPage(page))];
  }
  return (pages.find((page) => page.type === "chapter") || pages[0]).id;
}

// The second foil, for elements stamped in it (`leaf: "second"` on an
// element; anything else is the main foil): silver beside a warm leaf, gold
// beside a cool one.
const COOL_FOILS = new Set(["silver", "aluminum", "gunmetal", "platinum", "verdigris", "holo", "pearl", "white", "sapphire", "emerald"]);
export const secondFoilFor = (id) => getFoil(COOL_FOILS.has(id) ? "gold" : "silver").color;

function resolveFoil(foil) {
  if (foil && typeof foil === "object") {
    const base = getFoil(foil.preset);
    return {
      preset: foil.preset || "custom",
      color: foil.color || base.color,
      metalness: foil.metalness ?? base.metalness,
      roughness: foil.roughness ?? base.roughness,
      iridescence: foil.iridescence ?? base.iridescence ?? 0,
      texture: foil.texture || "polished",
      second: foil.second || secondFoilFor(base.id)
    };
  }
  const base = getFoil(foil);
  return {
    preset: base.id, color: base.color, metalness: base.metalness, roughness: base.roughness,
    iridescence: base.iridescence || 0,
    texture: "polished",
    second: secondFoilFor(base.id)
  };
}

/** Printed (non-foil) elements need a colour that reads on the cloth. */
function contrastInk(color) {
  return luminance(color) < 0.28 ? "#f3ece0" : "#1d1813";
}

function buildFront(layoutId, preset, color) {
  const layout = LAYOUTS[layoutId] || LAYOUTS.classic;
  const front = deepClone(layout.front);
  front.layout = LAYOUTS[layoutId] ? layoutId : "classic";
  front.motif.key = preset.motif || "none";
  front.motif.accent = "same";
  front.motif.angle = 0;
  front.image = null;
  const ink = contrastInk(color);
  // Layouts that print on a pasted label bring their own ink colours.
  if (front.border.finish !== "ink") front.border.color = ink;
  front.texts.forEach((layer) => { if (layer.finish !== "ink") layer.color = ink; });
  front.motif.color = ink;
  // A piece of contrasting leather laid on the board (onlay) or set flush
  // into a cut-out (inlay). Off until the reader or preset adds one.
  front.onlay = {
    show: false, mode: "onlay", shape: "rounded", kind: "leather", border: false,
    color: mixHex(color, luminance(color) < 0.3 ? "#e8dcc4" : "#1d1813", 0.55),
    x: 0.5, y: 0.4, width: 0.62, height: 0.3
  };
  // A wax seal pressed on the board, with a letter or crest motif.
  front.seal = { show: false, color: "#7a1c17", letter: "", motif: "", scale: 1, x: 0.76, y: 0.82 };
  if (preset.border) front.border.style = preset.border;
  const ov = preset.frontOverrides;
  if (ov) {
    if (ov.border) Object.assign(front.border, ov.border);
    if (ov.motif) Object.assign(front.motif, ov.motif);
    if (ov.onlay) Object.assign(front.onlay, ov.onlay);
    if (ov.seal) Object.assign(front.seal, ov.seal);
    if (ov.texts) {
      front.texts.forEach((layer) => {
        if (ov.texts[layer.id]) Object.assign(layer, ov.texts[layer.id]);
      });
    }
  }
  if (preset.blank) {
    front.border.style = "none";
    front.texts.forEach((layer) => { layer.show = false; });
  }
  return front;
}

function buildSpine(preset, color) {
  const ink = contrastInk(color);
  const spec = typeof preset.spine === "object" && preset.spine ? preset.spine : { style: preset.spine };
  const stitched = Boolean(preset.stitched || preset.details?.stitch?.show);
  const spineStyle = preset.blank ? "none" : spec.style || "frame";
  const emblem = preset.blank || stitched ? "none" : (spec.emblem ?? "ring");
  const label = {
    show: false, shape: "rect", framed: true,
    color: mixHex(color, luminance(color) < 0.2 ? "#7a1f2b" : "#1d1813", 0.82),
    ...(spec.label || {})
  };
  const texts = [
    {
      id: "spine-title", source: "title", text: "", show: !preset.blank && !stitched,
      font: "cormorant", size: 66, weight: 500, italic: false, tracking: 0.01, upper: false,
      orient: "vertical", y: 0.5, finish: "foil", color: ink
    },
    {
      id: "spine-author", source: "author", text: "", show: !preset.blank && !stitched,
      font: "inter", size: 19, weight: 500, italic: false, tracking: 0.2, upper: true,
      orient: "vertical", y: 0.8, finish: "foil", color: ink
    },
    {
      id: "spine-mark", source: "custom", text: "I", show: !preset.blank && !stitched,
      font: "inter", size: 24, weight: 500, italic: false, tracking: 0.2, upper: true,
      orient: "horizontal", y: 0.077, finish: "foil", color: ink
    }
  ];
  if (spec.texts) {
    texts.forEach((layer) => {
      if (spec.texts[layer.id]) Object.assign(layer, spec.texts[layer.id]);
    });
  }
  return {
    style: spineStyle,
    emblem,
    finish: spec.finish || "foil",
    ...(spec.leaf ? { leaf: spec.leaf } : {}),
    color: spec.color || ink,
    label,
    texts
  };
}

function publisherMark(preset) {
  return { style: "none", code: "978-0-486-28473-6", price: "", ...preset.back?.badge };
}

function buildBack(preset, color) {
  const ink = contrastInk(color);
  const spec = preset.back || {};
  const framed = spec.border?.style && spec.border.style !== "none";
  const margin = framed ? 0.13 : 0.09;
  const measure = framed ? 0.74 : 0.8;
  const texts = [
    {
      id: "back-blurb", source: "custom", text: "", show: true,
      font: "cormorant", size: 30, weight: 500, italic: false, tracking: 0, upper: false,
      align: "left", x: margin, y: 0.745, anchor: "bottom", width: 0.74, lineHeight: 1.3, finish: "foil", color: ink
    },
    {
      id: "back-title", source: "title", text: "", show: !preset.blank,
      font: "cormorant", size: 56, weight: 500, italic: false, tracking: 0, upper: false,
      align: "left", x: margin, y: 0.804, width: measure, maxLines: 2, lineHeight: 1.05, finish: "foil", color: ink
    },
    {
      id: "back-author", source: "author", text: "", show: !preset.blank,
      font: "inter", size: 15, weight: 500, italic: false, tracking: 0.2, upper: true,
      align: "left", x: margin + 0.002, y: 0.867, width: measure, maxLines: 2, lineHeight: 1.2, finish: "foil", color: ink
    },
    {
      id: "back-imprint", source: "custom", text: "Folio Atelier", show: !preset.blank,
      font: "inter", size: 14, weight: 500, italic: false, tracking: 0.22, upper: true,
      align: "right", x: 1 - margin, y: framed ? 0.898 : 0.938, width: 0.6, lineHeight: 1.2, finish: "foil", color: ink
    }
  ];
  texts.forEach((layer) => { layer.vertical = false; });
  if (spec.texts) {
    texts.forEach((layer) => {
      if (spec.texts["*"]) Object.assign(layer, spec.texts["*"]);
      if (spec.texts[layer.id]) Object.assign(layer, spec.texts[layer.id]);
    });
  }
  return {
    border: { style: "none", inset: 0.055, finish: "foil", color: ink, ...(spec.border || {}) },
    badge: publisherMark(preset),
    motif: {
      key: preset.blank ? "none" : "rings", x: 0.71, y: 0.325, scale: 1, accent: "same", angle: 0,
      finish: "foil", color: ink, opacity: 0.9,
      ...(spec.motif || {})
    },
    texts
  };
}

function edgePainting(edge) {
  const image = typeof edge?.image === "string" && edge.image || null;
  const art = edge?.painting;
  const painting = (art === "custom" && image) || EDGE_PAINTINGS.some(({ id }) => id === art) ? art : "none";
  const crop = Number.isFinite(edge?.crop) ? Math.max(0, Math.min(1, edge.crop)) : 0.5;
  return { painting, image, crop };
}

function buildDetails(preset, color, foil) {
  const det = preset.details || {};
  const edge = det.edge || preset.edge;
  const endpaper = typeof det.endpaper === "object"
    ? det.endpaper
    : { color: mixHex(color, "#efe6d4", 0.72), pattern: preset.endpaper || "grid" };
  const corners = typeof det.corners === "string"
    ? { style: det.corners }
    : det.corners || { style: preset.corners || "none" };
  return {
    edge: { style: "plain", color: "#c6532f", ...edge, ...edgePainting(edge) },
    endpaper: { color: mixHex(color, "#efe6d4", 0.72), pattern: "grid", ...endpaper },
    ribbon: {
      show: true, color: mixHex(foil.color, color, 0.28), double: false, second: mixHex(foil.color, "#f3ece0", 0.4),
      ...(det.ribbon || {})
    },
    headband: {
      color: mixHex(foil.color, "#c6a66d", 0.5), striped: false, second: "#f3ece0",
      ...(det.headband || {})
    },
    corners,
    stitch: {
      show: Boolean(preset.stitched), color: "#f3ece0", holes: 4, pattern: "standard",
      ...(det.stitch || {})
    }
  };
}

function buildStructure(preset, color) {
  const base = defaultStructure(color);
  const spec = preset.structure || {};
  return {
    ...base,
    ...spec,
    band: { ...base.band, ...(spec.band || {}) },
    penLoop: { ...base.penLoop, ...(spec.penLoop || {}) },
    clasp: { ...base.clasp, ...(spec.clasp || {}) },
    pocket: { ...base.pocket, ...(spec.pocket || {}) },
    slipcase: { ...base.slipcase, ...(spec.slipcase || {}) }
  };
}

function buildPattern(preset, color) {
  return {
    key: "none",
    scale: 1,
    finish: "blind",
    color: contrastInk(color),
    opacity: 0.6,
    spine: false,
    drift: 0,
    ...(preset.pattern || {})
  };
}

function buildInterior(preset = null, existingLabels = null) {
  const lang = existingLabels || getLang();
  const base = {
    bodyFont: lang === "zh" ? "notoserifsc" : "garamond",
    headingFont: lang === "zh" ? "notoserifsc" : "cormorant",
    paper: "cream",
    scale: 1,
    leading: 1.5,
    runningHead: true,
    folios: true,
    folioPlace: "outer",
    dropCap: true,
    justify: true,
    chapterStyle: "classic",
    ink: "black",
    labels: lang
  };
  if (preset?.interior) {
    Object.assign(base, preset.interior);
    if (base.ink === "navy") base.ink = "blue";
    // Keep Chinese serif readable when the book's interior language is Chinese,
    // unless the preset explicitly chose a CJK face.
    if (lang === "zh") {
      if (!["notoserifsc", "notosanssc", "xiaowei", "mashan", "longcang"].includes(base.bodyFont)) {
        base.bodyFont = "notoserifsc";
      }
    }
  }
  return base;
}

// Find a free horizontal strip for an added line. Work in the painter's
// 768 × 1152 coordinates, estimating display wraps without loading fonts.
// Only new, untouched lines participate. Never reflow a saved book on load.
export function placeNewLines(book, face) {
  const { texts, border, motif, image, seal, badge } = book[face];
  const lines = texts.filter((line) => line.autoPlace === true && line.show && /^extra-/.test(line.id));
  if (!lines.length) return;
  const margin = border?.style === "none" ? 0.065 : Math.max(0.085, border?.inset || 0);
  // Same 0.5% steps as the placement sliders. Accumulate clearance once
  // per object so a press with many lines costs only linear work.
  const clearance = new Float64Array(161).fill(Infinity);
  const at = (index) => (index + 20) / 200;
  function occupy(top, bottom) {
    if (!Number.isFinite(top + bottom)) return;
    for (let i = 0; i < clearance.length; i++) {
      const y = at(i);
      clearance[i] = Math.min(clearance[i], Math.max(top - y, y - bottom));
    }
  }
  function reserve(line) {
    const words = layerText(book, line).trim();
    if (!words || !line.show) return;
    const em = (line.size || 22) / 1152;
    let width = 0;
    for (const ch of words) width += (ch.charCodeAt(0) < 256 ? 0.59 : 1) + (line.tracking || 0);
    const measure = line.width || 0.8;
    if (line.vertical) {
      const half = Math.min(measure, em * width) / 2;
      occupy(line.y - half, line.y + half);
    } else {
      const rows = Math.min(line.maxLines || 3, Math.max(1, Math.ceil(width * em * 1.5 / measure)));
      const extra = (rows - 1) * em * (line.lineHeight || 1.05);
      const top = line.y - em / 2 - (line.anchor === "bottom" ? extra : line.anchor === "top" ? 0 : extra / 2);
      occupy(top, top + em + extra);
    }
  }
  occupy(0, margin);
  occupy(1 - margin, 1);
  for (const line of texts) if (!line.autoPlace) reserve(line);
  if (motif?.key && motif.key !== "none" && !image?.hideMotif) {
    const half = (motif.scale || 1) * 0.147;
    occupy(motif.y - half, motif.y + half);
  }
  if (image?.id && image.mode !== "full") {
    const half = artworkFrame(image).height / 2;
    occupy(image.y - half, image.y + half);
  }
  if (seal?.show) occupy(seal.y - 0.08, seal.y + 0.08);
  if (badge?.style === "isbn") occupy(0.735, 0.853);
  else if (badge?.style === "edition" || badge?.style === "exlibris") {
    const blurb = texts.find((line) => line.id === "back-blurb");
    const centre = blurb?.show && layerText(book, blurb).trim() ? 0.53 : 0.59;
    occupy(centre - 0.044, centre + 0.044);
  }
  for (const line of lines) {
    line.y = at(clearance.indexOf(Math.max(...clearance)));
    reserve(line);
  }
}

// The new setting supplies the type and position. Lines added by hand have
// no corresponding slot, so carry their placement and styling as well.
function keepLettering(existing, next) {
  if (!existing?.texts?.length) return next;
  const slots = new Map(next.texts.map((layer) => [layer.id, layer]));
  for (const previous of existing.texts) {
    const layer = slots.get(previous.id);
    if (!layer) {
      if (typeof previous.id === "string" && previous.id.startsWith("extra-")) next.texts.push({ ...previous });
      continue;
    }
    if (previous.source === "custom" || layer.source === "custom") {
      layer.source = previous.source;
      layer.text = previous.text;
    } else if (previous.text) {
      layer.text = previous.text; // a draft set aside when linking the shared title
    }
  }
  return next;
}

/** Apply a whole-book preset, keeping the words and pages the user wrote. */
export function applyPreset(book, presetId) {
  const preset = getPreset(presetId);
  const color = preset.material.color;
  const foil = resolveFoil(preset.foil);
  const badge = book.back?.badge;
  const original = badge && publisherMark(getPreset(book.preset));
  book.preset = preset.id;
  book.material = {
    kind: preset.material.kind,
    color,
    binding: preset.material.binding || "full",
    second: preset.material.second || mixHex(color, "#1d1813", 0.55)
  };
  book.pattern = buildPattern(preset, color);
  book.foil = foil;
  book.palette = preset.palette ? { ...preset.palette } : null;
  const front = book.front;
  book.front = keepLettering(front, buildFront(preset.layout, preset, color));
  book.front.image = front?.image || null;
  if (front?.seal?.letter) book.front.seal.letter = front.seal.letter;
  book.spine = keepLettering(book.spine, buildSpine(preset, color));
  book.back = keepLettering(book.back, buildBack(preset, color));
  if (badge && (badge.code !== original.code || badge.price !== original.price)) {
    book.back.badge = { ...badge };
  }
  placeNewLines(book, "front");
  placeNewLines(book, "back");
  const oldEdge = book.details?.edge;
  book.details = buildDetails(preset, color, foil);
  // Personal artwork survives a change of binding, just like the cover image.
  if (oldEdge?.image) {
    book.details.edge.image = oldEdge.image;
    book.details.edge.crop = oldEdge.crop;
    if (oldEdge.painting === "custom") book.details.edge.painting = "custom";
  }
  const insert = book.structure?.pocket;
  book.structure = buildStructure(preset, color);
  if (insert && (insert.owner || insert.note || insert.edition || (insert.stock && insert.stock !== "ivory"))) {
    // A personal dedication belongs to this copy, including a card set aside.
    Object.assign(book.structure.pocket, insert);
  }
  book.stamp = { relief: "deboss", depth: 0.5, ...(preset.stamp || {}) };
  book.wear = { scuff: 0, fade: 0, ...(preset.wear || {}) };
  book.interior = buildInterior(preset, book.interior?.labels);
  return book;
}

/** Swap only the front-cover arrangement, keeping colours and custom words. */
export function applyLayout(book, layoutId) {
  const preset = { motif: book.front?.motif?.key || "none" };
  const next = buildFront(layoutId, preset, book.material.color);
  next.motif.accent = book.front?.motif?.accent || "same";
  next.motif.angle = book.front?.motif?.angle || 0;
  next.image = book.front?.image || null;
  if (book.front?.onlay) next.onlay = book.front.onlay;
  if (book.front?.seal) next.seal = book.front.seal;
  book.front = keepLettering(book.front, next);
  placeNewLines(book, "front");
  return book;
}

export function createBook({ presetId = "ultramarine", title = "", author = "", subtitle = "" } = {}) {
  const id = uid("book");
  const now = Date.now();
  const book = {
    id,
    version: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    seed: (hashSeed(id) % 89) + 7,
    title: title.trim() || "Untitled",
    subtitle: subtitle.trim(),
    author: author.trim(),
    series: "",
    interior: buildInterior(),
    pages: defaultPages(),
    // Foil and blind stamps: pressed into the board ("deboss"), raised from
    // it ("emboss") or left flat; `depth` runs from 0 to 1.
    stamp: { relief: "deboss", depth: 0.5 },
    // Age: rubbed corners and edges (`scuff`) and sun-fading (`fade`), 0 to 1.
    wear: { scuff: 0, fade: 0 }
  };
  book.structure = defaultStructure();
  applyPreset(book, presetId);
  return book;
}

export function duplicateBook(source) {
  const book = deepClone(source);
  book.id = uid("book");
  book.createdAt = Date.now();
  book.updatedAt = book.createdAt;
  book.title = t("{title} (copy)", { title: source.title });
  book.pages.forEach((page) => { page.id = uid("pg"); });
  return book;
}

/** The text a layer prints, resolved against the book's shared fields. */
export function layerText(book, layer) {
  const raw = layer.source && layer.source !== "custom"
    ? book[layer.source] || ""
    : layer.text || "";
  if (typeof raw !== "string") return "";
  return layer.upper ? raw.toUpperCase() : raw;
}

export function bookPalette(book) {
  return book.palette || derivePalette(book.material.color, book.foil.color);
}

/** One-line description of the binding, e.g. "Bookcloth \u00b7 copper foil". */
export function bindingLabel(book) {
  const material = MATERIALS.find((candidate) => candidate.id === book.material.kind) || MATERIALS[0];
  const foil = FOILS.find((candidate) => candidate.id === book.foil.preset);
  const foilName = foil && foil.id !== "custom" ? t(foil.label) : t("Custom foil");
  const prefix = { quarter: t("Quarter") + " ", half: t("Half") + " " }[book.material.binding] || "";
  return getLang() === "zh"
    ? `${prefix.trim()}${t(material.label)} \u00b7 ${foilName}`
    : `${prefix}${prefix ? material.label.toLowerCase() : material.label} \u00b7 ${foilName.toLowerCase()}`;
}

/** Collect every styled run in a book, for font preloading. */
export function coverFontRuns(book) {
  const runs = [];
  ["front", "spine", "back"].forEach((face) => {
    book[face]?.texts?.forEach((layer) => {
      if (!layer.show) return;
      runs.push({ font: layer.font, weight: layer.weight, italic: layer.italic, text: layerText(book, layer) });
    });
  });
  const marks = [book.front?.motif?.key, book.back?.motif?.key, book.spine?.emblem, book.front?.seal?.motif];
  const initial = [...(book.title || "").trim()][0]?.toUpperCase() || "A";
  if (marks.includes("monogram")) {
    runs.push({ font: "cormorant", weight: 500, text: initial });
  }
  if (marks.includes("seal")) {
    runs.push({ font: "notoserifsc", weight: 700, text: initial });
  }
  return runs;
}

/**
 * Validate and repair a stored or imported book. Returns null when the value
 * is not recognisably a book; otherwise fills anything missing with defaults.
 */
export function normalizeBook(value) {
  if (!value || typeof value !== "object" || typeof value.title !== "string") return null;
  const base = createBook({ presetId: value.preset || "ultramarine", title: value.title });
  const book = { ...base, ...deepClone(value) };
  book.version = SCHEMA_VERSION;
  for (const key of ["author", "subtitle", "series"]) if (typeof book[key] !== "string") book[key] = "";
  for (const key of ["createdAt", "updatedAt", "seed"]) if (!Number.isFinite(book[key])) book[key] = base[key];
  book.id = typeof value.id === "string" && value.id ? value.id : base.id;
  book.material = { ...base.material, ...(value.material || {}) };
  book.foil = { ...base.foil, ...(value.foil || {}) };
  // A foil stored before iridescence existed keeps its plain look.
  if (value.foil && value.foil.iridescence === undefined) book.foil.iridescence = 0;
  if (!["polished", "matte", "brushed"].includes(book.foil.texture)) book.foil.texture = "polished";
  if (!/^#[0-9a-f]{6}$/i.test(book.foil.second || "")) book.foil.second = secondFoilFor(book.foil.preset);
  // Books made before stamping depth existed keep their flat boards.
  book.stamp = { relief: "flat", depth: 0.5, ...(value.stamp || {}) };
  if (!["deboss", "emboss", "flat"].includes(book.stamp.relief)) book.stamp.relief = "flat";
  book.stamp.depth = Math.min(1, Math.max(0, Number(book.stamp.depth) || 0));
  book.wear = { scuff: 0, fade: 0, ...(value.wear || {}) };
  const structure = value.structure || {};
  book.structure = {
    ...defaultStructure(),
    ...structure,
    band: { ...defaultStructure().band, ...(structure.band || {}) },
    penLoop: { ...defaultStructure().penLoop, ...(structure.penLoop || {}) },
    clasp: { ...defaultStructure().clasp, ...(structure.clasp || {}) },
    pocket: { ...defaultStructure().pocket, ...(structure.pocket || {}) },
    slipcase: { ...defaultStructure(book.material?.color).slipcase, ...(structure.slipcase || {}) }
  };
  if (book.structure.corners !== "rounded") book.structure.corners = "square";
  if (!CLASP_METALS.some((metal) => metal.id === book.structure.clasp.metal)) book.structure.clasp.metal = "brass";
  if (!["single", "twin"].includes(book.structure.clasp.style)) book.structure.clasp.style = "single";
  if (book.structure.pocket.card === undefined) book.structure.pocket.card = true;
  const insert = book.structure.pocket;
  if (!["ivory", "indigo", "rouge"].includes(insert.stock)) insert.stock = "ivory";
  for (const key of ["owner", "note", "edition"]) {
    insert[key] = typeof insert[key] === "string" ? insert[key].replace(/[\r\n\t]+/g, " ") : "";
  }
  if (book.structure.slipcase.label === undefined) book.structure.slipcase.label = true;
  if (!TRIMS.some((trim) => trim.id === book.structure.trim)) book.structure.trim = "standard";
  book.structure.bulk = Math.min(1.6, Math.max(0.55, Number(book.structure.bulk) || 1));
  book.pattern = { ...base.pattern, ...(value.pattern || {}) };
  if (!value.pattern) book.pattern.key = "none";
  book.pattern.drift = Math.max(-1, Math.min(1, Number(book.pattern.drift) || 0));
  // Books made before these options existed keep the look they had.
  book.interior = { ...base.interior, labels: "en", ...(value.interior || {}) };
  if (book.interior.ink === "navy") book.interior.ink = "blue";
  book.interior.scale = Math.min(1.35, Math.max(0.8, Number(book.interior.scale) || 1));
  book.interior.leading = Math.min(1.9, Math.max(1.25, Number(book.interior.leading) || 1.5));
  const stored = value.details || {};
  book.details = {
    edge: { ...base.details.edge, ...(stored.edge || {}), ...edgePainting(stored.edge) },
    endpaper: { ...base.details.endpaper, ...(stored.endpaper || {}) },
    ribbon: { ...base.details.ribbon, ...(stored.ribbon || {}) },
    headband: { ...base.details.headband, ...(stored.headband || {}) },
    corners: { style: "none", ...(stored.corners || {}) },
    stitch: { ...base.details.stitch, show: false, ...(stored.stitch || {}) }
  };
  ["front", "back"].forEach((face) => {
    const stored = value[face] || {};
    book[face] = {
      ...base[face],
      ...stored,
      border: { ...base[face].border, ...(stored.border || {}) },
      ...(face === "front" ? {
        onlay: { ...base.front.onlay, show: false, ...(stored.onlay || {}) },
        seal: { ...base.front.seal, show: false, ...(stored.seal || {}) },
        // Pictures stored before framing existed show as they did: centred.
        image: coverArtwork(stored.image)
      } : {
        badge: { ...base.back.badge, style: "none", ...(stored.badge || {}) }
      }),
      motif: {
        ...base[face].motif, ...(stored.motif || {}),
        accent: ["main", "second"].includes(stored.motif?.accent) ? stored.motif.accent : "same",
        angle: Math.min(180, Math.max(-180, Number(stored.motif?.angle) || 0))
      },
      texts: Array.isArray(stored.texts) && stored.texts.length
        ? stored.texts.map((layer) => restoreText({ vertical: false, ...layer }, base[face].texts))
        : base[face].texts
    };
  });
  book.spine = {
    ...base.spine,
    ...(value.spine || {}),
    label: { ...base.spine.label, show: false, ...(value.spine?.label || {}) },
    texts: Array.isArray(value.spine?.texts) && value.spine.texts.length
      ? value.spine.texts.map((layer) => restoreText(layer || {}, base.spine.texts))
      : base.spine.texts
  };
  const pageIds = new Set();
  book.pages = Array.isArray(value.pages)
    ? value.pages
      .filter((page) => page && typeof page === "object")
      .map((page) => {
        const item = createPage(page.type, page);
        if (typeof item.id !== "string" || !item.id || pageIds.has(item.id)) item.id = uid("pg");
        pageIds.add(item.id);
        for (const key of ["title", "heading", "text", "owner", "note", "edition", "imprint", "caption",
          "attribution", "salutation", "signoff", "date"]) {
          if (key in item && typeof item[key] !== "string") item[key] = "";
        }
        if (item.image && typeof item.image !== "string") item.image = null;
        return item;
      })
    : base.pages;
  return book;
}
