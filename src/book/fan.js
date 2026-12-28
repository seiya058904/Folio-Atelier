// A fan seen from the fore-edge. All distances below are local to the body
// (the trim scales X/Y, but Z is the actual thickness). Every exposed strip
// has the same reach from the sewing as its neighbours, even on a thin book.
export const PACKETS = 112;

export function fanProfile(dim, trim, bulk) {
  const start = 0.018 - dim.pageWidth / 2;
  const length = dim.pageWidth + 0.0012;
  const height = dim.pageHeight - 0.004;
  // The fan replaces the block AND the top and bottom flyleaves. Only
  // the pastedowns remain on the boards, regardless of the book's bulk.
  const depth = dim.depth * bulk - 0.005;
  const rise = Math.max(0.074, height / 4.48 - depth / trim);
  const angle = Math.asin(rise / length);
  const coverAngle = Math.atan2(rise, length * Math.cos(angle) + start + dim.width / 2);
  return { start, length, height, depth, rise, trim, angle, coverAngle };
}

// t runs from the back board to the front. The leaves under the thumb move
// first. Sine interpolation keeps both ends pinned to the board angles.
export function packetTip(profile, t, amount, out = {}) {
  const { start, length, depth, angle, trim } = profile;
  const pressure = 0.105 * Math.sin(Math.PI * amount);
  const swing = angle * amount * (t + pressure * Math.sin(t * Math.PI));
  out.x = start + length * Math.cos(swing);
  out.z = (t - 0.5) * depth + length * Math.sin(swing) * trim;
  return out;
}

// Stagger the onset, then join adjacent painted ledges precisely. A residual
// subpixel strip of bright metal here would alias across a dark painting.
export function exposedFraction(t, amount) {
  const reveal = Math.min(1, Math.max(0, (amount - 0.23 * (1 - t)) / 0.77));
  return reveal * reveal * (3 - 2 * reveal);
}

export function pictureWindow(width, height, aspect, crop = 0.5) {
  const w = Math.min(width, height * aspect);
  const h = Math.min(height, width / aspect);
  return { x: (width - w) * crop, y: (height - h) * crop, width: w, height: h };
}
