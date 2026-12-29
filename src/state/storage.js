// Local persistence in IndexedDB: one store for books, one for image blobs.
// Falls back to an in-memory map when IndexedDB is unavailable (private modes),
// so the studio keeps working for the session.

const DB_NAME = "folio-atelier";
const DB_VERSION = 1;
const BOOKS = "books";
const IMAGES = "images";

// The benchmark drives actual editing controls. Even on the production
// origin it must start with an empty shelf and never open the user's DB.
export const benchmarkShelf = new URLSearchParams(globalThis.location?.search).has("bench");

let dbPromise = null;
let memory = null;
// Called when another tab holds an older version of the database open and the
// upgrade has to wait, and when another tab asks this one to let go of it.
const handlers = { blocked: null, versionchange: null };

export function onStorageEvent(name, handler) {
  handlers[name] = handler;
}

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (benchmarkShelf) return resolve(null);
    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BOOKS)) db.createObjectStore(BOOKS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(IMAGES)) db.createObjectStore(IMAGES, { keyPath: "id" });
    };
    request.onsuccess = () => {
      const db = request.result;
      // Once close() has been called even the current tab can no longer
      // open a transaction. Let the editor flush its pending writes first.
      db.onversionchange = () => {
        if (handlers.versionchange) handlers.versionchange(() => db.close());
        else db.close();
      };
      resolve(db);
    };
    request.onerror = () => resolve(null);
    // Another tab still has the old version open. Falling back to memory here
    // would lose every edit made in this tab, so wait for it to close.
    request.onblocked = () => handlers.blocked?.();
  }).then((db) => {
    if (!db) memory = { [BOOKS]: new Map(), [IMAGES]: new Map() };
    return db;
  });
  return dbPromise;
}

async function run(storeName, mode, operation) {
  const db = await openDb();
  if (!db) return operation(null, memory[storeName]);
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error || new Error("Storage transaction failed"));
    transaction.onabort = () => reject(transaction.error || new Error("Storage transaction aborted"));
    try {
      const request = operation(store, null);
      if (request) request.onsuccess = () => { result = request.result; };
    } catch (error) {
      try { transaction.abort(); } catch (abortError) { /* already inactive */ }
      reject(error);
    }
  });
}

export const isPersistent = async () => Boolean(await openDb());

/** Ask the browser not to clear the library under storage pressure. Once. */
export async function requestPersistence() {
  try {
    if (!navigator.storage?.persist || await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch (error) {
    return false;
  }
}

export async function loadBooks() {
  const books = await run(BOOKS, "readonly", (store, map) => (
    store ? store.getAll() : [...map.values()]
  ));
  return (books || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export function saveBook(book) {
  return run(BOOKS, "readwrite", (store, map) => (
    store ? store.put(book) : void map.set(book.id, book)
  ));
}

// An import is a single append. A quota error, ID collision or a failure
// cloning one record must not leave half a library or orphan its pictures.
export async function appendLibrary(books, pictures) {
  const db = await openDb();
  const records = Array.from(pictures, ([id, blob]) => ({ id, blob, type: blob.type }));
  if (!db) {
    const append = (name, items) => {
      const next = new Map(memory[name]);
      for (const item of items) {
        if (next.has(item.id)) throw new Error("Duplicate record");
        next.set(item.id, item);
      }
      return next;
    };
    memory = { [BOOKS]: append(BOOKS, books), [IMAGES]: append(IMAGES, records) };
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction([BOOKS, IMAGES], "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Import failed"));
    tx.onabort = () => reject(tx.error || new Error("Import interrupted"));
    try {
      const volumes = tx.objectStore(BOOKS), images = tx.objectStore(IMAGES);
      for (const record of records) images.add(record);
      for (const book of books) volumes.add(book);
    } catch (error) {
      try { tx.abort(); } catch (abortError) { /* already inactive */ }
      reject(error);
    }
  });
}

export function deleteBook(id) {
  return run(BOOKS, "readwrite", (store, map) => (
    store ? store.delete(id) : void map.delete(id)
  ));
}

export function saveImage(id, blob) {
  const record = { id, blob, type: blob.type };
  return run(IMAGES, "readwrite", (store, map) => (
    store ? store.put(record) : void map.set(id, record)
  ));
}

export async function loadImage(id) {
  const record = await run(IMAGES, "readonly", (store, map) => (
    store ? store.get(id) : map.get(id)
  ));
  return record?.blob || null;
}

export async function listImageIds() {
  const ids = await run(IMAGES, "readonly", (store, map) => (
    store ? store.getAllKeys() : [...map.keys()]
  ));
  return ids || [];
}

export function deleteImage(id) {
  return run(IMAGES, "readwrite", (store, map) => (
    store ? store.delete(id) : void map.delete(id)
  ));
}
