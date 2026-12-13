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

const plates = { comet };
export const hasAccent = (key) => Object.hasOwn(plates, key);

export function engrave(ctx, key, { cx, cy, size, block }) {
  ctx.translate(cx, cy);
  ctx.scale(size / 100, size / 100);
  ctx.lineJoin = ctx.lineCap = "round";
  const small = size < 60;
  if (block !== "accent") plates[key](ctx, false, small);
  if (block !== "key") plates[key](ctx, true, small);
}
