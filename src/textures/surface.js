// Procedural surface maps: binding materials (cloth, linen, leather, paper,
// velvet), paper stock, page edges and the soft contact shadow.
// Height fields are tileable; normal and roughness maps are derived from them
// and shared by every book that uses the same material.

import * as THREE from "three";
import { clamp, hashSeed, mixHex, seededRandom } from "../util.js";
import { configureCanvasTexture, makeCanvas, paintContext } from "./gl.js";
import { GRAIN_CACHE_PIXELS, paintGrain } from "./grain.js";

const SIZE = 256;

/* ---------- tileable noise ---------- */

function valueNoise(cells, seed) {
  const random = seededRandom(seed);
  const lattice = new Float32Array(cells * cells);
  for (let index = 0; index < lattice.length; index += 1) lattice[index] = random();
  const fade = (t) => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = (u - Math.floor(u)) * cells;
    const y = (v - Math.floor(v)) * cells;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = x0 + 1 === cells ? 0 : x0 + 1;
    const y1 = y0 + 1 === cells ? 0 : y0 + 1;
    const fx = fade(x - x0);
    const fy = fade(y - y0);
    const a = lattice[y0 * cells + x0];
    const b = lattice[y0 * cells + x1];
    const c = lattice[y1 * cells + x0];
    const d = lattice[y1 * cells + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

function worley(cells, seed) {
  const random = seededRandom(seed);
  const points = new Float32Array(cells * cells * 2);
  for (let index = 0; index < points.length; index += 1) points[index] = random();
  // Extend by exactly one cell on each side. Translate the seam copies
  // once per grid, rather than wrapping nine neighbours for every pixel.
  const stride = (cells + 2) * 2;
  const grid = new Float64Array(stride * (cells + 2));
  for (let y = -1; y <= cells; y++) {
    for (let x = -1; x <= cells; x++) {
      const src = ((y + cells) % cells * cells + (x + cells) % cells) * 2;
      const dest = (y + 1) * stride + (x + 1) * 2;
      grid[dest] = x + points[src];
      grid[dest + 1] = y + points[src + 1];
    }
  }
  return (u, v) => {
    const x = (u - Math.floor(u)) * cells;
    const y = (v - Math.floor(v)) * cells;
    const start = Math.floor(y) * stride + Math.floor(x) * 2;
    let nearest = 9;
    let second = 9;
    for (let row = start; row <= start + 2 * stride; row += stride) {
      for (let i = row; i < row + 6; i += 2) {
        // Only the closest two cells contribute. Rank squared distances
        // and recover linear distances once, outside the nine-cell loop.
        const dx = grid[i] - x;
        const dy = grid[i + 1] - y;
        const distance = dx * dx + dy * dy;
        if (distance < nearest) {
          second = nearest;
          nearest = distance;
        } else if (distance < second) {
          second = distance;
        }
      }
    }
    return [Math.sqrt(nearest), Math.sqrt(second)];
  };
}

/* ---------- height fields per material ---------- */

const HEIGHT_FIELDS = {
  cloth(field) {
    // Plain weave: warp and weft threads pass over each other alternately.
    const pitch = 8;
    const irregular = valueNoise(32, 1213);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const across = Math.sin((Math.PI * (x % pitch + 0.5)) / pitch);
        const along = Math.sin((Math.PI * (y % pitch + 0.5)) / pitch);
        const warpOnTop = (Math.floor(x / pitch) + Math.floor(y / pitch)) % 2 === 0;
        const crown = warpOnTop
          ? Math.pow(across, 0.7) * (0.55 + 0.45 * along)
          : Math.pow(along, 0.7) * (0.55 + 0.45 * across);
        field[y * SIZE + x] = 0.16 + crown * 0.7 + (irregular(x / SIZE, y / SIZE) - 0.5) * 0.16;
      }
    }
  },
  linen(field) {
    const slub = valueNoise(24, 811);
    const drift = valueNoise(9, 97);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const u = x / SIZE;
        const v = y / SIZE;
        const wobble = (drift(u, v) - 0.5) * 2.4;
        const warp = Math.abs(Math.sin((x + wobble) * Math.PI * 0.1875));
        const weft = Math.abs(Math.sin((y - wobble) * Math.PI * 0.15625));
        const over = (Math.floor(x / 5.33) + Math.floor(y / 6.4)) % 2 === 0;
        const thread = over ? warp * 0.36 + weft * 0.1 : weft * 0.36 + warp * 0.1;
        field[y * SIZE + x] = 0.3 + thread + (slub(u * 1.0, v * 3.0) - 0.5) * 0.22;
      }
    }
  },
  leather(field) {
    // Drift the crease network at two scales. Keeping the displacement
    // periodic avoids a grid of seams when the hide repeats.
    const drift = valueNoise(5, 174);
    const cells = worley(29, 4127);
    const fine = worley(64, 733);
    const soft = valueNoise(10, 59);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const u = x / SIZE;
        const v = y / SIZE;
        const du = u + 0.027 * (drift(u, v) - 0.5);
        const dv = v + 0.016 * (drift(v, u) - 0.5);
        const [near, second] = cells(du, dv);
        const crease = clamp((second - near) * 2.5, 0, 1);
        const pebble = Math.pow(crease, 0.55);
        const [fineNear] = fine(u, v);
        field[y * SIZE + x] = 0.2 + pebble * 0.39 + (1 - fineNear) * 0.13 + soft(u, v) * 0.26;
      }
    }
  },
  paper(field) {
    const a = valueNoise(64, 31);
    const b = valueNoise(128, 77);
    const laid = valueNoise(6, 5);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const u = x / SIZE;
        const v = y / SIZE;
        const lines = Math.sin(y * Math.PI * 0.25) * 0.05;
        field[y * SIZE + x] = 0.5 + (a(u, v) - 0.5) * 0.26 + (b(u, v) - 0.5) * 0.18 + lines + (laid(u, v) - 0.5) * 0.1;
      }
    }
  },
  buckram(field) {
    // The same plain weave as bookcloth, heavier and less even.
    HEIGHT_FIELDS.cloth(field);
    const slub = valueNoise(20, 433);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        field[y * SIZE + x] += (slub(x / SIZE, (y / SIZE) * 2) - 0.5) * 0.3;
      }
    }
  },
  silk(field) {
    // Fine horizontal rib with a slow drift, which gives the watered look.
    const drift = valueNoise(7, 311);
    const fine = valueNoise(96, 17);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const u = x / SIZE;
        const v = y / SIZE;
        const rib = Math.sin((y + (drift(u, v) - 0.5) * 5) * Math.PI * 0.5);
        // Fine warp crossing the floating weft. The longer undulation
        // survives mip filtering when individual ribs disappear.
        const warp = Math.sin(x * Math.PI * 0.75 + 1.4 * drift(v, u));
        const float = Math.cos(y * Math.PI / 8 + 5 * drift(u, v));
        field[y * SIZE + x] = 0.5 + rib * 0.135 + float * 0.085 + warp * 0.044 + (fine(u, v) - 0.5) * 0.08;
      }
    }
  },
  suede(field) {
    const a = valueNoise(128, 613);
    const b = valueNoise(48, 71);
    const nap = valueNoise(8, 29);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const u = x / SIZE;
        const v = y / SIZE;
        field[y * SIZE + x] = 0.5 + (a(u, v) - 0.5) * 0.4 + (b(u, v) - 0.5) * 0.2 + (nap(u, v) - 0.5) * 0.3;
      }
    }
  },
  vellum(field) {
    const cells = worley(7, 907);
    const soft = valueNoise(12, 43);
    const fine = valueNoise(96, 9);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const u = x / SIZE;
        const v = y / SIZE;
        const [near, second] = cells(u, v);
        const vein = 1 - clamp((second - near) * 9, 0, 1);
        field[y * SIZE + x] = 0.5 + soft(u, v) * 0.18 - vein * 0.1 + (fine(u, v) - 0.5) * 0.05;
      }
    }
  },
  canvas(field) {
    // Coarse plain weave of thick, uneven yarns.
    const slub = valueNoise(16, 271);
    const pitch = 16;
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const across = Math.sin((Math.PI * (x % pitch + 0.5)) / pitch);
        const along = Math.sin((Math.PI * (y % pitch + 0.5)) / pitch);
        const warpOnTop = (Math.floor(x / pitch) + Math.floor(y / pitch)) % 2 === 0;
        const crown = warpOnTop ? Math.pow(across, 0.5) * (0.6 + 0.4 * along) : Math.pow(along, 0.5) * (0.6 + 0.4 * across);
        field[y * SIZE + x] = 0.12 + crown * 0.72 + (slub(x / SIZE, (y / SIZE) * 3) - 0.5) * 0.26;
      }
    }
  },
  denim(field) {
    // 3/1 twill: diagonal wales running up to the right (period divides SIZE).
    const slub = valueNoise(24, 389);
    const pitch = 8;
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const wale = Math.sin((((x + y) % (pitch * 2)) / (pitch * 2)) * Math.PI);
        const thread = Math.sin((Math.PI * (y % pitch + 0.5)) / pitch);
        field[y * SIZE + x] = 0.2 + wale * 0.48 + thread * 0.14 + (slub(x / SIZE, (y / SIZE) * 4) - 0.5) * 0.2;
      }
    }
  },
  cork(field) {
    // Granules of bark pressed together, with dark pits between them.
    const grains = worley(40, 5101);
    const fine = valueNoise(96, 13);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const u = x / SIZE;
        const v = y / SIZE;
        const [near, second] = grains(u, v);
        const pit = clamp((second - near) * 6, 0, 1);
        field[y * SIZE + x] = 0.22 + Math.pow(pit, 0.4) * 0.5 + (fine(u, v) - 0.5) * 0.26;
      }
    }
  },
  snakeskin(field) {
    // Overlapping scales in offset rows, each a little domed.
    const soft = valueNoise(12, 641);
    const across = 16;
    const down = 16;
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const row = Math.floor(y / down);
        const shift = row % 2 ? across * 0.5 : 0;
        const u = ((x + shift) % across) / across - 0.5;
        const v = (y % down) / down - 0.5;
        const dome = clamp(1 - Math.hypot(u * 1.3, v * 1.1) * 1.8, 0, 1);
        field[y * SIZE + x] = 0.16 + Math.sqrt(dome) * 0.6 + (soft(x / SIZE, y / SIZE) - 0.5) * 0.12;
      }
    }
  },
  wood(field) {
    // Sliced veneer: long, gently wandering growth lines and fine pores.
    const drift = valueNoise(4, 1777);
    const pores = valueNoise(128, 59);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const u = x / SIZE;
        const v = y / SIZE;
        const line = Math.sin(((x + (drift(u, v) - 0.5) * 40) * Math.PI * 2) / 16);
        field[y * SIZE + x] = 0.5 + line * 0.14 + (pores(u, v) - 0.5) * 0.18;
      }
    }
  },
  acrylic(field) {
    // Cast sheet: almost perfectly smooth, with the faintest ripple.
    const ripple = valueNoise(4, 2003);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        field[y * SIZE + x] = 0.5 + (ripple(x / SIZE, y / SIZE) - 0.5) * 0.04;
      }
    }
  },
  velvet(field) {
    const a = valueNoise(128, 211);
    const nap = valueNoise(12, 19);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const u = x / SIZE;
        const v = y / SIZE;
        field[y * SIZE + x] = 0.5 + (a(u, v) - 0.5) * 0.5 + (nap(u, v) - 0.5) * 0.28;
      }
    }
  },
  washi(field) {
    // Organic handmade mulberry paper: wavy kozo pulp fibres + soft deckle clouding.
    const cloud = valueNoise(12, 877);
    const fine = valueNoise(72, 313);
    const strands = valueNoise(28, 643);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const u = x / SIZE;
        const v = y / SIZE;
        const ridge = Math.abs(strands(u * 2.2, v * 0.8) - 0.5) * 2;
        field[y * SIZE + x] = 0.42 + cloud(u, v) * 0.24 + (1 - ridge) * 0.18 + (fine(u, v) - 0.5) * 0.16;
      }
    }
  },
  lacquer(field) {
    // Hand-rubbed urushi lacquer: silky mirror finish with faint brush-polish undulation.
    const polish = valueNoise(6, 1451);
    const micro = valueNoise(48, 89);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const u = x / SIZE;
        const v = y / SIZE;
        field[y * SIZE + x] = 0.5 + (polish(u, v) - 0.5) * 0.08 + (micro(u, v) - 0.5) * 0.025;
      }
    }
  },
  tweed(field) {
    // Woollen herringbone twill with pronounced fuzzy yarns.
    const fuzz = valueNoise(96, 541);
    const pitch = 8;
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const col = Math.floor(x / 16) % 2;
        const diag = col === 0 ? x + y : x - y + SIZE;
        const wale = Math.sin(((diag % (pitch * 2)) / (pitch * 2)) * Math.PI);
        field[y * SIZE + x] = 0.2 + wale * 0.52 + (fuzz(x / SIZE, y / SIZE) - 0.5) * 0.34;
      }
    }
  }
};

