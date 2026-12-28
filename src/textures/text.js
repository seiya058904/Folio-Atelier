// Canvas typesetting: tokenising (Latin words + CJK characters), line
// breaking, tracking, justification and auto-fitting display text.

const CJK = /[⺀-鿿豈-﫿＀-￯　-〿가-힣]|\p{Script=Han}/u;
const OPEN = /[（【《「『“‘〈〔]$/;
// Punctuation that must not start a line (kinsoku) – kept with the previous token.
const NO_LINE_START = /^[,.;:!?%)\]}»”’、。，．；：！？）】》」』…—]/;

export const isCjk = (text) => CJK.test(text || "");

/**
 * Keep opening and closing lines together where the measure permits it.
 * A closing signature only needs room on the final page. Don't take its
 * space out of every intervening page of a long letter.
 */
export function pageChunks(lines, first, next, reserve = 0) {
  const chunks = [];
  for (let start = 0; start < lines.length;) {
    const capacity = Math.max(1, start ? next : first);
    const remaining = lines.length - start;
    let count = Math.min(capacity, remaining);
    if (count === remaining && count + reserve > capacity && count > 1) {
      count = Math.max(1, count - Math.min(3, Math.ceil(count / 2)));
    }
    if (count < remaining) {
      if (count > 2 && remaining - count === 1) count--;
      // A continued paragraph should neither start nor end with a single
      // line. A paragraph of three lines moves intact if there is room.
      while (count > 2) {
        const end = start + count;
        const last = lines[end - 1];
        if (last.ornament || (!last.last && (lines[end - 2].last || lines[end].last))) count--;
        else break;
      }
    }
    chunks.push(lines.slice(start, start + count));
    start += count;
  }
  return chunks;
}

// A single short inscription stays intact. For a long one, balance the
// two columns in measured advances, keeping words and punctuation together.
export function pairColumns(text, measure, limit) {
  const units = tokenize(text);
  if (units.length < 2) return [text];
  const widths = units.map(({ text, space }) => measure(text) + (space ? measure(" ") : 0));
  const total = widths.reduce((a, b) => a + b, 0);
  if (total <= limit) return [text];
  let left = 0, best = Infinity, split = 0;
  for (let i = 1; i < units.length; i++) {
    left += widths[i - 1];
    if (NO_LINE_START.test(units[i].text) || OPEN.test(units[i - 1].text)) continue;
    const cost = Math.max(left, total - left) + (units[i].space ? 0 : total * 0.05);
    if (cost < best) { best = cost; split = i; }
  }
  const join = (items) => items.map((t) => (t.space ? " " : "") + t.text).join("").trim();
  return split ? [join(units.slice(0, split)), join(units.slice(split))] : [text];
}

/** Split into breakable tokens. `space` marks a token preceded by whitespace. */
export function tokenize(text) {
  const tokens = [];
  let space = false;
  let word = "";
  const flush = () => {
    if (!word) return;
    if (!space && tokens.length && OPEN.test(tokens.at(-1).text)) tokens.at(-1).text += word;
    else tokens.push({ text: word, space });
    word = "";
    space = false;
  };
  for (const char of text) {
    if (/\s/.test(char)) {
      flush();
      space = true;
    } else if (CJK.test(char)) {
      flush();
      if (tokens.length && (NO_LINE_START.test(char) || (!space && OPEN.test(tokens.at(-1).text)))) {
        tokens[tokens.length - 1].text += char;
      } else {
        tokens.push({ text: char, space });
      }
      space = false;
    } else {
      word += char;
    }
  }
  flush();
  return tokens;
}

export function setTracking(ctx, em, pixelSize) {
  const value = `${((em || 0) * pixelSize).toFixed(2)}px`;
  // Not every engine implements letterSpacing; unsupported ones just ignore it.
  ctx.letterSpacing = value;
}

/**
 * Break one paragraph into lines no wider than `maxWidth`.
 * Returns `[{ tokens, width, last }]` where `last` marks a paragraph's final line.
 */
export function breakParagraph(ctx, paragraph, maxWidth) {
  const tokens = tokenize(paragraph);
  const spaceWidth = ctx.measureText(" ").width;
  const lines = [];
  let current = [];
  let width = 0;
  tokens.forEach((token) => {
    const tokenWidth = ctx.measureText(token.text).width;
    const gap = current.length && token.space ? spaceWidth : 0;
    if (current.length && width + gap + tokenWidth > maxWidth) {
      lines.push({ tokens: current, width, last: false });
      current = [];
      width = 0;
    }
    const lead = current.length && token.space ? spaceWidth : 0;
    current.push({ ...token, width: tokenWidth, lead });
    width += lead + tokenWidth;
  });
  lines.push({ tokens: current, width, last: true });
  return lines;
}

/** Break text with explicit newlines into lines. */
export function breakText(ctx, text, maxWidth) {
  return String(text)
    .split(/\n/)
    .flatMap((paragraph) => breakParagraph(ctx, paragraph, maxWidth));
}

export const lineString = (line) => line.tokens
  .map((token, index) => (index && token.lead ? " " : "") + token.text)
  .join("");

