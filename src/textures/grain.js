// The grain of a binding material: threads, fibres or mottling, and the
// shading at the board edges. Pure 2D canvas drawing with no imports beyond
// the seeded random, so the grain worker (`grain-worker.js`) can paint it off
// the main thread. `sheet(w, h)` returns a 2D context for the quarter-size
// soft sheet (a canvas here, an OffscreenCanvas in the worker).

import { hashSeed, seededRandom } from "../util.js";

/** Above this many pixels a board counts as studio size. */
export const GRAIN_CACHE_PIXELS = 768 * 1152;

// Module-level reusable scratch buffers so batched grain painting allocates
// zero temporary arrays on the V8 heap across rapid shelf sweeps.
const scratchBuckets = Array.from({ length: 8 }, () => []);
const clearBuckets = (n) => {
  for (let i = 0; i < n; i += 1) scratchBuckets[i].length = 0;
};

/** Threads, fibres or mottling, and the shading at the board edges. */
export function paintGrain(ctx, width, height, kind, thread, seed, spine, flip, sheet) {
  const look = { thread };
  const random = seededRandom(hashSeed(`${kind}-${seed}-${spine ? "s" : "f"}`));

  const flushLines = (n, styles, widths) => {
    for (let b = 0; b < n; b += 1) {
      const segs = scratchBuckets[b];
      if (!segs.length) continue;
      ctx.strokeStyle = styles[b];
      ctx.lineWidth = widths[b];
      ctx.beginPath();
      for (let i = 0; i < segs.length; i += 4) {
        ctx.moveTo(segs[i], segs[i + 1]);
        ctx.lineTo(segs[i + 2], segs[i + 3]);
      }
      ctx.stroke();
      segs.length = 0;
    }
  };

  const area = (width * height) / (768 * 1152);
  if (look.thread === "woven" || look.thread === "slub") {
    const slub = look.thread === "slub";
    const count = Math.round((slub ? 3400 : 2300) * area);
    const strength = slub ? 1.7 : 1;
    const styles = [
      `rgba(255,255,255,${0.025 * strength})`, `rgba(255,255,255,${0.041 * strength})`,
      `rgba(0,0,0,${0.023 * strength})`, `rgba(0,0,0,${0.037 * strength})`,
      `rgba(255,255,255,${0.025 * strength})`, `rgba(255,255,255,${0.041 * strength})`,
      `rgba(0,0,0,${0.023 * strength})`, `rgba(0,0,0,${0.037 * strength})`
    ];
    const w0 = slub ? 0.78 : 0.62;
    const w1 = slub ? 1.42 : 0.98;
    const widths = [w0, w0, w0, w0, w1, w1, w1, w1];
    clearBuckets(8);
    for (let thread = 0; thread < count; thread += 1) {
      const x = random() * width;
      const y = random() * height;
      const vertical = random() > 0.55;
      const length = (slub ? 10 : 5) + random() * (slub ? 64 : 28);
      const dark = random() <= 0.5 ? 2 : 0;
      const hi = random() > 0.5 ? 1 : 0;
      const thick = random() > 0.5 ? 4 : 0;
      const x2 = vertical ? x + (random() - 0.5) * 1.4 : x + length;
      const y2 = vertical ? y + length : y + (random() - 0.5) * 1.4;
      scratchBuckets[thick | dark | hi].push(x, y, x2, y2);
    }
    flushLines(8, styles, widths);
  } else if (look.thread === "silk") {
    // Long, faint weft lines.
    const count = Math.round(900 * area);
    const styles = ["rgba(255,255,255,0.029)", "rgba(255,255,255,0.046)", "rgba(0,0,0,0.023)", "rgba(0,0,0,0.038)"];
    const widths = [0.62, 0.88, 0.62, 0.88];
    clearBuckets(4);
    for (let thread = 0; thread < count; thread += 1) {
      const y = random() * height;
      const x = random() * width;
      const dark = random() <= 0.5 ? 2 : 0;
      const hi = random() > 0.5 ? 1 : 0;
      random();
      const x2 = x + 60 + random() * 260;
      const y2 = y + (random() - 0.5) * 1.2;
      scratchBuckets[dark | hi].push(x, y, x2, y2);
    }
    flushLines(4, styles, widths);
  } else if (look.thread === "twill") {
    // Denim shows pale weft between the dyed diagonal wales.
    const count = Math.round(2600 * area);
    const styles = [
      "rgba(255,255,255,0.042)", "rgba(255,255,255,0.068)", "rgba(0,0,0,0.028)", "rgba(0,0,0,0.043)",
      "rgba(255,255,255,0.042)", "rgba(255,255,255,0.068)", "rgba(0,0,0,0.028)", "rgba(0,0,0,0.043)"
    ];
    const widths = [0.7, 0.7, 0.7, 0.7, 1.1, 1.1, 1.1, 1.1];
    clearBuckets(8);
    for (let thread = 0; thread < count; thread += 1) {
      const x = random() * width;
      const y = random() * height;
      const length = 6 + random() * 20;
      const dark = random() <= 0.35 ? 2 : 0;
      const hi = random() > 0.5 ? 1 : 0;
      const thick = random() > 0.5 ? 4 : 0;
      scratchBuckets[thick | dark | hi].push(x, y, x + length * 0.7, y - length * 0.7);
    }
    flushLines(8, styles, widths);
  } else if (look.thread === "speckle") {
    // Cork: dark and light granules.
    const count = Math.round(5200 * area);
    const styles = [
      "rgba(40,20,5,0.12)", "rgba(40,20,5,0.20)",
      "rgba(255,236,200,0.075)", "rgba(255,236,200,0.125)"
    ];
    clearBuckets(4);
    for (let grain = 0; grain < count; grain += 1) {
      const radius = 0.8 + random() * 3.2;
      const light = random() <= 0.45 ? 2 : 0;
      const hi = random() > 0.5 ? 1 : 0;
      scratchBuckets[light | hi].push(random() * width, random() * height, radius);
    }
    for (let b = 0; b < 4; b += 1) {
      const dots = scratchBuckets[b];
      if (!dots.length) continue;
      ctx.fillStyle = styles[b];
      ctx.beginPath();
      for (let i = 0; i < dots.length; i += 3) {
        const x = dots[i], y = dots[i + 1], r = dots[i + 2];
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
      dots.length = 0;
    }
  } else if (look.thread === "scales") {
    // Organic staggered diamond-oval scales with soft shadowed rim & subtle center sheen.
    const across = 26;
    const down = 32;
    for (let row = 0; row * down < height + down; row += 1) {
      for (let column = -1; column * across < width + across; column += 1) {
        const x = column * across + (row % 2 ? across * 0.5 : 0) + (random() - 0.5) * 2.2;
        const y = row * down + (random() - 0.5) * 1.8;
        const rx = across * (0.43 + random() * 0.06);
        const ry = down * (0.42 + random() * 0.06);
        ctx.fillStyle = `rgba(255,255,255,${0.018 + random() * 0.024})`;
        ctx.beginPath();
        ctx.ellipse(x, y - ry * 0.12, rx * 0.55, ry * 0.44, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(0,0,0,${0.06 + random() * 0.065})`;
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        ctx.moveTo(x, y - ry);
        ctx.quadraticCurveTo(x + rx, y - ry * 0.18, x, y + ry);
        ctx.quadraticCurveTo(x - rx, y - ry * 0.18, x, y - ry);
        ctx.stroke();
      }
    }
  } else if (look.thread === "wood") {
    // Quarter-sawn & cathedral veneer grain: layered flowing heartwood rings + fine timber pores.
    const knots = [
      { cx: width * (0.28 + random() * 0.2), cy: height * (0.25 + random() * 0.25), pull: 18 + random() * 14 },
      { cx: width * (0.62 + random() * 0.2), cy: height * (0.58 + random() * 0.25), pull: 16 + random() * 14 }
    ];
    for (let line = -12; line < width + 12; line += 4.5 + random() * 9.5) {
      const dark = random() > 0.28;
      ctx.strokeStyle = dark
        ? `rgba(48,22,8,${0.045 + random() * 0.09})`
        : `rgba(255,232,196,${0.025 + random() * 0.04})`;
      ctx.lineWidth = 0.65 + random() * 2.0;
      ctx.beginPath();
      const wave = 3 + random() * 7;
      const phase = random() * Math.PI * 2;
      for (let y = 0; y <= height; y += 18) {
        let x = line + Math.sin(y / 135 + phase) * wave + Math.sin(y / 48 + phase * 1.7) * (wave * 0.2);
        for (let k = 0; k < knots.length; k += 1) {
          const dx = x - knots[k].cx;
          const dy = (y - knots[k].cy) * 0.45;
          const d2 = dx * dx + dy * dy + 2400;
          x += (dx * knots[k].pull * 26) / d2;
        }
        if (y) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    // Fine elongated wood pores running along the grain
    const pores = Math.round(900 * area);
    clearBuckets(2);
    for (let p = 0; p < pores; p += 1) {
      const px = random() * width;
      const py = random() * height;
      const plen = 4 + random() * 14;
      const hi = random() > 0.5 ? 1 : 0;
      random();
      scratchBuckets[hi].push(px, py, px + (random() - 0.5) * 1.4, py + plen);
    }
    flushLines(2, ["rgba(38,18,6,0.058)", "rgba(38,18,6,0.092)"], [0.7, 0.85]);
  } else if (look.thread === "fibre") {
    const count = Math.round(1500 * area);
    const styles = ["rgba(255,255,255,0.029)", "rgba(255,255,255,0.046)", "rgba(0,0,0,0.023)", "rgba(0,0,0,0.038)"];
    const widths = [0.6, 0.82, 0.6, 0.82];
    clearBuckets(4);
    for (let fibre = 0; fibre < count; fibre += 1) {
      const x = random() * width;
      const y = random() * height;
      const angle = random() * Math.PI;
      const length = 4 + random() * 18;
      const dark = random() <= 0.5 ? 2 : 0;
      const hi = random() > 0.5 ? 1 : 0;
      random();
      scratchBuckets[dark | hi].push(x, y, x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    }
    flushLines(4, styles, widths);
  } else if (look.thread === "washi") {
    // Handmade kozo/mulberry paper: long curved translucent strands + tiny bark flecks.
    const count = Math.round(1800 * area);
    const styles = [
      "rgba(255,250,238,0.064)", "rgba(255,250,238,0.102)",
      "rgba(92,72,48,0.036)", "rgba(92,72,48,0.059)"
    ];
    const widths = [0.85, 1.25, 0.85, 1.25];
    clearBuckets(4);
    for (let i = 0; i < count; i += 1) {
      const x = random() * width;
      const y = random() * height;
      const angle = random() * Math.PI * 2;
      const length = 16 + random() * 62;
      const bend = (random() - 0.5) * 18;
      const ex = x + Math.cos(angle) * length;
      const ey = y + Math.sin(angle) * length;
      const dark = random() <= 0.34 ? 2 : 0;
      const hi = random() > 0.5 ? 1 : 0;
      random();
      scratchBuckets[dark | hi].push(x, y, (x + ex) * 0.5 + bend, (y + ey) * 0.5 - bend, ex, ey);
    }
    for (let b = 0; b < 4; b += 1) {
      const curves = scratchBuckets[b];
      if (!curves.length) continue;
      ctx.strokeStyle = styles[b];
      ctx.lineWidth = widths[b];
      ctx.beginPath();
      for (let i = 0; i < curves.length; i += 6) {
        ctx.moveTo(curves[i], curves[i + 1]);
        ctx.quadraticCurveTo(curves[i + 2], curves[i + 3], curves[i + 4], curves[i + 5]);
      }
      ctx.stroke();
      curves.length = 0;
    }
    const flecks = Math.round(280 * area);
    const fleckStyles = ["rgba(74,52,32,0.085)", "rgba(74,52,32,0.135)"];
    clearBuckets(2);
    for (let i = 0; i < flecks; i += 1) {
      const hi = random() > 0.5 ? 1 : 0;
      scratchBuckets[hi].push(random() * width, random() * height, 1.2 + random() * 2.4, 0.8 + random() * 1.6);
    }
    for (let b = 0; b < 2; b += 1) {
      const rects = scratchBuckets[b];
      if (!rects.length) continue;
      ctx.fillStyle = fleckStyles[b];
      for (let i = 0; i < rects.length; i += 4) ctx.fillRect(rects[i], rects[i + 1], rects[i + 2], rects[i + 3]);
      rects.length = 0;
    }
  } else if (look.thread === "tweed") {
    // Heathered woollen twill: diagonal woven texture with speckled yarn flecks.
    const count = Math.round(3200 * area);
    const styles = [
      "rgba(255,246,230,0.07)", "rgba(18,14,10,0.07)", "rgba(166,112,68,0.065)",
      "rgba(255,246,230,0.07)", "rgba(18,14,10,0.07)", "rgba(166,112,68,0.065)"
    ];
    const widths = [0.98, 0.98, 0.98, 1.52, 1.52, 1.52];
    clearBuckets(6);
    for (let i = 0; i < count; i += 1) {
      const x = random() * width;
      const y = random() * height;
      const len = 5 + random() * 16;
      const dir = Math.floor(x / 18) % 2 ? 1 : -1;
      const pick = random();
      const tone = pick > 0.62 ? 0 : pick > 0.25 ? 1 : 2;
      random();
      const thick = random() > 0.5 ? 3 : 0;
      scratchBuckets[tone + thick].push(x, y, x + len * 0.7, y + dir * len * 0.7);
    }
    flushLines(6, styles, widths);
  }

  /*
   * Everything else here is soft (mottling 40-190 units across, the shading
   * at the edges), so it is drawn on a sheet a quarter of the size and laid on
   * scaled up once: a sixteenth of the pixels for the same look. At studio
   * size the two full-board gradients and the mottling cost 25-60 ms of
   * rasterising; the threads above are the only fine detail.
   */
  const scale = Math.abs(ctx.getTransform().a) || 1;
  const mottled = !["woven", "slub", "silk", "twill", "speckle", "scales", "wood", "fibre", "washi", "tweed"].includes(look.thread);
  // Small boards (the shelf, drafts) with threads gain nothing from a sheet
  // of their own: there the gradients go straight on.
  const useSheet = mottled || width * height * scale * scale > GRAIN_CACHE_PIXELS;
  const soft = useSheet ? sheet(Math.max(2, Math.ceil((width * scale) / 4)), Math.max(2, Math.ceil((height * scale) / 4))) : null;
  const small = soft ? soft.canvas : null;
  const mottle = soft || ctx;
  if (small) mottle.setTransform(small.width / width, 0, 0, small.height / height, 0, 0);
  if (mottled) {
    // Leather and velvet: broad, soft tonal mottling instead of threads.
    const count = Math.round(70 * area);
    for (let blot = 0; blot < count; blot += 1) {
      const x = random() * width;
      const y = random() * height;
      const radius = 40 + random() * 150;
      const gradient = mottle.createRadialGradient(x, y, 0, x, y, radius);
      const tone = random() > 0.5 ? "255,255,255" : "0,0,0";
      gradient.addColorStop(0, `rgba(${tone},${0.01 + random() * 0.018})`);
      gradient.addColorStop(1, `rgba(${tone},0)`);
      mottle.fillStyle = gradient;
      mottle.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  }

  // Board edges catch less light: darker towards the hinge and the fore-edge.
  const edge = flip ? mottle.createLinearGradient(width, 0, 0, 0) : mottle.createLinearGradient(0, 0, width, 0);
  edge.addColorStop(0, `rgba(0,0,0,${spine ? 0.2 : 0.17})`);
  edge.addColorStop(spine ? 0.14 : 0.055, "rgba(255,255,255,0.03)");
  edge.addColorStop(spine ? 0.62 : 0.9, "rgba(255,255,255,0)");
  edge.addColorStop(1, `rgba(0,0,0,${spine ? 0.16 : 0.11})`);
  mottle.fillStyle = edge;
  mottle.fillRect(0, 0, width, height);

  const foot = mottle.createLinearGradient(0, height * 0.8, 0, height);
  foot.addColorStop(0, "rgba(0,0,0,0)");
  foot.addColorStop(1, "rgba(0,0,0,0.09)");
  mottle.fillStyle = foot;
  mottle.fillRect(0, 0, width, height);

  // Bilinear is exact for the gradients and invisible on the soft blots.
  if (small) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "low";
    ctx.drawImage(small, 0, 0, width, height);
    ctx.restore();
  }
}
