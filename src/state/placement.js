import { layerText } from "./schema.js";

export const LAYER_NAMES = {
  series: "Series line", title: "Title", subtitle: "Subtitle", author: "Author",
  "spine-title": "Title", "spine-author": "Author", "spine-mark": "Head mark",
  "back-blurb": "Blurb", "back-title": "Title", "back-author": "Author", "back-imprint": "Imprint"
};

const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
const quantize = (x, step) => Number((Math.round(x / step) * step).toFixed(4));

// References remain valid during an edit. Resolve them again on undo or
// redo, since a history step replaces the objects inside the book.
export function movableLayers(book, face) {
  const { texts, motif, seal, onlay, image } = book[face];
  const layers = texts.flatMap((item, index) => {
    const words = item.show && layerText(book, item).trim();
    if (!words) return [];
    return [{
      id: "text-" + index, label: LAYER_NAMES[item.id] || "Line",
      caption: /^extra-/.test(item.id) ? words : "",
      item, insetX: 0.04, insetY: 0.04, step: 0.005, size: ["size", 10, 150, 1]
    }];
  });
  if (image?.id && image.mode !== "full") layers.push({
    id: "artwork", label: "Artwork", item: image, insetX: 0.06, insetY: 0.06, step: 0.005, size: ["width", 0.15, 1, 0.01]
  });
  if (motif?.key && motif.key !== "none" && !image?.hideMotif) layers.push({
    id: "motif", label: "Ornament", item: motif, insetX: 0.1, insetY: 0.08, step: 0.005, size: ["scale", 0.25, 2.2, 0.05]
  });
  if (seal?.show) layers.push({
    id: "seal", label: "Wax seal", item: seal, insetX: 0.15, insetY: 0.12, step: 0.01, size: ["scale", 0.7, 1.45, 0.05]
  });
  if (onlay?.show) layers.push({
    id: "onlay", label: "Onlay", item: onlay, insetX: 0.1, insetY: 0.1, step: 0.01, size: ["width", 0.15, 0.9, 0.01]
  });
  return layers.filter(({ item }) => Number.isFinite(item.x) && Number.isFinite(item.y));
}

// Snap in screen space. Ignore the moving item when looking for shared
// baselines. Arrow keys use zero tolerance for the smallest adjustments.
export function alignAxis(raw, inset, step, stops = [], tolerance = 0) {
  let value = clamp(quantize(raw, step), inset, 1 - inset);
  let distance = tolerance;
  let snapped = false;
  for (const stop of stops) {
    if (stop < inset || stop > 1 - inset) continue;
    const gap = Math.abs(raw - stop);
    if (gap < distance) {
      value = stop;
      distance = gap;
      snapped = true;
    }
  }
  return { value, snapped };
}

export function resizeLayer(layer, by) {
  const [key, min, max, step] = layer.size;
  const value = layer.item[key] ?? 1;
  return { [key]: clamp(quantize(value + by * step, 0.01), min, max) };
}
