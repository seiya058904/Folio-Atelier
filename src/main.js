// Folio Atelier — start-up. Loads the library, starts the 3D engine and
// connects it to the shelf interface and the studio.

import { AUDIO_SOURCES, createAudioSystem } from "./audio.js";
import { engine } from "./engine.js";
import { getLang, localizeDocument, onLang, setLang, t } from "./i18n.js";
import { perf } from "./perf.js";
import { sweepImages } from "./state/images.js";
import { libraryLock } from "./state/ownership.js";
import { readingStorage, temporaryReading } from "./state/reading.js";
import { benchmarkShelf, onStorageEvent, requestPersistence } from "./state/storage.js";
import { createStore } from "./state/store.js";
import { preparePlates } from "./textures/motifs.js";
import { bindControlAudio } from "./ui/controls.js";
import { interrupt, notice, toast } from "./ui/dom.js";
import { createCatalog } from "./ui/catalog.js";
import { readingLibrary } from "./ui/recovery.js";
import { createLibraryUi, readLastBook, readRoom } from "./ui/library.js";
import { createStudioUi } from "./ui/studio.js";

const TAKE_OVER = "folio-atelier-take-over";

async function claimLibrary(lock) {
  let takeOver = false;
  try {
    takeOver = sessionStorage.getItem(TAKE_OVER) === "1";
    sessionStorage.removeItem(TAKE_OVER);
  } catch (error) { /* allow another request */ }
  if (await (takeOver ? lock.request() : lock.acquire())) return;
  await new Promise((resolve) => {
    const retry = () => {
      const button = document.querySelector("#interrupt-action");
      button.disabled = true;
      lock.request().then((ok) => {
        button.disabled = false;
        if (ok) {
          lift();
          resolve();
        } else {
          document.querySelector("#interrupt-text").textContent = t("Finish editing and save in the other tab, or close it after exporting. Then try again.");
          button.textContent = t("Try again");
        }
      });
    };
    const lift = interrupt({
      title: t("Your library is open in another tab"),
      text: t(takeOver ? "Finish editing and save in the other tab, or close it after exporting. Then try again."
        : "Only one tab can edit your books at a time, so that neither saves over the other."),
      action: t("Use it here"),
      onAction: retry
    });
  });
}

/**
 * The thread under the loading mark follows the real stages (modules,
 * library, room); the engine draws it out to the end once the covers' type
 * is in and lifts the veil.
 */
function loadingStage(amount) {
  document.querySelector("#loading")?.style.setProperty("--progress", String(amount));
}

