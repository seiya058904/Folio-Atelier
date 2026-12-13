<!-- project:start -->
# Folio Atelier

A personal 3D bookmaking studio. Choose a cloth, press a title in foil, set the pages inside, then open the book and turn them — in English or Simplified Chinese.

**[Open the studio](https://seiya058904.github.io/Folio-Atelier/)** · [Source](https://github.com/seiya058904/Folio-Atelier)
<!-- project:end -->

<p align="center">
  <a href="https://seiya058904.github.io/Folio-Atelier/">
    <img src="docs/readme-cover.svg" width="100%" alt="Folio Atelier — illustrated oxblood leather and antique-gold cover banner for the 3D bookmaking studio" />
  </a>
</p>

<p align="center">
  <a href="https://seiya058904.github.io/Folio-Atelier/">
    <img src="docs/studio.png" width="100%" alt="Folio Atelier — a leather-bound book in the 3D studio with the design panel open" />
  </a>
</p>

<div align="center">

<h2>📖 Make a Book That Is Entirely Yours</h2>

<p><strong>Start from an empty shelf. Bind it. Letter it. Fill it. Open it.</strong></p>

<p>A real-time 3D studio where every book is a hardcover with curved page-turn physics,<br>
foil that catches the light, and typeset pages inside, kept on your own shelf in your browser.</p>

<p>
  <a href="https://seiya058904.github.io/Folio-Atelier/"><strong>▶ Enter the Studio</strong></a>
  &nbsp;·&nbsp;
  <a href="#the-binding">🧵 Binding</a>
  &nbsp;·&nbsp;
  <a href="#the-cover">🏷️ Cover</a>
  &nbsp;·&nbsp;
  <a href="#the-inside">📄 Inside</a>
  &nbsp;·&nbsp;
  <a href="#how-it-is-made">🛠️ How It Is Made</a>
</p>

<p><sub>3D HARDCOVERS &nbsp;·&nbsp; FOIL &amp; PATTERNS &nbsp;·&nbsp; REAL TYPESETTING &nbsp;·&nbsp; ENGLISH / SIMPLIFIED CHINESE &nbsp;·&nbsp; NO BUILD STEP</sub></p>

</div>

---

> **No account. No server. No install.**
>
> Folio Atelier is a single static page. Books save automatically to your browser; export one book or the whole library as a `.folio` file to back it up or carry it elsewhere.

## 🪑 From an Empty Shelf

The first visit shows an empty walnut shelf and one invitation: create your first book. Type a title to preview it on twenty-six starting bindings. You can edit every binding and keep your words and pages when you switch.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/binding-picker.png" alt="The Begin a book dialog with binding previews" />
    </td>
    <td width="50%" valign="top">
      <img src="docs/shelf.png" alt="Two finished books standing on the walnut shelf" />
    </td>
  </tr>
  <tr>
    <td valign="top"><sub><strong>Begin a book</strong> — title, author, and a binding to start from.</sub></td>
    <td valign="top"><sub><strong>Your shelf</strong> — orbit, duplicate, export, or open a volume.</sub></td>
  </tr>
</table>

<a id="the-binding"></a>
## 🧵 The Binding

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🧶 Eighteen Covering Materials</h3>
      <p><sub>BOOKCLOTH · BUCKRAM · LINEN · SILK · LEATHER · SUEDE · VELLUM · PAPER · VELVET · CANVAS · DENIM · CORK · SNAKESKIN · WOOD VENEER · ACRYLIC · WASHI · LACQUER · TWEED</sub></p>
      <p>Full, quarter or half binding in two colours, each with its own grain and sheen. An <strong>Age</strong> control rubs the corners and fore-edge, fades the colour in the sun and wears the foil thin.</p>
    </td>
    <td width="50%" valign="top">
      <h3>✨ Nineteen Foils, Pressed in Relief</h3>
      <p><sub>ANTIQUE GOLD · SILVER · COPPER · HOLOGRAPHIC · PEARL …</sub></p>
      <p>Adjustable metal, polish and iridescence, and a polished, matte or brushed leaf. A <strong>second foil</strong> colour lets you stamp any element in another leaf — a silver title inside a gold frame. Foil and blind stamps are <strong>debossed or embossed</strong> to the depth you choose: a height map lights them as real impressions as you orbit the book.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🔶 Twenty-Five Cover Patterns</h3>
      <p><sub>STRIPES · HARLEQUIN · WAVE SCALES · LINKED CIRCLES · FRET · CLOUDS · MARBLING · PASTE PAPER · CONTOUR MAP …</sub></p>
      <p>Stamped in foil, printed, or pressed blind, and optionally carried across the spine.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🔩 Finishing Details</h3>
      <p><sub>EDGES · CORNERS · STITCHING · RIBBONS · HEADBANDS</sub></p>
      <p>Gilt, gauffered, stained, sprinkled, ombré, marbled or paste-patterned page edges; metal corner pieces; stab stitching in four or six holes; a pasted spine label; patterned endpapers, among them combed paste paper and a contour map; one or two ribbons; seven paper stocks.</p>
    </td>
  </tr>
</table>

<a id="the-cover"></a>
## 🏷️ The Cover, Spine and Back

In **Soundings**, a single engraving runs from the back board across the spine to the front. Under **Design → Pattern**, adjust **Swell** and **Tidal drift** to position the ridges beneath the copper sun. Choose **Tidal engraving** for the endpapers under **Details** to carry the waves inside. The waves and **Afterglow** ornament are original drawings generated in code.

In **Ginkgo**, the branch runs off the lower board and the title reads down the open space. Under **Cover → Ornament**, rotate the branch and change **Engraved highlights** to print the fruit in the same finish or stamp it in either foil. Try **Falling leaves** on the endpapers and **Pair long columns** on a vertical title. Long inscriptions can split into two columns, read from right to left.

**Herbarium** pairs a dark printed moth with bronze wing markings. **Oxblood** sets a gold stag under a copper star. All three [original two-block drawings](src/textures/engravings.js) work on either board. The earlier moth and archway remain available.

Twelve cover layouts, seventeen border styles — among them hand-tooled fillets, a leaf roll and corner fleurons — and forty-four ornaments. Lay a contrasting piece of leather on the board (an **onlay**, standing proud) or set it flush (an **inlay**). Bring your own artwork as a full cover or an inset plate, zoomed and framed as you like, printed as a photograph, a **duotone**, a **halftone** dot screen or an **engraving**, and press a **wax seal** with a letter on the board. Add lettering lines with typeface, size, weight, tracking, position, direction and finish. Twenty-one typefaces are included, five of them Chinese. The spine and back are composed with the same tools, including tooled compartments between raised bands.

## 📐 The Structure

Four trim sizes — pocket, crown octavo, standard and large — and a thickness control for the text block; the boards keep their thickness whatever the size. Square or **rounded corners**. Add an **elastic closure band** or a **metal clasp** (brass, silver or blackened iron), which are undone as the book opens, a **pen loop** stitched to the back board, a paper **pocket** inside the front board, and a **slipcase** with a printed label that the book slides out of on its way to the studio.

<a id="the-inside"></a>
## 📄 The Inside

<table>
  <tr>
    <td width="58%" valign="top">
      <img src="docs/reading.png" alt="An open book showing a chapter opening with a drop cap" />
    </td>
    <td width="42%" valign="top">
      <h3>Write it, and it is typeset</h3>
      <p>Fourteen page templates: half-title, title page, dedication, epigraph, contents, part title, chapter opener, body text, verse, pull quote, plate, colophon, blank, and notebook pages — lined, dot grid or squared, as many as you like.</p>
      <p>Long text flows onto as many pages as it needs. The contents page builds itself, and <code>***</code> on its own line sets a section break.</p>
      <p><strong>Import a manuscript</strong> from a <code>.txt</code> or <code>.md</code> file: headings become parts and chapters (<code>#</code> / <code>##</code>, or lines such as “Chapter 3” or “第三章”), and the rest flows in as text.</p>
      <p>Choose leading, chapter-opening style, page-number position and ink colour. Latin and CJK text are both set properly.</p>
    </td>
  </tr>
</table>

## 🤲 Handle the Book

| Action | How |
| --- | --- |
| **Browse the shelf** | Scroll, or drag the shelf (swipe on a phone): it carries on with your hand and settles on a book |
| **Find a book** | **Find**, or press `/` or Ctrl/⌘ K: title, author or words inside; the shelf glides to each result |
| **Orbit and zoom** | Drag and scroll (or touch gestures) |
| **Open or close the cover** | Click the book, or **Open book** / **Close book** |
| **Turn pages** | Drag a page (its corner lifts as you near the edge), or use the arrows |
| **Read** | **Read** under the book: the panel steps aside and the spread fills the screen; tap either side, swipe or use the arrow keys; Esc to leave |
| **Jump the camera** | Front, spine, back, or the edges |
| **Undo / redo** | The arrows at the top of the studio panel |
| **Switch language** | **EN / 中** at the top of the page |

Each book also chooses the language of its own printed labels, so a book can say “Chapter I” or “第一章” whatever the interface language is.

<table>
  <tr>
    <td width="68%" valign="top">
      <img src="docs/studio-zh.png" alt="The studio with the full Simplified Chinese interface" />
    </td>
    <td width="32%" valign="top">
      <img src="docs/mobile.png" alt="The shelf on a phone-sized screen" />
    </td>
  </tr>
  <tr>
    <td valign="top"><sub>Complete Simplified Chinese interface.</sub></td>
    <td valign="top"><sub>Phone layout.</sub></td>
  </tr>
</table>

## 📚 Keep a Library

Books save automatically in your browser (IndexedDB). Duplicate or delete a volume, **export** it — or **export all** the books, their pictures and the room in one `.folio` file — and **import** it on another device or browser. Nothing is uploaded anywhere. The shelf reminds you, quietly, when a week of work has gone by without a backup; if the browser refuses to keep anything (some private modes), it says so plainly. One tab edits the library at a time, so two tabs never save over each other.

The **Room** panel on the shelf sets the scene for the whole library: a walnut, oak, painted, black-steel or floating-ledge shelf, in studio, morning, golden-hour or night light (with a desk lamp, and a darker interface). The room keeps its colours whichever book you look at, unless you ask it to **follow the book**. **Drag a book** along the shelf (on a touch screen, hold it first), or press Alt and an arrow key, to put your library in order; the order is kept.

## 📤 Share a Book

From the Design tab: save a **picture** of the view (PNG), a **turntable** of the book turning once round (an animated GIF), or **every printed page as a PDF** ready to print. All three are made in the browser.

> [!NOTE]
> **Books live only in the browser that made them.** Clearing site data removes them. Export a `.folio` file to keep a copy.

<a id="how-it-is-made"></a>
## 🛠️ How It Is Made

No framework, bundler or backend: native ES modules, [Three.js](https://threejs.org/) 0.165 from a CDN, and IndexedDB for storage.

Each book is one serialisable `BookSpec`. The rig paints every surface from that spec onto canvases — a base layer for dyed material and print, a mask that the metallic foil material uses (white for the main foil, magenta for the second), and a height map for stamping depth — so any edit repaints only the surfaces it touches while the model stays on screen. Edits are merged and painted once per frame (at draft size while dragging), and the render loop sleeps when nothing moves: an idle studio draws no frames. A worker paints a material's grain ahead of need (the book being opened, the binding under the pointer), and a board repainted with something new cross-fades from its previous picture on the GPU instead of popping. The controls are the atelier's own — colour picker, sliders with fine adjustment, switches, lists — moving on sampled springs. Add `?perf` to see frame times and what each repaint costs. Only four leaves carry printed pages; as you read through a longer book, the leaf at the bottom of one pile is moved under the other and printed with the pages about to come into view.

<details>
<summary><strong>⚙️ Expand run-locally, module map &amp; rendering tiers</strong></summary>

### Run locally

The page uses JavaScript modules, so serve it over HTTP. There is nothing to install or build:

```bash
python -m http.server 4173
```

Then open <http://localhost:4173>. An internet connection is needed for the pinned Three.js modules and the web fonts. Force the language with `?lang=en` or `?lang=zh`.

For a browser check with Python Playwright and Chrome installed, run `python tools/binding-proof.py http://localhost:4173/ --out ../folio-proofs`. It writes English and Chinese contact sheets, compares partial and full repaints, and checks editing, open-book framing and idle rendering after a quick return to the shelf.

For repeatable library measurements, run `python tools/shelf-stress.py trial1 http://localhost:4173/ --out ../folio-proofs --fixture ../folio-proofs/shelf.json --verify`. Reuse the fixture with a new tag to test the same 96 bindings and manuscript. The first run creates the fixture.

### Module map

| Path | Responsibility |
| --- | --- |
| [`index.html`](index.html) | Page shell and the Three.js import map |
| [`styles/app.css`](styles/app.css) | Interface styling |
| [`src/main.js`](src/main.js) | Start-up; connects store, engine and interface |
| [`src/engine.js`](src/engine.js) | Room, shelf, cameras, shelf ⇄ studio state machine, page interaction |
| [`src/book/rig.js`](src/book/rig.js) | The hardcover: boards, rounded spine, hinges, leaves, edges, foil layers |
| [`src/scene/quality.js`](src/scene/quality.js) | Rendering tiers |
| [`src/textures/`](src/textures/) | Procedural painters: materials, covers, patterns, ornaments, typesetting, pages; `grain-worker.js` paints material grain off the main thread |
| [`src/state/`](src/state/) | `BookSpec` schema, store with undo, IndexedDB, images, manuscript import |
| [`src/data/`](src/data/) | Starting bindings and typefaces |
| [`src/ui/`](src/ui/) | Shelf interface, studio workbench, controls |
| [`src/i18n.js`](src/i18n.js) | English / Simplified Chinese interface strings |
| [`src/motion.js`](src/motion.js) | Shared easing curves, springs and idle scheduling |
| [`src/share.js`](src/share.js) | GIF encoder and PDF writer for sharing (no dependencies) |
| [`src/perf.js`](src/perf.js), [`src/dev/bench.js`](src/dev/bench.js) | `?perf` overlay and the `?bench` benchmark |
| [`src/audio.js`](src/audio.js) | Music and interaction sounds |

### Rendering quality

Three tiers, chosen from the device and stepped down automatically if the first seconds run below about 30 fps. Force one with `?quality=high`, `?quality=balanced` or `?quality=lite`.

| Tier | Textures | Shadows | Extras |
| --- | --- | --- | --- |
| `high` | 2× covers and pages | 4096 | Ambient occlusion, 4× MSAA, page-turn shadows |
| `balanced` | 1.5× | 2048 | Page-turn shadows |
| `lite` | 1× | 1024 | — |

Bloom and depth of field were tried and removed: both softened printed text.

### Deployment

The [Pages workflow](.github/workflows/pages.yml) syntax-checks every module, assembles `index.html`, `src/`, `styles/` and `assets/` into a static site, and deploys it from `main`.

</details>

## 📜 Origin & Credits

Folio Atelier is a remix of **[The Complete Shelf](https://github.com/mengto/complete-shelf) by Meng To**. The hardcover construction, page-turn physics, shelf-to-detail transitions, room and lighting, walnut texture, soundtrack and Foley come from that project. Its seven bindings live on here as de-branded colour, foil and ornament presets; the original cover artwork and product names are not included.

New in this remix: the bookmaking studio and `BookSpec` model, materials, foils, stamping relief, onlays, patterns, ornaments and tooling, trim sizes and closures, typesetting for Latin and CJK text, the page-template system, the `.folio` library, the room panel, PNG / GIF / PDF sharing, undo/redo, the Simplified Chinese interface, on-demand rendering and rendering tiers.

> [!NOTE]
> The original repository carries no licence file, but its README openly invites readers to **build or remix it** with a coding agent, and this project follows that invitation. Folio Atelier keeps full credit to the original, leaves out its brand-themed cover artwork and product names, and does not claim the original's work as its own. If the original author ever asks for a change, it will be made.

---

<p align="center">
  <sub>CHOOSE A CLOTH. PRESS A TITLE. TURN THE PAGE.</sub><br>
  <sub>Folio Atelier · A small studio for one-of-a-kind books.</sub>
</p>