/** Physically based parameters for each binding material. */
export const MATERIAL_LOOK = {
  cloth: {
    repeat: [8, 12], normal: 0.56, slope: 1.55, roughBase: 0.74, roughRange: 0.24,
    roughness: 0.96, metalness: 0.02, sheen: 0.36, sheenRoughness: 0.72, sheenFromFoil: true,
    clearcoat: 0, clearcoatRoughness: 0.7, thread: "woven"
  },
  linen: {
    repeat: [3.4, 5.4], normal: 0.84, slope: 2.0, roughBase: 0.78, roughRange: 0.22,
    roughness: 0.98, metalness: 0, sheen: 0.22, sheenRoughness: 0.88, sheenFromFoil: false,
    clearcoat: 0, clearcoatRoughness: 0.7, thread: "slub"
  },
  leather: {
    repeat: [5, 7.5], normal: 0.48, slope: 2.25, roughBase: 0.44, roughRange: 0.26,
    roughness: 0.7, metalness: 0, sheen: 0.1, sheenRoughness: 0.55, sheenFromFoil: false,
    clearcoat: 0.22, clearcoatRoughness: 0.44, thread: "none"
  },
  paper: {
    repeat: [2, 3], normal: 0.22, slope: 1.2, roughBase: 0.82, roughRange: 0.14,
    roughness: 0.92, metalness: 0, sheen: 0, sheenRoughness: 1, sheenFromFoil: false,
    clearcoat: 0, clearcoatRoughness: 0.7, thread: "fibre"
  },
  buckram: {
    repeat: [4.6, 6.9], normal: 0.9, slope: 1.6, roughBase: 0.8, roughRange: 0.2,
    roughness: 1, metalness: 0, sheen: 0.16, sheenRoughness: 0.9, sheenFromFoil: false,
    clearcoat: 0, clearcoatRoughness: 0.7, thread: "woven"
  },
  silk: {
    repeat: [5, 7.5], normal: 0.34, slope: 1.3, roughBase: 0.4, roughRange: 0.24,
    roughness: 0.72, metalness: 0.04, sheen: 1, sheenRoughness: 0.24, sheenFromFoil: false,
    clearcoat: 0.06, clearcoatRoughness: 0.4, thread: "silk"
  },
  suede: {
    repeat: [5, 7.5], normal: 0.42, slope: 1.5, roughBase: 0.9, roughRange: 0.1,
    roughness: 1, metalness: 0, sheen: 0.6, sheenRoughness: 0.8, sheenFromFoil: false,
    clearcoat: 0, clearcoatRoughness: 0.7, thread: "none"
  },
  vellum: {
    repeat: [1.6, 2.4], normal: 0.2, slope: 1.6, roughBase: 0.42, roughRange: 0.22,
    roughness: 0.62, metalness: 0, sheen: 0.05, sheenRoughness: 0.6, sheenFromFoil: false,
    clearcoat: 0.22, clearcoatRoughness: 0.42, thread: "none"
  },
  canvas: {
    repeat: [3, 4.5], normal: 1, slope: 1.7, roughBase: 0.84, roughRange: 0.16,
    roughness: 1, metalness: 0, sheen: 0.12, sheenRoughness: 0.9, sheenFromFoil: false,
    clearcoat: 0, clearcoatRoughness: 0.7, thread: "slub"
  },
  denim: {
    repeat: [5, 7.5], normal: 0.8, slope: 1.6, roughBase: 0.82, roughRange: 0.16,
    roughness: 1, metalness: 0, sheen: 0.18, sheenRoughness: 0.85, sheenFromFoil: false,
    clearcoat: 0, clearcoatRoughness: 0.7, thread: "twill"
  },
  cork: {
    repeat: [2.4, 3.6], normal: 0.9, slope: 1.8, roughBase: 0.86, roughRange: 0.12,
    roughness: 1, metalness: 0, sheen: 0.04, sheenRoughness: 1, sheenFromFoil: false,
    clearcoat: 0, clearcoatRoughness: 0.7, thread: "speckle"
  },
  snakeskin: {
    repeat: [4, 6], normal: 0.7, slope: 2.2, roughBase: 0.42, roughRange: 0.3,
    roughness: 0.66, metalness: 0.02, sheen: 0.12, sheenRoughness: 0.5, sheenFromFoil: false,
    clearcoat: 0.3, clearcoatRoughness: 0.36, thread: "scales"
  },
  wood: {
    repeat: [1, 1.5], normal: 0.26, slope: 1.4, roughBase: 0.5, roughRange: 0.2,
    roughness: 0.7, metalness: 0, sheen: 0, sheenRoughness: 1, sheenFromFoil: false,
    clearcoat: 0.34, clearcoatRoughness: 0.32, thread: "wood"
  },
  acrylic: {
    repeat: [1, 1.5], normal: 0.07, slope: 1, roughBase: 0.22, roughRange: 0.08,
    roughness: 0.28, metalness: 0, sheen: 0.18, sheenRoughness: 0.42, sheenFromFoil: false,
    clearcoat: 0.72, clearcoatRoughness: 0.14, thread: "none"
  },
  velvet: {
    repeat: [6, 9], normal: 0.3, slope: 1.3, roughBase: 0.9, roughRange: 0.1,
    roughness: 1, metalness: 0, sheen: 1, sheenRoughness: 0.38, sheenFromFoil: false,
    clearcoat: 0, clearcoatRoughness: 0.7, thread: "none"
  },
  washi: {
    repeat: [2.4, 3.6], normal: 0.42, slope: 1.45, roughBase: 0.84, roughRange: 0.14,
    roughness: 0.96, metalness: 0, sheen: 0.14, sheenRoughness: 0.88, sheenFromFoil: false,
    clearcoat: 0, clearcoatRoughness: 0.7, thread: "washi"
  },
  lacquer: {
    repeat: [1.2, 1.8], normal: 0.11, slope: 1.0, roughBase: 0.14, roughRange: 0.08,
    roughness: 0.26, metalness: 0.015, sheen: 0.08, sheenRoughness: 0.4, sheenFromFoil: false,
    clearcoat: 0.48, clearcoatRoughness: 0.15, specular: 0.55, thread: "none"
  },
  tweed: {
    repeat: [4.2, 6.3], normal: 0.92, slope: 1.85, roughBase: 0.88, roughRange: 0.12,
    roughness: 1, metalness: 0, sheen: 0.42, sheenRoughness: 0.82, sheenFromFoil: false,
    clearcoat: 0, clearcoatRoughness: 0.7, thread: "tweed"
  }
};

