// A sewn pile is a set of signatures. The exposed cut follows the same
// shortening of the fore-edge and lift of the gutter as the loose leaves.
import * as THREE from "three";
import { COLUMNS, stackProfile } from "./paper.js";

const LAYERS = 16;
const stations = COLUMNS + 1;
const layers = LAYERS + 1;
const grain = Float32Array.from({ length: layers }, (_, i) => Math.sin(i * 2.17) * .00085);

// A pasted guard bridges the first signature to the board. It curls up
// against the sewing as the hollow opens. The UV length follows the
// surface so the endpaper pattern stays in scale on a deep book.
export function foldedGuard(material, height, width) {
  const steps = 14;
  const geometry = new THREE.PlaneGeometry(1, 1, steps, 1);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = "folded-pastedown";
  const { position, uv } = geometry.attributes;
  position.setUsage(THREE.DynamicDrawUsage);
  uv.setUsage(THREE.DynamicDrawUsage);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(-.58, 0, 0), 1);
  function bend(x0, z0, x1, z1) {
    let px = x0, pz = z0, length = 0;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const x = x0 + (x1 - x0) * f * (1.94 - .94 * f);
      const z = z0 + (z1 - z0) * f * (.06 + .94 * f);
      length += Math.hypot(x - px, z - pz);
      px = x;
      pz = z;
      position.setXYZ(i, x, height * .5, z);
      position.setXYZ(i + steps + 1, x, -height * .5, z);
      uv.setXY(i, 1 - length / width, 1);
      uv.setXY(i + steps + 1, 1 - length / width, 0);
    }
    position.needsUpdate = uv.needsUpdate = true;
    geometry.computeVertexNormals();
  }
  return { mesh, bend };
}

export function stackMesh(left, materials, width, height) {
  const geometry = new THREE.BufferGeometry();
  const indices = [];
  let count = 0;
  // Separate vertices along the folds retain the crisp edge of the cut.
  function grid(across, high, flip) {
    const start = count;
    count += (across + 1) * (high + 1);
    for (let row = 0; row < high; row++) {
      for (let j = 0; j < across; j++) {
        const a = start + row * (across + 1) + j, b = a + across + 1;
        if (flip) indices.push(a, b, a + 1, a + 1, b, b + 1);
        else indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    return start;
  }
  const top = grid(COLUMNS, 1, false);
  const bottom = grid(COLUMNS, 1, true);
  const joint = grid(1, LAYERS, true);
  geometry.addGroup(0, indices.length, 0);
  let before = indices.length;
  const head = grid(COLUMNS, LAYERS, true);
  const tail = grid(COLUMNS, LAYERS, false);
  geometry.addGroup(before, indices.length - before, 1);
  before = indices.length;
  const fore = grid(1, LAYERS, false);
  geometry.addGroup(before, indices.length - before, 2);
  const pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
  geometry.setIndex(indices);
  geometry.setAttribute("position", pos.setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("uv", uv.setUsage(THREE.DynamicDrawUsage));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(.48, 0, 0), 1.19);
  const mesh = new THREE.Mesh(geometry, materials);
  mesh.name = left ? "left-page-stack" : "right-page-stack";
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  if (left) mesh.scale.x = -1;
  const half = height * .5;
  const dx = width / COLUMNS;
  let previousDrop, previousLevel, previousThickness;
  function shape(drop, level, thickness, share) {
    mesh.visible = thickness > .00035;
    if (!mesh.visible || (drop === previousDrop && level === previousLevel && thickness === previousThickness)) return;
    previousDrop = drop;
    previousLevel = level;
    previousThickness = thickness;
    mesh.userData.depth = thickness;
    let x = 0, last = 0;
    for (let i = 0; i <= COLUMNS; i++) {
      const u = i / COLUMNS;
      const curve = stackProfile(i, drop);
      const delta = curve - last;
      if (i) x += Math.sqrt(Math.max(.01 * dx * dx, dx * dx - delta * delta));
      last = curve;
      // The first signature leans against the board. Below the last one,
      // leave the natural hollow instead of filling it with a solid wedge.
      const incline = left ? .036 * u : 0;
      const lower = level - thickness - drop * u * u * (3 - 2 * u) + incline;
      const upper = level + curve + incline;
      for (let j = 0; j <= LAYERS; j++) {
        const k = j / LAYERS;
        const z = lower + (upper - lower) * k;
        const t = left ? k * share : 1 - k * share;
        const edge = x + u * (.011 + (left ? drop * .046 : 0)
          + .013 * (1 - k) + grain[j] - .006 * k * (1 - k));
        const y = half + grain[j] * .56;
        const v = j * stations + i;
        pos.setXYZ(head + v, edge, y, z);
        pos.setXYZ(tail + v, edge, -y, z);
        uv.setXY(head + v, u, t);
        uv.setXY(tail + v, u, 1 - t);
        if (j === 0 || j === LAYERS) {
          const q = (j ? top : bottom) + i;
          pos.setXYZ(q, edge, -y, z);
          pos.setXYZ(q + stations, edge, y, z);
          uv.setXY(q, u, 0);
          uv.setXY(q + stations, u, 1);
        }
        if (i === 0 || i === COLUMNS) {
          const q = (i ? fore : joint) + j * 2;
          pos.setXYZ(q, edge, -y, z);
          pos.setXYZ(q + 1, edge, y, z);
          uv.setXY(q, t, 0);
          uv.setXY(q + 1, t, 1);
        }
      }
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    geometry.computeVertexNormals();
  }
  return { mesh, shape };
}
