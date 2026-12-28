// A photographic plate cut in relief. Only the *coverage* is stored in
// this mask. The metal and its relief are both struck from the same die.
const clamp = (x) => x < 0 ? 0 : x > 1 ? 1 : x;

function percentile(histogram, total, fraction) {
  const target = total * fraction;
  let sum = 0;
  for (let i = 0; i < 256; i++) {
    sum += histogram[i];
    if (sum >= target) return i;
  }
  return 255;
}

/** Cut an RGBA image in place. Unpainted or transparent areas stay bare. */
export function cutDie(data, width, height, { density, invert, die }) {
  const count = width * height;
  const values = new Uint8ClampedArray(count);
  const histogram = new Uint32Array(256);
  let visible = 0;
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    values[p] = data[i] * 0.213 + data[i + 1] * 0.715 + data[i + 2] * 0.072;
    // A scanned sketch may be surrounded by a large transparent margin.
    if (data[i + 3] > 24) {
      histogram[values[p]]++;
      visible++;
    }
  }
  const dark = Math.min(104, percentile(histogram, visible, 0.025));
  const bright = Math.max(152, percentile(histogram, visible, 0.975));
  const contrast = 1 / (bright - dark);
  const shift = (density - 0.5) * 0.93;
  // Cut the same number of wavy strokes at every viewing resolution.
  // A second, finer cross-cut joins the highlights without closing the darks.
  const spacing = Math.max(3, Math.max(width, height) / 82);
  const reach = Math.max(1, Math.round(spacing * 0.56));
  const feather = Math.min(0.36, 1.4 / spacing);
  const wave = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    wave[x] = Math.sin(x * 23 / width) * 0.32 + Math.sin(x * 8 / width) * 0.7;
  }
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const upper = Math.max(0, y - reach) * width;
    const lower = Math.min(height - 1, y + reach) * width;
    const scan = y / spacing;
    for (let x = 0; x < width; x++) {
      const p = row + x;
      const i = p * 4;
      const luma = values[p];
      const local = 0.25 * (values[upper + x] + values[lower + x]
        + values[row + Math.max(0, x - reach)] + values[row + Math.min(width - 1, x + reach)]);
      const detail = (luma - local) * 0.59;
      const level = (luma + detail - dark) * contrast;
      const tone = clamp((invert ? 1 - level : level) + shift);
      let ink;
      if (tone === 0 || tone === 1) {
        ink = tone;
      } else if (die === "solid") {
        ink = clamp(0.5 + (tone - 0.5) * 10);
      } else {
        const u = scan + wave[x] + x * 0.075 / spacing;
        const v = (x * 1.08 - y * 0.43) / spacing;
        const main = Math.abs(u - Math.floor(u) - 0.5) * 2;
        const cross = Math.abs(v - Math.floor(v) - 0.5) * 2;
        const a = clamp(0.5 + (tone * 1.18 - 0.12 - main) / feather);
        const b = clamp(0.5 + ((tone - 0.62) * 1.68 - cross) / feather);
        ink = Math.max(a, b);
      }
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] *= ink;
    }
  }
}

const dies = new Map();
let serial = 0;

// A move, a different foil, or a change to the title reuses the actual cut.
// Retain just a few sizes (thumbnail, draft, studio), never a shelf of masks.
export function photoDie(source, crop, frame, w, h) {
  const scale = Math.min(1, 1200 / Math.max(w, h));
  const width = Math.max(8, Math.round(w * scale));
  const height = Math.max(8, Math.round(h * scale));
  const key = [frame.id, frame.die, frame.density, frame.invert, ...crop, width, height].join("|");
  const saved = dies.get(key);
  if (saved?.source === source) {
    dies.delete(key);
    dies.set(key, saved);
    return saved.mask;
  }
  const mask = document.createElement("canvas");
  mask.width = width;
  mask.height = height;
  mask.maskId = "artwork-" + ++serial;
  const ctx = mask.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, ...crop, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height);
  cutDie(pixels.data, width, height, frame);
  ctx.putImageData(pixels, 0, 0);
  dies.set(key, { source, mask });
  if (dies.size > 4) dies.delete(dies.keys().next().value);
  return mask;
}
