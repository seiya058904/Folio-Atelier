// A transparent modal over the live book. The engine owns the lens and
// projects the marks. The studio retains one model, history and save path.
import { t } from "../i18n.js";
import { alignAxis, movableLayers, resizeLayer } from "../state/placement.js";
import { h, icon, ICONS, toast } from "./dom.js";

const moveMark = "M8 1v14m-2.5-11.5L8 1l2.5 2.5m0 9L8 15l-2.5-2.5M1 8h14M3.5 5.5 1 8l2.5 2.5m9 0L15 8l-2.5-2.5";
const setPosition = (el, p) => {
  const transform = `translate3d(${p.x.toFixed(2)}px,${p.y.toFixed(2)}px,0)`;
  if (el.style.transform !== transform) el.style.transform = transform;
};

export function placementButton(face, { store, book, engine, audio, refresh }) {
  return h("button", {
    class: "place-board", type: "button", dataset: { face },
    onclick: () => {
      if (engine.mode !== "detail" || !book()) return;
      if (!movableLayers(book(), face).length) {
        toast(t("Show some lettering or an ornament first."));
        return;
      }
      place({ face, store, volume: book(), engine, audio, refresh });
    }
  }, icon(moveMark), t("Arrange on the book"), icon(ICONS.chevron));
}

