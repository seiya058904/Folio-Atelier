import * as THREE from "three";

/** Lightweight non-indexed geometry merger (zero extra addon imports). */
export function mergeGeometriesSimple(geos) {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  nonIndexed.forEach((g) => { totalVerts += g.getAttribute("position").count; });
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  let offset = 0;
  nonIndexed.forEach((g) => {
    const pos = g.getAttribute("position");
    const norm = g.getAttribute("normal");
    const uv = g.getAttribute("uv");
    positions.set(pos.array, offset * 3);
    if (norm) normals.set(norm.array, offset * 3);
    if (uv) uvs.set(uv.array, offset * 2);
    offset += pos.count;
    g.dispose();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  merged.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  return merged;
}
