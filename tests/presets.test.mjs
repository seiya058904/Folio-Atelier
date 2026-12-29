import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { test } from "node:test";
import {
  BACK_MOTIFS, ENDPAPER_PATTERNS, FOILS, LAYOUTS, MATERIALS, MOTIFS, PATTERNS, PRESETS, PRESET_THEMES, SPECIMENS
} from "../src/data/presets.js";

import { hasAccent } from "../src/textures/engravings.js";
import { PACKETS, exposedFraction, fanProfile, packetTip, pictureWindow } from "../src/book/fan.js";
import { bendSheet, COLUMNS, ROWS } from "../src/book/paper.js";
import { bookImageIds } from "../src/state/images.js";
import { coverArtwork, artworkFrame, firstDie } from "../src/state/artwork.js";
import { cutDie } from "../src/textures/die.js";
import { anchorAt, clipAnchor, locateAnchor, paragraphs, readTrail, saveTrail } from "../src/state/reading.js";
import { hasMotif } from "../src/textures/motifs.js";
import { fitDisplayText, lineString, pageChunks, pairColumns, tokenize } from "../src/textures/text.js";
import { libraryLock } from "../src/state/ownership.js";
import { debounce, derivePalette, interfacePalette, luminance, mixHex } from "../src/util.js";

test("continuous edits checkpoint the latest draft and leave no late writes after flush or cancel", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const saved = [];
  const save = debounce((text) => saved.push(text), 450, 2500);
  for (let i = 0; i < 25; i++) {
    save(i);
    t.mock.timers.tick(100);
  }
  assert.deepEqual(saved, [24]);
  save(25);
  t.mock.timers.tick(450);
  save(26);
  save.flush();
  save(27);
  save.cancel();
  t.mock.timers.tick(3000);
  assert.deepEqual(saved, [24, 25, 26]);
});

test("the import map loads the pinned r165 runtime, add-ons and licence from the site", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const { imports } = JSON.parse(html.match(/<script type="importmap">([\s\S]+?)<\/script>/)[1]);
  const base = "./assets/vendor/three-0.165.0/";
  assert.equal(imports.three, base + "build/three.module.min.js");
  assert.equal(imports["three/addons/"], base + "examples/jsm/");
  const dir = new URL("../" + base, import.meta.url);
  const digest = createHash("sha256");
  const paths = readdirSync(dir, { recursive: true }).map((name) => name.replaceAll("\\", "/")).sort();
  for (const path of paths) {
    const file = new URL(path, dir);
    if (statSync(file).isFile()) digest.update(path).update(readFileSync(file));
  }
  // Only these unmodified files from the published three-0.165.0.tgz.
  assert.equal(digest.digest("hex"), "67fdfac4cd91262cbe538b4bc291b03cf206f8017bf4533f848275d8a14d446e");
});

test("paired vertical titles break between words, never inside a name or before closing punctuation", () => {
  const count = (s) => [...s].length;
  assert.deepEqual(pairColumns("深秋拾叶", count, 6), ["深秋拾叶"]);
  assert.deepEqual(pairColumns("看《潮汐》 Atlas", count, 6), ["看《潮汐》", "Atlas"]);
  assert.deepEqual(pairColumns("Ginkgo", count, 3), ["Ginkgo"]);
  const lines = pairColumns("远山如画《四季》", count, 6);
  assert.equal(lines.length, 2);
  assert.equal(lines.join(""), "远山如画《四季》");
});

test("both sides of a folded sheet meet at the gutter and retain row and column lengths", () => {
  const attr = () => ({ array: new Float32Array((ROWS + 1) * (COLUMNS + 1) * 3) });
  const side = () => ({ position: attr(), normal: attr() });
  const front = side(), back = side();
  const a = front.position.array, b = back.position.array;
  const nx = front.normal.array, stride = 3 * (COLUMNS + 1);
  const width = .95156, height = 1.508;
  const length = (i, j) => Math.hypot(
    width * (a[i] - a[j]), height * (a[i + 1] - a[j + 1]), a[i + 2] - a[j + 2]);
  for (const curl of [0, -.2, .2, -.09, .09]) for (const twist of [0, -.13, .13]) {
    for (const arch of [0, .032, -.032]) {
      bendSheet(front, back, width, height, curl, twist, arch);
      for (let row = 0; row <= ROWS; row++) {
        for (let col = 0; col <= COLUMNS; col++) {
          const i = row * stride + 3 * col;
          const rev = row * stride + 3 * (COLUMNS - col);
          if (col === 0) assert.ok(a[i] === -.5 && a[i + 2] === 0);
          assert.ok(a[i] === -b[rev] && a[i + 1] === b[rev + 1] && a[i + 2] === -b[rev + 2]);
          assert.ok(Math.abs(Math.hypot(nx[i], nx[i + 1], nx[i + 2]) - 1) < .00001);
          if (col) assert.ok(Math.abs(length(i, i - 3) * COLUMNS / width - 1) < .0001);
          if (row) assert.ok(Math.abs(length(i, i - stride) * ROWS / height - 1) < .0001);
        }
      }
    }
  }
});

test("keep paragraphs and ornaments together and leave a letter room to sign", () => {
  const rows = (n) => Array.from({ length: n }, (_, i) => ({ last: i + 1 === n }));
  const sizes = (...args) => pageChunks(...args).map(page => page.length);
  assert.deepEqual(sizes([...rows(5), ...rows(4)], 6, 10), [5, 4]);
  assert.deepEqual(sizes([...rows(4), ...rows(3), ...rows(2)], 6, 10), [4, 5]);
  assert.deepEqual(sizes([...rows(4), { last: true, ornament: true }, ...rows(4)], 5, 10), [4, 5]);
  assert.deepEqual(sizes(rows(11), 10, 10), [9, 2]);
  assert.deepEqual(sizes(rows(22), 22, 25, 2), [19, 3]);
  for (let n = 1; n < 200; n++) {
    const lines = [...rows(n), ...rows(n + 1)];
    const chunks = pageChunks(lines, 13, 19, 3);
    assert.deepEqual(chunks.flat(), lines);
    assert.ok(chunks.every((page, i) => page.length && page.length <= (i ? 19 : 13)));
    assert.ok(chunks.at(-1).length + 3 <= (chunks.length === 1 ? 13 : 19));
  }
});

