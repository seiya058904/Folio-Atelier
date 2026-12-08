// The grain of a binding material: threads, fibres or mottling, and the
// shading at the board edges. Pure 2D canvas drawing with no imports beyond
// the seeded random, so the grain worker (`grain-worker.js`) can paint it off
// the main thread. `sheet(w, h)` returns a 2D context for the quarter-size
// soft sheet (a canvas here, an OffscreenCanvas in the worker).

import { hashSeed, seededRandom } from "../util.js";

/** Above this many pixels a board counts as studio size. */
export const GRAIN_CACHE_PIXELS = 768 * 1152;

/** Threads, fibres or mottling, and the shading at the board edges. */
export function paintGrain(ctx, width, height, kind, thread, seed, spine, flip, sheet) {
  const look = { thread };
  const random = seededRandom(hashSeed(`${kind}-${seed}-${spine ? "s" : "f"}`));

  const area = (width * height) / (768 * 1152);
  if (look.thread === "woven" || look.thread === "slub") {
    const count = Math.round((look.thread === "slub" ? 3400 : 2300) * area);
    const strength = look.thread === "slub" ? 1.7 : 1;
    for (let thread = 0; thread < count; thread += 1) {
      const x = random() * width;
      const y = random() * height;
      const vertical = random() > 0.55;
      const length = (look.thread === "slub" ? 10 : 5) + random() * (look.thread === "slub" ? 64 : 28);
      ctx.strokeStyle = random() > 0.5
        ? `rgba(255,255,255,${(0.018 + random() * 0.03) * strength})`
        : `rgba(0,0,0,${(0.016 + random() * 0.028) * strength})`;
      ctx.lineWidth = 0.45 + random() * (look.thread === "slub" ? 1.3 : 0.7);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(
        vertical ? x + (random() - 0.5) * 1.4 : x + length,
        vertical ? y + length : y + (random() - 0.5) * 1.4
      );
      ctx.stroke();
    }
  } else if (look.thread === "silk") {
    // Long, faint weft lines.
    const count = Math.round(900 * area);
    for (let thread = 0; thread < count; thread += 1) {
      const y = random() * height;
      const x = random() * width;
      ctx.strokeStyle = random() > 0.5
        ? `rgba(255,255,255,${0.02 + random() * 0.035})`
        : `rgba(0,0,0,${0.015 + random() * 0.03})`;
      ctx.lineWidth = 0.4 + random() * 0.7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 60 + random() * 260, y + (random() - 0.5) * 1.2);
      ctx.stroke();
    }
  } else if (look.thread === "twill") {
    // Denim shows pale weft between the dyed diagonal wales.
    const count = Math.round(2600 * area);
    for (let thread = 0; thread < count; thread += 1) {
      const x = random() * width;
      const y = random() * height;
      const length = 6 + random() * 20;
      ctx.strokeStyle = random() > 0.35
        ? `rgba(255,255,255,${0.03 + random() * 0.05})`
        : `rgba(0,0,0,${0.02 + random() * 0.03})`;
      ctx.lineWidth = 0.5 + random() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + length * 0.7, y - length * 0.7);
      ctx.stroke();
    }
  } else if (look.thread === "speckle") {
    // Cork: dark and light granules.
    const count = Math.round(5200 * area);
    for (let grain = 0; grain < count; grain += 1) {
      const radius = 0.8 + random() * 3.2;
      ctx.fillStyle = random() > 0.45
        ? `rgba(40,20,5,${0.08 + random() * 0.16})`
        : `rgba(255,236,200,${0.05 + random() * 0.1})`;
      ctx.beginPath();
      ctx.arc(random() * width, random() * height, radius, 0, Math.PI * 2);
      ctx.fill();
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
    for (let p = 0; p < pores; p += 1) {
      const px = random() * width;
      const py = random() * height;
      const plen = 4 + random() * 14;
      ctx.strokeStyle = `rgba(38,18,6,${0.04 + random() * 0.07})`;
      ctx.lineWidth = 0.5 + random() * 0.5;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + (random() - 0.5) * 1.4, py + plen);
      ctx.stroke();
    }
  } else if (look.thread === "fibre") {
    const count = Math.round(1500 * area);
    for (let fibre = 0; fibre < count; fibre += 1) {
      const x = random() * width;
      const y = random() * height;
      const angle = random() * Math.PI;
      const length = 4 + random() * 18;
      ctx.strokeStyle = random() > 0.5
        ? `rgba(255,255,255,${0.02 + random() * 0.035})`
        : `rgba(0,0,0,${0.015 + random() * 0.03})`;
      ctx.lineWidth = 0.4 + random() * 0.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      ctx.stroke();
    }
  } else if (look.thread === "washi") {
    // Handmade kozo/mulberry paper: long curved translucent strands + tiny bark flecks.
    const count = Math.round(1800 * area);
    for (let i = 0; i < count; i += 1) {
      const x = random() * width;
      const y = random() * height;
      const angle = random() * Math.PI * 2;
      const length = 16 + random() * 62;
      const bend = (random() - 0.5) * 18;
      const ex = x + Math.cos(angle) * length;
      const ey = y + Math.sin(angle) * length;
      ctx.strokeStyle = random() > 0.34
        ? `rgba(255,250,238,${0.045 + random() * 0.075})`
        : `rgba(92,72,48,${0.025 + random() * 0.045})`;
      ctx.lineWidth = 0.5 + random() * 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo((x + ex) * 0.5 + bend, (y + ey) * 0.5 - bend, ex, ey);
      ctx.stroke();
    }
    const flecks = Math.round(280 * area);
    for (let i = 0; i < flecks; i += 1) {
      ctx.fillStyle = `rgba(74,52,32,${0.06 + random() * 0.1})`;
      ctx.fillRect(random() * width, random() * height, 1.2 + random() * 2.4, 0.8 + random() * 1.6);
    }
  } else if (look.thread === "tweed") {
    // Heathered woollen twill: diagonal woven texture with speckled yarn flecks.
    const count = Math.round(3200 * area);
    for (let i = 0; i < count; i += 1) {
      const x = random() * width;
      const y = random() * height;
      const len = 5 + random() * 16;
      const dir = Math.floor(x / 18) % 2 ? 1 : -1;
      const pick = random();
      ctx.strokeStyle = pick > 0.62
        ? `rgba(255,246,230,${0.04 + random() * 0.06})`
        : pick > 0.25
          ? `rgba(18,14,10,${0.04 + random() * 0.06})`
          : `rgba(166,112,68,${0.04 + random() * 0.05})`;
      ctx.lineWidth = 0.7 + random() * 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len * 0.7, y + dir * len * 0.7);
      ctx.stroke();
    }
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
