// Original two-block cuts. All paths are positive impressions: even the
// palest lines are gaps between strokes, never erasures of earlier layers.
// A small single-colour impression also serves as the seal or printer's mark.
const paths = new Map();
function cut(data) {
  if (!paths.has(data)) paths.set(data, new Path2D(data));
  return paths.get(data);
}

function oval(ctx, x, y, rx, ry, angle = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  ctx.fill();
}

function comet(ctx, detail, small) {
  // One half of the specimen. The long twisted hindwing, costa and
  // feathered antenna are legible even when the hatching falls away.
  const wing = cut("M6 -34 C31 -65 79 -53 102 -74 C102 -56 95 -43 96 -33 Q90 -28 90 -20 Q83 -17 82 -10 Q74 -8 71 -2 Q62 -3 58 2 Q48 0 44 4 C27 1 14 -5 6 -12 Z");
  const tail = cut("M7 -9 Q20 2 43 6 Q50 9 60 7 C65 23 54 29 53 35 Q46 42 42 52 C32 69 52 78 26 99 C37 81 22 73 25 53 Q15 48 13 38 Q5 35 7 -9 Z");
  const eye = (x, y, r) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.45);
    ctx.scale(r / 10, r / 10);
    if (detail) {
      ctx.fill(cut("M-9 1 A9 9 0 1 1 9 1 Q0 -8 -9 1 M-6 4 Q0 8 6 4 Q0 13 -6 4"));
    } else {
      ctx.lineWidth = 1.7;
      ctx.stroke(cut("M-11 1 C-11 -16 11 -16 11 1 C11 13 -11 13 -11 1Z"));
      oval(ctx, 0, 1, 5.3, 2.6);
    }
    ctx.restore();
  };
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    if (detail) {
      ctx.fill(cut("M8 -33 Q30 -53 72 -55 Q25 -45 8 -29 M31 55 Q38 74 32 85 Q42 74 31 55"));
      for (let i = 0; i < 6; i++) oval(ctx, 88 - 2.8 * i - i * i * 0.95, -42 + i * 7.8, 2.6, 1.35, -0.74);
      for (let i = 0; i < 4; i++) oval(ctx, 53 - 4.9 * i, 16 + i * 7.7, 1.65, 3, 0.57);
    } else {
      ctx.lineWidth = small ? 2.8 : 1.35;
      ctx.stroke(wing);
      ctx.stroke(tail);
      // Keep both eyespots open to the cloth under the second block.
      ctx.save();
      const field = new Path2D(wing);
      field.addPath(tail);
      field.moveTo(57, -27);
      field.arc(44, -27, 13, 0, Math.PI * 2);
      field.moveTo(39, 22);
      field.arc(29, 22, 10, 0, Math.PI * 2);
      ctx.clip(field, "evenodd");
      ctx.fill(cut("M2 -42 L107 -85 L106 -36 Q91 -43 101 -67 Q83 -58 52 -55 Q17 -50 6 -31Z M3 -31 Q20 -21 44 -20 Q19 -25 4 -36 M4 -26 Q12 -13 49 -7 Q14 -9 6 -1 M9 -8 Q13 20 30 46 Q13 33 6 22 M22 40 Q34 52 31 72 L24 64Z"));
      ctx.fill(cut("M36 4 Q69 -2 82 -21 Q94 -39 106 -68 L106 -6 L48 9 Z M29 55 Q52 31 58 5 L68 12 L39 78 Z"));
      ctx.stroke(cut("M6 -29 Q44 -35 99 -63 M25 -31 Q56 -46 84 -52 M10 -22 Q41 -14 85 -27 M11 -18 Q38 -6 74 -13 M10 -6 Q35 9 57 11 M14 6 Q31 27 52 33 M15 17 Q27 38 38 50"));
      if (!small) {
        for (let i = 0; i < 38; i++) {
          const t = i / 37;
          ctx.lineWidth = 0.43 + 0.58 * Math.pow(Math.cos(t * 12), 4);
          ctx.beginPath();
          ctx.moveTo(9, -32 + t * 22);
          ctx.quadraticCurveTo(42, -46 + 55 * t, 100 - t * t * 52, -61 + 71 * t);
          ctx.moveTo(10, -6 + t * 9);
          ctx.quadraticCurveTo(34 - t * 23, 19 + t * 8, 62 - t * 42, 12 + t * 45);
          ctx.stroke();
        }
      }
      ctx.restore();
      ctx.fill(cut("M3 -37 Q12 -70 28 -71 Q30 -61 3 -37 M1 -39 Q9 -32 5 -13 L1 -8Z"));
      ctx.stroke(cut("M2 -36 Q15 -72 35 -76 M4 -26 L12 -38 L18 -41 M4 -14 L14 -6 L19 8"));
      for (let i = 0; i < 10; i++) {
        const t = i / 10;
        oval(ctx, 8 + t * 20, -51 - 28 * t + 10 * t * t, 0.62, 4 - t, 0.55 - t);
      }
    }
    eye(44, -27, 10);
    eye(29, 22, 7.4);
    ctx.restore();
  }
  if (!detail) {
    oval(ctx, 0, -36, 4, 4);
    oval(ctx, 0, -22, 6, 13);
    for (let i = 0; i < 9; i++) oval(ctx, 0, -8 + i * 4.5, 5.3 - i * i * 0.067, 2);
  }
}