test("short titles balance their lines without changing explicit line breaks", () => {
  const ctx = { measureText: (s) => ({ width: Array.from(s).length }) };
  const lines = (text, maxWidth) => fitDisplayText(ctx, text, {
    size: 1, maxWidth, maxLines: 3, setFont() {}
  }).lines.map(lineString);
  assert.deepEqual(lines("The Sound of Rain", 13), ["The Sound", "of Rain"]);
  assert.deepEqual(lines("The Sound of\nRain", 13), ["The Sound of", "Rain"]);
  if (Intl.Segmenter) assert.deepEqual(lines("一封蓝色的信", 5), ["一封", "蓝色的信"]);
  assert.deepEqual(lines("云开，雨过。", 4), ["云开，", "雨过。"]);
});

test("mixed display type keeps paired punctuation and fits long names without dropping text", () => {
  assert.deepEqual(tokenize("看《潮汐》").map((t) => t.text), ["看", "《潮", "汐》"]);
  const title = "SoundingsAcrossTheArchipelago2026 潮生图志";
  let px;
  const ctx = { measureText: (text) => ({ width: px * text.length }) };
  const fit = fitDisplayText(ctx, title, { size: 80, maxWidth: 480, maxLines: 2, setFont: (s) => { px = s; } });
  assert.ok(fit.lines.length <= 2 && fit.lines.every((line) => line.width <= 480.5));
  assert.equal(fit.lines.map(lineString).join("").replaceAll(" ", ""), title.replaceAll(" ", ""));
});

// Locale detection reads the page URL. The book schema otherwise runs in Node.
globalThis.location = new URL("http://localhost/?lang=en");
const { BOOK_BLOCK, applyLayout, applyPreset, bookPalette, createBook, createPage, insertManuscript, normalizeBook } = await import("../src/state/schema.js");
const { createEdition } = await import("../src/data/editions.js");

test("studio ink, hints and focus marks stay legible for every binding and extreme custom colours", () => {
  const colours = ["#ffffff", "#000000", "#808080", "#ffff00", "#0000ff", "#00ff00", "#ff0000"];
  const walls = PRESETS.map(({ id }) => bookPalette(createBook({ presetId: id })).wall);
  walls.push(...colours, ...colours.map((cloth) => derivePalette(cloth).wall));
  function check(foreground, background, minimum) {
    const a = luminance(foreground) + .05, b = luminance(background) + .05;
    assert.ok(Math.max(a / b, b / a) >= minimum, `${foreground} on ${background}`);
  }
  for (const night of [false, true]) for (const wall of walls) {
    const ui = interfacePalette(wall, night);
    if (night) assert.ok(ui.dark);
    const studio = mixHex(ui.paper, ui.pale, .78);
    for (const bg of [ui.paper, ui.pale, studio]) {
      for (const text of [ui.ink, ui.soft, ui.accent]) check(text, bg, 4.5);
    }
    for (const foil of colours) check(mixHex(ui.ink, foil, .36), studio, 3);
  }
});

test("each sample is a complete independent edition with a matching plate, concealed picture and card", () => {
  const ids = new Set();
  for (const lang of ["zh", "en"]) for (const preset of SPECIMENS) {
    const book = createEdition(preset, lang);
    const copy = normalizeBook(JSON.parse(JSON.stringify(book)));
    assert.deepEqual(copy.pages, book.pages);
    assert.equal(copy.title, preset.specimen[lang]);
    assert.equal(copy.interior.labels, lang);
    assert.equal(copy.details.edge.painting, preset.details.edge.painting);
    assert.ok(copy.structure.pocket.show && copy.structure.pocket.card && copy.structure.pocket.note);
    assert.deepEqual(copy.pages.map((page) => page.type),
      ["title", "plate", "chapter", "poem", "letter", "quote", "chapter", "colophon"]);
    assert.ok(hasMotif(copy.pages[1].motif));
    assert.ok(copy.pages.slice(2).every((page) => page.text.length > 0));
    for (const entry of [copy, ...copy.pages]) {
      assert.ok(entry.id && !ids.has(entry.id));
      ids.add(entry.id);
    }
  }
});
const { manuscriptEncodings, parseManuscript } = await import("../src/state/manuscript.js");
const { packShelf, shelfPose, sourceIndex } = await import("../src/scene/shelving.js");
const { alignAxis, movableLayers, resizeLayer } = await import("../src/state/placement.js");
const { packFolio, unpackFolio } = await import("../src/state/folio.js");
const { createStore } = await import("../src/state/store.js");
const { catalog } = await import("../src/state/catalog.js");

test("manuscript proofs retain a preface, comparisons, links and user attributions", () => {
  const parsed = parseManuscript("Preface\n\n# Winter\n\n## Snow\n\n3 < 4 and 7 > 5.\n\n<https://example.org/test>", { name: "novel.md" });
  assert.equal(parsed.title, "Winter");
  assert.deepEqual(parsed.sections, [
    { kind: "body", title: "", text: "Preface" },
    { kind: "chapter", title: "Snow", text: "3 < 4 and 7 > 5.\n\nhttps://example.org/test" }
  ]);
  const volume = createBook();
  const quote = volume.pages.find((page) => page.type === "quote");
  quote.attribution = "The author's own words";
  const chapter = insertManuscript(volume, parsed.sections);
  assert.equal(volume.pages.find((page) => page.id === chapter).title, "Snow");
  assert.ok(volume.pages.includes(quote));
  assert.equal(volume.pages.at(-1).type, "colophon");
  const fresh = createBook();
  insertManuscript(fresh, parsed.sections, { fresh: true });
  assert.deepEqual(fresh.pages.map((page) => page.type), ["title", "contents", "body", "chapter", "colophon"]);
});

test("manuscript encoding recognises BOMs and offers a proof for legacy Chinese text", () => {
  assert.deepEqual(manuscriptEncodings(new TextEncoder().encode("见字如晤。")), ["utf-8"]);
  assert.deepEqual(manuscriptEncodings(Uint8Array.of(254, 255, 0, 32)), ["utf-16be"]);
  assert.deepEqual(manuscriptEncodings(Uint8Array.of(255, 254, 32, 0)), ["utf-16le"]);
  const text = Uint8Array.of(0xd6, 0xd0, 0xce, 0xc4);
  const encodings = manuscriptEncodings(text);
  assert.equal(new TextDecoder(encodings[0]).decode(text), "中文");
  assert.ok(encodings.includes("big5"));
});

