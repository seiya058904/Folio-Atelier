"""Exercise the maker, reader and local recovery in disposable Chromium profiles.

Usage: python tools/atelier-proof.py http://localhost:4173/ --out ../atelier-proof
Pass --video for raw browser recordings. The URL must serve this revision.
No requests are made through an existing user's browser profile.
"""

import argparse
import json
import struct
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
NOTE = "My private rain journal"
PASSAGE = "Kingfisher"
BOOK = "__folio.store.books[0]"
ENGINE = "__folio.engine"
ACCEPT = "dialog.archive[open] .pill-button"


def start(page):
    page.bring_to_front()
    page.wait_for_function('window.__folio && document.querySelector("#loading").hidden', timeout=90000)
    page.evaluate('document.querySelector("#perf-overlay").hidden = true')


def choose(page, selector, file):
    with page.expect_file_chooser() as chooser:
        page.locator(selector).click()
    chooser.value.set_files(file)


def download(page, selector, file):
    with page.expect_download(timeout=45000) as item:
        page.locator(selector).click()
    item.value.save_as(file)
    assert file.stat().st_size > 512, file
    return file.read_bytes()


def picture(data):
    assert data.startswith(b"\x89PNG\r\n\x1a\n")
    w, h = struct.unpack(">II", data[16:24])
    assert min(w, h) > 200
    return [w, h]


def shot(page, path):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.evaluate("document.querySelector('#experience').scrollTop === 0")
    page.screenshot(path=path)


def typesetting(page):
    # Real fonts, including a late glyph and a cluster without a precomposed
    # equivalent. Edit above a cached paragraph, then compare a cold reflow.
    assert page.evaluate(r"""async () => {
      const { paginate, forgetMeasurements } = await import("./src/textures/pages.js");
      const { paragraphs } = await import("./src/state/reading.js");
      const book = structuredClone(__folio.store.books[0]);
      book.id = "proof-only";
      book.pages = [book.pages[2]];
      const chapter = book.pages[0];
      const sample = text => {
        chapter.text = text;
        const flat = paginate(book);
        if (!flat.every(e => e.lines.every(l => l.width <= l.max + .01))) throw Error("Margin overflow");
        return flat[0];
      };
      const tail = "\nBells.\nClouds.\n" + "Song of the sea. ".repeat(1100);
      for (const start of ["A bird.", "风起。", "Z\u0308en.", "“Morning.”"]) {
        const entry = sample(start + tail);
        if (!entry.cap || entry.lines.slice(0, 3).some(l => l.offset !== entry.dropWidth)) {
          throw Error("Wrong drop-cap indent at " + start);
        }
        if (paragraphs(entry)[0] !== start) throw Error("Opening words changed at " + start);
        const longer = start + " Many white birds.".repeat(10) + tail;
        const edited = sample(longer);
        forgetMeasurements();
        const cold = sample(longer);
        if (JSON.stringify(edited) !== JSON.stringify(cold)) throw Error("Changed after cold reflow at " + start);
      }
      if (paragraphs(sample("A\nB\nC")).join("") !== "ABC") throw Error("Lost a one-letter paragraph");
      const sequence = "A " + "👩🏽‍🚀".repeat(62) + "z".repeat(80);
      if (paragraphs(sample(sequence))[0] !== sequence) throw Error("Broken cluster or long word");
      const { createPage } = await import("./src/state/schema.js");
      for (const type of ["letter", "epigraph", "colophon"]) {
        const text = Array(22).fill("越过山岗。").join("\n") + " 末页";
        book.pages = [createPage(type, { text, salutation: "Dear Lin", signoff: "敬上", attribution: "云" })];
        const sheets = paginate(book);
        if (sheets.length < 2 || sheets.flatMap(paragraphs).join("\n") !== text) throw Error("Lost text in " + type);
        if (sheets.filter(sheet => sheet.last).length !== 1 || !sheets.at(-1).last) throw Error("Wrong final " + type);
      }
      // An edit may land before the deferred display pass. Prove the old
      // cached lines cannot survive a font epoch, including for a long text.
      book.pages = [createPage("body", { text: "A silver stream. ".repeat(1300) })];
      const previous = paginate(book);
      if (previous[0].lines !== paginate(book)[0].lines) throw Error("Missing flow cache");
      document.fonts.dispatchEvent(new Event("loadingdone"));
      if (previous[0].lines === paginate(book)[0].lines) throw Error("Kept stale metrics");
      return true;
    }""")


