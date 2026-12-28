// A small Pages gate using the runner's Chrome and Node 22. The full
// Playwright proofs stay separate. Never connect to an existing profile.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const port = Number(process.argv[2] || 4173);
const base = `http://127.0.0.1:${port}/?perf&quality=lite&lang=en`;
const profile = mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "folio-proof-"));
const chrome = spawn(process.env.CHROME_BIN || "google-chrome", [
  "--headless", "--no-first-run", "--use-angle=swiftshader", "--remote-debugging-port=0",
  `--user-data-dir=${profile}`, "--window-size=960,720", "--force-prefers-reduced-motion", "about:blank"
], { windowsHide: true });

// Run in the page so that readiness and actual saved state drive each step.
async function exercise(reload) {
  const find = (selector) => document.querySelector(selector);
  async function until(check, label) {
    const limit = performance.now() + 60000;
    while (!check()) {
      if (performance.now() > limit) throw new Error(label);
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
  }
  await until(() => window.__folio && find("#loading").hidden, "Startup");
  const { store, engine } = window.__folio;
  if (!engine.available || !store.persistent) throw new Error("WebGL or IndexedDB unavailable");
  const title = "Waves · 潮汐";
  if (!reload) {
    find("#create-first").click();
    await until(() => find("#new-book-dialog[open]"), "New book");
    find("#new-book-name").value = "First draft";
    find('#new-book-form button[type="submit"]').click();
    await until(() => engine.mode === "detail", "Book studio");
    await until(() => store.saveStatus(store.books[0].id) === "saved", "First write");
    // Deliver a queued scroll after the swatch has opened. Only a later
    // movement of the anchor should dismiss the colour picker.
    await document.fonts.ready;
    await until(() => !find("#studio-body .pane.is-entering"), "Panel entrance");
    const swatch = find("#studio-body .pane:not([hidden]) .swatch--custom");
    const body = find("#studio-body");
    swatch.scrollIntoView({ block: "center", behavior: "instant" });
    const top = body.scrollTop;
    if (!top) throw new Error("Swatch did not scroll into view");
    swatch.click();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    if (swatch.getAttribute("aria-expanded") !== "true") {
      throw new Error(`Colour picker closed on open (scroll position ${top} to ${body.scrollTop})`);
    }
    body.scrollTop = 0;
    await until(() => swatch.getAttribute("aria-expanded") === "false", "Colour picker stayed open");
    const field = find("#studio-body .field__input");
    // Refuse one real autosave. The previous record must survive and the
    // new manuscript must still be eligible for retry in the same tab.
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name !== "books") return put.apply(this, args);
      IDBObjectStore.prototype.put = put;
      throw new DOMException("Test quota", "QuotaExceededError");
    };
    field.value = title;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await until(() => store.hasFailedSaves && find('#save-status[data-state="error"]'), "Save warning");
    const { loadBooks } = await import("/src/state/storage.js");
    if ((await loadBooks())[0].title !== "First draft" || await store.readyToYield()) {
      throw new Error("Failed save did not preserve the previous record and unsaved changes");
    }
    store.retry();
    await until(() => store.books[0]?.title === title && store.saveStatus(store.books[0].id) === "saved", "Autosave");
    return;
  }
  if (store.books.length !== 1 || store.books[0].title !== title) throw new Error("Edited volume lost on reload");
  find("#read-volume").click();
  await until(() => engine.mode === "detail" && engine.readingMode, "Reading desk");
  await until(() => find("#next-page:enabled"), "Next page button");
  find("#next-page").click();
  await until(() => engine.pageState.spread === 1, "Page turn");
}

const timeout = setTimeout(() => { chrome.kill(); throw new Error("Browser proof timed out"); }, 145000);
let socket;
try {
  const origin = await new Promise((resolve, reject) => {
    chrome.on("error", reject);
    chrome.on("exit", (code) => reject(new Error(`Chrome exited (${code})`)));
    chrome.stderr.on("data", (chunk) => {
      const match = String(chunk).match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
      if (match) resolve(`http://127.0.0.1:${match[1]}`);
    });
  });
  // The debugging endpoint may start before the first tab is attached.
  let tab;
  while (!tab) {
    const tabs = await (await fetch(origin + "/json/list")).json();
    tab = tabs.find((target) => target.type === "page");
    if (!tab) await wait(100);
  }
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      socket.onmessage = ({ data }) => {
        const message = JSON.parse(data);
        if (message.id !== id) return;
        const error = message.error?.message || message.result?.exceptionDetails?.exception?.description;
        if (error) reject(new Error(error));
        else resolve(message.result);
      };
      socket.send(JSON.stringify({ id: ++id, method, params }));
    });
  }
  await send("Page.bringToFront");
  for (const reload of [false, true]) {
    const before = (await send("Runtime.evaluate", { expression: "performance.timeOrigin" })).result.value;
    await send(reload ? "Page.reload" : "Page.navigate", reload ? {} : { url: base });
    while (true) {
      await wait(100);
      const ready = await send("Runtime.evaluate", {
        expression: `performance.timeOrigin !== ${before} && document.readyState !== 'loading'`
      });
      if (ready.result.value) break;
    }
    await send("Runtime.evaluate", { expression: `(${exercise})(${reload})`, awaitPromise: true });
  }
  console.log("Browser proof passed: creation, colour picker, quota failure, retry, reload, reading and page turn.");
} finally {
  clearTimeout(timeout);
  socket?.close();
  chrome.kill();
}
