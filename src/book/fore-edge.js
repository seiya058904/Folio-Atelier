import * as THREE from "three";
import { EDGE_PAINTINGS } from "../data/presets.js";
import { readImage } from "../state/images.js";
import { configureCanvasTexture, makeCanvas } from "../textures/gl.js";
import { seededRandom } from "../util.js";
import { PACKETS, exposedFraction, fanProfile, packetTip, pictureWindow } from "./fan.js";

let miniatures;
export const paintingURL = new URL("../../assets/edge-paintings.webp", import.meta.url).href;

async function sourceImage(edge) {
  if (edge.painting !== "custom") {
    if (!miniatures) {
      const image = new Image();
      image.src = paintingURL;
      miniatures = image.decode().then(() => image).catch((error) => {
        miniatures = null;
        throw error;
      });
    }
    return miniatures;
  }
  const image = await readImage(edge.image);
  if (!image) throw new Error("Missing painting");
  return image;
}

export async function loadPainting(edge, aspect) {
  const source = await sourceImage(edge);
  const panel = EDGE_PAINTINGS.find((item) => item.id === edge.painting)?.panel;
  const { naturalWidth: w, naturalHeight: h } = source;
  // Keep a guard band at the two seams of the triptych, even under mipmaps.
  const bounds = panel == null ? pictureWindow(w, h, aspect, edge.crop) :
    pictureWindow(w, h / 3 - 6, aspect);
  if (panel != null) bounds.y += h * panel / 3 + 3;
  const width = 1536, height = PACKETS * 3;
  const image = makeCanvas(width, height);
  const ctx = image.getContext("2d");
  ctx.fillStyle = "#eee0ba";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, bounds.x, bounds.y, bounds.width, bounds.height, 0, 0, width, height);
  // Pigment is absorbed unevenly in adjacent gatherings. The registration
  // stays fixed on the leaves as their angle changes.
  const rnd = seededRandom(481);
  for (let i = 0; i < PACKETS; i++) {
    ctx.fillStyle = rnd() < 0.51 ? "#281a0e" : "#fff1d3";
    ctx.globalAlpha = rnd() * 0.072;
    ctx.fillRect(0, 3 * i, width, 3);
    ctx.fillStyle = "#2a1c13";
    ctx.globalAlpha = 0.105;
    ctx.fillRect(0, 3 * i + 2, width, 1);
  }
  const shadow = ctx.createLinearGradient(0, 0, 0, height);
  shadow.addColorStop(0, "#1a10098c");
  shadow.addColorStop(0.065, "#2c180c21");
  shadow.addColorStop(0.28, "#26170c00");
  shadow.addColorStop(0.85, "#26170c00");
  shadow.addColorStop(1, "#281b144d");
  ctx.globalAlpha = 1;
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, width, height);
  return image;
}

// A closed edge and a painted ledge for each gathering share the same tip.
// Their widths change, rather than dissolving the picture over the gilt.
// The folded head and tail meet the tips so one can look into the fan.
export function buildForeEdge({ body, dim, bulk, trim, fore, ends, leaves, pageBlock, picture }) {
  const profile = fanProfile(dim, trim, bulk);
  const { height, start, depth } = profile;
  const artwork = configureCanvasTexture(new THREE.CanvasTexture(picture), { anisotropy: 8 });
  const ink = new THREE.MeshBasicMaterial({ map: artwork, color: 0xfff9f0 });
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(PACKETS * 4 * 4 * 3), 3);
  const uv = new THREE.BufferAttribute(new Float32Array(PACKETS * 4 * 4 * 2), 2);
  const normal = new THREE.BufferAttribute(new Float32Array(pos.array.length), 3);
  pos.setUsage(THREE.DynamicDrawUsage);
  const index = [];
  for (let row = 0; row < 4; row++) {
    geo.addGroup(index.length, PACKETS * 6, Math.min(row, 2));
    for (let i = 0; i < PACKETS; i++) {
      const n = (row * PACKETS + i) * 4;
      const a = i / PACKETS, b = (i + 1) / PACKETS;
      if (row === 1) {
        uv.setXY(n, 0, a); uv.setXY(n + 1, 1, a);
        uv.setXY(n + 2, 0, b); uv.setXY(n + 3, 1, b);
      } else if (row === 0) {
        uv.setXY(n, 1 - a, 0); uv.setXY(n + 1, 1 - a, 1);
        uv.setXY(n + 2, 1 - b, 0); uv.setXY(n + 3, 1 - b, 1);
      } else {
        uv.setXY(n, 0, a); uv.setXY(n + 1, 1, a);
        uv.setXY(n + 2, 0, b); uv.setXY(n + 3, 1, b);
      }
      if (row === 3) index.push(n, n + 2, n + 1, n + 2, n + 3, n + 1);
      else index.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
      for (let j = 0; j < 4; j++) normal.setXYZ(n + j, row < 2 ? 1 : 0, row === 2 ? -1 : row === 3 ? 1 : 0, 0);
    }
  }
  geo.setIndex(index);
  geo.setAttribute("position", pos);
  geo.setAttribute("normal", normal);
  geo.setAttribute("uv", uv);
  const fan = new THREE.Mesh(geo, [fore.material, ink, ends[0].material]);
  fan.name = "fore-edge-painting";
  fan.frustumCulled = false;
  fan.receiveShadow = true;
  const hidden = [pageBlock, fore, ...ends, ...leaves];
  const visibility = hidden.map((part) => part.visible);
  hidden.forEach((part) => { part.visible = false; });
  body.add(fan);

  let previous = -1;
  const lo = {}, hi = {};
  const half = height / 2;
  const across = (j, x, z) => {
    pos.setXYZ(j, x, -half, z);
    pos.setXYZ(j + 1, x, half, z);
  };
  const end = (j, y, tip, t) => {
    pos.setXYZ(j, start, y, (t - 0.5) * depth);
    pos.setXYZ(j + 1, tip.x, y, tip.z);
  };
  function bend(value) {
    if (previous === value) return;
    previous = value;
    packetTip(profile, 0, value, lo);
    for (let i = 0; i < PACKETS; i++) {
      const a = i / PACKETS, b = (i + 1) / PACKETS;
      packetTip(profile, b, value, hi);
      const amount = exposedFraction(b, value);
      const roll = Math.sin(3 * i + 1) * 0.00028 * value * (1 - amount);
      const x = hi.x + (lo.x - hi.x) * amount + roll;
      const z = hi.z + (lo.z - hi.z) * amount;
      const stride = PACKETS * 4;
      const j = i * 4;
      across(j, lo.x, lo.z);
      across(j + 2, x, z);
      across(stride + j, x, z);
      across(stride + j + 2, hi.x, hi.z);
      end(stride * 2 + j, -half, lo, a);
      end(stride * 2 + j + 2, -half, hi, b);
      end(stride * 3 + j, half, lo, a);
      end(stride * 3 + j + 2, half, hi, b);
      lo.x = hi.x;
      lo.z = hi.z;
    }
    pos.needsUpdate = true;
  }
  bend(0);
  return {
    angle: profile.coverAngle,
    rise: profile.rise * trim,
    bend,
    dispose() {
      hidden.forEach((part, i) => { part.visible = visibility[i]; });
      fan.removeFromParent();
      artwork.dispose();
      ink.dispose();
      geo.dispose();
    }
  };
}
