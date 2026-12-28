import { t } from "../i18n.js";
import { isMarkdownFile, manuscriptEncodings, parseManuscript } from "../state/manuscript.js";
import { segmented } from "./controls.js";
import { h, icon, ICONS, toast } from "./dom.js";

// Nothing reaches the library before the reader approves this proof. Opening
// it first also keeps the original volume in focus during the file read.
export async function reviewManuscript(file, action) {
  if (!file) return null;
  if (file.size > 4_000_000) {
    toast(t("That manuscript is too large to import (4 MB at most)."));
    return null;
  }

  const filename = h("p", { text: file.name, title: file.name });
  const name = h("h2", { id: "ms-title", text: t("Manuscript preview") });
  const options = h("div", { class: "proof-options" });
  const counter = h("span", { "aria-live": "polite" });
  const heading = h("h3");
  const copy = h("p");
  const leaf = h("article", { class: "proof-leaf", tabIndex: 0, dataset: { scroll: "" } }, heading, copy);
  const arrow = (label, step) => h("button", {
    type: "button", class: "round-button", title: t(label), "aria-label": t(label),
    onclick: () => show(index + step)
  }, icon(ICONS.chevron));
  const prev = arrow("Previous section", -1);
  const next = arrow("Next section", 1);
  const nav = h("nav", { class: "proof-nav" }, prev, counter, next);
  const accept = h("button", { id: "ms-accept", class: "pill-button pill-button--solid", type: "button",
    disabled: true, text: t(action), onclick: () => dialog.close("accept") });
  const cancel = h("button", { class: "link-button", type: "button", text: t("Cancel"),
    onclick: () => dialog.close() });
  const dialog = h("dialog", { id: "manuscript-proof", class: "sheet", "aria-labelledby": name.id },
    h("div", { class: "sheet__form", dataset: { scroll: "" } },
      h("header", { class: "sheet__header" }, filename, name),
      options, leaf, nav,
      h("footer", { class: "sheet__footer" }, cancel, accept)));
  let bytes, encoding, markdown, result, index = 0;
  function show(n) {
    const items = result?.sections || [];
    index = Math.max(0, Math.min(n, items.length - 1));
    const section = items[index];
    prev.disabled = index <= 0;
    next.disabled = index >= items.length - 1;
    nav.hidden = accept.disabled = !section;
    const title = section?.title || (section ? t("Body text") : t("No text was found in that file."));
    heading.textContent = title;
    const text = section?.text || "";
    copy.textContent = text.length > 1200 ? text.slice(0, 1200) + "…" : text;
    counter.textContent = t("Section {n} of {total}", { n: index + 1, total: items.length });
    leaf.scrollTop = 0;
  }
  function read() {
    if (!dialog.open) return;
    const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    if (!text.trim() || text.includes("\u0000")) throw new Error("Not a text file");
    markdown ??= isMarkdownFile(text, file.name);
    result = parseManuscript(text, { name: file.name, markdown });
    show(0);
  }
  function change() {
    try { read(); } catch {
      result = null;
      show(0);
      heading.textContent = t("Try another encoding.");
    }
  }
  document.body.append(dialog);
  const chosen = new Promise((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === "accept" ? result : null);
    };
  });
  dialog.showModal();
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
    if (!dialog.open) return chosen;
    const names = manuscriptEncodings(bytes);
    if (!names.length) throw new Error("No encoding");
    encoding = names[0];
    read();
    const formats = [{ id: "plain", label: "Plain text" }, { id: "md", label: "Markdown" }];
    options.append(segmented({
      label: "File format", value: markdown ? "md" : "plain", options: formats,
      onChange: (mode) => { markdown = mode === "md"; change(); }
    }));
    if (names.length > 1) {
      const labels = { gb18030: "GB18030", big5: "Big5", "windows-1252": "Western" };
      options.append(segmented({
        label: "Text encoding", value: encoding, options: names.map((id) => ({ id, label: labels[id] })),
        onChange: (next) => { encoding = next; change(); }
      }));
    }
  } catch {
    toast(t("No text was found in that file."));
    dialog.close();
  }
  return chosen;
}

export function manuscriptTitle(file, result) {
  const title = result.title || file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
  return Array.from(title.trim()).slice(0, 80).join("") || t("Untitled");
}
