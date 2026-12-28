// A sheet is one material grid with two prints. Work in the book's unscaled
// coordinates: the block can grow thicker without stretching the paper.
export const COLUMNS = 28;
export const ROWS = 10;
const STRIDE = (COLUMNS + 1) * 3;
const COUNT = STRIDE * (ROWS + 1);
const bow = new Float32Array(COLUMNS + 1);
const valley = new Float32Array(COLUMNS + 1);
const corner = new Float32Array(COLUMNS + 1);
const wave = new Float32Array(COLUMNS + 1);
const fall = new Float32Array(COLUMNS + 1);
for (let i = 0; i <= COLUMNS; i++) {
  const u = i / COLUMNS;
  bow[i] = Math.sin(u * Math.PI) * (.68 + .33 * u) + .1 * u * u;
  valley[i] = (1 - Math.exp(-11 * u)) * (1 - u) * (1 + .58 * u);
  corner[i] = u ** 2.2;
  wave[i] = Math.sin(u * Math.PI * 2);
  fall[i] = u * u * (3 - 2 * u);
}

// Stock controls hand and recovery. All of these are dimensionless ratios,
// not measurements of a particular paper or estimates of its grammage.
const stocks = {
  cream: [1, 1], white: [.96, 1.03], aged: [1.08, .96], ivory: [.91, 1.04],
  blush: [.94, 1], grey: [.99, 1.05], obsidian: [.81, 1.1],
  kraft: [.75, 1.12], rice: [1.25, .91]
};
export const response = (stock) => stocks[stock] || stocks.cream;

/** The compressed packets beneath the type follow the same gutter and fall. */
export function stackProfile(column, drop) {
  return .022 * valley[column] + .004 * bow[column] - drop * fall[column];
}

// Two alternating chord constraints. Project horizontal strips from the seam
// and vertical strips outwards from the centre. This conserves both sets of
// edge lengths to floating precision for modest bends. A small shear remains
// at a strongly twisted corner. No solver state or allocations per frame.
export function bendSheet(front, back, width, height, curve, twist, arch, drop = 0) {
  const dx = width / COLUMNS, dy = height / ROWS;
  const dx2 = dx * dx, dy2 = dy * dy;
  const a = front.position.array, b = back.position.array;
  const n = front.normal.array, m = back.normal.array;
  for (let row = 0; row <= ROWS; row++) {
    const y = .5 - row / ROWS;
    const pull = twist * y;
    const lift = curve * (1 + y * .13);
    for (let col = 0; col <= COLUMNS; col++) {
      const o = row * STRIDE + col * 3;
      a[o + 1] = y;
      const z = lift * bow[col] + arch * valley[col] + pull * corner[col] + twist * .044 * wave[col] - drop * fall[col];
      // Saturate the slope only at extreme page-block thickness and twist.
      a[o + 2] = col ? Math.min(a[o - 1] + .93 * dx, Math.max(a[o - 1] - .93 * dx, z)) : 0;
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let row = 0; row <= ROWS; row++) {
      const base = row * STRIDE;
      a[base] = -.5;
      for (let o = base + 3; o < base + STRIDE; o += 3) {
        const z = a[o + 2] - a[o - 1];
        const y = (a[o + 1] - a[o - 2]) * height;
        a[o] = a[o - 3] + Math.sqrt(Math.max(dx2 * .01, dx2 - z * z - y * y)) / width;
      }
    }
    if (!twist && !curve) break;
    for (let dir = -1; dir <= 1; dir += 2) {
      const step = STRIDE * dir;
      for (let row = ROWS / 2 + dir; row >= 0 && row <= ROWS; row += dir) {
        const base = row * STRIDE;
        for (let o = base; o < base + STRIDE; o += 3) {
          const z = a[o + 2] - a[o + 2 - step];
          const x = (a[o] - a[o - step]) * width;
          a[o + 1] = a[o + 1 - step] - dir * Math.sqrt(Math.max(dy2 * .01, dy2 - z * z - x * x)) / height;
        }
      }
    }
  }
  // Centred differences in mesh space. The verso is wound in the opposite
  // direction and rotated by pi in its parent, so both inks stay registered.
  for (let o = 0; o < COUNT; o += 3) {
    const col = o % STRIDE;
    const l = col > 0 ? o - 3 : o, r = col < STRIDE - 3 ? o + 3 : o;
    const up = o >= STRIDE ? o - STRIDE : o, down = o < COUNT - STRIDE ? o + STRIDE : o;
    const ux = a[r] - a[l], uy = a[r + 1] - a[l + 1], uz = a[r + 2] - a[l + 2];
    const vx = a[up] - a[down], vy = a[up + 1] - a[down + 1], vz = a[up + 2] - a[down + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    const rev = o + STRIDE - 3 - 2 * col;
    b[rev] = -a[o];
    b[rev + 1] = a[o + 1];
    b[rev + 2] = -a[o + 2];
    n[o] = nx * inv;
    n[o + 1] = ny * inv;
    n[o + 2] = nz * inv;
    m[rev] = n[o];
    m[rev + 1] = -n[o + 1];
    m[rev + 2] = n[o + 2];
  }
  front.position.needsUpdate = front.normal.needsUpdate = true;
  back.position.needsUpdate = back.normal.needsUpdate = true;
}