const materialMapCache = new Map();

/** Normal + roughness maps for a binding material (shared, cached). */
export function getMaterialMaps(kind) {
  const key = HEIGHT_FIELDS[kind] ? kind : "cloth";
  if (materialMapCache.has(key)) return materialMapCache.get(key);

  const look = MATERIAL_LOOK[key];
  const field = new Float32Array(SIZE * SIZE);
  HEIGHT_FIELDS[key](field);

  const normalCanvas = makeCanvas(SIZE, SIZE);
  const roughnessCanvas = makeCanvas(SIZE, SIZE);
  const normalContext = normalCanvas.getContext("2d");
  const roughnessContext = roughnessCanvas.getContext("2d");
  const normalImage = normalContext.createImageData(SIZE, SIZE);
  const roughnessImage = roughnessContext.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y += 1) {
    const prev = (y ? y - 1 : SIZE - 1) * SIZE;
    const next = (y + 1 === SIZE ? 0 : y + 1) * SIZE;
    for (let x = 0; x < SIZE; x += 1) {
      const index = y * SIZE + x;
      const pixel = index * 4;
      const left = x ? index - 1 : index + SIZE - 1;
      const right = x + 1 === SIZE ? index - SIZE + 1 : index + 1;
      const dx = (field[right] - field[left]) * look.slope;
      const dy = (field[next + x] - field[prev + x]) * look.slope;
      const length = Math.sqrt(dx * dx + dy * dy + 1);
      normalImage.data[pixel] = Math.round(((-dx / length) * 0.5 + 0.5) * 255);
      // CanvasTexture flips Y on upload. Up in UV space is the previous
      // scanline, so the normal's tangent Y component has the opposite sign.
      normalImage.data[pixel + 1] = Math.round(((dy / length) * 0.5 + 0.5) * 255);
      normalImage.data[pixel + 2] = Math.round(((1 / length) * 0.5 + 0.5) * 255);
      normalImage.data[pixel + 3] = 255;
      // Leather is shinier on the raised pebbles; woven stock is rougher on the threads.
      const height = clamp(field[index], 0, 1);
      const rough = key === "leather"
        ? look.roughBase + (1 - height) * look.roughRange
        : look.roughBase + height * look.roughRange;
      const value = Math.round(clamp(rough, 0, 1) * 255);
      roughnessImage.data[pixel] = value;
      roughnessImage.data[pixel + 1] = value;
      roughnessImage.data[pixel + 2] = value;
      roughnessImage.data[pixel + 3] = 255;
    }
  }
  normalContext.putImageData(normalImage, 0, 0);
  roughnessContext.putImageData(roughnessImage, 0, 0);

  const configure = (canvas, suffix) => {
    const texture = new THREE.CanvasTexture(canvas);
    texture.name = `${key}-${suffix}`;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(look.repeat[0], look.repeat[1]);
    return configureCanvasTexture(texture, { color: false, anisotropy: 12 });
  };

  const maps = {
    normal: configure(normalCanvas, "normal"),
    roughness: configure(roughnessCanvas, "roughness"),
    look
  };
  materialMapCache.set(key, maps);
  return maps;
}

/**
 * Paint the base colour of a binding material: flat dye, edge shading and the
 * fine colour variation that makes the surface read as fabric, hide or paper.
 */
