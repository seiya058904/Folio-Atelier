import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BACK_MOTIFS, ENDPAPER_PATTERNS, FOILS, LAYOUTS, MATERIALS, MOTIFS, PATTERNS, PRESETS, PRESET_THEMES
} from "../src/data/presets.js";

import { hasAccent } from "../src/textures/engravings.js";
import { hasMotif } from "../src/textures/motifs.js";
import { fitDisplayText, lineString, pairColumns, tokenize } from "../src/textures/text.js";

test("paired vertical titles break between words, never inside a name or before closing punctuation", () => {
  const count = (s) => [...s].length;
  assert.deepEqual(pairColumns("深秋拾叶", count, 6), ["深秋拾叶"]);
  assert.deepEqual(pairColumns("看《潮汐》 Atlas", count, 6), ["看《潮汐》", "Atlas"]);
  assert.deepEqual(pairColumns("Ginkgo", count, 3), ["Ginkgo"]);
  const lines = pairColumns("远山如画《四季》", count, 6);
  assert.equal(lines.length, 2);
  assert.equal(lines.join(""), "远山如画《四季》");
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
const { applyPreset, createBook, createPage, normalizeBook } = await import("../src/state/schema.js");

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
