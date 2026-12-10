// Round 03 recordings: frame-stepped like record-book.cjs (every page clock on a virtual clock that advances 1/30 s per
// captured frame; mouse, keyboard and IME input are real input sent between frames). Plays back at true speed.
// It shows what the code does in Chromium 158 with software rendering, NOT real-GPU smoothness.
//   node teach/tools/record-r3.cjs [scene…]   scenes: lab write write-print terrain cell flat phone   (default: all)
// Output: teach/docs/round3/recordings/r3-<scene>.mp4 (needs ffmpeg)
const { chromium } = require('playwright'); const { serve } = require('./serve.cjs');
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const FPS = 30, DT = 1000 / FPS;
let OUT, ROOT;

const VCLOCK = `(() => {
  let now = performance.now(); const q = [];
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.cancelAnimationFrame = () => {};
  window.__vc = { step(dt) {
    now += dt;
    for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = (a.currentTime || 0) + dt; } catch (e) {} }
    const run = q.splice(0); run.forEach((cb) => { try { cb(now); } catch (e) { console.error(e); } });
  } };
})();`;

async function setup(b, scene, vw, vh, url, { mobile = false, ready = 'body.ready' } = {}) {
  const ctx = await b.newContext(mobile ? { viewport: { width: vw, height: vh }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
  await ctx.addInitScript({ content: 'try { localStorage.clear(); localStorage.setItem("haiz-book-hint","1") } catch (e) {}' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url);
  await p.waitForSelector(ready, { timeout: 180000 });
  await p.waitForTimeout(2500);
  await p.addScriptTag({ content: VCLOCK });
  const dir = `/tmp/rec3-${scene}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  const frames = async (k) => { for (let i = 0; i < k; i++) { await p.evaluate((dt) => window.__vc.step(dt), DT); await p.screenshot({ path: `${dir}/f${String(n++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 86 }); } };
  const finish = async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const out = path.join(OUT, `r3-${scene}.mp4`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${dir}/f%05d.jpg`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '27', '-movflags', '+faststart', out]);
    console.log(scene, n, 'frames →', path.relative(ROOT, out), errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'no page errors');
    await ctx.close();
    return { scene, frames: n, errors: errs.slice(0, 5) };
  };
  return { p, ctx, frames, finish };
}
async function drag(p, frames, from, to, k) {
  await p.mouse.move(from.x, from.y); await p.mouse.down(); await frames(2);
  for (let i = 1; i <= k; i++) { const e = i / k, s = e * e * (3 - 2 * e); await p.mouse.move(from.x + (to.x - from.x) * s, from.y + (to.y - from.y) * s); await frames(1); }
  await p.mouse.up();
}
const leafAt = (p, sel, side) => p.evaluate(([sel, side]) => { const L = side < 0 ? __book.cur.leafL : __book.cur.leafR; const n = L.querySelector(sel); return n ? __book.elemToScreen(n) : null; }, [sel, side]);
async function typeSlow(p, frames, text) { for (const ch of text) { await p.keyboard.type(ch); await frames(3); } }
async function ime(p, ctx, frames, steps, commit) {
  const cdp = await ctx.newCDPSession(p);
  for (const s of steps) { await cdp.send('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length }); await frames(4); }
  await cdp.send('Input.insertText', { text: commit }); await frames(6);
}
// a point in Surface Lab page px for an element (layout offsets inside #page)
const labAt = (p, sel, fx = 0.5, fy = 0.5) => p.evaluate(([sel, fx, fy]) => {
  const page = document.getElementById('page'), el = document.querySelector(sel); let x = el.offsetWidth * fx, y = el.offsetHeight * fy, n = el;
  while (n && n !== page) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
  return __lab.toScreen(x, y);
}, [sel, fx, fy]);

const SCENES = {
  // Surface Lab: type into the flat page, curl it, type Chinese on the curl, drag the slider on the curl, drop the ball, raise the map
  async lab(b, base) {
    const { p, ctx, frames, finish } = await setup(b, 'lab', 1280, 760, `${base}/teach/surface-lab.html`, { ready: '#stats dt' });
    await frames(15);
    let q = await labAt(p, '#pred'); await p.mouse.click(q.x, q.y); await frames(4); await typeSlow(p, frames, '0.6');
    await p.evaluate(() => __lab.setCurl(0.3)); await frames(20);
    q = await labAt(p, '#obs', 0.3); await p.mouse.click(q.x, q.y); await frames(4);
    await ime(p, ctx, frames, ['qiu', '球', '球落'], '球落得越来越快。');
    const h0 = await labAt(p, '#h', 0.1), h1 = await labAt(p, '#h', 0.45);
    await drag(p, frames, h0, h1, 20); await frames(8);
    q = await labAt(p, '#drop'); await p.mouse.click(q.x, q.y); await frames(50);
    for (let i = 0; i <= 30; i++) { await p.evaluate((r) => __lab.setRise(r), i / 30 * 1.6); await frames(1); }
    await frames(30);
    for (let i = 30; i >= 0; i--) { await p.evaluate((c) => __lab.setCurl(c), 0.3 * i / 30); await frames(1); }
    await frames(20);
    return finish();
  },
  // the native book: write a number on the page, pick an answer, turn the page with it and come back
  async write(b, base, q = '', name = 'write') {
    const { p, frames, finish } = await setup(b, name, 1280, 760, `${base}/teach/book.html?fixed=1${q}#p10`);
    await frames(15);
    const inp = await leafAt(p, 'input.blank', -1); await p.mouse.click(inp.x, inp.y); await frames(4); await typeSlow(p, frames, '0.81');
    await frames(15);
    const opt = await leafAt(p, '.blk.check [data-pick="1"]', -1); if (opt) { await p.mouse.click(opt.x, opt.y); await frames(20); }
    await p.keyboard.press('Escape'); await p.evaluate(() => document.activeElement?.blur());
    await p.keyboard.press('ArrowRight'); await frames(60);
    await p.keyboard.press('ArrowLeft'); await frames(70);
    return finish();
  },
  async 'write-print'(b, base) { return SCENES.write(b, base, '&surface=print', 'write-print'); },
  // contours: the map rises into slices and becomes ground; then a section is drawn and its end dragged on the plate
  async terrain(b, base) {
    const { p, frames, finish } = await setup(b, 'terrain', 1280, 760, `${base}/teach/book.html?fixed=1#p14`);
    await frames(15);
    await p.evaluate(() => __book.chapter.ctx.inst.play()); await frames(150);
    await p.evaluate(() => __book.chapter.ctx.applyView('section')); await frames(60);
    await p.evaluate(() => __book.setLift(false)); await frames(60);
    const h = await p.evaluate(() => __book.chapter.ctx.inst.handle('A'));
    const g = await p.evaluate(([x, y]) => __book.plateToScreen(x, y), h);
    await drag(p, frames, g, { x: g.x + 60, y: g.y + 18 }, 30); await frames(40);
    return finish();
  },
  // organelles: tap the nucleus, then follow a secretory protein
  async cell(b, base) {
    const { p, frames, finish } = await setup(b, 'cell', 1280, 760, `${base}/teach/book.html?fixed=1#p21`);
    await frames(15);
    await p.evaluate(() => __book.setLift(false)); await frames(40);
    const nuc = await p.evaluate(() => { const c = __book.chapter.ctx.inst.canvas; return __book.plateToScreen(c.clientWidth * 0.5 - 0.15 * c.clientWidth * 0.33, c.clientHeight * 0.45); });
    await p.mouse.click(nuc.x, nuc.y); await frames(40);
    await p.evaluate(() => __book.chapter.ctx.applyView('solid')); await frames(50);
    await p.evaluate(() => __book.chapter.ctx.applyView('path')); await frames(20);
    await p.evaluate(() => __book.chapter.ctx.inst.play && __book.chapter.ctx.inst.play()); await frames(180);
    return finish();
  },
  // flat reading: no 3D, the same pages and the same state
  async flat(b, base) {
    const { p, frames, finish } = await setup(b, 'flat', 1280, 760, `${base}/teach/book.html?surface=flat#p10`);
    await frames(10);
    const inp = await p.$('#flow input.blank'); await inp.scrollIntoViewIfNeeded(); await frames(5); await inp.click(); await typeSlow(p, frames, '0.8');
    for (let i = 0; i < 20; i++) { await p.mouse.wheel(0, 40); await frames(1); }
    await frames(20);
    return finish();
  },
  async phone(b, base) {
    const { p, frames, finish } = await setup(b, 'phone', 390, 844, `${base}/teach/book.html?fixed=1#p10`, { mobile: true });
    await frames(15);
    const inp = await p.$('#flow input.blank'); await inp.scrollIntoViewIfNeeded(); await frames(8); await inp.tap(); await frames(3); await typeSlow(p, frames, '0.81');
    const o = await p.$('#flow .blk.check [data-pick="1"]'); await o.scrollIntoViewIfNeeded(); await frames(8); await o.tap(); await frames(30);
    return finish();
  },
};

(async () => {
  const srv = await serve(); ROOT = srv.ROOT; OUT = path.join(ROOT, 'teach/docs/round3/recordings');
  const b = await chromium.launch();
  const want = process.argv.slice(2); const list = want.length ? want : Object.keys(SCENES);
  const log = [];
  for (const s of list) { try { log.push(await SCENES[s](b, srv.base)); } catch (e) { console.error(s, 'failed:', e.message); log.push({ scene: s, failed: e.message }); } }
  fs.writeFileSync(path.join(ROOT, 'teach/docs/round3/data/recordings.json'), JSON.stringify({ when: new Date().toISOString(), browser: b.version(), log }, null, 2));
  await b.close(); srv.close();
})();