// An undulating margin, split lobes and veins that fork as they fan
// out from the petiole. Use the very same block for the pastedowns.
export function fanLeaf(ctx, x, y, radius, turn, small = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(radius / 100, radius / 100);
  const outline = cut("M0 0 C-28 -38 -82 -17 -94 -51 Q-84 -66 -74 -66 L-64 -61 L-71 -70 Q-60 -85 -48 -84 Q-45 -94 -27 -94 L-23 -86 L-22 -95 Q-14 -101 -6 -97 Q-2 -79 3 -67 Q4 -91 11 -100 Q24 -104 33 -96 L30 -81 L37 -96 Q54 -94 57 -83 Q75 -81 78 -66 L69 -51 L81 -61 Q93 -60 96 -45 C83 -16 27 -48 0 0Z");
  ctx.lineWidth = small ? 3.5 : 1.8;
  ctx.stroke(outline);
  ctx.clip(outline);
  const n = small ? 16 : 37;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n - 0.5) * 2.56;
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const spread = (small ? 2.7 : 1.48) * (1.2 + 0.55 * Math.sin(11 * a));
    ctx.moveTo(0, 1);
    ctx.bezierCurveTo(13 * dx, -23, 52 * dx, dy * 58, dx * 117 + spread, dy * 121);
    ctx.quadraticCurveTo(69 * dx, dy * 78, dx * 43, dy * 47 - 5);
    ctx.quadraticCurveTo(69 * dx - spread, dy * 78, dx * 117 - spread, dy * 121);
    ctx.bezierCurveTo(52 * dx - spread, dy * 58, 13 * dx - spread, -23, 0, 1);
  }
  ctx.fill();
  ctx.restore();
}

function ginkgo(ctx, detail, small) {
  if (small) {
    if (detail) oval(ctx, 35, 38, 14, 16, -0.4);
    else {
      fanLeaf(ctx, 0, 23, 91, -0.25, true);
      ctx.fill(cut("M-2 20 Q5 65 -24 88 Q14 68 2 20"));
    }
    return;
  }
  if (detail) {
    ctx.fill(cut("M-37 30 Q-58 61 -39 72 Q-54 59 -37 30 M-39 32 Q-60 48 -58 59 Q-62 46 -39 32"));
    oval(ctx, -58, 62, 6.5, 8.8, 0.38);
    oval(ctx, -40, 73, 7.7, 9.2, -0.38);
    oval(ctx, -18, -2, 2.8, 5.4, 0.41);
    oval(ctx, 0, 21, 2.3, 4, 1.19);
    return;
  }
  ctx.fill(cut("M-110 118 Q-57 71 -42 35 L-38 29 Q-26 11 -26 -31 Q-21 6 -33 30 L-37 34 Q-49 68 -104 125Z M-40 33 Q-16 22 17 20 Q-5 17 -37 29 M-33 27 Q-59 11 -63 12 Q-48 10 -32 24 M-35 31 Q-7 26 18 53 Q-15 31 -39 34"));
  ctx.lineWidth = 0.95;
  ctx.stroke(cut("M-77 100 Q-54 74 -44 54 M-39 28 Q-32 14 -30 3 M-72 78 Q-58 61 -51 44 M-31 21 Q-22 12 -18 -2"));
  fanLeaf(ctx, -26, -29, 60, -0.28);
  fanLeaf(ctx, 15, 20, 55, 0.78);
  fanLeaf(ctx, -60, 12, 38, -1.69);
  fanLeaf(ctx, 17, 52, 40, 2.53);
}

