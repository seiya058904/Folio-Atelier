// Look through the source manuscript, not the flattened pages of every
// volume. Only the chosen book needs measuring and laying out.
import { sourceOffset, readTrail } from "./reading.js";

const fold = (text) => text.toLowerCase();
const first = (words, needle) => words && typeof words === "string" ? fold(words).indexOf(needle) : -1;

function article(book, needle) {
  for (const page of book.pages) {
    for (const key of ["title", "heading", "date", "salutation", "text", "signoff", "caption",
      "attribution", "imprint", "owner", "note", "edition"]) {
      const words = page[key];
      const at = first(words, needle);
      if (at < 0) continue;
      const before = key === "text" ? words.slice(0, at) : ["signoff", "attribution"].includes(key) ? page.text : "";
      const offset = sourceOffset(page, before);
      return {
        words, at, place: { source: page.id, offset, part: 0 },
        passage: words.slice(at, at + needle.length), heading: key !== "text"
      };
    }
  }
  return null;
}

function margin(trail, needle) {
  for (const clip of trail.clips) {
    for (const words of [clip.note, clip.text]) {
      const at = first(words, needle);
      if (at >= 0) {
        const { source, offset, part } = clip;
        return { words, at, place: { source, offset, part }, clip };
      }
    }
  }
  return null;
}

export function catalog(books, search = "", view = "all") {
  const needle = fold(search.trim());
  const found = [];
  books.forEach((book, index) => {
    const trail = readTrail(book.id);
    if ((view === "recent" && !trail.place) || (view === "favorites" && !trail.favorite)
      || (view === "noted" && !trail.marks.length && !trail.clips.length)) return;
    const match = { book, index, trail, score: 0 };
    if (needle) {
      const title = first(book.title, needle);
      const meta = [book.author, book.subtitle, book.series].find((value) => first(value, needle) >= 0);
      const note = margin(trail, needle);
      if (title >= 0) match.score = title ? 80 : 100;
      else if (meta) match.score = 60;
      else if (note) match.score = 50;
      if (meta) match.meta = meta;
      if (note) match.hit = note;
      else if (!match.score) match.hit = article(book, needle);
      if (!match.score && !match.hit) return;
    }
    found.push(match);
  });
  return found.sort((a, b) => b.score - a.score
    || (view === "recent" && b.trail.time - a.trail.time) || a.index - b.index);
}
