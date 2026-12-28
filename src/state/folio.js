// The two public formats keep their original shape. A private library
// can opt into a separate reading record on each envelope, never BookSpec.
import { deepClone, uid } from "../util.js";
import { bookImageIds, getImageBlob, readableImage } from "./images.js";
import { hasTrail, normalizeTrail, readTrail } from "./reading.js";
import { normalizeBook, SCHEMA_VERSION } from "./schema.js";

const SINGLE = "folio-atelier";
const LIBRARY = "folio-atelier-library";

function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function linkPictures(book, ids) {
  const cover = book.front.image;
  if (cover) {
    if (ids.has(cover.id)) cover.id = ids.get(cover.id);
    else book.front.image = null;
  }
  const edge = book.details.edge;
  if (edge.image) edge.image = ids.get(edge.image) || null;
  if (!edge.image && edge.painting === "custom") edge.painting = "none";
  for (const page of book.pages) if (page.image) page.image = ids.get(page.image) || null;
}

// Snapshot before the first await. Every image is read once even if
// duplicates, plates and painted edges share the same photograph.
export async function packFolio(books, { room = null, personal = false, selection, signal } = {}) {
  const exportedAt = new Date().toISOString();
  const entries = deepClone(books).map((book) => {
    const entry = { book, images: Object.create(null) };
    if (room && personal) {
      const reading = normalizeTrail(readTrail(book.id));
      if (hasTrail(reading)) entry.reading = reading;
    }
    return entry;
  });
  const missing = new Set(), cache = new Map();
  for (const { book, images } of entries) {
    const ids = new Map();
    for (const id of bookImageIds(book)) {
      signal?.throwIfAborted();
      if (!cache.has(id)) {
        const blob = await getImageBlob(id);
        cache.set(id, await readableImage(blob) ? await dataUrl(blob) : null);
      }
      if (cache.get(id)) {
        ids.set(id, id);
        images[id] = cache.get(id);
      } else missing.add(id);
    }
    linkPictures(book, ids);
  }
  const payload = room
    ? { format: LIBRARY, version: 3, exportedAt, room, books: entries }
    : { format: SINGLE, version: 1, exportedAt, ...entries[0] };
  if (room && personal) payload.selection = selection;
  return { payload, missing: missing.size };
}

async function picture(url) {
  if (typeof url !== "string" || !/^data:image\/[\w.+-]+[;,]/i.test(url)) return null;
  try {
    const blob = await (await fetch(url)).blob();
    return await readableImage(blob) ? blob : null;
  } catch (error) { return null; }
}

/** Build a restore plan without touching the library or following links.
 * Versions 1 and 3 may repeat images under the same key across books. Only
 * share the replacement if the bytes match, never just by the old id. */
export async function unpackFolio(payload, signal) {
  const library = payload?.format === LIBRARY;
  if ((payload?.format && ![SINGLE, LIBRARY].includes(payload.format)) ||
      (library && (!Array.isArray(payload.books) || payload.version > 3)) ||
      (payload?.format === SINGLE && payload.version > 1)) throw new Error("Unsupported archive");
  const entries = library ? payload.books
    : payload?.format === SINGLE ? [payload] : [{ book: payload, images: payload?.images }];
  const books = [], pictures = new Map(), known = new Map(), personal = new Map();
  const room = library && payload.room && typeof payload.room === "object" ? payload.room : null;
  let skipped = 0, missing = 0, selected = 0;
  for (const [position, entry] of entries.entries()) {
    signal?.throwIfAborted();
    let book;
    try {
      const source = entry?.book;
      if (source && !(source.version > SCHEMA_VERSION)) book = normalizeBook(source);
    } catch (error) { /* report as unreadable */ }
    if (!book) { skipped += 1; continue; }
    // The envelope, not the manuscript, owns file data and private metadata.
    delete book.images;
    delete book.reading;
    book.id = uid("book");
    book.createdAt = Date.now();
    const ids = new Map();
    for (const old of bookImageIds(book)) {
      signal?.throwIfAborted();
      const url = entry.images && Object.hasOwn(entry.images, old) ? entry.images[old] : null;
      if (!known.has(url)) {
        const blob = await picture(url);
        const id = blob && uid("img");
        known.set(url, id);
        if (blob) pictures.set(id, blob);
      }
      const id = known.get(url);
      if (id) ids.set(old, id);
      else missing += 1;
    }
    linkPictures(book, ids);
    if (library) {
      if (position === payload.selection) selected = books.length;
      const reading = normalizeTrail(entry.reading);
      if (hasTrail(reading)) personal.set(book.id, reading);
    }
    books.push(book);
  }
  if (!books.length) throw new Error("No readable books");
  return { books, pictures, room, personal, skipped, missing, selected, library };
}
