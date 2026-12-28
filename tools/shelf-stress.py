"""Run the large-shelf and pagination benchmark in an isolated Chrome context."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("tag")
parser.add_argument("url", help="Site base URL, without a query string")
parser.add_argument("--out", type=Path, required=True)
parser.add_argument("--fixture", type=Path, help="Reuse the same 96 book records across revisions, creating the file on first use")
parser.add_argument("--ignore-certificate-errors", action="store_true")
parser.add_argument("--series", action="store_true", help="Add a warmed sweep and three 150-frame camera samples")
parser.add_argument("--verify", action="store_true", help="Assert optimized shelf, contents and mobile behavior")
args = parser.parse_args()
out = args.out
out.mkdir(parents=True, exist_ok=True)
tag, base = args.tag, args.url.rstrip("/") + "/"
chrome_args = ["--enable-precise-memory-info"]
if args.ignore_certificate_errors:
    chrome_args.append("--ignore-certificate-errors")

with sync_playwright() as p:
    browser=p.chromium.launch(channel='chrome',headless=True,args=chrome_args)
    c=browser.new_context(viewport={'width':1440,'height':900},device_scale_factor=1)
    page=c.new_page()
    page.route("**/*", lambda route: route.continue_())
    errors=[]
    page.on('pageerror',lambda err: errors.append(str(err)))
    page.goto(base+'?perf&quality=high&lang=en',wait_until='domcontentloaded',timeout=90000)
    page.bring_to_front()
    page.wait_for_function('window.__folio && document.querySelector("#loading").hidden',timeout=90000)
    fixture = args.fixture
    saved = json.loads(fixture.read_text(encoding="utf8")) if fixture and fixture.exists() else None
    if saved is not None and (not isinstance(saved, list) or len(saved) != 96):
        parser.error("Expected a fixture with 96 books")
    records=page.evaluate('''async saved => {
      const {createBook}=await import('./src/state/schema.js');
      const {saveBook}=await import('./src/state/storage.js');
      const {PRESETS}=await import('./src/data/presets.js');
      const records=saved ?? Array.from({length:96},(_,i)=>{
        const book=createBook({title:'Archive volume '+String(i+1).padStart(3,'0'),author:'Folio Archive',presetId:PRESETS[i%PRESETS.length].id});
        book.createdAt=i+1;
        if(i===95) book.pages=[{id:'toc',type:'contents'},...Array.from({length:32},(_,n)=>({
          id:'chapter-'+n,type:'chapter',title:'Letter '+(n+1),
          text: n===0 ? ('In the atelier the press leaves a deep impression upon the cloth. 纸张承载文字与记忆。\\n\\n').repeat(1300) : 'Bookbinding notes and details.'
        }))];
        book.id='vol-'+i;
        book.seed=701+i;
        return book;
      });
      await Promise.all(records.map(saveBook));
      return records;
    }''', saved)
    if fixture and saved is None:
        with fixture.open("x", encoding="utf8") as stream:
            json.dump(records, stream, ensure_ascii=False)
    page.add_init_script('''window.tasks=[];
      new PerformanceObserver(list => tasks.push(...list.getEntries().map(({startTime, duration}) =>
        ({startTime, duration})))).observe({type:'longtask',buffered:true})''')
    page.reload(wait_until='domcontentloaded',timeout=90000)
    page.bring_to_front()
    page.wait_for_function('window.__folio && document.querySelector("#loading").hidden',timeout=90000)
    ready = round(page.evaluate('performance.now()'))
    page.wait_for_timeout(2000)
    page.evaluate('document.querySelector("#perf-overlay").hidden=true')
    page.screenshot(path=str(out/(tag+'-shelf.png')),animations='disabled')
    result=page.evaluate('''() => {
      const e=__folio.engine; const r=e.debug.rigs;
      return {bookCount:__folio.store.books.length,resident:r.filter(Boolean).length,scene:e.debug.scene.getObjectByName('continuous-shelf-stage').children.length,longTasks:tasks.map(t=>Math.round(t.duration))}
    }''')
    result['bootReady'] = ready
    result['gpu']=page.evaluate('''() => {
      const gl=__folio.engine.debug.renderer.getContext();
      const info=gl.getExtension('WEBGL_debug_renderer_info');
      return [navigator.userAgent,info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL),__folio.engine.quality];
    }''')
    def sample(camera=False):
        page.evaluate('''() => {
          __folioPerf.reset();
          // The sample includes a 1.7 s pause. With enough idle time the
          // selected book can legitimately prepare its back before pickup.
          window.backPaints = [];
          window.originalPaint = __folioPerf.paint;
          __folioPerf.paint = function (name, run) {
            if (name === "back") {
              const {selectedIndex, shelfMoving} = __folio.engine;
              backPaints.push({selectedIndex, shelfMoving});
            }
            return originalPaint.call(this, name, run);
          };
          window.sweepTimes = [];
          window.jumps = [];
          window.peakJSHeapBytes = 0;
          window.minimumScale = 1;
          window.sweeping = true;
          function sample(now) {
            if (!window.sweeping) return;
            sweepTimes.push(now);
            peakJSHeapBytes = Math.max(peakJSHeapBytes, performance.memory?.usedJSHeapSize || 0);
            minimumScale = Math.min(minimumScale, __folio.engine.debug.renderScale);
            const current = jumps.at(-1);
            if (current && current.readyMs === null) {
              const rig = __folio.engine.debug.rigs[current.index];
              if (rig?.painted && rig.root.visible) current.readyMs = performance.now() - current.start;
            }
            requestAnimationFrame(sample);
          }
          requestAnimationFrame(sample);
          return new Promise(requestAnimationFrame);
        }''')
        if camera:
            page.evaluate('''async () => {
              const views = ["back", "details", "front", "spine"];
              for (let frame = 0; frame < 150; frame++) {
                await new Promise(requestAnimationFrame);
                if (frame % 38 === 0) __folio.engine.focusView(views[frame / 38]);
              }
            }''')
        else:
            for index in [12,24,36,48,60,72,84,95,0,95]:
                page.evaluate('''index => {
                  const start = performance.now();
                  __folio.engine.select(index);
                  jumps.push({index, start, syncMs: performance.now() - start, readyMs: null});
                }''', index)
                page.wait_for_timeout(370)
            page.wait_for_timeout(1700)
        return page.evaluate('''async () => {
          window.sweeping = false;
          __folioPerf.paint = originalPaint;
          const gaps = sweepTimes.slice(1).map((time, index) => time - sweepTimes[index]).sort((a, b) => a - b);
          const perf = __folioPerf.snapshot();
          const end = performance.now();
          // Let the observer deliver the final task. Exclude boot and teardown.
          await new Promise(resolve => setTimeout(resolve, 100));
          const long = tasks.filter(t => t.startTime >= sweepTimes[0] && t.startTime < end).map(t => t.duration);
          return {
            perf, backPaints, jumps, minimumScale, peakJSHeapBytes: peakJSHeapBytes || null,
            raf: {count: gaps.length, p50: gaps[Math.floor(gaps.length * .5)], p95: gaps[Math.floor(gaps.length * .95)],
              p99: gaps[Math.floor(gaps.length * .99)], max: gaps.at(-1), over50: gaps.filter(ms => ms > 50).length},
            long, longestTask: Math.max(0, ...long),
            resident: __folio.engine.debug.rigs.filter(Boolean).length,
            title: document.querySelector('#selection-title').textContent
          };
        }''')

    result['sweep'] = sample()
    if args.series:
        page.evaluate('__folio.engine.select(0)')
        page.wait_for_timeout(2000)
        result['warm'] = sample()
        page.evaluate('__folio.engine.select(0)')
        page.wait_for_timeout(2000)
        page.locator('#inspect').click()
        page.wait_for_function('__folio.engine.mode==="detail"')
        page.wait_for_timeout(1800)
        page.mouse.move(2, 2)
        result['camera'] = []
        for _ in range(3):
            result['camera'].append(sample(camera=True))
            page.wait_for_timeout(1050)
        page.locator('#close-detail').click()
        page.wait_for_function('__folio.engine.mode==="hero"')
        page.evaluate('__folio.engine.select(95)')
        page.wait_for_timeout(2000)

    page.locator('#inspect').click()
    page.wait_for_function('__folio.engine.mode==="detail"')
    page.wait_for_timeout(1100)
    result['backReady']=page.evaluate('''() => {
      const rig = __folio.engine.debug.activeRig;
      return ["back-cover-art","back-foil-art"].every(name => {
        const mesh = rig.root.getObjectByName(name);
        return mesh.visible && mesh.material.map.version > 1;
      });
    }''')
    page.screenshot(path=str(out/(tag+'-studio.png')),animations='disabled')
    result['pages']=page.evaluate('''async()=>{
      const {paginate,forgetMeasurements}=await import('./src/textures/pages.js');
      const book=structuredClone(__folio.engine.debug.activeRig.data);
      forgetMeasurements();
      const now=performance.now();
      const flat=paginate(book);
      const cold=performance.now()-now;
      const warm=performance.now();paginate(book);
      const warmMs=performance.now()-warm;
      const samples=[];
      for(let i=0;i<8;i++){
        book.pages[1].text+=' revision '+i;
        const tick=performance.now();paginate(book);samples.push(performance.now()-tick);
      }
      const contents=flat.filter(x=>x.type==='contents');
      const rows=contents.flatMap(x=>x.chapters.slice(0,15));
      const incremental=JSON.stringify(paginate(book));
      forgetMeasurements();
      return {cold,warmMs,samples,count:flat.length,contents:contents.length,contentsRows:rows.length,
        linksAgree:rows.every(row=>flat[row.page-1]?.title===row.title),
        reflowMatchesCold:incremental===JSON.stringify(paginate(book))};
    }''')
    page.locator('#tab-pages').click()
    page.wait_for_timeout(800)
    if page.locator('#toggle-book').get_attribute('aria-pressed') != 'true':
        page.locator('#toggle-book').click()
    page.wait_for_timeout(900)
    for _ in range(6):
        if page.locator('#next-page').is_enabled():
            page.locator('#next-page').click()
        page.wait_for_timeout(45)
    page.wait_for_timeout(800)
    page.screenshot(path=str(out/(tag+'-spread.png')),animations='disabled')
    result['spread']=page.locator('#page-counter').inner_text()
    page.locator('#close-detail').click()
    page.wait_for_function('__folio.engine.mode==="hero"')
    result['afterClose']=page.evaluate('''()=>({textures:__folioPerf.snapshot().textures,active:!!__folio.engine.debug.activeRig,mode:__folio.engine.mode})''')
    c.close()
    mobile=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1.5,has_touch=True,is_mobile=True)
    m=mobile.new_page()
    m.on('pageerror',lambda err: errors.append(str(err)))
    m.goto(base+'?perf&quality=balanced&lang=zh',wait_until='domcontentloaded',timeout=90000)
    m.bring_to_front()
    m.wait_for_function('window.__folio && document.querySelector("#loading").hidden',timeout=90000)
    m.evaluate('document.querySelector("#perf-overlay").hidden=true')
    m.locator('#create-first').tap()
    m.locator('#new-book-name').fill('纸间手记 · Atelier')
    m.locator('#new-book-form button[type=submit]').tap()
    m.wait_for_function('__folio.engine.mode==="detail"',timeout=30000)
    m.wait_for_timeout(1500)
    m.screenshot(path=str(out/(tag+'-mobile.png')),animations='disabled')
    result['mobile']=m.evaluate('''()=>({language:document.documentElement.lang,body:document.documentElement.scrollWidth,window:innerWidth,tab:document.querySelector('#studio-tabs').getBoundingClientRect().toJSON(),sheet:document.querySelector('#studio').getBoundingClientRect().toJSON()})''')
    m.locator('#close-detail').tap()
    m.wait_for_function('__folio.engine.mode==="hero"')
    result['mobile']['importVisible'] = m.locator('#import-book').is_visible()
    result['errors']=errors
    (out/(tag+'-stress.json')).write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf-8')
    print(json.dumps({k:v for k,v in result.items() if k not in ('sweep','warm','camera','longTasks')},ensure_ascii=True),flush=True)
    if args.verify:
        assert not errors, errors
        assert result['bookCount'] == 96 and result['resident'] <= 9
        assert result['sweep']['resident'] <= 16 and result['sweep']['title'] == "Archive volume 096"
        assert result['sweep']['jumps'][-1]['readyMs'] is not None
        if args.series:
            assert result['warm']['jumps'][-1]['readyMs'] is not None
            assert all(entry['raf']['count'] >= 149 for entry in result['camera'])
        backs = result['sweep']['backPaints']
        assert len(backs) == result['sweep']['perf']['paints'].get('back', {}).get('count', 0)
        assert backs in ([], [{'selectedIndex': 95, 'shelfMoving': False}]), backs
        assert result['backReady']
        assert result['pages']['contentsRows'] == 32 and result['pages']['linksAgree']
        assert result['pages']['reflowMatchesCold']
        # Changing the counter's typography must not affect the test. Six
        # turns should show a specific spread, with the real total.
        assert result['spread'].casefold() == f"pages 12–13 of {result['pages']['count']}"
        assert not result['afterClose']['active']
        assert result['mobile']['body'] == result['mobile']['window'] and result['mobile']['importVisible']
