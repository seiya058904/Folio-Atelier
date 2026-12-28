// User-supplied images (cover art, plates). Stored as blobs in IndexedDB and
// decoded into <img> elements for the texture painters and thumbnails.

import { uid } from "../util.js";
import { deleteImage, listImageIds, loadImage, saveImage } from "./storage.js";

const cache = new Map(); // id -> HTMLImageElement | Promise | null
const waiters = new Map(); // id -> Set<fn>

const MAX_EDGE = 2048;

function decode(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    // The object URL is kept: the interface shows the same image as a thumbnail.
    image.onload = () => resolve(image);
    image.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    image.src = url;
  });
}

/** Downscale very large uploads so storage and GPU memory stay reasonable. */
async function shrink(file) {
  const image = await decode(file);
  if (!image) return null;
  const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
  if (scale === 1 && file.size < 1_500_000) return { blob: file, image };
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));
  if (!blob) return { blob: file, image };
  URL.revokeObjectURL(image.src);
  const resized = await decode(blob);
  return resized ? { blob, image: resized } : null;
}

/** Store an uploaded file. Resolves with the new image id, or null if unreadable. */
export async function addImage(file) {
  if (!file || !file.type.startsWith("image/")) return null;
  const result = await shrink(file);
  if (!result) return null;
  const id = uid("img");
  try {
    await saveImage(id, result.blob);
  } catch (error) {
    URL.revokeObjectURL(result.image.src);
    throw error;
  }
  cache.set(id, result.image);
  return id;
}

// Painters and full-size previews share one read and decode, including
// failures. Late completions cannot resurrect a removed or replaced blob.
function lookup(id) {
  if (!id) return null;
  if (cache.has(id)) return cache.get(id);
  const pending = loadImage(id)
    .then((blob) => (blob ? decode(blob) : null))
    .catch(() => null)
    .then((image) => {
      if (cache.get(id) !== pending) {
        if (image) URL.revokeObjectURL(image.src);
        return null;
      }
      cache.set(id, image);
      const callbacks = waiters.get(id);
      waiters.delete(id);
      if (image) callbacks?.forEach((callback) => callback());
      return image;
    });
  cache.set(id, pending);
  return pending;
}

export async function readImage(id) {
  return lookup(id);
}

/** Synchronous lookup for painters. `onReady` fires once the image can be drawn. */
export function getImage(id, onReady) {
  const cached = lookup(id);
  if (!(cached instanceof Promise)) return cached;
  if (onReady) {
    if (!waiters.has(id)) waiters.set(id, new Set());
    waiters.get(id).add(onReady);
  }
  return null;
}

export async function getImageBlob(id) {
  return loadImage(id);
}

// Test before a restore, without retaining an entire archive in the image cache.
export async function readableImage(blob) {
  if (!blob?.size || !blob.type.startsWith("image/")) return false;
  const image = await decode(blob);
  if (!image) return false;
  const ok = image.naturalWidth > 0 && image.naturalHeight > 0;
  URL.revokeObjectURL(image.src);
  return ok;
}

function evict(id) {
  const cached = cache.get(id);
  if (cached?.src) URL.revokeObjectURL(cached.src);
  cache.delete(id);
  waiters.delete(id);
}

export function removeImage(id) {
  evict(id);
  return deleteImage(id);
}

/**
 * Delete stored pictures no book refers to any more (replaced covers, removed
 * plates, deleted books). Run once at start-up, before anything can add one:
 * undo history lives only for a visit, so nothing else can still need them.
 * Copies of a book share their pictures, which is why this goes by reference
 * rather than deleting with a book. Resolves with the number removed.
 */
export async function sweepImages(books) {
  const used = new Set(books.flatMap(bookImageIds));
  const stored = await listImageIds();
  const unused = stored.filter((id) => !used.has(id) && !cache.has(id));
  for (const id of unused) await deleteImage(id);
  return unused.length;
}

/** Every image id a book refers to. Keep in step with every field that holds one. */
export function bookImageIds(book) {
  const ids = new Set();
  if (book.front?.image?.id) ids.add(book.front.image.id);
  if (book.details?.edge?.image) ids.add(book.details.edge.image);
  book.pages?.forEach((page) => { if (page.image) ids.add(page.image); });
  return [...ids];
}
