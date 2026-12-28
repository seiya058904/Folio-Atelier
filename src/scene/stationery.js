import * as THREE from "three";
import { drawPaperSurface, getContactShadowTexture } from "../textures/surface.js";
import { configureCanvasTexture, makeCanvas } from "../textures/gl.js";
import { seededRandom } from "../util.js";

let letterPaper;
function correspondence() {
  if (letterPaper) return letterPaper;
  const canvas = makeCanvas(756, 468);
  const ctx = canvas.getContext("2d");
  const w = canvas.width, h = canvas.height;
  drawPaperSurface(ctx, w, h, seededRandom(48), "ivory");
  const edge = ctx.createLinearGradient(0, 0, 0, h);
  edge.addColorStop(0, "#3e180443");
  edge.addColorStop(1, "#a05f291a");
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);
  // Two return folds, then the top flap pressed over their point.
  const fold = (upper) => {
    ctx.beginPath();
    ctx.moveTo(0, upper ? 0 : h);
    ctx.lineTo(w / 2, upper ? 315 : 173);
    ctx.lineTo(w, upper ? 0 : h);
    ctx.save();
    ctx.shadowColor = upper ? "#552613bd" : "#70421e6b";
    ctx.shadowBlur = upper ? 12 : 4;
    ctx.shadowOffsetY = upper ? 5 : -1;
    ctx.fillStyle = upper ? "#f5e7cfee" : "#eddabbaa";
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = upper ? "#fff6df" : "#9568349e";
    ctx.stroke();
  };
  fold(false);
  fold(true);
  for (const d of [21, 29]) {
    ctx.beginPath();
    ctx.moveTo(d, 0);
    ctx.lineTo(w / 2, 315 - .834 * d);
    ctx.lineTo(w - d, 0);
    ctx.strokeStyle = d === 21 ? "#a37031a6" : "#b280476e";
    ctx.lineWidth = d === 21 ? 2.2 : 1.6;
    ctx.stroke();
  }
  const dent = ctx.createRadialGradient(w / 2, 287, 40, w / 2, 287, 110);
  dent.addColorStop(0, "#6235189e");
  dent.addColorStop(.59, "#984a1f47");
  dent.addColorStop(1, "#85431500");
  ctx.fillStyle = dent;
  ctx.fillRect(0, 0, w, h);
  letterPaper = configureCanvasTexture(new THREE.CanvasTexture(canvas), { color: true, anisotropy: 4 });
  letterPaper.name = "ivory-correspondence";
  return letterPaper;
}