async function start() {
  window.__folioStarted = true;
  // Booted: a later update may heal itself again (see the watchdog in index.html).
  try { sessionStorage.removeItem("folio-atelier-healed"); } catch (error) { /* private mode */ }
  loadingStage(0.28);
  clearTimeout(window.__folioBootTimer);
  document.querySelector("#interrupt").hidden = true;
  localizeDocument();
  const langToggle = document.querySelector("#lang-toggle");
  const markLang = () => { langToggle.dataset.lang = getLang(); };
  markLang();
  langToggle.addEventListener("click", () => setLang(getLang() === "zh" ? "en" : "zh"));

  const audio = createAudioSystem(AUDIO_SOURCES);
  const plates = preparePlates();
  bindControlAudio(audio);
  const store = createStore();

  // Only install a leave prompt while some work is known to be local to
  // this tab. Ordinary editing and a healthy autosave never need a prompt.
  const warnOnLeave = (event) => {
    event.preventDefault();
    event.returnValue = true;
  };
  const updateLeaveGuard = () => {
    if (benchmarkShelf) return;
    const protect = !store.frozen && (store.hasFailedSaves || temporaryReading() || (!store.persistent && store.books.length));
    if (protect) window.addEventListener("beforeunload", warnOnLeave);
    else window.removeEventListener("beforeunload", warnOnLeave);
  };
  for (const event of ["add", "remove", "save-state"]) store.on(event, updateLeaveGuard);
  readingStorage.addEventListener("change", updateLeaveGuard);
  function reloadConfirmed() {
    window.removeEventListener("beforeunload", warnOnLeave);
    location.reload();
  }

  let readyForHandoff = false;
  let closeDatabase = null;
  function pauseEditing() {
    store.freeze();
    updateLeaveGuard();
    closeDatabase?.();
    closeDatabase = null;
    engine.retire();
    for (const ui of document.querySelectorAll("#experience > :not(#interrupt)")) ui.inert = true;
    window.addEventListener("keydown", (event) => event.stopImmediatePropagation(), true);
  }
  const lost = () => {
    pauseEditing();
    interrupt({
      title: t("Your library moved to another tab"),
      text: t("Your books are being edited in another tab now. Nothing more is saved from this one."),
      action: t("Use it here"),
      onAction: () => {
        try { sessionStorage.setItem(TAKE_OVER, "1"); } catch (error) { /* asked again */ }
        location.reload();
      }
    });
  };
  const mayRelease = async () => readyForHandoff && await store.readyToYield() && !temporaryReading()
    && !document.querySelector("dialog[open]:not(#leaf-reader, #reading-index), .is-busy, .is-held");
  const lock = benchmarkShelf ? null : libraryLock({ onLost: lost, mayRelease });
  if (lock) await claimLibrary(lock);

  // An older copy of the atelier in another tab can hold the database back.
  let liftBlocked = null;
  onStorageEvent("blocked", () => {
    liftBlocked = interrupt({
      title: t("Waiting for another tab"),
      text: t("Close the other Folio Atelier tab and your library will open here.")
    });
  });
  async function releaseDatabase() {
    const ready = await mayRelease();
    if (store.frozen) return;
    if (!ready) {
      // Keep the current connection usable for saving, retry and export.
      const text = t("An update is waiting. Finish or export your work first.");
      notice("update", { text, tone: "warn", actions: [{ label: t("Continue"), onClick: releaseDatabase }] });
      toast(text, 5400);
      return;
    }
    pauseEditing();
    interrupt({
      title: t("The library is changing in another tab"),
      text: t("Reload after the update to continue."),
      action: t("Reload"),
      onAction: () => location.reload()
    });
  }
  onStorageEvent("versionchange", (close) => {
    if (store.frozen) return close();
    closeDatabase = close;
    releaseDatabase();
  });
  await Promise.all([store.init(), plates]);
  loadingStage(0.55);
  liftBlocked?.();
  // Pictures no book uses any more (replaced, removed, deleted with a book).
  if (lock?.exclusive && store.persistent && !store.readError) await sweepImages(store.books).catch(() => {});
  // Ask the browser to keep the library through storage pressure, once there is one.
  if (store.persistent && store.books.length) requestPersistence();
  else if (store.persistent) {
    const stop = store.on("add", () => {
      stop();
      requestPersistence();
    });
  }

  const openCatalog = createCatalog(store);
  let library = null;
  let studio = null;

  engine.setRoom(readRoom());
  if (perf.enabled) window.__folio = { engine, store };
  const ready = await engine.init({
    audio,
    books: store.books,
    lastBook: readLastBook(),
    hooks: {
      onFallback: () => {
        if (store.frozen) return;
        readingLibrary({ store, engine, openCatalog, studio, audio, reloadConfirmed });
        readyForHandoff = true;
      },
      onSpecimen: (direction) => library?.present(direction),
      onSelect: () => library?.renderSelection(),
      onMove: (id, index) => {
        store.move(id, index);
        library?.refresh();
      },
      onMode: (mode, book) => {
        if (mode === "opening") {
          library.setInteractive(false);
          studio.show(book);
        } else if (mode === "detail") {
          studio.focus();
        } else if (mode === "closing") {
          studio.hide();
        } else if (mode === "hero") {
          library.setInteractive(true);
          library.refresh();
        }
      },
      onPageState: (state) => studio?.renderPageState(state),
      onPagination: () => studio?.onPagination(),
      onDeskAction: (action) => studio?.deskAction(action),
      onPassage: (passage) => studio?.showPassage(passage),
      onReadingMode: (on, returning) => studio?.renderReading(on, returning),
      onPhotoMode: (on) => studio?.renderPhotoMode(on),
      onViewChange: (view) => studio?.renderView(view),
      onRoomChange: (room) => studio?.renderRoom(room)
    }
  });
  if (!ready) return;
  loadingStage(0.86);

  library = createLibraryUi({ store, engine, audio, openCatalog });
  studio = createStudioUi({ store, engine, audio });
  library.refresh();
  readyForHandoff = true;

  onLang(() => {
    markLang();
    library.relocalize();
    studio.relocalize();
  });

  // Every edit repaints the book it belongs to.
  store.on("change", ({ book, dirty, interactive }) => engine.refreshBook(book, dirty, { interactive }));

  if (benchmarkShelf) {
    import("./dev/bench.js").then(({ runBench }) => runBench({ store, engine })).catch((error) => {
      window.__bench = { error: String(error?.stack || error) };
    });
  }

  window.addEventListener("beforeunload", () => store.flush({ syncDraft: true }));
  window.addEventListener("pagehide", () => store.flush({ syncDraft: true }));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) store.flush({ syncDraft: true });
  });
}

start().catch((error) => {
  console.error(error);
  engine.showFallback(t("The atelier could not be prepared. Reload the page to try again."));
});