def preview(page, out, touch):
    page.click("#specimen-choice")
    page.wait_for_selector("dialog.editions[open]")
    for title in (["Moonrise", "Winter Bloom", "Landfall"] if touch else ["松月集", "山茶花信", "星海航记"]):
        assert title in page.text_content("#edition-title")
        assert len(page.text_content(".edition-prose")) > 50
        if touch:
            page.tap("#edition-next")
        else:
            page.keyboard.press("ArrowRight")
    shot(page, out / "sample.png")
    page.keyboard.press("Escape")
    page.wait_for_selector("dialog.editions", state="detached")
    assert inventory(page)["saved"] == 0
    assert page.evaluate("__folio.store.books.length") == 0


def check_studio_ink(page):
    # This binding has a dark wall and light paper. Test the actual CSS
    # (including color-mix), not just the palette supplied by the engine.
    room = page.evaluate(ENGINE + ".room")
    page.evaluate(ENGINE + '.setRoom({light:"morning", follow:true})')
    page.wait_for_selector('html[data-tone="dark"]')
    ratios = page.evaluate("""() => {
      const ctx = document.createElement("canvas").getContext("2d", {willReadFrequently: true});
      const light = css => {
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const [r,g,b] = [...ctx.getImageData(0, 0, 1, 1).data].map(n => n / 255)
          .map(v => v < .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
        return .05 + .2126*r + .7152*g + .0722*b;
      };
      const contrast = (selector, paper) => {
        const ink = light(getComputedStyle(document.querySelector(selector)).color);
        const bg = light(getComputedStyle(document.querySelector(paper)).backgroundColor);
        return Math.max(ink / bg, bg / ink);
      };
      return [contrast(".studio .field__input", ".studio .field__input"),
        contrast(".studio .group__hint", "#studio"), contrast("#tab-pages", "#studio")];
    }""")
    assert min(ratios) >= 4.5, ratios
    page.evaluate("room => __folio.engine.setRoom(room)", room)
    page.wait_for_function("!document.documentElement.classList.contains('changing-tone')")