test("catalogue covers every volume and opens a passage after ornament-only lines", () => {
  const books = Array.from({ length: 96 }, (_, i) => createBook({ title: "Reeds " + i }));
  const book = books.at(-1);
  const page = createPage("chapter", { title: "A river", text: "“Wind”   in\n***\n—––\n the grass.\n白鹭" });
  book.pages = [page];
  assert.equal(catalog(books, "REEDS").length, 96);
  const [match] = catalog(books, "  白鹭 ");
  assert.equal(match.index, 95);
  assert.deepEqual(match.hit.place, { source: page.id, offset: "“Wind”inthegrass.".length, part: 0 });
  const line = (text) => ({ source: page.id, lines: [{ tokens: tokenize(text) }] });
  assert.equal(locateAnchor([line("“Wind” in"), line("the grass."), line("白鹭")], match.hit.place), 2);
  assert.equal(catalog([book], "wInD")[0].hit.passage, "Wind");
  page.type = "poem";
  assert.equal(catalog(books, "白鹭")[0].hit.place.offset, match.hit.place.offset + 6);
});

test("a clipping follows a unique edited passage without leaking text or moving between chapters", () => {
  const page = (s, cap = "") => ({ source: "leaf", lines: [{ tokens: tokenize(s) }], cap });
  const clip = Object.freeze({ source: "leaf", part: 0, offset: 1, text: "银色的 Moon", note: "Private" });
  const changed = [{ ...page("银色的 Moon"), source: "other" }, page("多了一行。", "又"), page("望见银色"), page("的 Moon")];
  const target = clipAnchor(changed, clip);
  assert.deepEqual(target, { source: "leaf", part: 0, offset: 8 });
  assert.equal(locateAnchor(changed, target), 2);
  const ambiguous = [...changed, page("又是银色的 Moon")];
  assert.equal(clipAnchor(ambiguous, clip).offset, 1);
  assert.equal(clipAnchor([page("改写了。")], clip).offset, 1);
  const removed = changed.slice(0, 1);
  assert.equal(locateAnchor(removed, clipAnchor(removed, clip)), -1);
});

test("stars do not reorder recent reading and a note links to the original clipping", () => {
  const first = createBook({ title: "North" }), last = createBook({ title: "South" }), books = [first, last];
  const place = anchorAt([{ source: last.pages[0].id }], 0);
  const clip = { ...place, text: "one", note: "Twilight" };
  saveTrail(first.id, { favorite: true }, 0);
  saveTrail(last.id, { clips: [clip], place }, 42);
  assert.deepEqual(catalog(books, "", "favorites").map((m) => m.book), [first]);
  assert.deepEqual(catalog(books, "", "recent").map((m) => m.book), [last]);
  assert.equal(catalog(books, "TWi", "noted")[0].hit.clip, clip);
  assert.equal(catalog(books, "TWi", "favorites").length, 0);
});

test("cancelled strokes restore the old redo chain, including after a pause", async () => {
  const store = createStore();
  await store.init();
  const volume = createBook({ title: "First" });
  store.add(volume);
  const id = volume.id;
  store.update(id, (book) => { book.title = "Second"; });
  store.step(id, -1);
  const { token, cancel } = store.gesture(id);
  store.update(id, (book) => { book.title = "Discard"; }, { key: token });
  store.update(id, (book) => { book.title = "Still moving"; }, { key: token, record: false });
  cancel();
  assert.equal(volume.title, "First");
  assert.equal(store.canUndo(id), false);
  assert.ok(store.canRedo(id));
  store.step(id, 1);
  assert.equal(volume.title, "Second");
  cancel();
  assert.equal(volume.title, "Second");
  await store.remove(id);
});

test("the benchmark cannot read or change a library at the same origin", async () => {
  const original = globalThis.location;
  const db = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  let opened = false;
  try {
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      get() { opened = true; throw new Error("Unexpected IndexedDB access"); }
    });
    globalThis.location = new URL("http://localhost/?bench=gpu&lang=zh");
    const testShelf = await import("../src/state/storage.js?benchmark-test");
    assert.equal(testShelf.benchmarkShelf, true);
    assert.equal(await testShelf.isPersistent(), false);
    await testShelf.saveBook({ id: "dummy" });
    assert.deepEqual(await testShelf.loadBooks(), [{ id: "dummy" }]);
    assert.equal(opened, false);
    assert.equal((await import("../src/state/storage.js")).benchmarkShelf, false);
  } finally {
    globalThis.location = original;
    if (db) Object.defineProperty(globalThis, "indexedDB", db);
    else delete globalThis.indexedDB;
  }
});

test("a failed batch append leaves both stores and the in-memory shelf untouched", async () => {
  const { listImageIds, loadBooks } = await import("../src/state/storage.js");
  const store = createStore();
  await store.init();
  const book = createBook();
  const before = await loadBooks();
  const pictures = new Map([["shared", new Blob(["photo"])]]);
  await assert.rejects(store.append([book, { ...book }], pictures));
  assert.deepEqual(store.books, before);
  assert.deepEqual(await loadBooks(), before);
  assert.ok(!(await listImageIds()).includes("shared"));
  await store.append([book], new Map());
  assert.equal(store.get(book.id), book);
  assert.equal((await loadBooks()).length, before.length + 1);
  await store.remove(book.id);
});

test("a public copy never includes private reading records, even when sharing just one book", async () => {
  const book = createBook();
  const place = anchorAt([{ source: book.pages[0].id }], 0);
  saveTrail(book.id, { favorite: true, place, marks: [place], clips: [{ ...place, note: "Private", text: "A" }] }, 700);
  const single = await packFolio([book], { personal: true });
  const shared = await packFolio([book], { room: {} });
  assert.equal(single.payload.version, 1);
  assert.equal(shared.payload.version, 3);
  for (const { payload } of [single, shared]) {
    assert.ok(!JSON.stringify(payload).includes("Private"));
    assert.equal((await unpackFolio(payload)).personal.size, 0);
  }
  const original = JSON.stringify(book);
  const { payload } = await packFolio([book], { room: {}, personal: true, selection: 0 });
  const plan = await unpackFolio(payload);
  assert.equal(JSON.stringify(book), original);
  assert.notEqual(plan.books[0].id, book.id);
  assert.deepEqual(plan.personal.get(plan.books[0].id), readTrail(book.id));
  assert.equal(plan.books[0].pages[0].id, place.source);
  assert.equal(plan.books[0].reading, undefined);
});

