// A rail of spine-out neighbours. Work in coordinates of the bookcase, not
// pixels. During a turn the fore-edge sweeps through the next book's slot:
// reserve the horizontal projection of each binding at its actual angle.
import { BOOK_FORMAT, trimScale } from "../state/schema.js";

const smooth = x => x * x * (3 - 2 * x);
const mix = (a, b, t) => a + (b - a) * t;
export const COVER_PITCH = 1.5;
const DISPLAY_ANGLE = 0.39;

export function shelfPose(offset, amount, book) {
  const distance = Math.abs(offset);
  const focus = 1 - Math.min(1, distance);
  const face = smooth(focus);
  const coverAngle = -Math.max(-3, Math.min(3, offset)) * 0.23 + face * DISPLAY_ANGLE;
  const rotationY = mix(coverAngle, mix(Math.PI / 2, DISPLAY_ANGLE, face), amount);
  const scale = 1 + focus * 0.09;
  const trim = trimScale(book);
  const structure = book.structure;
  const hardware = structure?.slipcase?.show ? 0.07 : structure?.clasp?.show || structure?.band?.show ? 0.052 : 0.035;
  const thickness = BOOK_FORMAT.depth * 0.5 * (structure?.bulk ?? 1) + hardware;
  const length = (BOOK_FORMAT.width * 0.5 + (structure?.penLoop?.show ? 0.095 : 0.046)) * trim;
  const span = (Math.abs(Math.cos(rotationY)) * length + Math.abs(Math.sin(rotationY)) * thickness) * scale;
  return {
    rotationY, scale, focus,
    z: mix(0.13 + focus * 0.24 - Math.min(distance, 2.8) * 0.07, mix(0.52 - length, 0.37, face), amount),
    half: Math.max(span + 0.011, mix(COVER_PITCH / 2, span + 0.018, amount)),
    thickness, height: trim * scale
  };
}

export function packShelf(books, position, amount, radius, drag = null) {
  if (!books.length || amount === 0) return null;
  const first = Math.max(0, Math.floor(position - radius));
  const last = Math.min(books.length - 1, Math.ceil(position + radius));
  const poses = new Map();
  let edge = 0;
  for (let i = first; i <= last; i++) {
    const book = drag?.active ? books[sourceIndex(i, drag)] : books[i];
    const pose = shelfPose(i - position, amount, book);
    pose.x = edge + pose.half;
    edge += pose.half * 2;
    poses.set(i, pose);
  }
  const anchor = Math.max(first, Math.min(last - 1, Math.floor(position)));
  const left = poses.get(anchor);
  const right = poses.get(anchor + 1);
  const origin = left.x + (position - anchor) * (right ? right.x - left.x : 2 * left.half);
  for (const pose of poses.values()) pose.x -= origin;
  // Estimate the light the next volume blocks along each rounded spine.
  // As either volume swivels out of the row its neighbour admits more light.
  for (const [index, pose] of poses) {
    const contact = (other) => {
      if (!other) return 0;
      const gap = Math.abs(other.x - pose.x) - pose.scale * pose.thickness - other.scale * other.thickness;
      return amount * smooth(Math.max(0, Math.min(1, 1 - gap / .3)));
    };
    const prev = poses.get(index - 1), after = poses.get(index + 1);
    pose.left = contact(prev);
    pose.right = contact(after);
    pose.leftHeight = prev ? prev.height / pose.height : 0;
    pose.rightHeight = after ? after.height / pose.height : 0;
  }
  return poses;
}

export function sourceIndex(slot, { index, target }) {
  if (slot === target) return index;
  if (index < target && slot >= index && slot < target) return slot + 1;
  if (index > target && slot <= index && slot > target) return slot - 1;
  return slot;
}