def make_book(page, out, touch):
    # Go through the same two dialogs as a reader. No book should be written
    # until both the chapter proof and the binding have been accepted.
    source = "# Rain\n\n## The stream\n\n" + ("Nothing disturbed the reeds. 一声鸟鸣。\n\n" * 55)
    source += "\n\n## Evening\n\nA Kingfisher in the last light."
    choose(page, "#import-first", {"name": "river.md", "mimeType": "text/markdown", "buffer": source.encode()})
    page.click(".proof-nav button:last-child")
    assert PASSAGE in page.text_content(".proof-leaf")
    page.click("#ms-accept")
    page.wait_for_selector("#new-book-dialog[open]")
    assert page.input_value("#new-book-name") == "Rain"
    assert page.evaluate("__folio.store.books.length") == 0
    page.fill("#new-book-author", "Yun Lin")
    page.click("#new-book-presets [data-value=crane]")
    submit = page.locator("#new-book-form button[type=submit]")
    submit.tap() if touch else submit.click()
    page.wait_for_function(ENGINE + '.mode === "detail"')
    assert page.evaluate(BOOK + ".pages.map(p => p.type)") == ["title", "contents", "chapter", "chapter", "colophon"]
    check_studio_ink(page)
    typesetting(page)

    # A foil change also changes the printer's colophon, even while closed.
    page.locator("#studio-body .swatch[data-value=silver]").first.click()
    page.wait_for_function(r"""async () => {
      const { paragraphs } = await import("./src/state/reading.js");
      const last = __folio.engine.debug.activeRig.flat.at(-1);
      return /银箔|silver/i.test(paragraphs(last).join(""));
    }""")
    page.keyboard.press("Control+z")
    page.wait_for_function(BOOK + '.foil.preset !== "silver"')
    if touch:
        page.tap("#studio-grabber")
        page.wait_for_selector('#studio-grabber[aria-expanded="true"]')
        page.wait_for_selector("#reader-bar", state="hidden")
        page.tap("#studio-grabber")
        page.wait_for_selector("#reader-bar")
    else:
        # A preset must settle in exactly the same place after an orbit.
        page.click('[data-view="front"]')
        page.wait_for_timeout(1250)
        camera = ENGINE + ".debug.camera"
        front = page.evaluate(camera + ".position.toArray()")
        page.mouse.move(110, 472)
        page.mouse.down()
        page.mouse.move(252, 472, steps=4)
        page.mouse.up()
        assert page.evaluate(camera + ".position.toArray()") != front
        page.keyboard.press("1")
        page.wait_for_timeout(1300)
        assert all(abs(a - b) < 0.001 for a, b in zip(front, page.evaluate(camera + ".position.toArray()")))
    page.click("#tab-pages")
    rows = page.query_selector(".page-list")
    page.locator(".page-item__main").nth(3).click()
    assert "Kingfisher" in page.input_value(".page-editor textarea")
    page.locator(".page-item__main").nth(2).click()
    assert rows.evaluate("list => list.isConnected && list.querySelectorAll('[aria-current=true]').length === 1")
    assert "reeds" in page.input_value(".page-editor textarea")
    page.click(".open-writer")
    area = page.locator("#writer textarea")
    area.press("Control+End")
    area.press("Enter")
    page.keyboard.insert_text("从纸上飞走。")
    page.wait_for_function(ENGINE + ".pageState.spread > 1")
    page.wait_for_function(BOOK + ".pages[2].text.endsWith('从纸上飞走。')")
    page.wait_for_timeout(800)
    shot(page, out / "writing.png")
    page.keyboard.press("Control+Enter")
    page.wait_for_selector("#writer", state="detached")
    page.click("#tab-cover")
    choose(page, ".cover-artwork [data-art=die]", ROOT / "assets" / "study.webp")
    page.wait_for_function(BOOK + '.front.image?.die === "line"')
    page.click(".cover-artwork [data-value=arch]:visible")
    page.click(".place-board[data-face=front]")
    pin = page.locator(".place__marks.is-ready [data-layer=artwork]")
    pin.wait_for()
    pin.focus()
    x = page.evaluate(BOOK + ".front.image.x")
    page.keyboard.press("Shift+ArrowRight")
    moved = page.evaluate(BOOK + ".front.image.x")
    assert moved > x
    page.keyboard.press("Control+z")
    assert page.evaluate(BOOK + ".front.image.x") == x
    assert pin.evaluate("pin => pin === document.activeElement")
    box = pin.bounding_box()
    a, b = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(a, b)
    page.mouse.down()
    page.mouse.move(a + 33, b - 10, steps=9)
    assert page.evaluate(BOOK + ".front.image.x") != x
    page.keyboard.press("Escape")
    page.mouse.up()
    assert page.is_visible("#place-dialog[open]")
    assert page.evaluate(BOOK + ".front.image.x") == x
    page.keyboard.press("Control+Shift+z")
    assert page.evaluate(BOOK + ".front.image.x") == moved
    page.click("#place-dialog .pill-button")
    page.wait_for_selector("#place-dialog", state="detached")
    page.click("#view-painting")
    page.wait_for_selector("#fan-pressure[aria-valuenow='1']")
    page.click("#edge-lens")
    page.wait_for_timeout(640)
    assert page.evaluate("""() => {
        const rig = __folio.engine.debug.activeRig;
        const pos = rig.root.getObjectByName("fore-edge-painting").geometry.attributes.position;
        return pos.count > 500 && pos.array.every(Number.isFinite);
    }""")
    shot(page, out / "fan.png")
    picture(download(page, "#edge-lens + button", out / "painting.png"))
    page.keyboard.press("Escape")
    page.wait_for_selector("#edge-dialog", state="detached")
    assert page.evaluate("!__folio.engine.debug.activeRig.root.getObjectByName('fore-edge-painting')")
    page.wait_for_timeout(650)
    if not touch:
        for selector, name in [("picture", "image.png"), ("pdf", "pages.pdf"), ("turntable", "turntable.gif")]:
            page.click("#studio-share")
            data = download(page, "#share-" + selector, out / name)
            if selector == "picture":
                picture(data)
            elif selector == "pdf":
                assert data.startswith(b"%PDF-") and data.endswith(b"%%EOF\n")
                assert data.count(b"/Type /Page ") == page.evaluate(ENGINE + ".pageState.pages")
            else:
                assert data.startswith(b"GIF89a") and data.endswith(b";")
                assert data.count(b"\x21\xf9\x04") >= 36
    page.click("#close-detail")
    page.wait_for_function(ENGINE + '.mode === "hero"')