export function paintMaterialBase(ctx, width, height, color, kind, seed, { spine = false, flip = false, overlay = false } = {}) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  // The grain does not depend on the dye. Where the same board is painted
  // over and over (a colour being dragged, a grid of thumbnails) `overlay`
  // keeps it as a transparent sheet and lays it on in one go, instead of
  // rasterising thousands of strokes every time.
  // Studio-size boards are cached too (a few, they are large): a book is
  // repainted many times as it is edited, and its grain never changes, so
  // after the first paint a board costs a fill and one copy. Shelf-size
  // boards, painted once each, are drawn directly unless asked otherwise.
  const transform = ctx.getTransform();
  const pixelWidth = Math.round(width * transform.a);
  const pixelHeight = Math.round(height * transform.d);
  const studio = pixelWidth * pixelHeight > GRAIN_CACHE_PIXELS;
  if (!studio && !overlay && transform.b === 0 && transform.c === 0) {
    const ready = grainCaches.small.entries.get(grainKey(pixelWidth, pixelHeight, width, height, kind, seed, spine, flip));
    if (ready) {
      ctx.drawImage(ready, 0, 0, width, height);
      return;
    }
  }
  if ((overlay || studio) && transform.b === 0 && transform.c === 0 && pixelWidth > 0 && pixelHeight > 0) {
    ctx.drawImage(grainOverlay(pixelWidth, pixelHeight, width, height, kind, seed, spine, flip), 0, 0, width, height);
    return;
  }
  paintGrain(ctx, width, height, kind, threadOf(kind), seed, spine, flip, mainSheet);
}

// Small sheets (drafts, the shelf, thumbnails) and studio-size ones, apart.
const grainCaches = { small: { limit: 24, entries: new Map() }, large: { limit: 5, entries: new Map() } };

const threadOf = (kind) => (MATERIAL_LOOK[kind] || MATERIAL_LOOK.cloth).thread;
const mainSheet = (width, height) => paintContext(makeCanvas(width, height));
const grainKey = (...parts) => parts.join("|");
const cacheFor = (pixelWidth, pixelHeight) => (pixelWidth * pixelHeight <= GRAIN_CACHE_PIXELS ? grainCaches.small : grainCaches.large);

function keepGrain(cache, key, image) {
  cache.entries.set(key, image);
  if (cache.entries.size > cache.limit) {
    const oldest = cache.entries.keys().next().value;
    const evicted = cache.entries.get(oldest);
    if (evicted.close) evicted.close();
    else evicted.width = 1;
    cache.entries.delete(oldest);
  }
}

function grainOverlay(pixelWidth, pixelHeight, width, height, kind, seed, spine, flip) {
  const key = grainKey(pixelWidth, pixelHeight, width, height, kind, seed, spine, flip);
  const cache = cacheFor(pixelWidth, pixelHeight);
  const cached = cache.entries.get(key);
  if (cached) {
    cache.entries.delete(key);
    cache.entries.set(key, cached);
    return cached;
  }
  grainStats.painted += 1;
  const canvas = makeCanvas(pixelWidth, pixelHeight);
  const ctx = paintContext(canvas);
  ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  paintGrain(ctx, width, height, kind, threadOf(kind), seed, spine, flip, mainSheet);
  keepGrain(cache, key, canvas);
  return canvas;
}

/*
 * Studio-size grain is tens of milliseconds of rasterising the first time a
 * material is seen. When the next one can be guessed (a book about to be
 * opened, a preset under the pointer), a worker paints it ahead and hands
 * back a bitmap for the cache, so the board that needs it only copies it.
 * Without workers or OffscreenCanvas this does nothing and boards paint
 * their own grain as before.
 */
/** How many studio-size grains were painted here and how many came from the worker. */
export const grainStats = { painted: 0, prefetched: 0 };
let grainWorker = null;
let grainWorkerFailed = false;
const grainPending = new Set();

function worker() {
  if (grainWorker || grainWorkerFailed) return grainWorker;
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") {
    grainWorkerFailed = true;
    return null;
  }
  try {
    grainWorker = new Worker(new URL("./grain-worker.js", import.meta.url), { type: "module" });
  } catch {
    grainWorkerFailed = true;
    return null;
  }
  grainWorker.onmessage = ({ data }) => {
    grainPending.delete(data.key);
    if (!data.bitmap) return;
    const cache = cacheFor(data.bitmap.width, data.bitmap.height);
    if (cache.entries.has(data.key)) data.bitmap.close();
    else {
      keepGrain(cache, data.key, data.bitmap);
      grainStats.prefetched += 1;
    }
  };
  grainWorker.onerror = () => {
    grainWorkerFailed = true;
    grainWorker?.terminate();
    grainWorker = null;
    grainPending.clear();
  };
  return grainWorker;
}

/**
 * Paint a board's grain ahead, off the main thread, for a board `width` x
 * `height` (logical) painted at `pixelWidth` x `pixelHeight` (a draft or the
 * studio size). Anything already cached or on its way is skipped.
 */
export function prefetchGrain(pixelWidth, pixelHeight, width, height, kind, seed, spine = false, flip = false) {
  // Never queue an entire run of fast shelf jumps behind the worker.
  if (grainPending.size >= 16 && pixelWidth * pixelHeight <= GRAIN_CACHE_PIXELS) return;
  const key = grainKey(pixelWidth, pixelHeight, width, height, kind, seed, spine, flip);
  if (grainPending.has(key) || cacheFor(pixelWidth, pixelHeight).entries.has(key)) return;
  const target = worker();
  if (!target) return;
  grainPending.add(key);
  target.postMessage({ key, pixelWidth, pixelHeight, width, height, kind, thread: threadOf(kind), seed, spine, flip });
}

/* ---------- paper ---------- */

export const PAPER_STOCKS = {
  cream: { label: "Cream", base: "#e8e1d3", warm: "103,87,64" },
  white: { label: "Bright white", base: "#f1eeea", warm: "96,92,88" },
  ivory: { label: "Ivory", base: "#efe6cf", warm: "118,94,54" },
  grey: { label: "Soft grey", base: "#dcdad5", warm: "80,80,84" },
  aged: { label: "Aged", base: "#e1d2ad", warm: "124,92,44" },
  blush: { label: "Blush", base: "#efdfd8", warm: "128,84,76" },
  rice: { label: "Rice paper", base: "#f1ede2", warm: "110,104,84", fibre: 2.4 },
  kraft: { label: "Kraft", base: "#cdb998", warm: "112,78,38", fibre: 1.9 },
  obsidian: { label: "Obsidian black", base: "#1f2024", warm: "12,12,16", fibre: 0.6, dark: true }
};

export function drawPaperSurface(ctx, width, height, random, stock = "cream") {
  const paper = PAPER_STOCKS[stock] || PAPER_STOCKS.cream;
  ctx.fillStyle = paper.base;
  ctx.fillRect(0, 0, width, height);

  const wash = ctx.createLinearGradient(0, 0, width, height);
  wash.addColorStop(0, "rgba(255,255,255,0.22)");
  wash.addColorStop(0.42, "rgba(255,255,255,0.035)");
  wash.addColorStop(1, `rgba(${paper.warm},0.08)`);
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);

  const area = (width * height) / (512 * 768);
  for (let fibre = 0; fibre < 2400 * area * (paper.fibre || 1); fibre += 1) {
    const x = random() * width;
    const y = random() * height;
    const length = 5 + random() * 34;
    ctx.strokeStyle = random() > 0.44
      ? `rgba(255,255,255,${0.025 + random() * 0.045})`
      : `rgba(${paper.warm},${0.018 + random() * 0.035})`;
    ctx.lineWidth = 0.45 + random() * 0.65;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(Math.min(width, x + length), y + (random() - 0.5) * 2.2);
    ctx.stroke();
  }
  for (let fleck = 0; fleck < 1200 * area; fleck += 1) {
    const tone = Math.round(112 + random() * 94);
    ctx.fillStyle = `rgba(${tone},${tone - 5},${tone - 13},${0.016 + random() * 0.025})`;
    const size = 0.5 + random() * 1.1;
    ctx.fillRect(random() * width, random() * height, size, size);
  }
}