test("partial recovery never edits the source or resolves a missing picture against local ids", async () => {
  const book = createBook();
  book.front.image = firstDie("missing");
  Object.assign(book.details.edge, { image: "missing", painting: "custom" });
  book.pages.push(createPage("plate", { image: "missing" }));
  const { payload, missing } = await packFolio([book]);
  assert.equal(missing, 1);
  assert.deepEqual(bookImageIds(book), ["missing"]);
  assert.deepEqual(bookImageIds(payload.book), []);
  const plan = await unpackFolio({ format: "folio-atelier-library", version: 3,
    books: [{ book, images: { missing: "https://example.invalid/image" } }, null, { book: { ...book, version: 99 } }] });
  assert.equal(plan.skipped, 2);
  assert.equal(plan.missing, 1);
  assert.equal(plan.books[0].details.edge.painting, "none");
  assert.deepEqual(bookImageIds(plan.books[0]), []);
  await assert.rejects(unpackFolio({ ...payload, version: 99 }));
  await assert.rejects(unpackFolio({ title: "Next year", version: 99 }));
});

test("legacy page ids remain addressable and malformed print fields have safe defaults", async () => {
  const { books: [book] } = await unpackFolio({ title: "Loose Leaves", pages: [
    { id: "one", type: "chapter", text: "Old manuscript" },
    { id: "one", type: "constructor", text: "Annotation" },
    { id: null, type: "letter", salutation: [] }, { type: "body", text: {} }
  ], interior: { scale: -4, leading: 0 }, author: {} });
  assert.equal(book.pages[0].id, "one");
  assert.equal(book.pages[1].type, "blank");
  assert.equal(book.pages[1].text, "Annotation");
  assert.equal(book.pages[2].salutation, "");
  assert.equal(book.pages[3].text, "");
  assert.equal(new Set(book.pages.map((page) => page.id)).size, 4);
  assert.ok(book.interior.scale > 0 && book.interior.leading > 1);
});

test("a reader can set a passage again without hyphenating Latin words or spacing out Han characters", () => {
  const line = (str, last) => ({ tokens: tokenize(str), last });
  const chapter = { cap: "“A", lines: [
    line("utumn by", false), line(" the river", true), { tokens: [], ornament: true, last: true },
    line("晚来", false), line("听雨。", true)
  ] };
  assert.deepEqual(paragraphs(chapter), ["“Autumn by the river", null, "晚来听雨。"]);
  assert.deepEqual(paragraphs({ lines: [line("风", true), line("", true), line("雨", true)] }), ["风", "", "雨"]);
});

test("resume and bookmarks stay on the same words after a drop cap, reflow and chapter move", () => {
  const page = (text, cap = "") => ({ source: "rain", cap, lines: [{ tokens: tokenize(text), last: true }] });
  const flat = [page("在树梢", "风"), page("停留。"), page("What next?")];
  const place = anchorAt(flat, 1, 1);
  assert.equal(place.offset, 5);
  assert.equal(locateAnchor(flat, place), 1);
  const moved = [{ source: "title" }, page("风在"), page("树梢停"), page("留。 What"), page("next?")];
  assert.equal(locateAnchor(moved, place), 3);
  assert.equal(locateAnchor([{ source: "title" }], place), -1);
  const paper = Array.from({ length: 5 }, () => ({ source: "ruled" }));
  assert.equal(locateAnchor(paper, anchorAt(paper, 3)), 3);
  assert.equal(locateAnchor(paper.slice(0, 2), anchorAt(paper, 3)), 1);
  assert.equal(anchorAt(paper, 5), null);
});

test("a blocked reading store preserves temporary marks without changing other books", () => {
  const place = anchorAt([{ source: "chapter" }], 0);
  const saved = saveTrail("one", { place, marks: [place] });
  assert.equal(saved, false);
  assert.deepEqual(readTrail("one").marks, [place]);
  assert.equal(readTrail("two").place, null);
});

test("the fanned gatherings keep their length, order and the outer board's opening angle", () => {
  for (const trim of [0.8, 1, 1.24]) for (const bulk of [0.55, 1, 1.6]) {
    const p = fanProfile(BOOK_BLOCK, trim, bulk);
    assert.ok(p.coverAngle > 0 && p.coverAngle < p.angle);
    for (const amount of [0, 0.1, 0.42, 0.8, 1]) {
      let last = -Infinity;
      for (let i = 0; i <= PACKETS; i++) {
        const t = i / PACKETS;
        const { x, z } = packetTip(p, t, amount);
        const dz = (z - (t - 0.5) * p.depth) / trim;
        assert.ok(Math.abs(Math.hypot(x - p.start, dz) - p.length) < 1e-9);
        assert.ok(z > last);
        if (t === 1) {
          assert.ok(Math.abs(Math.atan2(dz, x - p.start) - p.angle * amount) < 1e-9);
          const gap = (x + BOOK_BLOCK.width / 2) * Math.tan(p.coverAngle * amount) * trim
            + BOOK_BLOCK.depth * bulk / 2 - z;
          assert.ok(gap > 0.001 && gap < 0.004, String(gap));
        }
        if (amount === 0) assert.equal(exposedFraction(t, amount), 0);
        if (amount === 1) assert.equal(exposedFraction(t, amount), 1);
        last = z;
      }
    }
  }
});