function place({ face, store, volume, engine, audio, refresh }) {
  let layers = movableLayers(volume, face);
  let selected = 0;
  let registration = null;
  let drag = null;
  let pins = [];
  const button = (label, path, onclick) => h("button", {
    type: "button", class: "icon-button", "aria-label": t(label), title: t(label), onclick
  }, icon(path));
  const undo = button("Undo", ICONS.undo, () => history(-1));
  const redo = button("Redo", ICONS.redo, () => history(1));
  const preview = button("Hide marks", "M1 8Q8-2 15 8 8 18 1 8ZM10.4 8a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 1 1 4.8 0Z", () => {
    marks.hidden = !marks.hidden;
    preview.setAttribute("aria-pressed", String(marks.hidden));
  });
  preview.setAttribute("aria-pressed", "false");
  const done = h("button", {
    type: "button", class: "pill-button", text: t("Done"), onclick: () => dialog.close()
  });
  const title = t(face === "front" ? "Cover" : "Back");
  const header = h("header", { class: "place__head" },
    h("h2", { text: t("{face} layout", { face: title }) }), preview, undo, redo, done
  );
  const previous = button("Previous element", "m10 3.5-4.5 4.5 4.5 4.5", () => select(selected - 1));
  const next = button("Next element", ICONS.chevron, () => select(selected + 1));
  const smaller = button("Smaller", "M3 8h10", () => resize(-1));
  const larger = button("Larger", ICONS.plus, () => resize(1));
  const centre = button("Centre across", "M8 1v14M3 5h10v2H3zM5 10h6v2H5z", () => write({ x: 0.5 }));
  const middle = button("Centre down", "M1 8h14M5 3v10h2V3zM10 5v6h2V5z", () => write({ y: 0.5 }));
  const label = h("strong", { "aria-live": "polite" });
  const readout = h("span", {});
  const legend = h("div", { class: "place__label" }, label, readout);
  const tools = h("footer", { class: "place__tools" },
    previous, legend, next, h("i"), smaller, larger, h("i"), centre, middle
  );
  const guideX = h("div", { class: "place__line", hidden: true });
  const guideY = h("div", { class: "place__line", hidden: true });
  const marks = h("div", { class: "place__marks" });
  const dialog = h("dialog", {
    class: "place", id: "place-dialog", "aria-label": t("Arrange on the book")
  }, header, guideX, guideY, marks, tools);

  function frame() {
    return { top: header.getBoundingClientRect().bottom, bottom: tools.getBoundingClientRect().top };
  }

  function sync() {
    undo.disabled = !store.canUndo(volume.id);
    redo.disabled = !store.canRedo(volume.id);
    const layer = layers[selected];
    if (!layer) return;
    const { x, y } = layer.item;
    readout.textContent = `${+(x * 100).toFixed(1)}% · ${+(y * 100).toFixed(1)}%`;
    const [key, min, max] = layer.size;
    smaller.disabled = layer.item[key] <= min;
    larger.disabled = layer.item[key] >= max;
  }

  function select(index) {
    if (drag || !layers.length) return;
    selected = (index + layers.length) % layers.length;
    pins.forEach((pin, i) => pin.setAttribute("aria-pressed", String(i === selected)));
    label.textContent = pins[selected].getAttribute("aria-label");
    sync();
  }

  function rebuild() {
    const focusedPin = marks.contains(document.activeElement);
    pins = layers.map((layer, i) => {
      const text = layer.caption || t(layer.label);
      const pin = h("button", {
        class: "place__pin", type: "button", "aria-label": text, title: text,
        dataset: { layer: layer.id }, onclick: () => select(i), onfocus: () => select(i)
      }, icon(moveMark));
      return pin;
    });
    marks.replaceChildren(...pins);
    select(selected);
    if (registration) draw(registration);
    // Restoring a snapshot replaces the actual focused button. Keep arrow
    // keys, undo and Escape inside the layout even on the next gesture.
    if (dialog.open && !dialog.contains(document.activeElement)) {
      (focusedPin ? pins[selected] : done).focus({ preventScroll: true });
    }
  }

  function draw(transform) {
    registration = transform;
    if (!marks.classList.contains("is-ready")) marks.classList.add("is-ready");
    for (let i = 0; i < pins.length; i++) {
      const { x, y } = layers[i].item;
      setPosition(pins[i], registration.project(x, y));
    }
  }

  function history(direction) {
    if (drag) return;
    store.step(volume.id, direction);
  }

  function write(patch, key) {
    const layer = layers[selected];
    if (!layer || Object.entries(patch).every(([k, v]) => v === layer.item[k])) return;
    // A pause to consider a position does not split a single stroke into
    // several undo steps. A new stroke always takes its own snapshot.
    store.update(volume.id, () => {
      Object.assign(layer.item, patch);
      if ("x" in patch || "y" in patch) delete layer.item.autoPlace;
    }, {
      dirty: [face], key: drag?.token || key, record: !drag?.changed
    });
    if (drag) drag.changed = true;
    if (registration) draw(registration);
    sync();
  }

  function resize(by) {
    if (drag) return;
    write(resizeLayer(layers[selected], by), `size-${face}-${layers[selected].id}`);
  }

  function line(el, a, b) {
    el.hidden = false;
    el.style.width = Math.hypot(a.x - b.x, a.y - b.y) + "px";
    el.style.transform = `translate(${a.x}px,${a.y}px) rotate(${Math.atan2(b.y - a.y, b.x - a.x)}rad)`;
  }

  function move(x, y, snap) {
    const { insetX, insetY, step } = layers[selected];
    const magnets = layers.filter((_, i) => i !== selected);
    const axis = (key) => [0.5, ...magnets.map((entry) => entry.item[key])];
    const a = alignAxis(x, insetX, step, axis("x"), snap ? drag.snapX : 0);
    const b = alignAxis(y, insetY, step, axis("y"), snap ? drag.snapY : 0);
    if ((a.snapped && guideX.hidden) || (b.snapped && guideY.hidden)) audio.playCue("detent");
    if (a.snapped) line(guideX, registration.project(a.value, 0), registration.project(a.value, 1));
    else guideX.hidden = true;
    if (b.snapped) line(guideY, registration.project(0, b.value), registration.project(1, b.value));
    else guideY.hidden = true;
    write({ x: a.value, y: b.value }, `nudge-${face}-${layers[selected].id}`);
  }

  dialog.addEventListener("pointerdown", (event) => {
    if (!registration || marks.hidden || drag || event.button !== 0 || !event.isPrimary) return;
    if (event.target.closest("header, footer")) return;
    const hit = registration.unproject(event.clientX, event.clientY);
    if (!hit) return;
    let index = pins.indexOf(event.target.closest(".place__pin"));
    if (index === -1) {
      if (hit.x < 0 || hit.x > 1 || hit.y < 0 || hit.y > 1) return;
      // A large ornament can be grabbed by the paper around its mark.
      let distance = 0.2;
      layers.forEach(({ item }, i) => {
        const delta = Math.hypot(item.x - hit.x, (item.y - hit.y) * 1.5);
        if (delta < distance) { distance = delta; index = i; }
      });
    }
    if (index < 0) return;
    event.preventDefault();
    select(index);
    const { x, y } = layers[index].item;
    const a = registration.project(0, 0);
    const b = registration.project(1, 1);
    const tolerance = event.pointerType === "mouse" ? 5 : 8;
    drag = {
      ...store.gesture(volume.id), pointer: event.pointerId, changed: false, start: hit, x, y,
      snapX: Math.min(.035, tolerance / Math.abs(a.x - b.x)),
      snapY: Math.min(.025, tolerance / Math.abs(a.y - b.y))
    };
    dialog.setPointerCapture(event.pointerId);
    dialog.classList.add("is-moving");
  });
  dialog.addEventListener("pointermove", (event) => {
    if (event.pointerId !== drag?.pointer) return;
    const hit = registration.unproject(event.clientX, event.clientY);
    if (hit) move(drag.x + hit.x - drag.start.x, drag.y + hit.y - drag.start.y, !event.altKey);
  });

  function finish(cancel = false) {
    if (!drag) return;
    const { pointer, changed, cancel: rollback } = drag;
    drag = null;
    if (dialog.hasPointerCapture(pointer)) dialog.releasePointerCapture(pointer);
    dialog.classList.remove("is-moving");
    guideX.hidden = guideY.hidden = true;
    if (changed && cancel) rollback();
    else if (changed) audio.playCue("tap");
  }
  for (const type of ["pointerup", "lostpointercapture", "pointercancel"]) {
    dialog.addEventListener(type, (event) => {
      if (event.pointerId === drag?.pointer) finish(type !== "pointerup");
    });
  }
  dialog.addEventListener("cancel", (event) => {
    if (!drag) return;
    event.preventDefault();
    finish(true);
  });
  const interrupt = () => finish(true);
  window.addEventListener("blur", interrupt);
  dialog.addEventListener("keydown", (event) => {
    const key = event.key;
    if (drag && key === "Escape") {
      event.preventDefault();
      finish(true);
    } else if (event.ctrlKey || event.metaKey) {
      if (key.toLowerCase() === "z") {
        event.preventDefault();
        event.stopPropagation();
        history(event.shiftKey ? 1 : -1);
      }
    } else if (!drag && key.startsWith("Arrow")) {
      const { item, step } = layers[selected];
      const by = step * (event.shiftKey ? 10 : 1);
      event.preventDefault();
      move(item.x + (key === "ArrowRight" ? by : key === "ArrowLeft" ? -by : 0),
        item.y + (key === "ArrowDown" ? by : key === "ArrowUp" ? -by : 0), false);
    }
  });
  const off = store.on("change", ({ book, restored }) => {
    if (book !== volume || !restored) return;
    layers = movableLayers(volume, face);
    if (!layers.length) dialog.close();
    else rebuild();
  });
  dialog.addEventListener("close", () => {
    window.removeEventListener("blur", interrupt);
    finish(true);
    off();
    engine.placeBoard(null);
    dialog.remove();
    refresh();
  }, { once: true });

  document.body.append(dialog);
  rebuild();
  dialog.showModal();
  done.focus({ preventScroll: true });
  if (!engine.placeBoard(face, draw, frame)) dialog.close();
}
