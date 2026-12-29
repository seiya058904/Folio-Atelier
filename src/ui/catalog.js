// A cover wall when browsing, a list of passages when searching. Its
// actions work with either the physical shelf or the text-only library.
import { ensureFonts } from "../data/fonts.js";
import { t } from "../i18n.js";
import { catalog } from "../state/catalog.js";
import { coverFontRuns, bindingLabel } from "../state/schema.js";
import { readTrail, saveTrail } from "../state/reading.js";
import { h, icon } from "./dom.js";
import { coverThumbKey, drawCoverThumb } from "./thumbs.js";

const $ = (selector) => document.querySelector(selector);
const star = "m8 1.6 2.1 4.2 4.6.7-3.4 3.2.8 4.6L8 12.1l-4.1 2.2.8-4.6-3.4-3.2 4.6-.7Z";
const pages = "M8 4q-3-2-7-1.7v10Q5 12 8 14q3-2 7-1.7v-10Q11 2 8 4v10";

export const favoriteLabel = (on) => t(on ? "Remove from favorites" : "Add to favorites");
export function toggleFavorite(book) {
  const { favorite, time } = readTrail(book.id);
  // A star can be given to an unread book. It doesn't move the bookmark.
  if (!saveTrail(book.id, { favorite: !favorite }, time)) return t("Reading changes are only kept for this visit.");
  return t(favorite ? "Removed from favorites" : "Added to favorites");
}

function marked(text, query) {
  const at = text.toLowerCase().indexOf(query.toLowerCase());
  if (!query || at < 0) return [text];
  return [text.slice(0, at), h("mark", { text: text.slice(at, at + query.length) }), text.slice(at + query.length)];
}

function excerpt(hit, query) {
  const { at, words } = hit;
  const left = Math.max(0, at - 22), right = at + query.length + 44;
  return [
    h("b", { text: t(hit.clip ? "In a note" : "In the text") }), "  ",
    left ? "…" : "", ...marked(words.slice(left, right), query), right < words.length ? "…" : ""
  ];
}

export function jackets(root) {
  const visible = new Set(), queue = new Set(), cache = new Map();
  const cards = new WeakMap();
  let frame = 0;
  const schedule = (slot) => {
    if (!visible.has(slot) || !slot.isConnected) return;
    queue.add(slot);
    if (!frame) frame = requestAnimationFrame(process);
  };
  function process() {
    frame = 0;
    const budget = performance.now() + 6;
    for (const slot of queue) {
      queue.delete(slot);
      if (!visible.has(slot)) continue;
      const book = cards.get(slot);
      const key = coverThumbKey(book);
      let entry = cache.get(book.id);
      if (!entry || entry.key !== key) {
        const canvas = h("canvas", { width: 216, height: 324, "aria-hidden": "true" });
        const refresh = () => {
          if (cache.get(book.id)?.canvas === canvas) cache.delete(book.id);
          for (const current of visible) if (cards.get(current) === book) schedule(current);
        };
        drawCoverThumb(canvas, book, refresh);
        ensureFonts(coverFontRuns(book)).then((loaded) => { if (loaded) refresh(); });
        entry = { canvas, key };
      }
      cache.delete(book.id);
      cache.set(book.id, entry);
      if (cache.size > 36) {
        const oldest = cache.keys().next().value;
        const evicted = cache.get(oldest);
        if (evicted?.canvas) evicted.canvas.width = evicted.canvas.height = 1;
        cache.delete(oldest);
      }
      if (slot.firstChild !== entry.canvas) slot.replaceChildren(entry.canvas);
      if (performance.now() >= budget) break;
    }
    if (queue.size && !frame) frame = requestAnimationFrame(process);
  }
  const observer = new IntersectionObserver((changes) => {
    for (const { target, isIntersecting } of changes) {
      if (isIntersecting && target.isConnected) {
        visible.add(target);
        schedule(target);
      } else {
        visible.delete(target);
        queue.delete(target);
      }
    }
  }, { root, rootMargin: "60px" });
  return {
    show(slot, book) {
      cards.set(slot, book);
      observer.observe(slot);
    },
    clear() {
      observer.disconnect();
      visible.clear();
      queue.clear();
    }
  };
}