/** Draw one broken line. `justify` stretches gaps to fill `maxWidth`. */
export function drawLine(ctx, line, x, y, { align = "left", maxWidth = 0, justify = false } = {}) {
  if (!line.tokens.length) return;
  const stretch = justify && !line.last && line.tokens.length > 1 && line.width > maxWidth * 0.72;
  if (!stretch) {
    ctx.textAlign = align;
    ctx.fillText(lineString(line), x, y);
    return;
  }
  const extra = (maxWidth - line.width) / (line.tokens.length - 1);
  let cursor = x;
  ctx.textAlign = "left";
  line.tokens.forEach((token, index) => {
    if (index) cursor += token.lead + extra;
    ctx.fillText(token.text, cursor, y);
    cursor += token.width;
  });
}

let segmenter;
// A soft cost, never a prohibition. Very narrow spines may need every break.
function breakCosts(words) {
  const costs = new Float64Array(words.length);
  if (!Intl.Segmenter || !words.some((word) => /\p{Script=Han}/u.test(word.text))) return costs;
  segmenter ??= new Intl.Segmenter("zh", { granularity: "word" });
  const text = words.map((word) => (word.space ? " " : "") + word.text).join("");
  const boundaries = new Set(Array.from(segmenter.segment(text), (entry) => entry.index));
  let pos = 0;
  words.forEach((word, i) => {
    if (word.space) pos++;
    if (i && !word.space) {
      const em = word.width / Array.from(word.text).length;
      if (!boundaries.has(pos)) costs[i] = 3.2 * em * em;
      else if (/^[的地得之]/.test(word.text)) costs[i] = em * em;
    }
    pos += word.text.length;
  });
  return costs;
}

// Balance short inscriptions only. Keep the measured size and row count so
// existing anchors, pagination, ink, stamping and automatic fitting agree.
function balanceDisplay(ctx, lines, maxWidth) {
  const rows = lines.length;
  if (rows < 2 || rows > 6 || lines.slice(0, -1).some((line) => line.last)) return lines;
  const words = lines.flatMap((line) => line.tokens);
  const n = words.length;
  if (n > 160 || rows >= n) return lines;
  const space = ctx.measureText(" ").width;
  const extents = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) extents[i + 1] = extents[i] + words[i].width + (words[i].space ? space : 0);
  const width = (i, j) => extents[j] - extents[i] - (words[i].space ? space : 0);
  const target = extents[n] / rows;
  const penalties = breakCosts(words);
  const prev = new Int16Array(rows * (n + 1));
  let best = new Float64Array(n + 1).fill(Infinity);
  best[0] = 0;
  for (let row = 0; row < rows; row++) {
    const costs = new Float64Array(n + 1).fill(Infinity);
    for (let j = row + 1; j <= n - (rows - 1 - row); j++) {
      for (let i = j - 1; i >= row; i--) {
        const extent = width(i, j);
        if (extent > maxWidth + .01) break;
        if (!Number.isFinite(best[i])) continue;
        if (i && (NO_LINE_START.test(words[i].text) || OPEN.test(words[i - 1].text))) continue;
        const score = best[i] + (extent - target) ** 2 + penalties[i];
        if (score < costs[j]) {
          costs[j] = score;
          prev[row * (n + 1) + j] = i;
        }
      }
    }
    best = costs;
  }
  if (!Number.isFinite(best[n])) return lines;
  const result = [];
  let end = n;
  for (let row = rows - 1; row >= 0; row--) {
    const start = prev[row * (n + 1) + end];
    const tokens = words.slice(start, end).map((word, i) => ({ ...word, lead: i && word.space ? space : 0 }));
    result.unshift({ tokens, width: width(start, end), last: end === n });
    end = start;
  }
  return result;
}

/**
 * Fit display text into a box by reducing its size until it needs no more
 * than `maxLines` lines and no single token overflows.
 * `setFont(size)` must apply the font for a given pixel size.
 */
export function fitDisplayText(ctx, text, { size, maxWidth, maxLines = 3, minScale = 0.42, setFont }) {
  let current = size;
  let lines = [];
  for (let attempt = 0; attempt < 14; attempt += 1) {
    setFont(current);
    lines = breakText(ctx, text, maxWidth);
    const overflow = lines.some((line) => line.width > maxWidth + 0.5);
    if (!overflow && lines.length <= maxLines) break;
    if (current <= size * minScale) break;
    current = Math.max(size * minScale, current * 0.92);
  }
  // An unbroken name or a particularly long title may still overrun
  // a board at its preferred minimum. Preserve every character.
  const paragraphs = String(text).split("\n").length;
  for (let pass = 0; pass < 8 && current > 1; pass++) {
    const widest = lines.reduce((w, line) => Math.max(w, line.width), 0);
    const rows = Math.max(maxLines, paragraphs);
    if (widest <= maxWidth + 0.5 && lines.length <= rows) break;
    current = Math.max(1, current * Math.min(0.94, maxWidth / widest, Math.sqrt(rows / lines.length)));
    setFont(current);
    lines = breakText(ctx, text, maxWidth);
  }
  return { size: current, lines: balanceDisplay(ctx, lines, maxWidth) };
}