def collect(page, out):
    page.click("#volume-options")
    page.click("#favorite-book")
    page.click("#find-book")
    page.click("[data-filter=favorites]")
    page.fill("#finder-input", PASSAGE)
    page.wait_for_selector("#finder-results mark")
    page.locator("#finder-input").press("Enter")
    page.wait_for_selector("#leaf-reader[open] mark")
    assert PASSAGE == "".join(page.locator("#leaf-reader mark").all_text_contents())
    page.click("#leaf-mark")
    page.click("#leaf-note")
    page.fill("#reading-note textarea", NOTE)
    page.click("#save-note")
    page.wait_for_selector("#reading-note[open]", state="detached")
    page.click("#leaf-contents")
    page.click("#index-saved")
    assert NOTE in page.text_content("#reading-index")
    shot(page, out / "notebook.png")
    page.keyboard.press("Escape")
    page.click("#leaf-close")
    page.mouse.move(31, 116)
    page.click("#reader-home")
    page.wait_for_function(ENGINE + '.mode === "hero"')

    page.click("#volume-options")
    single = download(page, "#export-book", out / "book.folio").decode()
    assert NOTE not in single and len(json.loads(single)["images"]) == 1
    page.click("#export-library")
    assert not page.locator(".archive [role=switch]").is_checked()
    public = download(page, ACCEPT, out / "public.folio").decode()
    assert NOTE not in public and "reading" not in json.loads(public)["books"][0]
    page.click("#export-library")
    page.click(".archive[open] .toggle")
    private = json.loads(download(page, ACCEPT, out / "private.folio"))
    reading = private["books"][0]["reading"]
    assert reading["favorite"] and reading["clips"][0]["note"] == NOTE and reading["marks"]
    assert "从纸上飞走。" in private["books"][0]["book"]["pages"][2]["text"]
    return reading["place"]["index"]


def inventory(page):
    return page.evaluate("""async () => {
      const db = await import('./src/state/storage.js');
      const {readTrail} = await import('./src/state/reading.js');
      const books = __folio.store.books;
      return {
        saved: (await db.loadBooks()).length,
        pictures: (await db.listImageIds()).sort(),
        ids: books.map(book => book.id),
        art: books.map(book => book.front.image.id),
        notes: books.map(book => readTrail(book.id).clips[0]?.note),
        selected: __folio.engine.selectedIndex
      };
    }""")


def restore(page, out, position):
    before = inventory(page)
    assert len(before["pictures"]) == before["saved"] == 1
    # Interrupt the transaction after the image has been written. Nothing
    # from that import may survive, either in the UI or in IndexedDB.
    page.evaluate("""() => {
      const prototype = IDBObjectStore.prototype, real = prototype.add;
      prototype.add = function (...args) {
        const request = real.apply(this, args);
        if (this.name === 'books') {
          prototype.add = real;
          this.transaction.abort();
          window.interrupted = true;
        }
        return request;
      };
    }""")
    choose(page, "#import-book", out / "private.folio")
    page.click(ACCEPT)
    page.wait_for_function("window.interrupted && !document.querySelector('dialog.archive[open]')")
    assert inventory(page) == before
    choose(page, "#import-book", out / "private.folio")
    page.click(ACCEPT)
    page.wait_for_function("__folio.store.books.length === 2")
    added = inventory(page)
    assert added["saved"] == len(set(added["ids"])) == len(set(added["art"])) == 2
    assert set(added["pictures"]) == set(added["art"])
    assert added["notes"] == [NOTE, NOTE] and added["selected"] == 1
    page.reload(wait_until="domcontentloaded")
    start(page)
    assert inventory(page) == added
    page.click("#find-book")
    page.click("#browse-editions")
    page.click("#edition-next")
    page.click("#edition-close")
    assert inventory(page) == added
    if page.is_visible("#markers"):
        page.locator(".marker").first.hover()
        page.wait_for_selector(".marker-proof:not([hidden]) canvas")
        assert page.evaluate(ENGINE + ".selectedIndex") == 1
        progress = page.locator(".marker-proof .catalog-cover").evaluate(
            "el => parseFloat(getComputedStyle(el).getPropertyValue('--page'))")
        assert 0 < progress <= 100
        page.keyboard.press("Escape")
        assert not page.is_visible(".marker-proof")
    page.click("#read-volume")
    page.wait_for_function(ENGINE + ".readingMode")
    assert page.evaluate(ENGINE + ".pageState.index") == position


