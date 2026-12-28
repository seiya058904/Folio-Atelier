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
          const { paintFront, paintBack, paintSpine } = await import("./src/textures/faces.js");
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
            for (const paint of [paintFront, paintBack, paintSpine]) {
              for (const finish of ["ink", "blind", "foil"]) {
                book.pattern.finish = finish;
                book.title = "Original";
                paint(book, base, foil, null, null, relief);
                book.title = "潮汐 Atlas 12";
                paint(book, base, foil, null, { base: false, foil: true }, relief);
                const partial = dies();
                paint(book, base, foil, null, null, relief);
                if (partial !== dies()) throw Error([book.preset, paint.name, finish].join(" "));
                const oldDye = book.material.color;
                book.material.color = "#215777";
                const untouched = { get context() { throw Error("Repainted clean foil"); } };
                paint(book, base, untouched, null, { base: true, foil: false });
                const printed = base.canvas.toDataURL();
                paint(book, base, foil, null, null, relief);
                if (printed !== base.canvas.toDataURL() || partial !== dies())
                  throw Error(["dye", book.preset, paint.name, finish].join(" "));
                book.material.color = oldDye;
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

            page.click('#studio .tiles--presets [data-value="ginkgo"]')
            page.click("#tab-cover")
            highlights = page.get_by_role("radiogroup", name="Engraved highlights", exact=True)
            highlights.locator('[data-value="main"]').click()
            rotation = page.get_by_role("slider", name="Rotation", exact=True)
            rotation.press("ArrowRight")
            motif = "__folio.engine.debug.activeRig.data.front.motif"
            page.wait_for_function(f'{motif}.angle > 0 && {motif}.accent === "main"')
            page.click("#undo")
            page.wait_for_function(f"{motif}.angle === 0")
            page.click("#redo")
            page.wait_for_function(f"{motif}.angle > 0")
            title = page.locator('.layer__summary:visible').filter(has=page.get_by_text("Title", exact=True))
            if title.get_attribute("aria-expanded") != "true":
                title.click()
            paired = title.locator("..").get_by_role("switch", name="Pair long columns", exact=True)
            assert paired.is_checked()
            paired.press("Space")
            page.wait_for_function('__folio.engine.debug.activeRig.data.front.texts.find(t => t.id === "title").paired === false')

            page.click("#tab-details")
            page.set_viewport_size({"width": 1024, "height": 768})
            paper = page.get_by_role("radiogroup", name="Paper colour", exact=True)
            paper.get_by_role("radio", checked=False).first.click()
            page.wait_for_function("__folio.engine.debug.activeRig.frontPivot.rotation.y < -3.04")
            page.wait_for_timeout(850)
            fits_stage = """() => {
              const { activeRig: rig, camera } = __folio.engine.debug;
              const panel = document.querySelector("#studio").getBoundingClientRect().left;
              const top = document.querySelector("#stage-bar").getBoundingClientRect().bottom;
              const bottom = document.querySelector("#reader-bar").getBoundingClientRect().top;
              for (const name of ["cover-art", "back-cover-art"]) {
                const board = rig.root.getObjectByName(name);
                const v = camera.position.clone();
                for (const x of [-1, 1]) for (const y of [-1, 1]) {
                  v.set(x * rig.base.width/2, y * rig.base.height/2, 0).applyMatrix4(board.matrixWorld).project(camera);
                  const py = (1 - v.y) * innerHeight / 2;
                  if (v.x < -1 || (v.x + 1) * innerWidth / 2 > panel || py < top || py > bottom) return false;
                }
              }
              return true;
            }"""
            assert page.evaluate(fits_stage)
            page.click("#next-page")
            page.wait_for_function("__folio.engine.pageState.spread === 1")
            # Text view opens on the printed title opposite a blank verso.
            # The reader can still step back to the blank page explicitly.
            page.click("#reading-mode")
            page.click("#reader-type")
            page.wait_for_selector("#leaf-reader[open]")
            assert page.evaluate("__folio.engine.pageState.index") == 2
            page.click("#leaf-prev")
            assert page.evaluate("__folio.engine.pageState.index") == 1
            page.click("#leaf-close")
            page.click("#reading-mode")
            paper.get_by_role("radio", checked=False).first.click()
            page.wait_for_function("__folio.engine.pageState.spread === 0")
            page.get_by_role("radiogroup", name="Leaf", exact=True).get_by_role("radio", checked=False).first.click()
            page.wait_for_function("!__folio.engine.pageState.open")
            page.set_viewport_size({"width": 1440, "height": 900})
            page.click("#tab-structure")
            trim = page.get_by_role("radiogroup", name="Trim size", exact=True)
            for size in ("pocket", "folio"):
                trim.locator(f'[data-value="{size}"]').click()
                page.wait_for_function("""trim => {
                  const rig = __folio.engine.debug.activeRig;
                  const body = rig.root.getObjectByName('book-body');
                  return rig.data.structure.trim === trim &&
                    (trim === 'folio' ? body.scale.y > 1 : body.scale.y < 1) &&
                    Math.abs(body.position.y) < 0.001;
                }""", arg=size)
            thickness = page.get_by_role("slider", name="Thickness", exact=True)
            thickness.press("End")
            page.wait_for_function("__folio.engine.debug.activeRig.pageBlock.parent.scale.z === 1.6")
            thickness.press("Home")
            page.mouse.move(1, 1)
            # Sample the rendered meshes, including the spring's return, not
            # just the target angles. A shut-to-last jump used to send the
            # printed sheets through the outside of the board for several frames.
            page.evaluate("""async () => {
              const { engine } = __folio;
              const rig = engine.debug.activeRig;
              const board = rig.frontCover;
              board.geometry.computeBoundingBox();
              const bounds = board.geometry.boundingBox;
              const v = board.position.clone();
              const local = board.matrixWorld.clone();
              const check = async () => {
                const start = performance.now();
                do {
                  await new Promise(requestAnimationFrame);
                  for (const mesh of rig.pageSurfaces) {
                    local.copy(board.matrixWorld).invert().multiply(mesh.matrixWorld);
                    const pos = mesh.geometry.attributes.position;
                    for (let i = 0; i < pos.count; i++) {
                      v.fromBufferAttribute(pos, i).applyMatrix4(local);
                      if (Math.abs(v.x) < bounds.max.x - 0.01 && Math.abs(v.y) < bounds.max.y - 0.01 &&
                          v.z > bounds.min.z) throw Error(mesh.name + " crossed the board at " + v.z);
                    }
                  }
                } while (performance.now() - start < 850);
              };
              await check();
              engine.goToPage(engine.pagination.length - 1);
              await check();
              if (rig.leaves[0].rotation.y > -3) throw Error("Did not turn to the last spread");
              engine.setReadingOpen(false);
              await check();
            }""")
            thickness.press("End")
            page.click("#tab-spine")
            page.wait_for_timeout(1600)
            assert page.evaluate(fits_stage)
            page.click("#tab-design")

            # The dock is taller on phones. Frame the spread in the visible
            # aperture, including the hanging ribbons, in both orientations.
            page.click("#open-photo-studio")
            page.get_by_role("radio", name="Spread", exact=True).click()
            for width, height in ((1440, 900), (320, 568), (568, 320)):
                page.set_viewport_size({"width": width, "height": height})
                page.wait_for_timeout(1500)
                page.evaluate("""() => {
                  const { activeRig: rig, camera } = __folio.engine.debug;
                  const frame = document.getElementById("photo-frame").getBoundingClientRect();
                  if (frame.bottom > document.getElementById("photo-dock").getBoundingClientRect().top)
                    throw Error("Photo dock covers the frame");
                  const v = camera.position.clone();
                  for (const name of ["front-cover", "back-cover", "ribbon-bookmark", "ribbon-bookmark-2"]) {
                    const mesh = rig.root.getObjectByName(name);
                    if (!mesh.visible) continue;
                    const pos = mesh.geometry.attributes.position;
                    for (let i = 0; i < pos.count; i++) {
                      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).project(camera);
                      const x = (1 + v.x) * innerWidth / 2, y = (1 - v.y) * innerHeight / 2;
                      if (x < frame.left || x > frame.right || y < frame.top || y > frame.bottom)
                        throw Error(name + " cropped at " + innerWidth);
                    }
                  }
                }""")
            page.click("#photo-exit")
            page.set_viewport_size({"width": 1440, "height": 900})
            page.click("#toggle-book")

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
