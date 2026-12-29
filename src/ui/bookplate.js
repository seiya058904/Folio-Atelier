import { onFontsLoaded } from "../data/fonts.js";
import { t } from "../i18n.js";
import { paintBookplate, plateSignature } from "../textures/bookplate.js";
import { row, segmented, textField } from "./controls.js";
import { downloadBlob, h, icon, toast } from "./dom.js";

function enlarge(book, engine) {
  if (document.querySelector("#insert-view[open]")) return;
  const { owner, note, edition } = book.structure.pocket;
  const canvas = h("canvas", { width: 2160, height: 1500, role: "img",
    "aria-label": [t("Bookplate"), book.title, owner, note, edition].filter(Boolean).join(" · ") });
  const paint = () => paintBookplate(canvas, book);
  paint();
  const unsubscribe = onFontsLoaded(paint);
  function putBack(event) {
    event.preventDefault();
    if (!engine || !dialog.classList.contains("is-lifted")) return dialog.close();
    if (dialog.classList.contains("is-returning")) return;
    dialog.classList.add("is-returning");
    const animations = canvas.getAnimations();
    Promise.allSettled(animations.map((a) => a.finished)).then(() => dialog.close());
  }
  const done = h("button", { type: "button", class: "pill-button", text: t(engine ? "Put back" : "Close"),
    onclick: putBack });
  const save = h("button", { type: "button", class: "pill-button pill-button--solid", text: t("Save PNG"),
    onclick: () => {
      save.disabled = true;
      canvas.toBlob((blob) => {
        save.disabled = false;
        if (!blob) return toast(t("That did not work. Please try again."));
        const name = (book.title || "folio").replace(/[^\p{L}\p{N}]+/gu, "-");
        downloadBlob(blob, name + "-ex-libris.png");
      });
    } });
  const dialog = h("dialog", { id: "insert-view", "aria-label": t("Bookplate"),
    oncancel: putBack,
    onclick: (event) => { if (event.target === dialog) putBack(event); },
    onclose: () => {
      if (engine?.readingMode) engine.setInsert();
      unsubscribe();
      canvas.width = canvas.height = 1;
      dialog.remove();
    }
  }, canvas, h("div", { class: "insert-actions" }, done, save));
  const lift = (origin) => {
    if (!dialog.open) return;
    if (origin) {
      const rect = canvas.getBoundingClientRect();
      dialog.style.setProperty("--from-x", origin.x - rect.left - rect.width / 2 + "px");
      dialog.style.setProperty("--from-y", origin.y - rect.top - rect.height / 2 + "px");
      dialog.style.setProperty("--from-size", String(origin.width / rect.width));
    }
    dialog.classList.add("is-lifted");
  };
  document.querySelector("#experience").append(dialog);
  dialog.showModal();
  if (engine) engine.setInsert(lift);
  else requestAnimationFrame(() => lift());
}

export function takeBookplate(book, engine) {
  const pocket = book.structure.pocket;
  if (pocket.show && pocket.card && !engine.pageState.spread) enlarge(book, engine);
}

export function bookplateEditor({ book, change, thumb }) {
  const pocket = book().structure.pocket;
  if (!pocket.show || !pocket.card) return null;
  const canvas = h("canvas", { width: 720, height: 500, "aria-hidden": "true" });
  thumb(canvas, () => "insert|" + plateSignature(book()), () => paintBookplate(canvas, book()));
  const write = (field) => (value) => change((s) => { s.pocket[field] = value; }, "insert-" + field);
  function words(field, label, maxLength, placeholder = "Optional") {
    const meter = h("small", { "aria-hidden": "true" });
    const count = (value) => { meter.textContent = value.length + " / " + maxLength; };
    count(pocket[field]);
    const control = textField({
      label, value: pocket[field], maxLength, placeholder,
      onInput(value) { count(value); write(field)(value); }
    });
    control.querySelector("label").append(meter);
    return control;
  }
  return h("div", { class: "stack insert-editor" },
    h("button", { type: "button", class: "insert-preview", onclick: () => enlarge(book()) },
      canvas, h("span", {}, icon("M3 7V3h4M9 3h4v4M13 9v4H9M7 13H3V9"), t("View bookplate"))),
    segmented({ label: "Card stock", value: pocket.stock, options: [
      { id: "ivory", label: "Ivory" }, { id: "indigo", label: "Midnight blue" }, { id: "rouge", label: "Wild rose" }
    ], onChange: write("stock") }),
    row(words("owner", "Owner", 30, "Your name"), words("edition", "Edition number", 24, "No. 01 / 50")),
    words("note", "Inscription", 120),
    h("p", { class: "group__hint", text: t("Sent with the book. Tap the inside pocket while reading to take it out.") })
  );
}