def lose_context(page, out):
    page.mouse.move(41, 99)
    page.click("#reader-type")
    page.click("#leaf-prev")
    page.click("#leaf-note")
    page.fill("#reading-note textarea", "Retain this draft")
    page.evaluate("""() => {
      const gl = __folio.engine.debug.renderer.getContext();
      gl.getExtension("WEBGL_lose_context").loseContext();
    }""")
    page.wait_for_selector(".is-recovering", state="attached")
    assert page.input_value("#reading-note textarea") == "Retain this draft"
    page.click("#save-note")
    page.click("#leaf-close")
    shot(page, out / "without-3d.png")
    page.click("#recovery-read")
    page.click("#leaf-prev")
    page.click("#leaf-contents")
    page.click("#index-saved")
    assert "Retain this draft" in page.text_content("#reading-index")
    page.keyboard.press("Escape")
    index = int(page.text_content(".leaf-folio").split("/")[0]) - 1
    page.click("#leaf-close")
    page.click("#recovery-reload")
    page.wait_for_selector("#read-volume")
    start(page)
    page.click("#read-volume")
    page.wait_for_function(ENGINE + ".readingMode")
    assert page.evaluate(ENGINE + ".pageState.index") == index


def handoff(page, url, errors):
    other = page.context.new_page()
    other.on("pageerror", lambda e: errors.append(str(e)))
    other.goto(url, wait_until="domcontentloaded")
    action = other.locator("#interrupt-action")
    action.click(trial=True)
    page.evaluate("""() => {
      const s = __folio.store;
      s.update(s.books[0].id, book => {book.title = "Final edit"}, {key: "title", dirty: ["meta"]});
    }""")
    action.click()
    start(other)
    assert other.evaluate(BOOK + ".title") == "Final edit"
    assert page.evaluate("__folio.store.frozen")
    # This is the last operation on the disposable profile. Request a new
    # version in the interval between an edit and its debounced autosave.
    other.evaluate("""() => {
      const s = __folio.store;
      s.update(s.books[0].id, b => { b.title = "The final line" }, {key: "title", dirty: ["meta"]});
      const open = indexedDB.open("folio-atelier", 2);
      open.onsuccess = () => {
        const get = open.result.transaction("books").objectStore("books").get(s.books[0].id);
        get.onsuccess = () => { window.upgradedTitle = get.result.title; open.result.close(); };
      };
    }""")
    other.wait_for_function("window.upgradedTitle && __folio.store.frozen")
    assert other.evaluate("window.upgradedTitle") == "The final line"
    other.close()


def proof(browser, options, touch):
    label = "mobile" if touch else "desktop"
    out = options.out / label
    out.mkdir(parents=True, exist_ok=True)
    params = "lang=en&quality=lite" if touch else "lang=zh&quality=high"
    url = options.url.rstrip("/") + "/?perf&" + params
    size = {"width": 390, "height": 844} if touch else {"width": 1440, "height": 900}
    video = {"record_video_dir": out, "record_video_size": size} if options.video else {}
    context = browser.new_context(
        viewport=size, has_touch=touch, is_mobile=touch, device_scale_factor=1.5 if touch else 1,
        reduced_motion="reduce" if touch else "no-preference", **video
    )
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(20000)
    try:
        page.goto(url, wait_until="domcontentloaded")
        start(page)
        assert page.evaluate("__folio.store.persistent")
        print(label, "previewing the three short stories", flush=True)
        preview(page, out, touch)
        print(label, "making a volume", flush=True)
        make_book(page, out, touch)
        print(label, "reading and exporting", flush=True)
        position = collect(page, out)
        print(label, "testing rollback and restore", flush=True)
        restore(page, out, position)
        print(label, "testing recovery", flush=True)
        if touch:
            page.add_init_script("""const orig = HTMLCanvasElement.prototype.getContext;
              HTMLCanvasElement.prototype.getContext = function (type, opts) {
                return type.startsWith('webgl') ? null : orig.call(this, type, opts);
              };""")
            page.reload(wait_until="domcontentloaded")
            page.click("#recovery-catalog")
            assert page.locator("#browse-editions").is_hidden()
            page.fill("#finder-input", PASSAGE)
            page.wait_for_selector("#finder-results mark")
            page.locator(".catalog-read").first.tap()
            page.wait_for_selector("#leaf-reader[open] mark")
            shot(page, out / "text-only.png")
        else:
            lose_context(page, out)
            handoff(page, url, errors)
        assert not errors, errors
        print(label, "PASS", flush=True)
    except Exception:
        if not page.is_closed():
            page.screenshot(path=out / "failure.png")
        print("Page errors:", errors)
        raise
    finally:
        context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="Site root without query parameters")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--video", action="store_true")
    parser.add_argument("--channel", default="chrome", choices=["chrome", "msedge", "chromium"])
    parser.add_argument("--only", choices=["desktop", "mobile"])
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=args.channel, headless=True)
        try:
            if args.only != "mobile":
                proof(browser, args, False)
            if args.only != "desktop":
                proof(browser, args, True)
        finally:
            browser.close()
