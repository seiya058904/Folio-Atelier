import { t } from "../i18n.js";
import { coverArtwork, firstDie } from "../state/artwork.js";
import { getImage } from "../state/images.js";
import { group, row, segmented, slider, toggle } from "./controls.js";
import { h, icon } from "./dom.js";

const landscape = ["M1 3h14v10H1Z", "m1 11 4.5-4 4 4 2-2 3.5 3M11 6h.1"];
const stamp = ["M2 12h12v2H2zM3 12c0-3 4-3 4-5 0-1-1.7-2-1.7-3.5a2.7 2.7 0 1 1 5.4 0C10.7 5 9 6 9 7c0 2 4 2 4 5"];
const percent = (value) => Math.round(100 * value) + "%";

export function artworkGroup({ book, edit, store, chooseBookImage, finishControls, ornament }) {
  const current = book();
  const image = current.front.image;
  const pick = (die) => async (event) => {
    const id = await chooseBookImage(event.currentTarget);
    if (!id) return;
    const apply = (volume) => {
      const previous = volume.front.image;
      // A replacement reuses the dimensions of a hand-placed block.
      volume.front.image = die ? firstDie(id, volume.front.motif)
        : coverArtwork({ ...previous, id, zoom: 1, focusX: 0.5, focusY: 0.5 });
    };
    if (book() === current) edit(() => apply(current), ["front"], { rerender: true });
    else store.update(current.id, apply, { dirty: ["front"] });
  };
  const section = (...children) => {
    const element = group("Artwork", null, ...children);
    element.classList.add("cover-artwork");
    return element;
  };
  if (!image) {
    const action = (label, glyph, die) => h("button", {
      class: "art-action", type: "button", dataset: { art: die ? "die" : "photo" }, onclick: pick(die)
    }, icon(glyph), t(label));
    return section(
      h("div", { class: "art-actions" },
        action("Make a foil die", stamp, true), action("Upload an image", landscape, false)
      ),
      h("p", { class: "group__hint", text: t("Turn a photo into a stamp, or print it in colour.") })
    );
  }

  const thumb = h("span", { class: "upload__thumb" });
  const show = () => {
    const source = getImage(image.id, show);
    if (source) thumb.style.backgroundImage = `url("${source.src}")`;
  };
  show();

  const change = (key, value, sliding = false) => {
    edit(() => { book().front.image[key] = value; }, ["front"], { key: sliding ? "artwork-" + key : null });
  };
  const range = (label, key, min, max, detent) => slider({
    label, min, max, detent, format: percent, value: image[key],
    onInput: (value) => change(key, value, true)
  });
  const printed = segmented({
    label: "Printed as", value: image.treatment,
    options: [
      { id: "none", label: "Photograph" }, { id: "duotone", label: "Duotone" },
      { id: "halftone", label: "Halftone" }, { id: "engraving", label: "Engraving" }
    ],
    onChange: (value) => change("treatment", value)
  });
  const cut = h("div", { class: "stack art-die" },
    ...finishControls(() => book().front.image, ["front"], "art-die"),
    row(range("Coverage", "density", 0, 1, 0.5), toggle({
      label: "Invert tones", value: image.invert,
      onChange: (value) => change("invert", value)
    }))
  );
  const width = range("Size", "width", 0.15, 1);
  const sync = () => {
    width.hidden = image.mode === "full";
    printed.hidden = image.die !== "none";
    cut.hidden = !printed.hidden;
    ornament.hidden = image.hideMotif;
  };
  sync();
  return section(
    h("div", { class: "upload" },
      thumb,
      h("button", { class: "link-button", type: "button", text: t("Replace image"), onclick: pick(false) }),
      h("button", {
        class: "link-button link-button--danger", type: "button", text: t("Remove"),
        onclick: () => edit(() => { book().front.image = null; }, ["front"], { rerender: true })
      })
    ),
    segmented({
      label: "Image technique", value: image.die,
      options: [{ id: "none", label: "Picture" }, { id: "line", label: "Line cut" }, { id: "solid", label: "Silhouette" }],
      onChange: (value) => { change("die", value); sync(); }
    }),
    printed, cut,
    segmented({
      label: "Placement", value: image.mode,
      options: [
        { id: "full", label: "Full cover" }, { id: "plate", label: "Plate" },
        { id: "round", label: "Roundel" }, { id: "arch", label: "Archway" }
      ],
      onChange: (value) => { change("mode", value); sync(); }
    }),
    row(width, range("Strength", "opacity", 0.1, 1)),
    row(range("Zoom", "zoom", 1, 4), range("Across", "focusX", 0, 1, 0.5), range("Down", "focusY", 0, 1, 0.5)),
    toggle({
      label: "Show cover ornament", value: !image.hideMotif,
      onChange: (value) => { change("hideMotif", !value); sync(); }
    })
  );
}
