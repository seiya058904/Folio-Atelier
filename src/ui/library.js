// The shelf interface: empty state, selection read-out, navigation markers,
// the "begin a book" dialog, and duplicate / delete / export / import.

import { PRESETS, PRESET_THEMES, SPECIMENS, getFoil, getPreset } from "../data/presets.js";
import { ensureFonts } from "../data/fonts.js";
import { getLang, t } from "../i18n.js";
import { exportFolio, importFolio } from "./archive.js";
import { isManuscript } from "../state/manuscript.js";
import { manuscriptTitle, reviewManuscript } from "./manuscript.js";
import { favoriteLabel, jackets, toggleFavorite } from "./catalog.js";
import { previewEditions } from "./editions.js";
import { forgetTrail, readTrail } from "../state/reading.js";
import { benchmarkShelf } from "../state/storage.js";
import {
  bindingLabel,
  coverFontRuns,
  createBook,
  duplicateBook,
  insertManuscript,
  trimScale
} from "../state/schema.js";
import { whenIdle } from "../motion.js";
import { pad } from "../util.js";
import { segmented, toggle, wireThemeKeys } from "./controls.js";
import { clearNotice, confirmDialog, h, notice, pickFile, toast } from "./dom.js";
import { drawCoverThumb } from "./thumbs.js";

const $ = (selector) => document.querySelector(selector);
const ROOM_KEY = "folio-atelier-room";
const PLACE_KEY = "folio-atelier-selection";
export function readLastBook() {
  try { return localStorage.getItem(PLACE_KEY); } catch (error) { return null; }
}

export function readRoom() {
  try { return JSON.parse(localStorage.getItem(ROOM_KEY)) || {}; } catch (error) { return {}; }
}

export function rememberRoom(room) {
  try { localStorage.setItem(ROOM_KEY, JSON.stringify(room)); } catch (error) { /* private mode */ }
}

export function rememberBook(id) {
  try { localStorage.setItem(PLACE_KEY, id); } catch (error) { /* private mode */ }
}