test("tucked dedications stay with this copy even if hidden, rebound and reloaded", () => {
  const volume = createBook({ presetId: "crane", title: "Rain" });
  volume.structure.pocket = { show: true, card: true };
  const legacy = normalizeBook(volume);
  assert.deepEqual(legacy.structure.pocket, {
    show: true, card: true, stock: "ivory", owner: "", note: "", edition: ""
  });
  const card = { show: false, card: false, stock: "indigo", owner: "春", note: "半窗晴雨", edition: "№ 01" };
  volume.structure.pocket = { ...card };
  applyPreset(volume, "ginkgo");
  assert.deepEqual(normalizeBook(volume).structure.pocket, card);
  Object.assign(volume.structure.pocket, { stock: "invalid", owner: [5], note: "a\nb", edition: 30 });
  const repaired = normalizeBook(volume).structure.pocket;
  assert.equal(repaired.stock, "ivory");
  assert.equal(repaired.owner, "");
  assert.equal(repaired.note, "a b");
  assert.equal(repaired.edition, "");
});

test("fore-edge pictures survive rebinding, are included once in backups and never appear on legacy editions", () => {
  const book = createBook({ presetId: "crane", title: "Fells" });
  assert.equal(book.details.edge.painting, "river");
  delete book.details.edge.painting;
  assert.equal(normalizeBook(book).details.edge.painting, "none");
  Object.assign(book.details.edge, { painting: "custom", image: "hidden-paint", crop: 0.2 });
  applyPreset(book, "oxblood");
  const copy = normalizeBook(book);
  assert.equal(copy.details.edge.painting, "custom");
  assert.equal(copy.details.edge.crop, 0.2);
  assert.deepEqual(bookImageIds(copy), ["hidden-paint"]);
  copy.front.image = { id: "hidden-paint" };
  assert.deepEqual(bookImageIds(copy), ["hidden-paint"]);
  copy.details.edge.image = null;
  assert.equal(normalizeBook(copy).details.edge.painting, "none");
  assert.deepEqual(pictureWindow(900, 300, 4, 0.8), { x: 0, y: 60, width: 900, height: 225 });
});

test("photographic dies honour transparency, inversion and increasing coverage", () => {
  for (const die of ["line", "solid"]) {
    const render = (density, invert = false) => {
      const pixels = new Uint8ClampedArray(128 * 96 * 4);
      for (let i = 0; i < pixels.length; i += 4) {
        const x = (i / 4) % 128;
        pixels[i] = pixels[i + 1] = pixels[i + 2] = Math.round(x * 255 / 127);
        pixels[i + 3] = x === 96 ? 0 : x === 127 ? 163 : 255;
      }
      cutDie(pixels, 128, 96, { die, density, invert });
      return pixels.filter((_, i) => i % 4 === 3);
    };
    const dark = render(0.25), light = render(0.75), mid = render(0.5), inverse = render(0.5, true);
    assert.ok(mid.every((v, i) => v >= dark[i] && v <= light[i]));
    assert.ok(mid.some((v, i) => v > dark[i]));
    for (let i = 0; i < mid.length; i += 128) {
      assert.equal(mid[i], 0);
      assert.equal(mid[i + 96], 0);
      assert.equal(mid[i + 127], 163);
      assert.equal(inverse[i], 255);
      assert.equal(inverse[i + 127], 0);
    }
  }
});

test("old inset photos keep their geometry and hand-placed dies survive rebinding", () => {
  const book = createBook({ presetId: "crane", title: "Terraces" });
  book.front.image = { id: "img1", mode: "plate", opacity: 0.72, treatment: "engraving" };
  const restored = normalizeBook(book);
  const image = restored.front.image;
  assert.equal(image.die, "none");
  assert.equal(image.hideMotif, false);
  assert.equal(image.opacity, 0.72);
  assert.deepEqual(artworkFrame(image), { x: 0.5, y: 0.365, width: 0.74, height: 0.5, shape: "plate" });
  assert.equal(coverArtwork({ id: "img1", width: -1, density: Infinity }).width, 0.15);
  const custom = firstDie(image.id, book.front.motif);
  custom.leaf = "second";
  book.front.image = custom;
  const layers = movableLayers(book, "front");
  assert.equal(layers.find((l) => l.id === "artwork").item, custom);
  assert.ok(!layers.some((l) => l.id === "motif"));
  applyPreset(book, "ginkgo");
  assert.deepEqual(normalizeBook(book).front.image, custom);
  book.front.image = null;
  assert.ok(movableLayers(book, "front").some((l) => l.id === "motif"));
});

test("hand placement respects each layer's bounds, centre line and fine adjustments", () => {
  assert.deepEqual(alignAxis(0.501, 0.04, 0.005, [0.5, 0.51], 0.015), { value: 0.5, snapped: true });
  assert.deepEqual(alignAxis(0.506, 0.04, 0.005, [0.5], 0), { value: 0.505, snapped: false });
  assert.equal(alignAxis(-2, 0.12, 0.01).value, 0.12);
  assert.equal(alignAxis(1.2, 0.15, 0.01).value, 0.85);
  const book = createBook({ presetId: "crane", title: "A quiet night" });
  const layers = movableLayers(book, "front");
  assert.ok(layers.some((entry) => entry.label === "Title"));
  assert.ok(!layers.some((entry) => entry.label === "Subtitle"));
  const ornament = layers.find((entry) => entry.id === "motif");
  assert.deepEqual(resizeLayer(ornament, 500), { scale: 2.2 });
  assert.deepEqual(resizeLayer(ornament, -500), { scale: 0.25 });
  assert.equal(movableLayers(book, "back").some((entry) => entry.item === ornament.item), false);
});

test("a lifted volume can cross the loaded window in either direction without losing its neighbours", () => {
  const ids = Array.from({ length: 96 }, (_, i) => i);
  for (const [index, target] of [[0, 95], [63, 8], [10, 10], [13, 14]]) {
    const rail = [...ids];
    rail.splice(target, 0, ...rail.splice(index, 1));
    assert.deepEqual(ids.map((i) => sourceIndex(i, { index, target })), rail);
  }
});

