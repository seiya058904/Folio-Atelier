// The reader's copy, independent of BookSpec and the editor's undo stack.
// Positions contain no manuscript. Text is only kept for explicit clippings.
const key = (id) => "folio-atelier-reading-" + id;
const trails = new Map();
const temporary = new Set();
export const temporaryReading = () => temporary.size > 0;
export const readingStorage = new EventTarget();
function setTemporary(id, on) {
  const before = temporaryReading();
  if (on) temporary.add(id);
  else temporary.delete(id);
  if (before !== temporaryReading()) readingStorage.dispatchEvent(new Event("change"));
}
const locations = new WeakMap();
const lengths = new WeakMap();

// Count non-space UTF-16 units (the same system as a DOM Range). Changing
// line breaks, margins or a drop capital must not move a bookmark.
export const inkLength = (s) => s ? s.replace(/\s+/g, "").length : 0;

// A printed ornament carries no type. Search results and a writer's caret
// need to agree on where a passage sits, even after a string of dividers.
export function sourceOffset(page, before) {
  return inkLength(["poem", "epigraph", "colophon"].includes(page.type) ? before : (before || "").replace(
    /^[ \t]*(?:(?:\*[ \t]*){3,}|[-–—]{3,})[ \t]*$/gm, ""));
}

function lineLength(line) {
  if (!lengths.has(line)) {
    let size = 0;
    for (const token of line.tokens) size += token.text.length;
    lengths.set(line, size);
  }
  return lengths.get(line);
}

function indexOf(flat) {
  if (locations.has(flat)) return locations.get(flat);
  const sources = new Map();
  for (let i = 0; i < flat.length; i++) {
    const { source, cap, lines } = flat[i];
    if (!sources.has(source)) sources.set(source, { start: i, ends: [], size: 0 });
    const run = sources.get(source);
    if (lines) {
      run.size += inkLength(cap);
      for (const line of lines) run.size += lineLength(line);
    }
    run.ends.push(run.size);
  }
  locations.set(flat, sources);
  return sources;
}

export function anchorAt(flat, index, within = 0) {
  const entry = flat[index];
  if (!entry) return null;
  const { start, ends } = indexOf(flat).get(entry.source);
  const part = index - start;
  const before = ends[part - 1] || 0;
  const offset = before + Math.min(Math.max(0, within), Math.max(0, ends[part] - before - 1));
  return { source: entry.source, part, offset, index, total: flat.length };
}

/** A reader can also be the author. After adding material before a quote,
 * find its exact words again within the same source. Leave an ambiguous
 * match at the recorded position. Never rewrite the saved note or copy
 * private text into the automatic reading position. */
export function clipAnchor(flat, clip) {
  const { source, part, offset } = clip;
  const anchor = { source, part, offset };
  const wanted = clip.text?.replace(/\s/g, "");
  const run = wanted && indexOf(flat).get(source);
  if (!run || !run.size) return anchor;
  if (run.ink === undefined) {
    const pieces = [];
    for (let i = run.start; i < run.start + run.ends.length; i++) {
      const entry = flat[i];
      if (entry.cap) pieces.push(entry.cap);
      for (const line of entry.lines || []) for (const token of line.tokens) pieces.push(token.text);
    }
    run.ink = pieces.join("").replace(/\s/g, "");
  }
  if (run.ink.startsWith(wanted, offset)) return anchor;
  const at = run.ink.indexOf(wanted);
  if (at >= 0 && run.ink.indexOf(wanted, at + 1) === -1) anchor.offset = at;
  return anchor;
}

/** A deleted chapter has no physical location. Do not redirect a personal
 * clipping to a different source occupying the same page number. */
export function locateAnchor(flat, place) {
  if (!place || !flat.length) return -1;
  const run = indexOf(flat).get(place.source);
  if (!run) return -1;
  const { start, ends } = run;
  const part = Math.min(ends.length - 1, Math.max(0, place.part || 0));
  if ((ends[part - 1] || 0) === place.offset) return start + part;
  let lo = 0;
  let hi = ends.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ends[mid] <= place.offset) lo = mid + 1;
    else hi = mid;
  }
  return start + lo;
}

// Rejoin the actual typeset tokens for selectable text. Preserve paragraph
// boundaries, original Latin spaces, verse line breaks and ornaments.
export function paragraphs(entry) {
  const rows = [];
  let current = (entry.cap || "") + (entry.capSpace ? " " : "");
  for (const line of entry.lines || []) {
    if (line.ornament) {
      rows.push(null);
      continue;
    }
    for (const token of line.tokens) {
      if (token.space && current) current += " ";
      current += token.text;
    }
    if (line.last) {
      rows.push(current);
      current = "";
    }
  }
  if (current) rows.push(current);
  return rows;
}

function isPlace(place) {
  return typeof place?.source === "string"
    && ["index", "part", "offset", "total"].every((field) => Number.isSafeInteger(place[field]) && place[field] >= 0);
}

const point = ({ source, part, offset, index, total }) => ({ source, part, offset, index, total });

export function normalizeTrail(saved) {
  return {
    place: isPlace(saved?.place) ? point(saved.place) : null,
    favorite: saved?.favorite === true,
    marks: Array.isArray(saved?.marks) ? saved.marks.filter(isPlace).map(point) : [],
    clips: Array.isArray(saved?.clips) ? saved.clips.filter((clip) =>
      isPlace(clip) && typeof clip.text === "string" && typeof clip.note === "string")
      .map((clip) => ({ ...point(clip), text: clip.text, note: clip.note })) : [],
    time: Number.isSafeInteger(saved?.time) && saved.time > 0 ? saved.time : 0
  };
}

export function hasTrail({ place, favorite, marks, clips }) {
  return Boolean(place || favorite || marks.length || clips.length);
}

export function readTrail(id) {
  if (trails.has(id)) return trails.get(id);
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key(id))); } catch (error) { /* session only */ }
  const trail = normalizeTrail(saved);
  trails.set(id, trail);
  return trail;
}

export function saveTrail(id, changes, time = Date.now()) {
  const trail = readTrail(id);
  Object.assign(trail, changes, { time });
  try {
    localStorage.setItem(key(id), JSON.stringify(trail));
    setTemporary(id, false);
    return true;
  } catch (error) {
    setTemporary(id, true);
    return false;
  }
}

export function forgetTrail(id) {
  trails.delete(id);
  setTemporary(id, false);
  try { localStorage.removeItem(key(id)); } catch (error) { /* session only */ }
}