// A stag shown cabossed, with the field of the shield showing through the
// cheeks and antlers. The copper block picks out the star and the inner ear.
function hart(ctx, detail, small) {
  if (detail) {
    ctx.fill(cut("M0 -89 L4 -69 L16 -78 L8 -64 L21 -60 L8 -57 L15 -44 L4 -52 L0 -32 L-4 -52 L-15 -44 L-8 -57 L-21 -60 L-8 -64 L-16 -78 L-4 -69Z"));
  } else {
    ctx.fill(cut("M0 -20 L5 -6 L0 20 L-5 -6Z M-11 53 Q0 49 11 53 L8 59 L0 64 L-8 59Z M-9 66 Q0 70 9 66 Q0 76 -9 66"));
  }
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    if (detail) {
      ctx.fill(cut("M30 2 Q42 -7 57 -7 Q47 4 30 2 M7 30 Q8 16 23 7 Q15 23 7 30"));
      if (!small) {
        ctx.lineWidth = 1.6;
        ctx.stroke(cut("M28 -68 Q33 -58 26 -47 M20 -37 Q12 -29 6 -28"));
        oval(ctx, 22, -40, 1.5, 1.5);
      }
    } else {
      // Curved beams, crown and brow tines. The wide cuts survive a small stamp.
      ctx.fill(cut("M12 -19 C21 -32 50 -33 54 -55 Q57 -64 50 -78 Q61 -71 60 -57 Q74 -70 63 -94 Q78 -81 70 -60 Q86 -68 87 -91 Q96 -65 62 -47 Q55 -42 52 -38 Q83 -43 99 -66 Q92 -42 61 -35 Q29 -29 21 -15Z"));
      ctx.fill(cut("M18 -19 Q41 -21 42 -51 Q48 -33 33 -23 Q67 -31 83 -27 Q50 -24 25 -10Z M7 -17 Q18 -29 45 -33 Q20 -24 17 -13Z"));
      ctx.fill(cut("M22 -5 Q42 -21 69 -13 Q54 12 29 8 Q53 4 61 -10 Q43 -13 25 1Z"));
      ctx.fill(cut("M0 -28 L5 -23 L9 -25 L10 -20 L18 -23 L26 -5 L23 3 L15 -7 L17 1 L9 -10 L11 -3Z"));
      ctx.fill(cut("M25 -1 Q30 4 29 17 L24 13 L20 22 L17 18 L11 36 L15 34 L12 49 L7 47 Q8 29 12 25 Q19 19 25 -1Z"));
      ctx.fill(cut("M27 15 Q23 33 18 36 L22 35 Q13 54 15 60 L10 66 L13 51 L17 45 L16 37Z M5 75 L12 71 L0 91 L0 74Z"));
      if (!small) {
        ctx.lineWidth = 1.35;
        ctx.stroke(cut("M10 -29 Q34 -39 34 -52 M21 -29 Q37 -37 38 -45 M58 -31 Q79 -35 91 -44 M32 -8 Q47 -16 59 -13 M31 6 L46 4 M9 1 L16 7 L7 17 M6 8 L10 10 M4 26 L4 44 M8 31 L6 41 M1 63 L1 65"));
        ctx.fill(cut("M29 24 Q30 41 19 53 L22 45 L17 49Z M25 53 Q18 69 10 74 Q18 64 20 58 L15 64Z"));
        oval(ctx, 24, 9, 1.5, 2, 0.6);
      }
    }
    ctx.restore();
  }
}

const plates = { comet, ginkgo, hart };
export const hasAccent = (key) => Object.hasOwn(plates, key);

export function engrave(ctx, key, { cx, cy, size, block, small = size < 60 }) {
  ctx.translate(cx, cy);
  ctx.scale(size / 100, size / 100);
  ctx.lineJoin = ctx.lineCap = "round";
  if (block !== "accent") plates[key](ctx, false, small);
  if (block !== "key") plates[key](ctx, true, small);
}
