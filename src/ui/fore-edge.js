// The view is a transparent dialog over the same binding, camera and lights.
// Only the painting and crop are edits. Fanning leaves the saved book alone.
import { loadPainting, paintingURL } from "../book/fore-edge.js";
import { fanProfile, pictureWindow } from "../book/fan.js";
import { EDGE_PAINTINGS } from "../data/presets.js";
import { t } from "../i18n.js";
import { getImage } from "../state/images.js";
import { BOOK_BLOCK, trimScale } from "../state/schema.js";
import { createSlider, group, slider, tiles } from "./controls.js";
import { ICONS, busy, downloadBlob, h, icon, toast } from "./dom.js";

const scene = ["M1.5 3.5h13v9h-13Z", "M2 10 6 6l3.5 3.5 2-2 3 3M12 5.5h.1"];
const camera = ["M1.5 5h3l1-2h5l1 2h3v8h-13Z", "M10.5 8.9a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z"];
const loupe = ["M11 11l3.5 3.5", "M12.2 6.8a5.4 5.4 0 1 1-10.8 0 5.4 5.4 0 0 1 10.8 0Z", "M4.5 6.8h4.6M6.8 4.5v4.6"];

function paintingAspect(book) {
  const profile = fanProfile(BOOK_BLOCK, trimScale(book), book.structure.bulk);
  return profile.height / (profile.rise + profile.depth / profile.trim);
}

function miniature(option, edge) {
  const sample = h("span", { class: "miniature", "aria-hidden": "true" });
  if (option.id === "none") sample.append(icon("M2 14 14 2"));
  else if (option.id === "custom") {
    const show = () => {
      const image = getImage(edge.image, show);
      if (image) sample.style.backgroundImage = `url("${image.src}")`;
    };
    show();
    sample.style.backgroundSize = "cover";
    sample.style.backgroundPosition = `${edge.crop * 100}% ${edge.crop * 100}%`;
  } else {
    sample.style.backgroundImage = `url("${paintingURL}")`;
    sample.style.backgroundPosition = `center ${option.panel * 50}%`;
  }
  return sample;
}

export function paintingGroup({ book, edit, store, chooseBookImage, showEdge, reveal }) {
  const volume = book();
  const edge = volume.details.edge;
  const options = [{ id: "none", label: "None" }, ...EDGE_PAINTINGS];
  if (edge.image) options.push({ id: "custom", label: "My picture" });
  const select = (painting) => {
    showEdge();
    edit(() => { edge.painting = painting; }, ["details"]);
    sync();
  };
  const choices = tiles({
    label: "Fore-edge painting", className: "tiles--paintings",
    options, value: edge.painting, render: (option) => miniature(option, edge), onChange: select
  });
  const upload = h("button", {
    class: "link-button", type: "button", text: t(edge.image ? "Replace image" : "Upload an image"),
    onclick: async () => {
      const image = await chooseBookImage(upload);
      if (!image) return;
      const apply = (target) => Object.assign(target.details.edge, { image, painting: "custom", crop: 0.5 });
      if (book() === volume) edit(() => apply(volume), ["details"], { rerender: true });
      else store.update(volume.id, apply, { dirty: ["details"] });
    }
  });
  const remove = edge.image ? h("button", {
    class: "link-button link-button--danger", type: "button", text: t("Remove"),
    onclick: () => edit(() => {
      edge.image = null;
      edge.crop = 0.5;
      if (edge.painting === "custom") edge.painting = "none";
    }, ["details"], { rerender: true })
  }) : null;
  const preview = h("canvas", { class: "edge-crop", width: 768, "aria-hidden": "true" });
  function previewCrop() {
    if (!edge.image || edge.painting !== "custom") return;
    const photo = getImage(edge.image, previewCrop);
    if (!photo) return;
    const aspect = paintingAspect(volume);
    const bounds = pictureWindow(photo.naturalWidth, photo.naturalHeight, aspect, edge.crop);
    preview.height = Math.round(preview.width / aspect);
    const ctx = preview.getContext("2d");
    ctx.fillStyle = "#eee0ba";
    ctx.fillRect(0, 0, preview.width, preview.height);
    ctx.drawImage(photo, bounds.x, bounds.y, bounds.width, bounds.height, 0, 0, preview.width, preview.height);
  }
  const crop = slider({
    label: "Picture position", value: edge.crop, min: 0, max: 1, detent: 0.5,
    format: (n) => `${Math.round(n * 100)}%`, onInput: (value) => {
      edit(() => { edge.crop = value; }, ["details"], { key: "painting-crop" });
      const thumb = choices.querySelector('[data-value="custom"] .miniature');
      if (thumb) thumb.style.backgroundPosition = `${value * 100}% ${value * 100}%`;
      previewCrop();
    }
  });
  const discover = h("button", {
    type: "button", class: "place-board explore-edge", onclick: reveal
  }, icon(scene), t("Reveal the painting"), icon(ICONS.chevron));
  function sync() {
    discover.hidden = edge.painting === "none";
    crop.hidden = preview.hidden = edge.painting !== "custom";
    previewCrop();
  }
  sync();
  return group("Fore-edge painting", "A picture hidden beneath the edge finish. Fan the pages to see it.",
    choices, h("div", { class: "upload" }, upload, remove), preview, crop, discover
  );
}