test("mixed trims on the shelf reserve room for the boards throughout the swing", () => {
  const books = Array.from({ length: 120 }, (_, i) => ({
    structure: {
      trim: i % 3 ? "folio" : "pocket", bulk: i % 4 ? 1.6 : 0.55,
      penLoop: { show: i % 3 === 1 }, slipcase: { show: i % 5 === 0 }
    }
  }));
  for (const progress of [0.1, 0.4, 0.75, 0.95, 1]) {
    for (const position of [-0.3, 0, 0.5, 7.9, 51, 51.2, 51.6, 118.8, 119, 119.3]) {
      const poses = packShelf(books, position, progress, 7);
      assert.ok(poses.size <= 16);
      let edge = -Infinity;
      for (const [i, pose] of poses) {
        assert.ok(pose.left >= 0 && pose.left <= progress && pose.right >= 0 && pose.right <= progress);
        const neighbor = poses.get(i - 1);
        if (neighbor) {
          assert.ok(Math.abs(pose.left - neighbor.right) < 1e-6);
          assert.ok(Math.abs(pose.leftHeight * neighbor.rightHeight - 1) < 1e-6);
        } else assert.equal(pose.left, 0);
        const { trim, bulk } = books[i].structure;
        const projected = (Math.abs(Math.cos(pose.rotationY)) * 0.53 * (trim === "folio" ? 1.24 : 0.8)
          + Math.abs(Math.sin(pose.rotationY)) * (0.135 * bulk + 0.032)) * pose.scale;
        assert.ok(pose.x - projected > edge);
        edge = pose.x + projected;
        if (i === position) assert.equal(pose.x, 0);
      }
    }
  }
  assert.equal(packShelf([books[0]], 0, 1, 7).get(0).x, 0);
  assert.equal(packShelf([], 0, 1, 7), null);
  const rearranged = packShelf(books, 1, 1, 7, { active: true, index: 0, target: 2 });
  assert.equal(rearranged.get(2).thickness, shelfPose(1, 1, books[0]).thickness);
  assert.equal(rearranged.get(0).thickness, shelfPose(-1, 1, books[1]).thickness);
});

test("preset IDs are unique and each preset belongs to a selectable theme", () => {
  const themes = new Set(PRESET_THEMES.map(({ id }) => id).filter((id) => id !== "all"));
  const ids = PRESETS.map(({ id }) => id);
  assert.ok(ids.length > 0);
  assert.equal(new Set(ids).size, ids.length);
  for (const preset of PRESETS) {
    assert.ok(themes.has(preset.theme), `${preset.id}: unknown theme ${preset.theme}`);
    assert.ok(Object.hasOwn(LAYOUTS, preset.layout), `${preset.id}: unknown layout ${preset.layout}`);
  }
});

test("saved tidal cuts stay editable and old patterns start centred", () => {
  const book = createBook({ presetId: "soundings" });
  book.pattern.drift = -0.43;
  assert.equal(normalizeBook(book).pattern.drift, -0.43);
  delete book.pattern.drift;
  assert.equal(normalizeBook(book).pattern.drift, 0);
});

test("two-block ornaments survive saving without replacing an older collector's die", () => {
  const book = createBook({ presetId: "herbarium" });
  assert.equal(book.front.motif.key, "comet");
  book.front.motif.angle = 37;
  book.front.motif.accent = "second";
  const reopened = normalizeBook(book);
  assert.deepEqual(reopened.front.motif, book.front.motif);
  book.front.motif.key = "moth";
  delete book.front.motif.angle;
  delete book.front.motif.accent;
  const old = normalizeBook(book);
  assert.deepEqual(old.front.motif, { ...book.front.motif, angle: 0, accent: "same" });
  assert.deepEqual(normalizeBook(old).front.motif, old.front.motif);
});

test("every listed ornament can be drawn and legacy inlays keep their original die", () => {
  for (const { id } of BACK_MOTIFS) if (id !== "none") assert.ok(hasMotif(id), id);
  const old = createBook({ presetId: "oxblood" });
  assert.equal(old.front.motif.key, "hart");
  old.front.motif = { key: "archway", y: 0.505, scale: 0.9 };
  const { key, scale, angle, accent } = normalizeBook(old).front.motif;
  assert.deepEqual([key, scale, angle, accent], ["archway", 0.9, 0, "same"]);
});

test("new lettering finds space around the title and respects lines already positioned", () => {
  const book = createBook({ presetId: "crane", title: "IN MAY", author: "Cornelia" });
  const author = book.front.texts.find((line) => line.id === "author");
  const add = (id, autoPlace, y = 0.5) => ({
    ...author, source: "custom", text: "Private Press", upper: true, show: true, id: "extra-" + id, y, autoPlace
  });
  book.front.texts.push(add("printer", true), add("date", true), add("manual", false, 0.124));
  applyLayout(book, "monument");
  const [first, second, manual] = book.front.texts.slice(-3);
  assert.equal(movableLayers(book, "front").find((layer) => layer.item === first).caption, "PRIVATE PRESS");
  const title = book.front.texts.find((line) => line.id === "title");
  assert.equal(manual.y, 0.124);
  assert.ok(Math.abs(first.y - second.y) > 0.03);
  for (const line of [first, second]) {
    assert.ok(Math.abs(title.y - line.y) > 0.05);
    assert.ok(Math.abs(manual.y - line.y) > 0.03);
    assert.ok(line.y >= 0.1 && line.y <= 0.9);
  }
  const restored = normalizeBook(book);
  assert.deepEqual(restored.front.texts, book.front.texts);
});

test("rearranging or rebinding keeps hand lettering, added lines, a personal mark and seal", () => {
  const book = createBook({ presetId: "crane", title: "Unchanged title" });
  applyPreset(book, "ginkgo");
  assert.deepEqual(book.back.badge, createBook({ presetId: "ginkgo" }).back.badge);
  book.front.seal.letter = "汀";
  const badge = { style: "edition", code: "No. 96 / 125", price: "Driftwood Press" };
  book.back.badge = { ...badge };
  const lines = [["front", "title"], ["spine", "spine-title"], ["back", "back-title"]];
  const line = (face, id) => book[face].texts.find((item) => item.id === id);
  const extra = { ...line("front", "title"), source: "custom", text: "PRIVATE COPY", y: 0.87, id: "extra-my-line" };
  for (const [face, id] of lines) {
    Object.assign(line(face, id), { source: "custom", text: "陈年稿 · " + face });
    if (face !== "spine") book[face].texts.push({ ...extra });
  }
  line("front", "author").text = "pen name on file";
  for (const layout of Object.keys(LAYOUTS)) applyLayout(book, layout);
  for (const { id } of PRESETS) applyPreset(book, id);
  const copy = normalizeBook(JSON.parse(JSON.stringify(book)));
  assert.equal(copy.title, "Unchanged title");
  for (const [face, id] of lines) {
    const words = copy[face].texts.find((item) => item.id === id);
    assert.equal(words.source, "custom");
    assert.equal(words.text, "陈年稿 · " + face);
    if (face !== "spine") assert.deepEqual(copy[face].texts.filter((item) => item.id === extra.id), [extra]);
  }
  const author = copy.front.texts.find((item) => item.id === "author");
  assert.equal(author.source, "author");
  assert.equal(author.text, "pen name on file");
  assert.deepEqual(copy.back.badge, badge);
  assert.equal(copy.front.seal.letter, "汀");
});