const paperFaceCache = new Map();

/** Blank paper face, shared by the page block and unprinted leaves. */
export function getPaperFaceTexture(stock = "cream") {
  const key = PAPER_STOCKS[stock] ? stock : "cream";
  if (paperFaceCache.has(key)) return paperFaceCache.get(key);
  const canvas = makeCanvas(512, 768);
  drawPaperSurface(canvas.getContext("2d"), 512, 768, seededRandom(hashSeed(`paper-${key}`)), key);
  const texture = configureCanvasTexture(new THREE.CanvasTexture(canvas));
  texture.name = `paper-face-${key}`;
  paperFaceCache.set(key, texture);
  return texture;
}

/* ---------- page edges ---------- */

const pageEdgeCache = new Map();

/**
 * Textures for the trimmed edges of the block. The plain pair is tinted by the
 * material colour (natural, gilt, stained); `sprinkled` and `ombre` bake the
 * colour into the texture.
 */
/** Edge finishes whose colour is painted into the edge texture. */
export const BAKED_EDGES = new Set(["sprinkled", "ombre", "marbled", "paste", "gauffered", "botanical", "gilt_crimson"]);

export function getPageEdgeTextures(variant = "plain", color = "#c6532f") {
  const baked = BAKED_EDGES.has(variant);
  const key = baked ? `${variant}-${color}` : "plain";
  if (pageEdgeCache.has(key)) {
    const cached = pageEdgeCache.get(key);
    pageEdgeCache.delete(key);
    pageEdgeCache.set(key, cached);
    return cached;
  }

  const make = (width, height, suffix) => {
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext("2d");
    const random = seededRandom(hashSeed(`edge-${suffix}`));
    ctx.fillStyle = variant === "gauffered"
      ? "#efe6d2"
      : variant === "gilt_crimson"
        ? mixHex(color || "#e4bc68", "#f0d68e", 0.32)
        : variant === "marbled"
          ? "#e8dfd0"
          : "#dcd5c7";
    ctx.fillRect(0, 0, width, height);
    if (variant === "gilt_crimson") {
      // Subtle burnished gold-leaf tonal movement before sheet edges & crimson crevices.
      const leafGrad = ctx.createLinearGradient(0, 0, width, height);
      leafGrad.addColorStop(0, mixHex(color || "#e4bc68", "#fff0be", 0.28));
      leafGrad.addColorStop(0.45, color || "#e4bc68");
      leafGrad.addColorStop(0.8, mixHex(color || "#e4bc68", "#b98738", 0.24));
      leafGrad.addColorStop(1, mixHex(color || "#e4bc68", "#f3db96", 0.2));
      ctx.fillStyle = leafGrad;
      ctx.fillRect(0, 0, width, height);
    }
    if (variant === "ombre") {
      // Stain that fades from the tail to the head (fore-edge) or from the
      // fore-edge inwards (head and tail).
      const fade = suffix === "fore"
        ? ctx.createLinearGradient(0, height, 0, 0)
        : ctx.createLinearGradient(width, 0, 0, 0);
      fade.addColorStop(0, color);
      fade.addColorStop(suffix === "fore" ? 0.92 : 0.8, "rgba(220,213,199,0)");
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
    }
    if (variant === "marbled") {
      // Antique combed nonpareil / Turkish stone marbling: layered primary, deep umber,
      // pale ivory and ochre hair-veins dragged into delicate feathered ripples.
      const deepInk = mixHex(color, "#1d1814", 0.48);
      const paleInk = mixHex(color, "#f6efe0", 0.56);
      const ochreInk = "#b38c4e";
      const across = suffix === "fore" ? width : height;
      const along = suffix === "fore" ? height : width;
      const combPitch = Math.max(16, across * 0.15);
      // Soft stone-wash pools underneath
      const poolCount = Math.round((width * height) / 4800);
      for (let i = 0; i < poolCount; i += 1) {
        const px = random() * width;
        const py = random() * height;
        const rx = 10 + random() * 24;
        const ry = 8 + random() * 20;
        ctx.fillStyle = i % 3 === 0 ? paleInk : i % 3 === 1 ? color : deepInk;
        ctx.globalAlpha = 0.14 + random() * 0.16;
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, random() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Combed feathered veins running along the stack
      const veins = Math.round((width * height) / 1450);
      for (let vein = 0; vein < veins; vein += 1) {
        const base = random() * across;
        const amp1 = 4 + random() * 14;
        const amp2 = 1.5 + random() * 5;
        const freq1 = (Math.PI * 2) / (58 + random() * 96);
        const freq2 = (Math.PI * 2) / combPitch;
        const p1 = random() * Math.PI * 2;
        const p2 = random() * Math.PI * 2;
        const pick = random();
        ctx.strokeStyle = pick < 0.38 ? color : pick < 0.66 ? deepInk : pick < 0.88 ? paleInk : ochreInk;
        ctx.globalAlpha = pick > 0.88 ? 0.34 : 0.28 + random() * 0.38;
        ctx.lineWidth = pick > 0.88 ? 0.8 + random() * 1.1 : 1.1 + random() * 3.1;
        ctx.beginPath();
        for (let s = 0; s <= along; s += 5) {
          const offset = Math.sin(s * freq1 + p1) * amp1 + Math.sin(s * freq2 + p2) * amp2;
          const a = base + offset;
          if (suffix === "fore") {
            if (s) ctx.lineTo(a, s);
            else ctx.moveTo(a, s);
          } else if (s) {
            ctx.lineTo(s, a);
          } else {
            ctx.moveTo(s, a);
          }
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (variant === "paste") {
      // German paste paper: coloured paste dragged into fans with a comb.
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
      const fan = Math.max(28, Math.min(width, height) * 0.9);
      ctx.strokeStyle = "rgba(250,244,230,0.55)";
      ctx.lineWidth = 1.6;
      for (let cy = 0; cy < height + fan; cy += fan) {
        for (let cx = 0; cx < width + fan; cx += fan) {
          for (let ring = 3; ring < fan * 0.6; ring += 4) {
            ctx.beginPath();
            ctx.arc(cx, cy, ring, Math.PI, Math.PI * 1.5);
            ctx.stroke();
          }
        }
      }
    }
    // The same folded sections turn the corner. Draw along the page,
    // stepping through the depth (U on the fore-edge, V on head/tail).
    const metallicEdge = variant === "gilt_crimson" || variant === "gauffered";
    const fore = suffix === "fore";
    const depth = fore ? width : height;
    const length = fore ? height : width;
    const leaf = seededRandom(731);
    const lineScale = metallicEdge ? 0.54 : 1;
    ctx.save();
    if (fore) ctx.transform(0, 1, 1, 0, 0, 0);
    for (let i = 1; i < 192; i++) {
      const y = (i + (leaf() - 0.5) * 0.38) * depth / 192;
      const shade = Math.round(90 + leaf() * 75);
      const signature = i % 16 === 0;
      const bright = !signature && leaf() > 0.71;
      const ink = leaf();
      ctx.strokeStyle = bright
        ? `rgba(255,252,244,${(0.14 + ink * 0.18) * lineScale})`
        : variant === "gilt_crimson" && signature
          ? `rgba(132,20,18,${0.42 + ink * 0.2})`
          : `rgba(${shade},${shade - 4},${shade - 10},${(signature ? 0.39 : 0.09 + ink * 0.25) * lineScale})`;
      ctx.lineWidth = depth / 256 * (signature ? 1.12 : 0.32 + leaf() * 0.48);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(length * 0.3, y + leaf() - 0.5, length * 0.72, y + leaf() - 0.5, length, y);
      ctx.stroke();
      if (signature) {
        ctx.fillStyle = "rgba(255,248,216,0.18)";
        ctx.fillRect(0, y + depth / 410, length, depth / 390);
      }
    }
    ctx.restore();
    if (variant === "sprinkled") {
      // Fine Venetian brush-misted speckles: dense micro-spatter with natural sepia undertone.
      const deepDrop = mixHex(color, "#241610", 0.36);
      const count = Math.round((width * height) / 56);
      for (let dot = 0; dot < count; dot += 1) {
        const r = 0.42 + Math.pow(random(), 2.4) * 1.95;
        ctx.fillStyle = random() > 0.28 ? color : deepDrop;
        ctx.globalAlpha = 0.26 + random() * 0.56;
        ctx.beginPath();
        ctx.arc(random() * width, random() * height, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (variant === "gauffered") {
      // Renaissance gold-tooled edge: fine beaded fillets along board margins, chased
      // diamond trellis and punched 4-dot rosettes with specular highlight offset.
      const horizontal = suffix !== "fore";
      const margin = Math.round((horizontal ? height : width) * 0.12);
      const drawBorderRule = (offset, dark) => {
        ctx.strokeStyle = dark ? "rgba(74,48,14,0.44)" : "rgba(255,250,232,0.42)";
        ctx.lineWidth = dark ? 1.4 : 0.9;
        ctx.beginPath();
        if (horizontal) {
          ctx.moveTo(0, offset);
          ctx.lineTo(width, offset);
          ctx.moveTo(0, height - offset);
          ctx.lineTo(width, height - offset);
        } else {
          ctx.moveTo(offset, 0);
          ctx.lineTo(offset, height);
          ctx.moveTo(width - offset, 0);
          ctx.lineTo(width - offset, height);
        }
        ctx.stroke();
      };
      drawBorderRule(margin, true);
      drawBorderRule(margin + 1.2, false);
      drawBorderRule(margin + 5, true);

      const cell = horizontal ? 24 : 28;
      ctx.save();
      ctx.beginPath();
      if (horizontal) ctx.rect(0, margin + 6, width, height - (margin + 6) * 2);
      else ctx.rect(margin + 6, 0, width - (margin + 6) * 2, height);
      ctx.clip();
      // Diagonal chased lattice lines (shadow + fine specular rim)
      for (let pass = 0; pass < 2; pass += 1) {
        const shift = pass === 0 ? 0 : 1.1;
        ctx.strokeStyle = pass === 0 ? "rgba(72,46,12,0.38)" : "rgba(255,248,224,0.36)";
        ctx.lineWidth = pass === 0 ? 1.2 : 0.8;
        ctx.beginPath();
        for (let k = -height; k < width + height; k += cell) {
          ctx.moveTo(k + shift, 0);
          ctx.lineTo(k + height + shift, height);
          ctx.moveTo(k + shift, 0);
          ctx.lineTo(k - height + shift, height);
        }
        ctx.stroke();
      }
      // Punched gilt rosettes centered in every diamond
      for (let y = cell * 0.5; y < height; y += cell) {
        const row = Math.floor(y / cell);
        for (let x = (row % 2 ? cell * 0.5 : 0); x < width + cell; x += cell) {
          ctx.fillStyle = "rgba(74,48,14,0.48)";
          ctx.beginPath();
          ctx.arc(x, y, 2.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(255,250,232,0.45)";
          ctx.beginPath();
          ctx.arc(x - 0.8, y - 0.8, 0.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(74,48,14,0.34)";
          for (let a = 0; a < 4; a += 1) {
            const ang = (a * Math.PI) / 2;
            ctx.beginPath();
            ctx.arc(x + Math.cos(ang) * 5.2, y + Math.sin(ang) * 5.2, 1.15, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }
    if (variant === "gilt_crimson") {
      // Carmine boles show through the burnished gold at the board margins.
      const marginWash = suffix === "fore"
        ? ctx.createLinearGradient(0, 0, width, 0)
        : ctx.createLinearGradient(0, 0, 0, height);
      marginWash.addColorStop(0, "rgba(136,18,16,0.58)");
      marginWash.addColorStop(0.16, "rgba(164,26,22,0.22)");
      marginWash.addColorStop(0.5, "rgba(164,26,22,0.06)");
      marginWash.addColorStop(0.84, "rgba(164,26,22,0.22)");
      marginWash.addColorStop(1, "rgba(136,18,16,0.54)");
      ctx.fillStyle = marginWash;
      ctx.fillRect(0, 0, width, height);
    }
    if (variant === "botanical") {
      // Victorian watercolour fore-edge botanical: twin fine curved stems, tapered
      // veined lanceolate leaves and muted wildflower buds.
      ctx.save();
      const stemInk = mixHex(color, "#26331e", 0.34);
      const leafLight = mixHex(color, "#d9dfc8", 0.26);
      const budRose = "#c98b7c";
      const budOchre = "#d9be76";
      const horizontal = suffix !== "fore";
      const span = horizontal ? width : height;
      const across = horizontal ? height : width;
      const toXY = (s, a) => (horizontal ? [s, a] : [a, s]);
      // Soft watercolour cream-sage mist along center
      const mist = horizontal
        ? ctx.createLinearGradient(0, 0, 0, height)
        : ctx.createLinearGradient(0, 0, width, 0);
      mist.addColorStop(0, "rgba(232,226,210,0)");
      mist.addColorStop(0.5, "rgba(205,212,188,0.22)");
      mist.addColorStop(1, "rgba(232,226,210,0)");
      ctx.fillStyle = mist;
      ctx.fillRect(0, 0, width, height);

      // Twin intertwining fine stems
      [0, 1].forEach((branch) => {
        const amp = across * (branch === 0 ? 0.16 : 0.11);
        const freq = branch === 0 ? 0.017 : 0.023;
        const phase = branch === 0 ? 0.4 : 2.5;
        ctx.strokeStyle = stemInk;
        ctx.lineWidth = Math.max(1.1, across * (branch === 0 ? 0.009 : 0.0065));
        ctx.globalAlpha = branch === 0 ? 0.68 : 0.46;
        ctx.beginPath();
        for (let s = 0; s <= span; s += 6) {
          const a = across * 0.5 + Math.sin(s * freq + phase) * amp;
          const [x, y] = toXY(s, a);
          if (s) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.stroke();
      });

      // Delicate tapered Bezier leaves with midrib & occasional wildflower buds
      const spacing = 30;
      for (let s = 22; s < span - 20; s += spacing) {
        const wave = across * 0.5 + Math.sin(s * 0.017 + 0.4) * across * 0.16;
        const slope = Math.cos(s * 0.017 + 0.4) * across * 0.16 * 0.017;
        const side = Math.round(s / spacing) % 2 ? 1 : -1;
        const [lx, ly] = toXY(s, wave);
        const len = across * (0.14 + random() * 0.07);
        const wid = len * 0.28;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate((horizontal ? Math.atan(slope) : Math.PI * 0.5 - Math.atan(slope)) + side * (0.58 + random() * 0.24));
        ctx.globalAlpha = 0.58 + random() * 0.22;
        ctx.fillStyle = random() > 0.35 ? color : leafLight;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(len * 0.45, -wid, len, 0);
        ctx.quadraticCurveTo(len * 0.45, wid, 0, 0);
        ctx.fill();
        ctx.strokeStyle = stemInk;
        ctx.lineWidth = 0.7;
        ctx.globalAlpha = 0.42;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len * 0.86, 0);
        ctx.stroke();
        ctx.restore();

        // Delicate wildflower bud every third sprig
        if (Math.round(s / spacing) % 3 === 1) {
          const [bx, by] = toXY(s + 10, wave - side * across * 0.14);
          ctx.fillStyle = Math.round(s / spacing) % 6 === 1 ? budRose : budOchre;
          ctx.globalAlpha = 0.66;
          for (let p = 0; p < 4; p += 1) {
            const ang = (p * Math.PI) / 2 + 0.4;
            ctx.beginPath();
            ctx.ellipse(bx + Math.cos(ang) * 3.1, by + Math.sin(ang) * 3.1, 2.8, 1.9, ang, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = "#efe5c6";
          ctx.beginPath();
          ctx.arc(bx, by, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    const shade = ctx.createLinearGradient(0, 0, fore ? depth : 0, fore ? 0 : depth);
    shade.addColorStop(0, "rgba(48,33,20,0.32)");
    shade.addColorStop(0.045, "rgba(48,33,20,0.085)");
    shade.addColorStop(0.15, "rgba(48,33,20,0)");
    shade.addColorStop(0.85, "rgba(48,33,20,0)");
    shade.addColorStop(0.955, "rgba(48,33,20,0.085)");
    shade.addColorStop(1, "rgba(48,33,20,0.32)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);
    return configureCanvasTexture(new THREE.CanvasTexture(canvas));
  };

  const textures = baked
    ? { fore: make(256, 1024, "fore"), headTail: make(1024, 192, "head-tail") }
    : { fore: make(512, 2048, "fore"), headTail: make(2048, 384, "head-tail") };
  pageEdgeCache.set(key, textures);
  // Dragging the colour picker makes many variants; keep enough headroom for
  // resident shelf volumes plus recent picker edits, evicting least-recently-used.
  if (pageEdgeCache.size > 24) {
    const oldest = [...pageEdgeCache.keys()].find((candidate) => candidate !== "plain");
    const stale = pageEdgeCache.get(oldest);
    if (stale) {
      if (stale.fore?.image && "width" in stale.fore.image) stale.fore.image.width = stale.fore.image.height = 1;
      if (stale.headTail?.image && "width" in stale.headTail.image) stale.headTail.image.width = stale.headTail.image.height = 1;
      stale.fore?.dispose();
      stale.headTail?.dispose();
      pageEdgeCache.delete(oldest);
    }
  }
  return textures;
}

/** Two-colour woven silk cord for headbands (colour map + shared thread bump). */
const headbandCache = new Map();
let headbandBumpTexture = null;

export function getHeadbandBumpTexture() {
  if (headbandBumpTexture) return headbandBumpTexture;
  const w = 64;
  const h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#6e6e6e";
  ctx.fillRect(0, 0, w, h);
  // Tight diagonal twisted silk threads wrapped round the cord core.
  for (let y = 0; y < h; y += 4) {
    const grad = ctx.createLinearGradient(0, y, 0, y + 4);
    grad.addColorStop(0, "#3a3a3a");
    grad.addColorStop(0.45, "#ececec");
    grad.addColorStop(0.7, "#c8c8c8");
    grad.addColorStop(1, "#3a3a3a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, w, 4);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1;
  for (let x = -h; x < w + h; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h * 0.25, h);
    ctx.stroke();
  }
  headbandBumpTexture = configureCanvasTexture(new THREE.CanvasTexture(canvas), { color: false, anisotropy: 8 });
  headbandBumpTexture.wrapS = THREE.RepeatWrapping;
  headbandBumpTexture.wrapT = THREE.RepeatWrapping;
  headbandBumpTexture.repeat.set(1, 3.5);
  return headbandBumpTexture;
}

export function getHeadbandTexture(first, second) {
  const key = `${first}-${second}`;
  if (headbandCache.has(key)) {
    const cached = headbandCache.get(key);
    headbandCache.delete(key);
    headbandCache.set(key, cached);
    return cached;
  }
  const w = 32;
  const h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext("2d");
  const bands = 8;
  const bandH = h / bands;
  for (let band = 0; band < bands; band += 1) {
    ctx.fillStyle = band % 2 ? second : first;
    ctx.fillRect(0, band * bandH, w, bandH);
  }
  // Fine silk winding highlights and crevices across every thread turn.
  for (let y = 0; y < h; y += 4) {
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(0, y, w, 1);
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(0, y + 1.4, w, 1.1);
  }
  // Subtle woven bead along the upper crown edge.
  const bead = ctx.createLinearGradient(0, 0, w, 0);
  bead.addColorStop(0, "rgba(0,0,0,0.22)");
  bead.addColorStop(0.35, "rgba(255,255,255,0.12)");
  bead.addColorStop(0.65, "rgba(255,255,255,0.04)");
  bead.addColorStop(1, "rgba(0,0,0,0.28)");
  ctx.fillStyle = bead;
  ctx.fillRect(0, 0, w, h);

  const texture = configureCanvasTexture(new THREE.CanvasTexture(canvas));
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 3.5);
  headbandCache.set(key, texture);
  if (headbandCache.size > 48) {
    const oldest = headbandCache.keys().next().value;
    const stale = headbandCache.get(oldest);
    if (stale) {
      if (stale.image && "width" in stale.image) stale.image.width = stale.image.height = 1;
      stale.dispose();
      headbandCache.delete(oldest);
    }
  }
  return texture;
}

/** Fine engraving bump map for 3D metal corner protectors. */
const cornerBumpCache = new Map();
export function getCornerBumpTexture(style = "plain") {
  const key = ["engraved", "scalloped", "filigree"].includes(style) ? style : "plain";
  if (cornerBumpCache.has(key)) return cornerBumpCache.get(key);
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#dddddd";
  ctx.fillRect(0, 0, size, size);
  // Subtle hammered/brushed metallic grain
  const random = seededRandom(hashSeed(`corner-${key}`));
  for (let i = 0; i < 420; i += 1) {
    const shade = Math.round(168 + random() * 32);
    ctx.strokeStyle = `rgba(${shade},${shade},${shade},0.22)`;
    ctx.lineWidth = 0.8;
    const x = random() * size;
    const y = random() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 14 + random() * 18, y + (random() - 0.5) * 6);
    ctx.stroke();
  }
  // The same linear values drive the bump and the darkening of the cuts.
  ctx.scale(size, size);
  ctx.lineCap = "round";
  const cut = (path, width, tint = "#3e3e3e") => {
    ctx.beginPath();
    path();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = width + 0.028;
    ctx.stroke();
    ctx.strokeStyle = tint;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const ring = (radius) => () => ctx.arc(0.23, 0.23, radius, 0, Math.PI * 2);
  const inset = (sum) => () => {
    ctx.moveTo(0.06, sum - 0.06);
    ctx.lineTo(sum - 0.06, 0.06);
  };
  const dot = (x, y, radius, tint) => {
    ctx.beginPath();
    ctx.fillStyle = tint;
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  cut(() => {
    ctx.moveTo(0.89, 0.049);
    ctx.lineTo(0.22, 0.049);
    ctx.quadraticCurveTo(0.049, 0.049, 0.049, 0.22);
    ctx.lineTo(0.049, 0.89);
  }, 0.016, "#777777");
  cut(ring(0.068), 0.03);
  if (key === "plain") {
    cut(inset(0.898), 0.018, "#8e8e8e");
  } else {
    cut(ring(0.12), 0.02);
    if (key === "filigree") {
      cut(inset(0.836), 0.026);
      cut(() => {
        ctx.moveTo(0.082, 0.51);
        ctx.quadraticCurveTo(0.1, 0.098, 0.51, 0.082);
      }, 0.016);
      cut(() => {
        ctx.moveTo(0.11, 0.31);
        ctx.quadraticCurveTo(0.526, 0.529, 0.31, 0.11);
      }, 0.026);
    } else if (key === "scalloped") {
      for (let i = 0; i <= 4; i += 1) {
        const offset = 0.09 + 0.158 * i;
        cut(() => ctx.arc(offset, 0.812 - offset, 0.113, Math.PI * 0.75, Math.PI * 1.75), 0.031);
        dot(offset - 0.028, 0.784 - offset, 0.026, "#606060");
      }
    } else {
      cut(inset(0.715), 0.031);
      cut(inset(0.914), 0.027);
      for (let i = 0; i <= 8; i += 1) {
        const x = 0.083 + 0.081 * i;
        dot(x, 0.815 - x, 0.034, "#484848");
        dot(x - 0.006, 0.809 - x, 0.015, "#ffffff");
      }
      for (const [x, y] of [[0.12, 0.447], [0.447, 0.12]]) {
        dot(x, y, 0.05, "#484848");
        dot(x, y, 0.028, "#ffffff");
      }
    }
  }
  const texture = configureCanvasTexture(new THREE.CanvasTexture(canvas), { color: false, anisotropy: 8 });
  // Corner UVs measure distances from the physical apex in both axes.
  // Canvas row 0 is the outer edge of the fitting on all four boards.
  texture.flipY = false;
  cornerBumpCache.set(key, texture);
  return texture;
}

/** Derive micro-bump and roughness textures from the loaded walnut wood photo. */
export function createWoodMicroMaps(image, repeatX, repeatY, rotation = 0) {
  const size = 256;
  const bumpCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);
  const bCtx = bumpCanvas.getContext("2d");
  const rCtx = roughCanvas.getContext("2d");
  bCtx.drawImage(image, 0, 0, size, size);
  const src = bCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.createImageData(size, size);
  const d = src.data;
  const rd = rImg.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    // Enhance wood pore contrast for crisp satin-lacquered grain micro-bump
    const bVal = clamp((lum - 72) * 2.1 + 128, 0, 255);
    d[i] = d[i + 1] = d[i + 2] = bVal;
    d[i + 3] = 255;
    // Darker open pores are slightly rougher; smooth latewood is more satin
    const rVal = clamp(205 - (lum / 255) * 95, 90, 228);
    rd[i] = rd[i + 1] = rd[i + 2] = rVal;
    rd[i + 3] = 255;
  }
  bCtx.putImageData(src, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const wrap = (canvas, name) => {
    const tex = configureCanvasTexture(new THREE.CanvasTexture(canvas), { color: false, anisotropy: 8 });
    tex.name = name;
    tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.center.set(0.5, 0.5);
    tex.rotation = rotation;
    return tex;
  };
  return {
    bump: wrap(bumpCanvas, "walnut-bump"),
    roughness: wrap(roughCanvas, "walnut-roughness")
  };
}

/** A folded insert sleeve. Creases follow the cut edge and the actual notch. */
let pocketTexture;
export function getPocketTexture() {
  if (pocketTexture) return pocketTexture;
  const canvas = makeCanvas(800, 498);
  const ctx = canvas.getContext("2d");
  const folds = ctx.createLinearGradient(0, 0, 0, 498);
  for (const [p, colour] of [[0, "#e1ded8"], [.012, "#ffffff"], [.04, "#fdfaf5"], [.62, "#ede9e6"],
    [.92, "#e2ddd7"], [.956, "#d9d5cf"], [.961, "#fffaf5"], [1, "#ccc7c0"]]) folds.addColorStop(p, colour);
  ctx.fillStyle = folds;
  ctx.fillRect(0, 0, 800, 498);
  for (const sign of [1, -1]) {
    ctx.save();
    if (sign < 0) { ctx.translate(800, 0); ctx.scale(-1, 1); }
    const crease = ctx.createLinearGradient(0, 0, 38, 0);
    crease.addColorStop(0, "#33231530");
    crease.addColorStop(.42, "#524b3615");
    crease.addColorStop(.51, "#37231366");
    crease.addColorStop(.55, "#ffffff99");
    crease.addColorStop(1, "#edddbb00");
    ctx.fillStyle = crease;
    ctx.fillRect(0, 0, 38, 498);
    ctx.restore();
  }
  for (const depth of [8, 17, 20]) {
    ctx.beginPath();
    ctx.moveTo(20, depth);
    ctx.lineTo(312 - depth / 2, depth);
    ctx.quadraticCurveTo(351, depth + 51, 400, depth + 51);
    ctx.quadraticCurveTo(449, depth + 51, 488 + depth / 2, depth);
    ctx.lineTo(780, depth);
    ctx.lineWidth = depth === 8 ? 2.2 : .85;
    ctx.strokeStyle = "#76562890";
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(400, 265);
  ctx.strokeStyle = "#58422594";
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 32; i++) {
    ctx.rotate(Math.PI / 16);
    ctx.beginPath();
    ctx.ellipse(0, -35, 7, i % 4 === 0 ? 38 : 24, 0, 0, 2 * Math.PI);
    ctx.stroke();
  }
  for (let i = 0; i < 2; i++) {
    ctx.rotate(Math.PI);
    ctx.fillStyle = "#6c452764";
    ctx.fillRect(105, -1, 140, 2);
    ctx.beginPath();
    ctx.ellipse(95, 0, 4, 4, 0, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
  pocketTexture = configureCanvasTexture(new THREE.CanvasTexture(canvas), { color: true, anisotropy: 4 });
  pocketTexture.name = "folded-paper";
  return pocketTexture;
}

/* ---------- contact shadow ---------- */

let contactShadowTexture = null;
let bookShadow = null;

/** A rectangular umbra under the boards and an increasingly diffuse fringe.
 * The desk objects and rail still use the oval footprint below. */
export function getBookShadowTexture() {
  if (bookShadow) return bookShadow;
  const canvas = makeCanvas(384, 160);
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(canvas.width, canvas.height);
  for (let y = 0, i = 0; y < canvas.height; y++) {
    const dy = Math.max(0, Math.abs(y - 79.5) - 24);
    for (let x = 0; x < canvas.width; x++) {
      const dx = Math.max(0, Math.abs(x - 191.5) - 131);
      const radius = dx * dx + dy * dy;
      image.data[i++] = 255;
      image.data[i++] = 255;
      image.data[i++] = 255;
      image.data[i++] = 255 * (.66 * Math.exp(-radius / 128) + .34 * Math.exp(-radius / 925));
    }
  }
  ctx.putImageData(image, 0, 0);
  bookShadow = configureCanvasTexture(new THREE.CanvasTexture(canvas), { color: false, anisotropy: 8 });
  bookShadow.name = "binding-contact";
  return bookShadow;
}

export function getContactShadowTexture() {
  if (contactShadowTexture) return contactShadowTexture;
  const canvas = makeCanvas(512, 128);
  const ctx = canvas.getContext("2d");
  // Two-layer contact shadow: tight dark ambient occlusion core + wide soft penumbra.
  ctx.translate(256, 64);
  ctx.scale(1, 0.25);
  const penumbra = ctx.createRadialGradient(0, 0, 8, 0, 0, 252);
  penumbra.addColorStop(0, "rgba(255,255,255,0.85)");
  penumbra.addColorStop(0.32, "rgba(255,255,255,0.52)");
  penumbra.addColorStop(0.68, "rgba(255,255,255,0.14)");
  penumbra.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = penumbra;
  ctx.fillRect(-256, -256, 512, 512);

  ctx.save();
  ctx.scale(1, 0.7);
  const core = ctx.createRadialGradient(0, 0, 6, 0, 0, 210);
  core.addColorStop(0, "rgba(255,255,255,0.75)");
  core.addColorStop(0.65, "rgba(255,255,255,0.3)");
  core.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = core;
  ctx.fillRect(-256, -256, 512, 512);
  ctx.restore();

  contactShadowTexture = configureCanvasTexture(new THREE.CanvasTexture(canvas), {
    color: false,
    anisotropy: 8
  });
  contactShadowTexture.name = "soft-contact-shadow";
  return contactShadowTexture;
}