export async function revealPainting({ engine, book, audio, fileName, trigger }) {
  if (engine.mode !== "detail" || !book() || document.querySelector("dialog[open]")) return;
  const volume = book();
  const edge = volume.details.edge;
  const panel = EDGE_PAINTINGS.find((item) => item.id === edge.painting);
  if (!panel && !edge.image) return;
  const complete = busy(trigger);
  const key = JSON.stringify(edge);
  let picture;
  try {
    picture = await loadPainting(edge, paintingAspect(volume));
  } catch (error) {
    toast(t("The painting could not be loaded."));
    return;
  } finally {
    complete();
  }
  if (!engine.available || book() !== volume || JSON.stringify(volume.details.edge) !== key || document.querySelector("dialog[open]")) return;
  let fan;
  let drag;
  const close = () => {
    dialog.classList.add("is-leaving");
    fan?.close();
  };
  const hint = h("p", { class: "edge-hint", text: t("Drag up or down to fan the pages") });
  let enlarged = false;
  const lens = h("button", {
    type: "button", class: "icon-button", id: "edge-lens", title: t("Magnify"),
    "aria-label": t("Magnify"), "aria-pressed": "false",
    onclick: () => {
      enlarged = !enlarged;
      lens.setAttribute("aria-pressed", String(enlarged));
      dialog.classList.toggle("is-enlarged", enlarged);
      hint.textContent = t(enlarged ? "Drag across to explore · up or down to fan" : "Drag up or down to fan the pages");
      fan.magnify(enlarged);
    }
  }, icon(loupe));
  const save = h("button", {
    type: "button", class: "icon-button", title: t("Save PNG"), "aria-label": t("Save PNG"), disabled: true,
    onclick: async () => {
      save.disabled = true;
      try {
        const blob = await engine.capturePicture();
        if (!blob) throw new Error("no picture");
        downloadBlob(blob, fileName("-fore-edge.png", volume));
      } catch (error) {
        hint.textContent = t("Could not save the picture.");
      } finally {
        save.disabled = false;
      }
    }
  }, icon(camera));
  const header = h("header", { class: "place__head" },
    h("h2", { text: t(panel?.label || "My picture") }), lens, save,
    h("button", { type: "button", class: "pill-button", text: t("Done"), onclick: close })
  );
  const slide = createSlider({
    label: "Fan the pages", id: "fan-pressure", value: 0, min: 0, max: 1, step: 0.01,
    format: (n) => `${Math.round(100 * n)}%`, onInput: (value) => fan?.set(value, true)
  });
  function push(target) {
    fan.set(target);
    audio.playCue("page", { gain: 0.66, rate: target ? 0.84 : 0.96 });
  }
  const tools = h("footer", { class: "place__tools" },
    h("button", { type: "button", class: "link-button", text: t("Close fan"), onclick: () => push(0) }),
    slide,
    h("button", { type: "button", class: "link-button", text: t("Fan pages"), onclick: () => push(1) })
  );
  const dialog = h("dialog", {
    class: "place edge-view", id: "edge-dialog", "aria-label": t("Fore-edge painting")
  }, header, hint, tools);
  document.body.append(dialog);
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  dialog.addEventListener("keydown", (event) => {
    if (enlarged && ["ArrowLeft", "ArrowRight"].includes(event.key) && event.target !== slide) {
      fan.pan(window.innerWidth * (event.key === "ArrowLeft" ? -0.18 : 0.18));
    } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") fan.set(fan.value - 0.08);
    else if (event.key === "ArrowUp" || event.key === "ArrowRight") fan.set(fan.value + 0.08);
    else if (event.key === "Home") push(0);
    else if (event.key === "End") push(1);
    else return;
    event.preventDefault();
  });
  dialog.addEventListener("pointerdown", (event) => {
    if (event.target !== dialog || event.button !== 0 || drag || !fan) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: fan.value, axis: null };
    dialog.setPointerCapture(drag.id);
    dialog.classList.add("is-dragging");
    fan.set(fan.value, true);
  });
  dialog.addEventListener("pointermove", (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const distance = drag.y - event.clientY;
    const across = drag.x - event.clientX;
    if (!drag.axis && Math.hypot(distance, across) >= 3) {
      drag.axis = enlarged && Math.abs(across) > Math.abs(distance) ? "x" : "y";
    }
    if (drag.axis === "x") {
      fan.pan(across);
      drag.x = event.clientX;
    } else if (drag.axis === "y") fan.set(drag.start + distance / Math.min(230, window.innerHeight * 0.31), true);
  });
  function release(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const tap = !drag.axis && event.type === "pointerup";
    if (tap) push(drag.start < 0.5 ? 1 : 0);
    else if (event.type !== "pointerup") fan.set(drag.start);
    else if (drag.axis === "y") audio.playCue("page", { gain: 0.35, rate: 0.75 });
    drag = null;
    dialog.classList.remove("is-dragging");
  }
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) dialog.addEventListener(event, release);
  dialog.showModal();
  const finish = () => {
    dialog.close();
    dialog.remove();
    if (trigger.isConnected) trigger.focus({ preventScroll: true });
  };
  fan = engine.showPainting(picture, {
    frame(value, ready) {
      slide.setValue(value, { silent: true });
      save.disabled = !ready;
    },
    measure: () => ({ top: header.getBoundingClientRect().bottom, bottom: hint.getBoundingClientRect().top }),
    finish
  });
  if (!fan) finish();
  else audio.playCue("select");
}