export function createLibraryUi({ store, engine, audio, openCatalog }) {
  const emptyState = $("#empty-state");
  const browseUi = $("#browse-ui");
  const shelfTools = $("#shelf-tools");
  const readButton = $("#read-volume");
  const volumeOptions = $("#volume-options");
  const favorite = $("#favorite-book");
  const volumeActions = $("#volume-actions");
  const backupTip = $("#backup-tip");
  const noticeLine = $("#notice");
  const counter = $("#counter");
  const selectionTitle = $("#selection-title");
  const selectionNote = $("#selection-note");
  const libraryCount = $("#library-count");
  const bindingLabelElement = $("#binding-label");
  const markers = $("#markers");
  const inspectButton = $("#inspect");
  const previousButton = $("#previous");
  const nextButton = $("#next");
  const dialog = $("#new-book-dialog");
  const form = $("#new-book-form");
  const nameInput = $("#new-book-name");
  const authorInput = $("#new-book-author");
  const presetGrid = $("#new-book-presets");
  const presetThemes = $("#new-book-themes");
  const coverProof = $("#new-book-proof");
  const proofIndex = $("#new-book-index");
  const proofLabel = $("#new-book-binding");
  const presetNote = $("#new-book-note");
  const presetSwatches = $("#new-book-swatches");
  const presetTags = $("#new-book-tags");
  const importInput = $("#import-file");

  let chosenPreset = PRESETS[0].id;
  let manuscript = null;
  let specimenIndex = 0;
  let activeTheme = "all";
  let thumbTimer = 0;

  /* ----- shelf read-out ----- */

  let currentMarker = null;
  let lastBook = readLastBook();

  function renderSpecimen() {
    const preset = SPECIMENS[specimenIndex];
    engine.showSpecimen(preset);
    $("#specimen-name").textContent = preset.specimen[getLang()];
    $("#specimen-craft").textContent = t(preset.note);
    $("#specimen-choice").setAttribute("aria-label", t("Read a sample of {title}", { title: preset.specimen[getLang()] }));
  }

  function present(direction = 0) {
    if (store.books.length || dialog.open) return;
    if (direction) {
      audio.playCue("navigate");
      specimenIndex = (specimenIndex + direction + SPECIMENS.length) % SPECIMENS.length;
      renderSpecimen();
    } else {
      setPresetTheme("all");
      choosePreset(SPECIMENS[specimenIndex].id);
      openNewBookDialog();
    }
  }

  // A small index of the actual bindings. Hovering doesn't move the room
  // or change the book that will open on the next visit.
  const proof = h("span", { class: "marker-proof", hidden: true, "aria-hidden": "true" });
  markers.after(proof);
  const previews = jackets(proof);
  let proofTimer = 0;
  function hideProof() {
    clearTimeout(proofTimer);
    previews.clear();
    proof.hidden = true;
  }
  function showProof(marker) {
    if (!marker?.classList.contains("marker")) return;
    clearTimeout(proofTimer);
    proofTimer = setTimeout(() => {
      if (browseUi.inert || !marker.isConnected || !marker.offsetWidth || document.querySelector("dialog[open]")) return;
      const n = Number(marker.dataset.index);
      const book = store.books[n];
      if (!book) return;
      const { place, favorite } = readTrail(book.id);
      const resume = place?.index > 0 && book.pages.some((page) => page.id === place.source);
      const position = resume ? Math.min(100, Math.round((place.index + 1) / place.total * 100)) : 0;
      const jacket = h("span", { class: "catalog-cover", style: {
        backgroundColor: book.material.color, "--page": position + "%"
      } });
      previews.clear();
      proof.replaceChildren(jacket, h("span", { class: "marker-info" },
        h("small", { text: [pad(n + 1) + " / " + pad(store.books.length), position && position + "%", favorite && "★"].filter(Boolean).join("  ·  ") }),
        h("strong", { text: book.title }),
        h("span", { text: book.author || bindingLabel(book) })
      ));
      proof.hidden = false;
      const box = marker.getBoundingClientRect();
      const shift = markers.parentElement.getBoundingClientRect().right - box.x - (box.width + proof.offsetWidth) / 2;
      proof.style.right = Math.round(Math.max(0, shift)) + "px";
      previews.show(jacket, book);
    }, proof.hidden ? 180 : 45);
  }
  markers.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "touch" && !event.buttons) showProof(event.target);
  });
  markers.addEventListener("focusin", (event) => {
    if (event.target.matches(":focus-visible")) showProof(event.target);
  });
  for (const event of ["pointerleave", "focusout", "pointerdown"]) markers.addEventListener(event, hideProof);
  markers.addEventListener("scroll", () => {
    hideProof();
    const focused = markers.querySelector(":focus-visible");
    if (focused) showProof(focused);
  });
  window.addEventListener("resize", hideProof);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") hideProof(); });

  function renderMarkers() {
    hideProof();
    currentMarker = null;
    markers.replaceChildren(...store.books.map((book, index) => h("button", {
      class: "marker",
      type: "button",
      role: "tab",
      dataset: { index },
      style: {
        "--cloth": book.material.binding === "full" ? book.material.color : book.material.second || book.material.color,
        "--foil": book.foil.color, "--trim": Math.round(trimScale(book) * 14) + "px",
        "--bulk": Math.round(book.structure.bulk * 3 + 7) + "px"
      },
      "aria-label": t("Select {title}", { title: book.title }),
      "aria-selected": "false",
      tabIndex: -1,
      onclick: (event) => engine.select(index, event.currentTarget)
    })));
  }

  function renderSelection() {
    const count = store.books.length;
    const index = engine.selectedIndex;
    const book = store.books[index];
    const empty = count === 0;
    emptyState.hidden = !empty;
    $("#experience").classList.toggle("is-empty", empty);
    if (empty) renderSpecimen();
    browseUi.hidden = empty;
    shelfTools.hidden = empty;
    for (const name of ["covers", "spines"]) {
      $(`#layout-${name}`).setAttribute("aria-pressed", String(name === engine.room.layout));
    }
    libraryCount.textContent = empty
      ? t("An empty shelf")
      : t(count === 1 ? "1 volume on your shelf" : "{n} volumes on your shelf", { n: count });
    bindingLabelElement.textContent = book ? bindingLabel(book) : " ";
    if (!book) return;
    // Keep the volume, not its position: reordering and import can move it.
    if (lastBook !== book.id) {
      lastBook = book.id;
      if (store.persistent) rememberBook(lastBook);
    }
    counter.textContent = `${pad(index + 1)} / ${pad(count)}`;
    selectionTitle.textContent = book.title;
    selectionNote.textContent = [
      book.author ? t("by {author}", { author: book.author }) : null,
      bindingLabel(book)
    ].filter(Boolean).join("  ·  ");
    const { place, favorite: treasured } = readTrail(book.id);
    selectionTitle.classList.toggle("is-favorite", treasured);
    favorite.setAttribute("aria-pressed", String(treasured));
    favorite.textContent = favoriteLabel(treasured);
    const resume = place && place.index > 0 && book.pages.some((page) => page.id === place.source);
    readButton.querySelector("span").textContent = t(resume ? "Resume" : "Read");
    readButton.setAttribute("aria-label", t(resume ? "Resume {title}" : "Read {title}", { title: book.title }));
    const position = resume ? (place.index + 1) / place.total : 0;
    readButton.classList.toggle("has-place", Boolean(resume));
    readButton.style.setProperty("--fraction", String(Math.min(position, 1)));
    inspectButton.setAttribute("aria-label", t("Open {title} in the atelier", { title: book.title }));
    previousButton.hidden = nextButton.hidden = markers.hidden = count === 1;
    previousButton.disabled = index <= 0;
    nextButton.disabled = index >= count - 1;
    const marker = markers.children[index];
    if (marker && currentMarker !== marker) {
      currentMarker?.setAttribute("aria-selected", "false");
      if (currentMarker) currentMarker.tabIndex = -1;
      marker.setAttribute("aria-selected", "true");
      marker.tabIndex = 0;
      if (markers.scrollWidth > markers.clientWidth) {
        marker.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      currentMarker = marker;
    }
  }

  function refresh() {
    renderMarkers();
    renderSelection();
    renderNotices();
  }

  /* ----- begin a book ----- */

  // All designs preview the same sheet. A keystroke must not reshuffle
  // the paper fibres or the contour map under the lettering.
  let sheetSeed = createBook().seed;
  function sampleBook(presetId) {
    const preset = getPreset(presetId);
    const typedTitle = nameInput.value.trim();
    const typedAuthor = authorInput.value.trim();
    const zh = getLang() === "zh";
    const title = typedTitle || (zh ? preset.specimen?.zh : preset.specimen?.en) || t("Untitled");
    const author = typedTitle
      ? typedAuthor
      : (typedAuthor || (zh ? preset.specimen?.authorZh : preset.specimen?.authorEn) || "");
    return { ...createBook({ presetId, title, author }), seed: sheetSeed };
  }

  // The preset covers are painted in idle time after the shelf is up (a
  // couple of milliseconds each, twenty-odd of them), not when the dialog
  // opens; they are painted again once the cover faces have arrived.
  let pendingThumbs = [];
  let thumbsIdle = 0;
  let thumbsRetry = 0;
  let thumbFonts = false;

  function paintThumb(canvas) {
    drawCoverThumb(canvas, sampleBook(canvas.dataset.preset));
  }

  // The large impression always carries the actual text and grain which
  // will be bound. Only the gallery below uses sample names on empty fields.
  function draftBook() {
    const book = createBook({
      presetId: chosenPreset,
      title: nameInput.value.trim() || t("Untitled"),
      author: authorInput.value
    });
    book.seed = sheetSeed;
    return book;
  }

  let proofRequest = 0;
  function printProof() {
    if (!dialog.open || proofRequest) return;
    proofRequest = requestAnimationFrame(() => {
      proofRequest = 0;
      if (dialog.open) drawCoverThumb(coverProof, draftBook(), printProof);
    });
  }

  let thumbsQueued = false;

  function queuePresetThumbs() {
    thumbsQueued = true;
    pendingThumbs = [...presetGrid.querySelectorAll("button:not([hidden]) canvas")];
    const chosen = pendingThumbs.findIndex((canvas) => canvas.dataset.preset === chosenPreset);
    if (chosen > 0) pendingThumbs.unshift(...pendingThumbs.splice(chosen, 1));
    scheduleThumbs();
  }

  function scheduleThumbs() {
    if (thumbsIdle || !pendingThumbs.length) return;
    if (dialog.open) {
      thumbsIdle = requestAnimationFrame(() => {
        const end = performance.now() + 6;
        paintThumbsIdle({ timeRemaining: () => end - performance.now() });
      });
    } else thumbsIdle = whenIdle(paintThumbsIdle, 3000);
  }

  function paintThumbsIdle(deadline) {
    thumbsIdle = 0;
    if (!pendingThumbs.length) return;
    // Idle callbacks can also run while the shelf waits for a distant book.
    // Leave that time to the binding the reader is actually approaching.
    if (!dialog.open && engine.mode !== "hero") {
      pendingThumbs = [];
      thumbsQueued = false;
      return;
    }
    if (!dialog.open && engine.shelfMoving) {
      thumbsRetry = setTimeout(scheduleThumbs, 300);
      return;
    }
    // A cover is several milliseconds (more for the first of a pattern):
    // never more than two in one quiet moment.
    for (let painted = 0; pendingThumbs.length && painted < 2; painted += 1) {
      if (painted && (deadline.didTimeout || deadline.timeRemaining() < (dialog.open ? 1 : 12))) break;
      paintThumb(pendingThumbs.shift());
    }
    if (pendingThumbs.length) scheduleThumbs();
    else loadThumbFonts();
  }

  function loadThumbFonts() {
    if (thumbFonts) return;
    thumbFonts = true;
    const samples = PRESETS.map((preset) => sampleBook(preset.id));
    ensureFonts(samples.flatMap(coverFontRuns)).then((loaded) => {
      if (loaded) {
        printProof();
        queuePresetThumbs();
      }
    });
  }

  function refreshSamples() {
    clearTimeout(thumbTimer);
    thumbFonts = false;
    queuePresetThumbs();
    loadThumbFonts();
  }

  function resolvePresetFoilColor(preset) {
    if (preset.foil && typeof preset.foil === "object") {
      return preset.foil.color || getFoil(preset.foil.preset).color;
    }
    return getFoil(preset.foil).color;
  }

  function choosePreset(id) {
    const preset = getPreset(id);
    chosenPreset = preset.id;
    proofIndex.textContent = `${pad(PRESETS.indexOf(preset) + 1)} / ${pad(PRESETS.length)}`;
    proofLabel.textContent = t(preset.label);
    coverProof.parentElement.dataset.rounded = String(preset.structure?.corners === "rounded");
    printProof();
    presetGrid.querySelectorAll("[role='radio']").forEach((button) => {
      const checked = button.dataset.value === chosenPreset;
      button.setAttribute("aria-checked", String(checked));
      button.tabIndex = checked ? 0 : -1;
    });
    presetNote.textContent = t(preset.note);
    if (presetSwatches) {
      const foilColor = resolvePresetFoilColor(preset);
      const foilObj = typeof preset.foil === "object" ? getFoil(preset.foil.preset) : getFoil(preset.foil);
      const metal = (preset.foil?.metalness ?? foilObj.metalness) > 0.5;
      const matDot = h("i", { class: "preset-swatch" });
      matDot.style.setProperty("--swatch", preset.material.color);
      const foilDot = h("i", { class: `preset-swatch${metal ? " preset-swatch--metal" : ""}` });
      foilDot.style.setProperty("--swatch", foilColor);
      presetSwatches.replaceChildren(matDot, foilDot);
    }
    if (presetTags) {
      presetTags.replaceChildren(...(preset.tags || []).map((tag) => h("span", { class: "preset-tag", text: t(tag) })));
    }
  }

  function setPresetTheme(themeId) {
    activeTheme = themeId;
    const theme = PRESET_THEMES.find((item) => item.id === themeId) || PRESET_THEMES[0];
    presetThemes?.querySelectorAll("[role='tab']").forEach((button) => {
      const selected = button.dataset.theme === theme.id;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    const filtered = theme.id !== "all";
    presetGrid.dataset.filtered = String(filtered);
    let firstVisible = null;
    let chosenVisible = false;
    presetGrid.querySelectorAll("[role='radio']").forEach((button) => {
      const visible = !filtered || button.dataset.theme === theme.id;
      button.hidden = !visible;
      if (visible && !firstVisible) firstVisible = button.dataset.value;
      if (visible && button.dataset.value === chosenPreset) chosenVisible = true;
    });
    if (!chosenVisible && firstVisible) choosePreset(firstVisible);
    if (dialog.open) {
      revealPreset();
      refreshSamples();
    }
  }

  function revealPreset() {
    const tile = presetGrid.querySelector('[aria-checked="true"]');
    if (tile) presetGrid.scrollTop = Math.max(0, tile.offsetTop - 10);
  }

  function buildThemeTabs() {
    if (!presetThemes) return;
    presetThemes.replaceChildren(...PRESET_THEMES.map((theme) => h("button", {
      type: "button",
      role: "tab",
      class: "preset-theme-btn",
      dataset: { theme: theme.id },
      "aria-selected": String(theme.id === activeTheme),
      tabIndex: theme.id === activeTheme ? 0 : -1,
      text: t(theme.label),
      title: t(theme.subtitle),
      onclick: () => {
        audio.playCue("tap");
        setPresetTheme(theme.id);
      }
    })));
  }

  function buildPresetGrid() {
    thumbFonts = false;
    thumbsQueued = false;
    buildThemeTabs();
    presetGrid.replaceChildren(...PRESETS.map((preset) => {
      const canvas = h("canvas", { class: "tile__art", width: 192, height: 288, dataset: { preset: preset.id } });
      return h("button", {
        type: "button",
        role: "radio",
        class: "tile",
        title: t(preset.note),
        dataset: {
          value: preset.id,
          theme: preset.theme || "gallery",
          rounded: String(preset.structure?.corners === "rounded")
        },
        onclick: () => {
          audio.playCue("tap");
          choosePreset(preset.id);
        }
      }, h("span", { class: "tile__frame" }, canvas), h("span", { text: t(preset.label) }));
    }));
    setPresetTheme(activeTheme);
  }

  function wirePresetGrid() {
    presetGrid.addEventListener("keydown", (event) => {
      if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(event.key)) return;
      const buttons = [...presetGrid.querySelectorAll("[role='radio']")].filter((b) => !b.hidden);
      const index = buttons.indexOf(document.activeElement);
      if (index < 0) return;
      // Measure the actual columns, including narrow and filtered galleries.
      let cols = 1;
      const firstTop = buttons[0]?.offsetTop ?? 0;
      for (let i = 1; i < buttons.length; i += 1) {
        if (Math.abs(buttons[i].offsetTop - firstTop) < 4) cols += 1;
        else break;
      }
      const delta = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[event.key];
      event.preventDefault();
      const nextIndex = (index + delta + buttons.length) % buttons.length;
      const next = buttons[nextIndex];
      next.focus();
      next.click();
    });
  }

  function openNewBookDialog(source = null) {
    if (engine.mode !== "hero" || dialog.open) return;
    audio.unlock();
    manuscript = source?.parsed;
    nameInput.value = manuscript ? manuscriptTitle(source.file, manuscript) : "";
    $("#new-book-title").textContent = t(manuscript ? "Bind a manuscript" : "Begin a book");
    choosePreset(chosenPreset);
    dialog.returnValue = "cancel";
    const touch = matchMedia("(pointer: coarse)").matches;
    // A software keyboard would conceal most of the gallery on arrival.
    const first = touch ? $("#new-book-cancel") : nameInput;
    first.setAttribute("autofocus", "");
    dialog.showModal();
    first.removeAttribute("autofocus");
    revealPreset();
    printProof();
    engine.prepareFirstBook();
    clearTimeout(thumbsRetry);
    if (!thumbsQueued || manuscript) refreshSamples();
    else scheduleThumbs();
    loadThumbFonts();
    if (!touch) nameInput.focus({ preventScroll: true });
  }

  function createFromDialog() {
    const volume = draftBook();
    if (manuscript) insertManuscript(volume, manuscript.sections, { fresh: true });
    addToShelf(volume, { open: true });
  }

  /** Put a book on the shelf next to the current one and select it. */
  function addToShelf(book, { open = false, read = false, from = null } = {}) {
    const index = store.books.length ? engine.selectedIndex + 1 : 0;
    if (!store.add(book, index)) return null;
    engine.addBook(book, index, { from });
    refresh();
    engine.select(index);
    renderSelection();
    if (open || read) setTimeout(() => {
      if (store.books[engine.selectedIndex] === book && !document.querySelector("dialog[open]") && engine.available) {
        engine.openDetail(read ? readButton : inspectButton, { read });
      }
    }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 620);
    return book;
  }

  function samples() {
    if (engine.mode !== "hero" || store.frozen || !engine.available || document.querySelector("dialog[open]")) return;
    audio.unlock();
    engine.prepareFirstBook();
    previewEditions(specimenIndex, store.books, (edition) => {
      if (store.frozen || !engine.available || engine.mode !== "hero") return;
      addToShelf(edition, { read: true });
    });
  }

  /* ----- duplicate / delete ----- */

  function duplicateSelected() {
    const book = store.books[engine.selectedIndex];
    if (!book || engine.mode !== "hero") return;
    const copy = addToShelf(duplicateBook(book), { from: book.id });
    if (copy) toast(t("Made a copy: {title}", { title: copy.title }));
  }

  async function deleteSelected() {
    const book = store.books[engine.selectedIndex];
    if (!book || engine.mode !== "hero") return;
    const { clips, marks } = readTrail(book.id);
    const confirmed = await confirmDialog({
      title: t("Delete this book?"),
      text: t(clips.length || marks.length
        ? "“{title}” will be deleted with all its pages, bookmarks and notes. This cannot be undone."
        : "“{title}” will be removed from your shelf, with its cover and all of its pages. This cannot be undone.", { title: book.title }),
      accept: t("Delete book")
    });
    if (!confirmed) return;
    try {
      if (!await store.remove(book.id)) return;
      forgetTrail(book.id);
      refresh();
      toast(t("Deleted “{title}”.", { title: book.title }));
    } catch (error) {
      toast(t("Could not delete this book. It remains on your shelf."));
    }
  }

  /* ----- export / import ----- */

  function exportSelected() {
    const book = store.books[engine.selectedIndex];
    if (book) exportFolio([book]);
  }

  async function exportLibrary() {
    const complete = await exportFolio(store.books, {
      room: engine.room, selection: engine.selectedIndex, incomplete: Boolean(store.readError)
    });
    if (complete) {
      writeBackup({ at: Date.now() });
      renderNotices();
    }
  }

  /* ----- notices: books not being kept, a backup worth making ----- */

  const BACKUP_KEY = "folio-atelier-backup";
  const DAY = 86_400_000;
  const BACKUP_AFTER = 7 * DAY;
  const readBackup = () => {
    try { return JSON.parse(localStorage.getItem(BACKUP_KEY)) || {}; } catch (error) { return {}; }
  };
  const writeBackup = (patch) => {
    try { localStorage.setItem(BACKUP_KEY, JSON.stringify({ ...readBackup(), ...patch })); } catch (error) { /* private mode */ }
  };

  function sinceText(time) {
    const days = Math.max(1, Math.round((Date.now() - time) / DAY));
    try {
      return new Intl.RelativeTimeFormat(getLang() === "zh" ? "zh-CN" : "en", { numeric: "auto" }).format(-days, "day");
    } catch (error) {
      return t("{n} days ago", { n: days });
    }
  }

  function showBackupTip(on) {
    if (backupTip.hidden) return;
    backupTip.setAttribute("aria-expanded", String(on));
    noticeLine.classList.toggle("is-unfolded", on);
    if (on) noticeLine.querySelector("button")?.focus({ preventScroll: true });
  }

  backupTip.addEventListener("click", () => showBackupTip(backupTip.getAttribute("aria-expanded") !== "true"));

  function renderNotices() {
    if (store.hasFailedSaves) {
      notice("unsaved", {
        tone: "error",
        text: t("Some books have unsaved changes. Retry or export a copy before leaving."),
        actions: [
          { label: t("Try again"), onClick: () => store.retry() },
          { label: t("Export all"), onClick: exportLibrary }
        ]
      });
    } else clearNotice("unsaved");
    if (store.readError) {
      notice("library", {
        tone: "error",
        text: t(store.deferredDrafts
          ? "The library could not be read. Unsaved drafts are kept until it loads again."
          : "Some books could not be read. Their original files are unchanged."),
        actions: [{ label: t("Reload"), onClick: () => location.reload() }]
      });
    }
    if (!store.persistent) {
      notice("storage", {
        tone: "warn",
        text: benchmarkShelf ? t("Performance test on a temporary shelf.")
          : t("This browser is not letting the atelier save. Books made now last until the tab closes; export them to keep them."),
        actions: store.books.length ? [{ label: t("Export all"), onClick: exportLibrary }] : []
      });
      return;
    }
    // A gentle reminder once a week of edits has gone by without a backup.
    const backup = readBackup();
    const books = store.books;
    const edited = Math.max(0, ...books.map((book) => book.updatedAt || book.createdAt || 0));
    const since = backup.at || Math.min(...books.map((book) => book.createdAt || Date.now()));
    const due = books.length && !store.readError && edited > (backup.at || 0)
      && Date.now() - since > BACKUP_AFTER && Date.now() > (backup.snooze || 0);
    if (!due) {
      showBackupTip(false);
      backupTip.hidden = true;
      clearNotice("backup");
      return;
    }
    backupTip.hidden = false;
    notice("backup", {
      tone: "quiet",
      text: backup.at
        ? t("Your books were last exported {when}. Clearing site data would remove them.", { when: sinceText(backup.at) })
        : t("Your books live only in this browser. Export a copy to keep them safe."),
      actions: [
        { label: t("Export all"), onClick: exportLibrary },
        {
          label: t("Not now"),
          onClick: () => {
            writeBackup({ snooze: Date.now() + 3 * DAY });
            renderNotices();
          }
        }
      ]
    });
  }

  async function importBook() {
    if (engine.mode !== "hero") return;
    const file = await pickFile(importInput);
    if (!file || store.frozen || engine.mode !== "hero") return;
    if (isManuscript(file.name)) {
      const parsed = await reviewManuscript(file, "Choose binding");
      if (!parsed || store.frozen || !engine.available) return;
      if (!store.books.length) {
        setPresetTheme("all");
        choosePreset(SPECIMENS[specimenIndex].id);
      }
      openNewBookDialog({ file, parsed });
      return;
    }
    const imported = await importFolio(file, store, engine);
    if (!imported) return;
    const { books, room, index, selected } = imported;
    engine.addVolumes(index, books.length);
    if (room) {
      engine.setRoom(room);
      saveRoom();
    }
    refresh();
    engine.select(index + selected);
    renderSelection();
  }

  /* ----- the catalogue ----- */

  const findButton = $("#find-book");
  function openFinder() {
    if (engine.mode !== "hero" || !store.books.length || store.frozen || !engine.available) return;
    setRoomPanel(false);
    const from = engine.selectedIndex;
    openCatalog({
      from,
      samples,
      preview: (index) => engine.select(index, findButton),
      onFavorite: renderSelection,
      onChoose: (match, read) => {
        engine.select(match.index, findButton);
        renderSelection();
        if (read) engine.openDetail(findButton, { read, passage: match.hit });
      }
    });
  }
  findButton.addEventListener("click", openFinder);
  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || engine.mode !== "hero" || document.querySelector("dialog[open]")) return;
    const typing = event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable='true']");
    const shortcut = (event.key === "/" && !typing) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k");
    if (!shortcut) return;
    event.preventDefault();
    openFinder();
  });
  favorite.addEventListener("click", () => {
    const book = store.books[engine.selectedIndex];
    if (!book || engine.mode !== "hero" || store.frozen) return;
    toast(toggleFavorite(book));
    renderSelection();
  });

  /* ----- the room: shelf and light, kept for this library ----- */

  const roomButton = $("#room-button");
  const roomPanel = $("#room-panel");
  const saveRoom = () => rememberRoom(engine.room);
  for (const name of ["covers", "spines"]) {
    $(`#layout-${name}`).addEventListener("click", () => {
      if (engine.room.layout === name) return;
      engine.setRoom({ layout: name });
      saveRoom();
      renderSelection();
    });
  }

  function renderRoomPanel() {
    roomPanel.replaceChildren(
      segmented({
        label: "Shelf", value: engine.room.shelf,
        options: [
          { id: "walnut", label: "Walnut" }, { id: "oak", label: "Oak" }, { id: "white", label: "Painted" },
          { id: "steel", label: "Steel" }, { id: "ledge", label: "Ledge" }
        ],
        onChange: (value) => { engine.setRoom({ shelf: value }); saveRoom(); }
      }),
      segmented({
        label: "Lighting", value: engine.room.light,
        options: [
          { id: "studio", label: "Studio" }, { id: "morning", label: "Morning" },
          { id: "golden", label: "Golden" }, { id: "night", label: "Night" }
        ],
        onChange: (value) => { engine.setRoom({ light: value }); saveRoom(); }
      }),
      toggle({
        label: "Celestial bookends",
        value: engine.room.bookends,
        onChange: (value) => { engine.setRoom({ bookends: value }); saveRoom(); }
      }),
      toggle({
        label: "Follow the book",
        value: engine.room.follow,
        onChange: (value) => { engine.setRoom({ follow: value }); saveRoom(); }
      }),
      h("p", { class: "room-panel__hint", text: t("When on, the walls and the light take their colours from the book in view.") })
    );
  }

  function setRoomPanel(open) {
    roomPanel.hidden = !open;
    roomButton.setAttribute("aria-expanded", String(open));
    if (open) renderRoomPanel();
  }

  function setVolumeActions(open) {
    volumeActions.hidden = !open;
    volumeOptions.setAttribute("aria-expanded", String(open));
  }

  volumeOptions.addEventListener("click", () => setVolumeActions(volumeActions.hidden));
  volumeActions.addEventListener("click", () => {
    setVolumeActions(false);
    volumeOptions.focus({ preventScroll: true });
  }, true);
  roomButton.addEventListener("click", (event) => {
    const opening = roomPanel.hidden;
    setRoomPanel(opening);
    if (!opening && event.detail) roomButton.blur();
  });
  function dismissPanels(event) {
    if (!noticeLine.contains(event.target) && !backupTip.contains(event.target)) showBackupTip(false);
    if (!roomPanel.hidden && !roomPanel.contains(event.target) && !roomButton.contains(event.target)) setRoomPanel(false);
    if (!volumeActions.hidden && !volumeActions.contains(event.target) && !volumeOptions.contains(event.target)) setVolumeActions(false);
  }
  document.addEventListener("pointerdown", dismissPanels);
  document.addEventListener("focusin", dismissPanels);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && backupTip.getAttribute("aria-expanded") === "true") {
      showBackupTip(false);
      backupTip.focus();
    }
    if (event.key === "Escape" && !volumeActions.hidden) {
      setVolumeActions(false);
      volumeOptions.focus();
    }
    if (event.key === "Escape" && !roomPanel.hidden) {
      setRoomPanel(false);
      roomButton.focus();
    }
  });

  /* ----- wiring ----- */

  store.on("remove", ({ index }) => engine.removeBook(index));
  store.on("save-state", renderNotices);
  buildPresetGrid();
  wirePresetGrid();
  wireThemeKeys(presetThemes);
  // Only pre-paint the 29 new-book thumbnails on an empty shelf; populated
  // libraries paint them on demand when the reader opens the New Book dialog.
  setTimeout(() => { if (!thumbsQueued && !store.books.length) queuePresetThumbs(); }, 2500);
  dialog.addEventListener("close", () => {
    clearTimeout(thumbTimer);
    clearTimeout(thumbsRetry);
    manuscript = null;
    nameInput.value = "";
    if (dialog.returnValue === "create") sheetSeed = createBook().seed;
    thumbFonts = false;
    thumbsQueued = false;
    pendingThumbs = [];
  });
  $("#create-first").addEventListener("click", () => present());
  $("#specimen-choice").addEventListener("click", samples);
  $("#specimen-prev").addEventListener("click", () => present(-1));
  $("#specimen-next").addEventListener("click", () => present(1));
  $("#new-book").addEventListener("click", () => openNewBookDialog());
  $("#import-first").addEventListener("click", importBook);
  $("#import-book").addEventListener("click", importBook);
  $("#export-library").addEventListener("click", exportLibrary);
  $("#duplicate-book").addEventListener("click", duplicateSelected);
  $("#delete-book").addEventListener("click", deleteSelected);
  $("#export-book").addEventListener("click", exportSelected);
  $("#new-book-cancel").addEventListener("click", () => dialog.close("cancel"));
  previousButton.addEventListener("click", () => engine.navigate(-1, previousButton));
  nextButton.addEventListener("click", () => engine.navigate(1, nextButton));
  inspectButton.addEventListener("click", () => engine.openDetail(inspectButton));
  readButton.addEventListener("click", () => engine.openDetail(readButton, { read: true }));
  markers.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    let index = engine.selectedIndex;
    if (event.key === "ArrowLeft") index -= 1;
    else if (event.key === "ArrowRight") index += 1;
    else if (event.key === "Home") index = 0;
    else if (event.key === "End") index = store.books.length - 1;
    else return;
    event.preventDefault();
    const marker = markers.children[index];
    if (marker) {
      engine.select(index, marker);
      marker.focus({ preventScroll: true });
    }
  });
  markers.addEventListener("wheel", (event) => {
    if (markers.scrollWidth <= markers.clientWidth || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    event.preventDefault();
    markers.scrollLeft += event.deltaY;
  }, { passive: false });
  [nameInput, authorInput].forEach((input) => input.addEventListener("input", () => {
    printProof();
    clearTimeout(thumbTimer);
    thumbTimer = setTimeout(refreshSamples, 120);
  }));
  form.addEventListener("submit", (event) => {
    if (event.submitter?.value !== "create") return;
    event.preventDefault();
    dialog.close("create");
    createFromDialog();
  });

  store.on("change", ({ book }) => {
    // Returning to the shelf refreshes all its controls in one pass.
    if (!browseUi.inert && store.books[engine.selectedIndex] === book) renderSelection();
  });

  renderNotices();

  return {
    present,
    refresh,
    renderSelection,
    relocalize() {
      renderNotices();
      if (!roomPanel.hidden) renderRoomPanel();
      buildPresetGrid();
      if (!store.books.length || dialog.open) queuePresetThumbs();
      choosePreset(chosenPreset);
      refresh();
    },
    setInteractive(active) {
      browseUi.inert = !active;
      shelfTools.inert = !active;
      if (!active) {
        hideProof();
        setRoomPanel(false);
        setVolumeActions(false);
        showBackupTip(false);
      }
      emptyState.inert = !active;
    }
  };
}