for (const preset of PRESETS) {
  test(`${preset.id}: a preset change and save reload keep the binding and manuscript`, () => {
    const book = createBook({ title: "My binding", author: "A reader" });
    const manuscript = createPage("body", { text: "A page saved before changing the binding." });
    book.pages = [structuredClone(manuscript)];
    applyPreset(book, preset.id);

    const reopened = normalizeBook(JSON.parse(JSON.stringify(book)));
    assert.equal(reopened.preset, preset.id);
    assert.equal(reopened.title, "My binding");
    assert.equal(reopened.author, "A reader");
    assert.deepEqual(reopened.pages, [manuscript]);
    for (const [motif, options] of [[book.front.motif, MOTIFS], [book.back.motif, BACK_MOTIFS]]) {
      assert.ok(options.some(({ id }) => id === motif.key), motif.key);
      if (motif.accent !== "same") assert.ok(hasAccent(motif.key), motif.key);
    }
    assert.ok(MATERIALS.some(({ id }) => id === book.material.kind), `unknown material ${book.material.kind}`);
    assert.ok(FOILS.some(({ id }) => id === book.foil.preset), `unknown foil ${book.foil.preset}`);
    assert.ok(PATTERNS.some(({ id }) => id === book.pattern.key), `unknown cover pattern ${book.pattern.key}`);
    assert.ok(ENDPAPER_PATTERNS.some(({ id }) => id === book.details.endpaper.pattern),
      `unknown endpaper pattern ${book.details.endpaper.pattern}`);
    for (const face of ["front", "spine", "back"]) assert.deepEqual(reopened[face], book[face]);
    assert.deepEqual(reopened.material, book.material);
    assert.deepEqual(reopened.foil, book.foil);
    assert.deepEqual(reopened.pattern, book.pattern);
    assert.deepEqual(reopened.details.endpaper, book.details.endpaper);
  });
}

test("500ms checkpoint window caps uncommitted loss during 28 continuous edits", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const saved = [];
  const save = debounce((step) => saved.push(step), 350, 500);
  for (let i = 1; i <= 28; i += 1) {
    save(i);
    t.mock.timers.tick(125);
  }
  assert.ok(saved.length >= 6, `expected >= 6 checkpoints, got ${saved.length}`);
  assert.ok(28 - saved.at(-1) <= 4, `last checkpoint too stale: ${saved.at(-1)}/28`);
  save.flush();
  assert.equal(saved.at(-1), 28);
});

test("store undo/redo refreshes updatedAt, serializes saves and freezes cleanly", async () => {
  const store = createStore();
  await store.init();
  const book = createBook({ title: "Initial Title", author: "Author" });
  store.add(book);
  await store.readyToYield();

  const beforeUndo = book.updatedAt || 0;
  store.update(book.id, (b) => { b.title = "Edited Title"; }, { dirty: ["meta"] });
  assert.equal(store.get(book.id).title, "Edited Title");
  const afterEdit = store.get(book.id).updatedAt;
  assert.ok(afterEdit >= beforeUndo);

  // Wait 2ms so Date.now() can advance and verify restore() bumps updatedAt.
  await new Promise((r) => setTimeout(r, 2));
  assert.equal(store.step(book.id, -1), true);
  assert.equal(store.get(book.id).title, "Initial Title");
  assert.ok(store.get(book.id).updatedAt >= afterEdit);

  assert.equal(store.step(book.id, 1), true);
  assert.equal(store.get(book.id).title, "Edited Title");
  await store.readyToYield();
  assert.equal(store.saveStatus(book.id), "saved");

  // Freezing drops subsequent mutations without throwing.
  store.freeze();
  store.update(book.id, (b) => { b.title = "After Freeze"; }, { dirty: ["meta"] });
  assert.equal(store.get(book.id).title, "Edited Title");
  assert.equal(await store.readyToYield(), false);
});

test("ownership hand-off ignores expired takeover requests to avoid dual lockout", async () => {
  const channels = [];
  class FakeChannel {
    constructor(name) { this.name = name; this.listeners = new Set(); channels.push(this); }
    addEventListener(type, fn) { if (type === "message") this.listeners.add(fn); }
    removeEventListener(type, fn) { if (type === "message") this.listeners.delete(fn); }
    postMessage(data) {
      for (const peer of channels) {
        if (peer !== this && peer.name === this.name) peer.listeners.forEach((fn) => fn({ data }));
      }
    }
  }
  let holder = null;
  const fakeLocks = {
    request(_name, opts, cb) {
      if (opts?.ifAvailable && holder) return Promise.resolve(cb(null));
      holder = Symbol();
      const mine = holder;
      return Promise.resolve(cb({})).finally(() => { if (holder === mine) holder = null; });
    }
  };
  const origChannel = globalThis.BroadcastChannel;
  const origLocks = Object.getOwnPropertyDescriptor(globalThis.navigator, "locks");
  globalThis.BroadcastChannel = FakeChannel;
  Object.defineProperty(globalThis.navigator, "locks", { value: fakeLocks, configurable: true });
  try {
    let lost = false;
    let resolveMayRelease;
    const tabA = libraryLock({
      onLost: () => { lost = true; },
      mayRelease: () => new Promise((r) => { resolveMayRelease = () => r(true); })
    });
    assert.equal(await tabA.acquire(), true);
    assert.equal(tabA.exclusive, true);
    const sender = new FakeChannel("folio-atelier-library");
    // Send an already-expired takeover request.
    sender.postMessage({ request: "req-expired", expires: Date.now() - 50 });
    resolveMayRelease();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(lost, false, "Tab A must not freeze on an expired takeover request");
    assert.equal(tabA.exclusive, true, "Tab A must retain exclusivity");
  } finally {
    globalThis.BroadcastChannel = origChannel;
    if (origLocks) Object.defineProperty(globalThis.navigator, "locks", origLocks);
    else delete globalThis.navigator.locks;
  }
});