// A small still life on the empty end of the shelf. All dimensions are in
// book space, the same light and shadow map serve the bindings and the desk.
export function makeStationery(brass) {
  const group = new THREE.Group();
  group.name = "correspondence";
  const stock = new THREE.MeshStandardMaterial({ color: 0xc9ae81, roughness: 0.96 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xeed7ac, roughness: 0.9 });
  const wax = new THREE.MeshStandardMaterial({ color: 0x8c1e12, roughness: 0.31 });
  const lacquer = new THREE.MeshStandardMaterial({ color: 0x140e0e, roughness: 0.28 });
  const timber = new THREE.MeshStandardMaterial({ color: 0x4e2013, roughness: 0.39 });
  const plane = new THREE.PlaneGeometry();
  const shade = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(), color: 0x140905, transparent: true, opacity: 0.81, depthWrite: false
  });
  function part(parent, shape, finish, x, y, z) {
    const mesh = new THREE.Mesh(shape, finish);
    mesh.castShadow = mesh.receiveShadow = finish !== shade;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function contact(parent, w, d, x = 0, z = 0) {
    const shadow = part(parent, plane, shade, x, 0.001, z);
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(w, d, 1);
  }
  function turned(parent, points, material) {
    const profile = points.map(([x, y]) => new THREE.Vector2(x, y));
    return part(parent, new THREE.LatheGeometry(profile, 32), material, 0, 0, 0);
  }

  const letter = new THREE.Group();
  letter.name = "sealed-letter";
  letter.position.set(-0.21, 0, -0.04);
  letter.rotation.y = -0.13;
  group.add(letter);
  contact(letter, 1.95, 1.06);
  for (let i = 0; i < 4; i++) {
    const paper = part(letter, new THREE.BoxGeometry(1.05, 0.008, 0.65), i % 2 ? stock : cream,
      (i - 2) * 0.022, i * 0.009 + 0.005, 0);
    paper.rotation.y = [0.14, -0.08, 0.05, 0][i];
  }
  const flap = new THREE.BufferGeometry();
  const laid = new THREE.MeshStandardMaterial({ map: correspondence(), roughness: .91 });
  part(letter, new THREE.PlaneGeometry(1.05, .65), laid, .022, .0367, 0).rotation.x = -Math.PI / 2;
  flap.setAttribute("position", new THREE.Float32BufferAttribute([
    -0.525, 0, -0.325, 0, .002, 0.113, 0.525, 0, -0.325
  ], 3));
  flap.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, .5, .326, 1, 1], 2));
  flap.computeVertexNormals();
  part(letter, flap, laid, 0.022, 0.038, 0);
  const seal = turned(letter, [[0,-.012],[.117,-.012],[.127,-.006],[.124,.003],[.109,.009],[.105,.013],
    [.098,.016],[.092,.014],[.089,.011],[.088,.008],[0,.008]], wax);
  seal.position.set(.02, .051, .073);
  const drops = seal.geometry.attributes.position;
  for (let i = 0; i < drops.count; i++) {
    const x = drops.getX(i), z = drops.getZ(i), theta = Math.atan2(x, z);
    const f = THREE.MathUtils.smoothstep(Math.hypot(x, z), .093, .124);
    const warp = 1 + f * (.058 * Math.sin(5 * theta) + .047 * Math.cos(9 * theta + .75));
    drops.setXYZ(i, x * warp, drops.getY(i) + f * .0018 * Math.sin(7 * theta), z * warp);
  }
  seal.geometry.computeVertexNormals();
  const rim = part(seal, new THREE.TorusGeometry(0.081, 0.0036, 6, 32), wax, 0, 0.01, 0);
  rim.rotation.x = Math.PI / 2;
  // A shallow eight-petalled impression in the wax, with a raised rim.
  const rosette = new THREE.Shape();
  for (let i = 0; i <= 96; i++) {
    const a = Math.PI * i / 48;
    const r = .043 + .021 * Math.cos(8 * a);
    if (!i) rosette.moveTo(r, 0);
    else rosette.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const cameo = part(seal, new THREE.ExtrudeGeometry(rosette, {
    depth: .002, bevelSize: .002, bevelThickness: .001, bevelSegments: 1
  }), new THREE.MeshStandardMaterial({ color: 0x691810, roughness: .28 }), 0, .009, 0);
  cameo.rotation.x = -Math.PI / 2;
  seal.scale.z = 0.94;

  const stamp = new THREE.Group();
  stamp.name = "seal-handle";
  stamp.position.set(0.78, 0, 0.07);
  stamp.scale.setScalar(0.85);
  group.add(stamp);
  contact(stamp, 0.58, 0.46);
  turned(stamp, [[0.123,0],[0.123,0.05],[0.114,0.065],[0.076,0.073],[0.065,0.09],
    [0.062,0.104],[0.077,0.108],[0.077,0.12],[0.05,0.122]], brass);
  turned(stamp, [[0.065,0.12],[0.076,0.127],[0.076,0.15],[0.06,0.156],[0.066,0.164],
    [0.061,0.178],[0.042,0.19],[0.038,0.235],[0.048,0.27],[0.086,0.325],[0.091,0.36],
    [0.087,0.39],[0.075,0.413],[0.049,0.43],[0.023,0.44],[0,0.441]], timber);
  turned(stamp, [[0.064,0.157],[0.068,0.16],[0.064,0.165]], brass);
  turned(stamp, [[0.087,0.337],[0.091,0.342],[0.089,0.346]], brass);

  const pen = new THREE.Group();
  pen.name = "lacquer-pen";
  pen.position.set(0.09, 0.043, 0.55);
  pen.rotation.order = "YXZ";
  pen.rotation.set(0, 0.19, -Math.PI / 2);
  group.add(pen);
  const penShadow = new THREE.Group();
  penShadow.name = "pen-shadow";
  penShadow.position.set(0.09, 0, 0.55);
  penShadow.rotation.y = 0.19;
  group.add(penShadow);
  contact(penShadow, 1.77, 0.21);
  turned(pen, [[0,-0.674],[0.032,-0.667],[0.041,-0.652],[0.041,-0.23],[0.035,-0.21],
    [0.034,0.35],[0.03,0.42],[0.026,0.46],[0.028,0.47],[0,0.478]], lacquer);
  for (const [y, radius, width] of [[-0.65,0.042,0.014],[-0.267,0.042,0.008],[-0.244,0.042,0.022],[0.33,0.035,0.012],[0.47,0.03,0.012]]) {
    part(pen, new THREE.CylinderGeometry(radius, radius, width, 24), brass, 0, y, 0);
  }
  part(pen, new THREE.BoxGeometry(0.009, 0.29, 0.015), brass, -0.044, -0.501, 0);
  part(pen, new THREE.SphereGeometry(.015, 12, 8), brass, -.046, -.356, 0).scale.y = 1.5;
  const nib = turned(pen, [[0.025,0.47],[0.037,0.53],[0.041,0.541],[0.004,0.641],[0,0.644]], brass);
  nib.scale.x = 0.44;
  part(pen, new THREE.BoxGeometry(0.004, 0.09, 0.0026), lacquer, -0.0094, 0.593, 0).rotation.z = -0.14;
  part(pen, new THREE.CylinderGeometry(.009, .009, .005, 12), lacquer, -.018, .55, 0).rotation.z = Math.PI / 2;
  return group;
}
