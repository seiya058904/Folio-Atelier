import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { getContactShadowTexture } from "../textures/surface.js";
import { mergeGeometriesSimple } from "./geometry.js";

// A matched pair of small armillary sculptures. Build the tooling once and
// batch by finish: one draw for stone, one for brass and one for the soft foot.
export function makeBookends(stage) {
  const brass = new THREE.MeshStandardMaterial({
    color: 0xefbf70, roughness: 0.31, metalness: 0.78
  });
  const stone = new THREE.MeshStandardMaterial({
    color: 0x143630, roughness: 0.35, metalness: 0.19
  });
  const footprint = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(), color: 0x1d100b, transparent: true, opacity: 0.82, depthWrite: false
  });
  const plane = new THREE.PlaneGeometry(1.34, 0.92);
  const box = (x, y, z, w, h, d, bevel = 0.003) =>
    new RoundedBoxGeometry(w, h, d, 1, bevel).translate(x, y, z);
  const tau = Math.PI * 2;
  const cx = 0.405, cy = 0.505;
  const ring = (radius, tube, z, y = cy) =>
    new THREE.TorusGeometry(radius, tube, 6, 56).translate(cx, y, z);
  function cut(shape, depth, x, y, z) {
    return new THREE.ExtrudeGeometry(shape, {
      depth, bevelThickness: 0.003, bevelSize: 0.002, bevelSegments: 2, curveSegments: 18
    }).translate(x, y, z);
  }
  function end(side) {
    const group = new THREE.Group();
    group.name = side < 0 ? "day-bookend" : "night-bookend";
    stage.add(group);
    const plinth = [
      box(0.385, 0.048, 0, 0.77, 0.081, 0.57, 0.01),
      box(0.385, 0.111, 0, 0.72, 0.045, 0.515, 0.008),
      box(0.035, 0.505, 0, 0.057, 0.833, 0.48)
    ];
    const trim = [
      box(0.385, 0.009, 0, 0.754, 0.017, 0.558),
      box(0.385, 0.09, 0, 0.744, 0.012, 0.543),
      box(0.034, 0.925, 0, 0.06, 0.022, 0.487),
      box(0.033, 0.52, side * 0.242, 0.012, 0.752, 0.007),
      box(cx, 0.151, 0, 0.36, 0.036, 0.265),
      box(cx, 0.18, 0, 0.231, 0.027, 0.186),
      ring(0.323, 0.017, 0),
      ring(0.286, 0.005, 0.014),
      new THREE.TorusGeometry(0.312, 0.0075, 6, 52)
        .rotateX(1.21).rotateZ(-0.55).translate(cx, cy, 0)
    ];
    for (const delta of [-0.306, 0.306]) {
      trim.push(new THREE.CylinderGeometry(0.011, 0.011, 0.079, 10).translate(cx, cy + delta, 0));
    }
    // The sun is repoussée over a shallow disc. The moon is pierced through.
    if (side < 0) {
      trim.push(new THREE.SphereGeometry(0.117, 30, 18).scale(1, 1, 0.63).translate(cx, cy, 0));
      trim.push(ring(0.14, 0.007, 0), ring(0.16, 0.0025, 0));
      for (let i = 0; i < 32; i++) {
        const length = i % 4 === 0 ? 0.15 : i % 2 === 0 ? 0.102 : 0.061;
        trim.push(new THREE.ConeGeometry(i % 2 ? 0.007 : 0.013, length, 5)
          .translate(0, 0.14 + length / 2, 0).rotateZ(i * tau / 32).translate(cx, cy, 0));
      }
    } else {
      const crescent = new THREE.Shape();
      crescent.moveTo(-0.106, 0.163);
      crescent.bezierCurveTo(0.253, 0.264, 0.266, -0.249, -0.125, -0.156);
      crescent.bezierCurveTo(0.069, -0.118, 0.077, 0.116, -0.106, 0.163);
      trim.push(cut(crescent, 0.022, cx, cy, -0.01));
      const star = new THREE.Shape();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? 0.016 : 0.061;
        star[i === 0 ? "moveTo" : "lineTo"](r * Math.cos(tau * i / 8), r * Math.sin(tau * i / 8));
      }
      star.closePath();
      trim.push(cut(star, 0.01, cx - 0.124, cy + 0.034, 0.008));
      trim.push(new THREE.CylinderGeometry(0.003, 0.003, 0.218, 6).translate(cx - 0.124, cy + 0.151, 0.012));
      trim.push(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 10).rotateZ(Math.PI / 2).translate(cx + 0.163, cy, 0));
    }
    for (const [parts, material] of [[plinth, stone], [trim, brass]]) {
      const geometry = mergeGeometriesSimple(parts);
      if (side === -1) geometry.rotateY(Math.PI);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    const shadow = new THREE.Mesh(plane, footprint);
    shadow.position.set(side * 0.385, 0.001, 0);
    shadow.rotation.x = -Math.PI / 2;
    group.add(shadow);
    group.visible = false;
    return group;
  }
  return [end(-1), end(1)];
}
