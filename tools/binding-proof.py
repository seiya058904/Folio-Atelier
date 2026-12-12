"""Render the preset contact sheet and compare partial die updates with a full repaint."""

import argparse
import base64
from pathlib import Path

from playwright.sync_api import sync_playwright


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("url", help="Site root, without a query string")
parser.add_argument("--out", required=True, type=Path)
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel="chrome", headless=True)
    errors = []
    for lang in ("en", "zh"):
        page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        page.on("pageerror", lambda error: errors.append(error.stack or str(error)))
        page.goto(f"{args.url.rstrip('/')}/?perf&quality=high&lang={lang}", wait_until="domcontentloaded")
        page.bring_to_front()
        page.wait_for_function('window.__folio && document.querySelector("#loading").hidden', timeout=90000)
        result = page.evaluate("""async lang => {
          const { PRESETS } = await import("./src/data/presets.js");
          const { createBook, coverFontRuns } = await import("./src/state/schema.js");
          const { drawCoverThumb } = await import("./src/ui/thumbs.js");
          const { paintFront, paintBack } = await import("./src/textures/faces.js");
          const { ensureFonts } = await import("./src/data/fonts.js");
          const books = PRESETS.map(({ id, specimen }) => {
            const book = createBook({
              presetId: id, title: specimen?.[lang] || "Untitled",
              author: specimen?.[lang === "en" ? "authorEn" : "authorZh"] || ""
            });
            book.seed = 16;
            return book;
          });
          await ensureFonts(books.flatMap(coverFontRuns));
          await document.fonts.ready;
          const target = (w, h) => {
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            return { canvas, context: canvas.getContext("2d", { willReadFrequently: true }), commit() {} };
          };
          const sheet = target(1320, 350 * Math.ceil(books.length / 6));
          const ctx = sheet.context;
          ctx.fillStyle = "#efeae1";
          ctx.fillRect(0, 0, sheet.canvas.width, sheet.canvas.height);
          ctx.fillStyle = "#222";
          ctx.font = "16px Arial";
          const thumb = target(200, 300);
          const base = target(288, 432), foil = target(288, 432), relief = target(144, 216);
          const dies = () => [foil, relief].map(({ canvas }) => canvas.toDataURL()).join("|");
          books.forEach((book, i) => {
            drawCoverThumb(thumb.canvas, book);
            const x = i % 6 * 220 + 10, y = Math.floor(i / 6) * 350 + 10;
            ctx.drawImage(thumb.canvas, x, y);
            ctx.fillText(book.preset, x, y + 322);
            for (const paint of [paintFront, paintBack]) {
              for (const finish of ["ink", "blind", "foil"]) {
                book.pattern.finish = finish;
                book.title = "Original";
                paint(book, base, foil, null, null, relief);
                book.title = "潮汐 Atlas 12";
                paint(book, base, foil, null, { base: false, foil: true }, relief);
                const partial = dies();
                paint(book, base, foil, null, null, relief);
                if (partial !== dies()) throw Error([book.preset, paint.name, finish].join(" "));
              }
            }
          });
          return { png: sheet.canvas.toDataURL().split(",")[1], ids: books.map(b => b.preset) };
        }""", lang)
        (args.out / f"bindings-{lang}.png").write_bytes(base64.b64decode(result["png"]))
        print(lang, len(result["ids"]), *result["ids"], flush=True)
        if lang == "en":
            page.click("#create-first")
            page.fill("#new-book-name", "Between the banks")
            page.click('#new-book-presets [data-value="soundings"]')
            page.click("#new-book-form button[type=submit]")
            page.wait_for_function('__folio.engine.mode === "detail"')
            drift = page.get_by_role("slider", name="Tidal drift")
            drift.focus()
            drift.press("End")
            page.wait_for_function("__folio.engine.debug.activeRig.data.pattern.drift === 1")
            page.click("#undo")
            page.wait_for_function("__folio.engine.debug.activeRig.data.pattern.drift === 0")
            page.click("#redo")
            page.wait_for_function("__folio.engine.debug.activeRig.data.pattern.drift === 1")

            # Return during a binding swing. A stranded animation used to
            # block sharpening and keep the shelf drawing forever.
            for preset in ("jade", "atlas", "cobalt"):
                page.click(f'#studio .tiles--presets [data-value="{preset}"]')
                page.wait_for_timeout(95)
            page.click("#close-detail")
            page.mouse.move(12, 12)
            page.wait_for_function('__folio.engine.mode === "hero"')
            page.wait_for_function("__folioPerf.snapshot().idle", timeout=25000, polling=200)
            frame = page.evaluate("__folio.engine.debug.renderer.info.render.frame")
            page.wait_for_timeout(1500)
            assert frame == page.evaluate("__folio.engine.debug.renderer.info.render.frame")
        page.close()
    browser.close()
    assert not errors, errors
