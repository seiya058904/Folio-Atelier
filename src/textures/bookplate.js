// The removable bookplate is its own print, distinct from a bound ex-libris
// page. Proof, insert and export share the same 720 × 500 setting in points.
import { getFontEpoch } from "../data/fonts.js";
import { seededRandom } from "../util.js";
import { drawMotif, hasMotif } from "./motifs.js";
import { fitDisplayText, isCjk, lineString } from "./text.js";

const papers = {
  ivory:  ["#f6ecd3", "#173e3b", "#a97732", "#ae422d"],
  indigo: ["#192f47", "#ffeccb", "#caac72", "#f2b698"],
  rouge:  ["#f4ddd0", "#732234", "#9d692c", "#884036"]
};
const tau = Math.PI * 2;
const serif = '"Cormorant Garamond", "Noto Serif SC", Georgia, "Songti SC", serif';
let fleck;

export function plateSignature(book) {
  const { stock, owner, note, edition } = book.structure.pocket;
  return JSON.stringify([stock, owner, note, edition, book.title, book.front.motif?.key, getFontEpoch()]);
}

function fibres(ctx) {
  if (!fleck) {
    fleck = document.createElement("canvas");
    fleck.width = 540;
    fleck.height = 375;
    const ink = fleck.getContext("2d");
    const rng = seededRandom(363);
    const noise = ink.createImageData(540, 375);
    for (let i = 0; i < noise.data.length; i += 4) {
      const n = rng() - .5;
      if (n > 0) noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = 255;
      noise.data[i + 3] = n * n * 43;
    }
    ink.putImageData(noise, 0, 0);
    ink.strokeStyle = "rgba(120,90,51,.15)";
    for (let i = 0; i < 1300; i++) {
      const x = rng() * 540, y = rng() * 375;
      ink.beginPath();
      ink.moveTo(x, y);
      ink.lineTo(x + (rng() - .5) * 10, y + (rng() - .5) * 4);
      ink.stroke();
    }
  }
  ctx.save();
  ctx.scale(.5, .5);
  ctx.fillStyle = ctx.createPattern(fleck, "repeat");
  ctx.fillRect(0, 0, 1440, 1000);
  ctx.restore();
}

// Interlaced waves around the die and small fleurons in the corners.
function cartouche(ctx, x, y, radius, waves, colour) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = colour;
  ctx.lineWidth = radius > 50 ? .65 : .55;
  const steps = waves * 9;
  const variation = Math.min(6.5, radius * .37);
  for (let ring = 0; ring < 6; ring++) {
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const theta = tau * i / steps;
      const r = radius + variation * Math.cos(theta * waves - ring * tau / 6);
      ctx.lineTo(Math.sin(theta) * r, Math.cos(theta) * r);
    }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

function line(ctx, x, x2, y, width, colour) {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y - width / 2, x2 - x, width);
}

function glyph(ctx, text, x, y, colour, size, maxWidth, maxLines = 1, italic = false) {
  if (!text) return;
  const fit = fitDisplayText(ctx, text.trim(), {
    maxLines, maxWidth, size,
    setFont: (pixel) => { ctx.font = (italic ? "italic 500 " : "600 ") + pixel + "px " + serif; }
  });
  const step = fit.size * 1.28;
  ctx.fillStyle = colour;
  fit.lines.forEach((row, i) => {
    ctx.fillText(lineString(row), x, y + step * (i - (fit.lines.length - 1) / 2), maxWidth);
  });
}

export function paintBookplate(canvas, book) {
  const { stock, owner, note, edition } = book.structure.pocket;
  const [paper, ink, gold, accent] = papers[stock] || papers.ivory;
  const motif = book.front.motif?.key;
  const title = (book.title || "Folio Atelier").trim();
  const signed = !!owner.trim();
  const ctx = canvas.getContext("2d");
  ctx.save();
  ctx.scale(canvas.width / 720, canvas.height / 500);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 720, 500);
  const wash = ctx.createLinearGradient(180, 0, 450, 500);
  wash.addColorStop(0, "#ffffff0c");
  wash.addColorStop(.65, "#ffffff00");
  wash.addColorStop(1, "#a16b3717");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, 720, 500);
  for (const [d, width, colour] of [[17, 1, gold], [23, 2.5, ink], [28, 1, gold]]) {
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.strokeRect(d, d, 720 - d * 2, 500 - d * 2);
  }
  for (const x of [46, 674]) for (const y of [46, 454]) {
    cartouche(ctx, x, y, 11.5, 9, gold);
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, tau);
    ctx.fillStyle = accent;
    ctx.fill();
  }
  const cx = 201;
  cartouche(ctx, cx, 250, 138, 46, gold);
  for (const radius of [126, 129, 148]) {
    ctx.beginPath();
    ctx.arc(cx, 250, radius, 0, tau);
    ctx.strokeStyle = radius === 126 ? ink : gold;
    ctx.lineWidth = radius === 129 ? 2.2 : .95;
    ctx.stroke();
  }
  drawMotif(ctx, hasMotif(motif) ? motif : "compass", {
    cx, cy: 250, size: 94, alpha: 1, color: ink, text: title, lineWidth: 1.7
  });
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = accent;
  ctx.font = "600 26px " + serif;
  ctx.letterSpacing = "7px";
  ctx.fillText("EX  LIBRIS", 363, 77);
  ctx.letterSpacing = "0px";
  for (const y of [76, 427]) {
    const gap = y === 76 ? 122 : 154;
    line(ctx, 82, 360 - gap, y, .95, gold);
    line(ctx, 360 + gap, 638, y, .95, gold);
  }
  glyph(ctx, signed ? owner : title, 512, note.trim() ? 191 : 229, ink, 42, 292, 2);
  const mid = note.trim() ? 255 : 302;
  cartouche(ctx, 512, mid, 7, 6, accent);
  line(ctx, 413, 492, mid, .8, gold);
  line(ctx, 532, 611, mid, .8, gold);
  glyph(ctx, note, 512, 326, ink, 22.5, 282, note.length > 54 ? 4 : 3, !isCjk(note));
  glyph(ctx, edition.trim() || (signed ? title : "Folio Atelier"), 360, 427, accent, 21, 286, 2);
  fibres(ctx);
  ctx.restore();
}
