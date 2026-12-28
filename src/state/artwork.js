// A picture stays editable after it has been cut into a die. Changing the
// finish never rewrites the photograph or the book's original ornament.
const choice = (value, choices) => choices.includes(value) ? value : choices[0];
const number = (value, initial, min = 0, max = 1) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : initial;

export function coverArtwork(source) {
  if (!source || typeof source.id !== "string" || !source.id) return null;
  return {
    ...source,
    mode: choice(source.mode, ["full", "plate", "round", "arch"]),
    treatment: choice(source.treatment, ["none", "duotone", "halftone", "engraving"]),
    opacity: number(source.opacity, 1),
    zoom: number(source.zoom, 1, 1, 4),
    focusX: number(source.focusX, 0.5),
    focusY: number(source.focusY, 0.5),
    // The original inset plate ran from .115 to .615 down the board.
    x: number(source.x, 0.5),
    y: number(source.y, 0.365),
    width: number(source.width, 0.74, 0.15, 1),
    die: choice(source.die, ["none", "line", "solid"]),
    finish: choice(source.finish, ["foil", "blind", "ink"]),
    leaf: choice(source.leaf, ["main", "second"]),
    color: /^#[0-9a-f]{6}$/i.test(source.color) ? source.color : "#f3e7cb",
    density: number(source.density, 0.5),
    invert: source.invert === true,
    hideMotif: source.hideMotif === true
  };
}

export function firstDie(id, motif) {
  return coverArtwork({
    id, die: "line", mode: "round", hideMotif: true,
    x: number(motif?.x, 0.5, 0.32, 0.68),
    y: number(motif?.y, 0.5, 0.27, 0.73),
    width: 0.57
  });
}

export function artworkFrame(image) {
  if (image.mode === "full") return { x: 0.5, y: 0.5, width: 1, height: 1, shape: "rectangle" };
  const { x, y, width, mode } = image;
  const height = mode === "plate" ? width * 0.5 / 0.74 : width * (mode === "arch" ? 0.8 : 2 / 3);
  return { x, y, width, height, shape: mode === "round" ? "oval" : mode };
}