export function createCatalog(store) {
  const dialog = $("#finder"), input = $("#finder-input"), list = $("#finder-results");
  const clear = $("#finder-clear"), close = $("#finder-close"), tabs = $("#catalog-tabs");
  const empty = $("#finder-empty"), count = $("#catalog-count"), message = $(".catalog-message");
  const covers = jackets(list);
  const samples = $("#browse-editions");
  const launch = $("#find-book");
  let options, matches, active, timer, feedbackTimer, filter, query;

  function tell(text) {
    message.hidden = false;
    message.textContent = text;
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => { message.hidden = true; }, 2100);
  }

  function finish(position, read = false) {
    if (!dialog.open) return;
    const match = matches[position];
    dialog.close();
    covers.clear();
    launch.setAttribute("aria-expanded", "false");
    clearTimeout(timer);
    if (store.frozen) return;
    if (match) options.onChoose(match, read || options.plain);
    else options.preview?.(options.from);
  }

  function select(position, focus = false, preview = false) {
    if (!matches.length) return;
    active = Math.max(0, Math.min(matches.length - 1, position));
    const row = list.children[active];
    const old = list.querySelector(".is-current");
    if (old && old !== row) {
      old.classList.remove("is-current");
      old.querySelectorAll("button").forEach((el) => { el.tabIndex = -1; });
    }
    row.classList.add("is-current");
    row.querySelectorAll("button").forEach((el) => { el.tabIndex = 0; });
    if (focus) row.firstElementChild.focus({ preventScroll: true });
    if (focus || preview) row.scrollIntoView({ block: "nearest" });
    if (preview) options.preview?.(matches[active].index);
  }

  function result(match, position) {
    const { book, hit, trail, meta } = match;
    const place = trail.place;
    const resume = place?.index && book.pages.some((page) => page.id === place.source);
    const fraction = resume ? Math.min(1, (place.index + 1) / place.total) : 0;
    const shelf = t(options.plain ? "Read {title}" : "Show {title} on shelf", { title: book.title });
    const jacket = h("span", { class: "catalog-cover", style: {
      backgroundColor: book.material.color, "--page": fraction * 100 + "%"
    } });
    covers.show(jacket, book);
    const pick = h("button", {
      type: "button", class: "catalog-pick", title: shelf, tabIndex: -1, onclick: () => finish(position)
    }, jacket, h("span", { class: "catalog-copy" },
      h("span", { class: "finder__title" }, ...marked(book.title, query)),
      h("span", { class: "finder__meta" }, ...(hit ? excerpt(hit, query)
        : marked(meta || book.author || bindingLabel(book), query))),
      h("span", { class: "sr-only", text: options.plain ? t("Text view") : t("Show on shelf") })
    ));

    const action = hit ? t(hit.clip ? "View note" : "Read passage") : t(resume ? "Resume" : "Read");
    const read = h("button", {
      type: "button", class: "catalog-read", tabIndex: -1, disabled: !book.pages.length && !hit?.clip,
      "aria-label": action + " · " + book.title, onclick: () => finish(position, true)
    }, icon(pages), h("span", { text: action }),
    !hit && !!resume && h("small", { text: Math.round(fraction * 100) + "%" }));
    const favorite = h("button", {
      type: "button", class: "catalog-star", tabIndex: -1, onclick() {
        tell(toggleFavorite(book));
        options.onFavorite?.();
        if (filter === "favorites") {
          render();
          if (matches.length) select(position, true);
          else tabs.querySelector("[aria-pressed=true]").focus();
        } else setStar();
      }
    }, icon(star));
    function setStar() {
      favorite.setAttribute("aria-pressed", String(trail.favorite));
      favorite.title = favoriteLabel(trail.favorite);
      favorite.setAttribute("aria-label", favorite.title + " · " + book.title);
    }
    setStar();
    return h("li", { class: "finder__result", onfocusin: () => select(position) },
      pick, h("div", { class: "catalog-actions" }, read, favorite));
  }

  function render(initial = false) {
    clearTimeout(timer);
    query = input.value.trim();
    clear.hidden = !input.value;
    matches = catalog(store.books, query, filter);
    for (const button of tabs.children) button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
    count.textContent = t(matches.length === 1 ? "1 volume" : "{n} volumes", { n: matches.length });
    covers.clear();
    list.classList.toggle("is-search", Boolean(query));
    list.replaceChildren(...matches.map(result));
    list.scrollTop = 0;
    active = -1;
    if (matches.length) {
      const index = initial ? matches.findIndex((item) => item.index === options.from) : 0;
      select(index);
      if (initial && index > 0) list.children[index].scrollIntoView({ block: "nearest" });
    }
    empty.hidden = Boolean(matches.length);
    if (!matches.length) empty.textContent = query
      ? t("No matches in this collection.")
      : t({ recent: "Open a book to start your reading history.", favorites: "Tap a star to keep a favorite here.",
        noted: "Books with bookmarks or notes will appear here." }[filter] || "An empty shelf");
  }

  tabs.addEventListener("click", (event) => {
    const next = event.target.closest("[data-filter]");
    if (!next) return;
    filter = next.dataset.filter;
    render();
  });
  close.addEventListener("click", () => finish());
  samples.addEventListener("click", () => {
    const browse = options.samples;
    finish();
    if (!store.frozen) browse?.();
  });
  clear.addEventListener("click", () => {
    input.value = "";
    render();
    input.focus();
  });
  input.addEventListener("input", () => {
    clear.hidden = !input.value;
    clearTimeout(timer);
    timer = setTimeout(() => render(), 65);
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    finish();
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    clearTimeout(timer);
    covers.clear();
    // Off-screen canvases may hold large personal photographs.
    list.replaceChildren();
    matches = [];
    options = null;
  });
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) finish();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.isComposing || event.altKey || event.shiftKey) return;
    const command = event.metaKey || event.ctrlKey;
    if (command && event.key.toLowerCase() === "k") {
      event.preventDefault();
      input.select();
      return;
    }
    const field = event.target === input;
    if (!field && !list.contains(event.target)) return;
    if (query !== input.value.trim()) render();
    if (!matches.length) return;
    if (event.key === "Enter" && (field || command)) {
      event.preventDefault();
      finish(active, command || Boolean(matches[active].hit));
      return;
    }
    if (command || field && !["ArrowDown", "ArrowUp"].includes(event.key)) return;
    let columns = 1;
    while (list.children[columns]?.offsetTop === list.children[0].offsetTop) columns++;
    const next = { ArrowLeft: active - 1, ArrowRight: active + 1, ArrowUp: active - columns, ArrowDown: active + columns,
      Home: 0, End: matches.length - 1 }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      select(next, !field, true);
    }
  });

  return (config) => {
    if (dialog.open || store.frozen) return;
    options = config;
    samples.hidden = !config.samples;
    input.value = "";
    filter = "all";
    message.hidden = true;
    const first = matchMedia("(pointer: coarse)").matches ? close : input;
    first.setAttribute("autofocus", "");
    dialog.showModal();
    first.removeAttribute("autofocus");
    launch.setAttribute("aria-expanded", "true");
    render(true);
  };
}