test("store.init defers drafts on library read failure and preserves recovery contracts", () => {
  const harness = `
    import assert from "node:assert/strict";
    globalThis.location = new URL("http://localhost/?lang=en");
    const scenario = process.env.FOLIO_RECOVERY_CASE;
    const makeBook = (id, title, updatedAt) => ({
      id, title, author: "Author", version: 1, createdAt: 10, updatedAt, pages: []
    });
    const canonical = makeBook("book-1", "Canonical New", 200);
    const oldDraft = makeBook("book-1", "Draft Old", 100);
    const oldCanonical = makeBook("book-1", "Canonical Old", 100);
    const newDraft = makeBook("book-1", "Draft New", 200);
    const corrupt = { id: "corrupt-1", version: 99, title: "Future format" };
    const corruptDraft = makeBook("corrupt-1", "Corrupt Draft", 250);
    const dbBooks = new Map();
    const ls = new Map();
    const puts = [];
    let failGetAll = false;
    const seedDraft = (book, savedAt = book.updatedAt) => {
      ls.set("folio-atelier-draft-" + book.id, JSON.stringify({ id: book.id, savedAt, book }));
    };
    if (scenario === "read-fail-old-draft") {
      dbBooks.set(canonical.id, canonical);
      seedDraft(oldDraft);
      failGetAll = true;
    } else if (scenario === "read-ok-newer-canonical") {
      dbBooks.set(canonical.id, canonical);
      seedDraft(oldDraft);
    } else if (scenario === "read-ok-newer-draft") {
      dbBooks.set(oldCanonical.id, oldCanonical);
      seedDraft(newDraft);
    } else if (scenario === "read-ok-empty-store") {
      seedDraft(newDraft);
    } else if (scenario === "read-ok-corrupt-record") {
      dbBooks.set(corrupt.id, corrupt);
      seedDraft(corruptDraft);
    }
    globalThis.localStorage = {
      get length() { return ls.size; },
      key(i) { return [...ls.keys()][i] ?? null; },
      getItem(k) { return ls.has(k) ? ls.get(k) : null; },
      setItem(k, v) { ls.set(k, String(v)); },
      removeItem(k) { ls.delete(k); }
    };
    const makeDb = () => ({
      objectStoreNames: { contains: () => true },
      createObjectStore() {},
      close() {},
      transaction() {
        const tx = {
          error: null, oncomplete: null, onerror: null, onabort: null, abort() {},
          objectStore() {
            return {
              getAll() {
                const req = { result: undefined, onsuccess: null };
                queueMicrotask(() => {
                  if (failGetAll) {
                    tx.error = new Error("Injected getAll failure");
                    tx.onerror?.();
                  } else {
                    req.result = [...dbBooks.values()];
                    req.onsuccess?.();
                    tx.oncomplete?.();
                  }
                });
                return req;
              },
              put(value) {
                puts.push({ id: value.id, title: value.title, updatedAt: value.updatedAt });
                dbBooks.set(value.id, value);
                const req = { result: value.id, onsuccess: null };
                queueMicrotask(() => { req.onsuccess?.(); tx.oncomplete?.(); });
                return req;
              }
            };
          }
        };
        return tx;
      }
    });
    globalThis.indexedDB = {
      open() {
        const req = { result: makeDb(), onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      }
    };
    const { createStore } = await import("./src/state/store.js");
    const store = createStore();
    await store.init();
    await new Promise((r) => setTimeout(r, 25));
    if (scenario === "read-fail-old-draft") {
      assert.ok(store.readError);
      assert.equal(store.deferredDrafts, true);
      assert.equal(store.books.length, 0);
      assert.deepEqual(puts, []);
      assert.equal(dbBooks.get("book-1").title, "Canonical New");
      assert.equal(dbBooks.get("book-1").updatedAt, 200);
      assert.equal(ls.has("folio-atelier-draft-book-1"), true);
    } else if (scenario === "read-ok-newer-canonical") {
      assert.equal(store.readError, null);
      assert.equal(store.deferredDrafts, false);
      assert.deepEqual(puts, []);
      assert.equal(store.books[0].title, "Canonical New");
      assert.equal(dbBooks.get("book-1").title, "Canonical New");
      assert.equal(ls.has("folio-atelier-draft-book-1"), false);
    } else if (scenario === "read-ok-newer-draft") {
      assert.equal(store.readError, null);
      assert.equal(puts.length, 1);
      assert.equal(puts[0].title, "Draft New");
      assert.equal(dbBooks.get("book-1").title, "Draft New");
      assert.equal(store.books[0].title, "Draft New");
      assert.equal(ls.has("folio-atelier-draft-book-1"), false);
    } else if (scenario === "read-ok-empty-store") {
      assert.equal(store.readError, null);
      assert.equal(puts.length, 1);
      assert.equal(puts[0].title, "Draft New");
      assert.equal(dbBooks.get("book-1").title, "Draft New");
      assert.equal(store.books.length, 1);
      assert.equal(ls.has("folio-atelier-draft-book-1"), false);
    } else if (scenario === "read-ok-corrupt-record") {
      assert.ok(store.readError);
      assert.equal(store.deferredDrafts, false);
      assert.deepEqual(puts, []);
      assert.equal(dbBooks.get("corrupt-1").version, 99);
      assert.equal(ls.has("folio-atelier-draft-corrupt-1"), true);
    }
  `;
  const cases = [
    "read-fail-old-draft",
    "read-ok-newer-canonical",
    "read-ok-newer-draft",
    "read-ok-empty-store",
    "read-ok-corrupt-record"
  ];
  for (const name of cases) {
    execFileSync(process.execPath, ["--input-type=module", "-e", harness], {
      env: { ...process.env, FOLIO_RECOVERY_CASE: name },
      stdio: "pipe"
    });
  }
});
