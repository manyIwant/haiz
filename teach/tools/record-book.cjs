// Frame-stepped recordings of The Living Book (teach/book.html).
// Software rendering in a container draws one frame in ~0.3–1 s, so a real-time video would be a slideshow.
// Instead every clock the page uses (requestAnimationFrame, performance.now, Web Animations) is put on a
// virtual clock that advances exactly 1/30 s per captured frame; mouse and keyboard input is real input sent
// between frames. The result plays back at true speed. It shows what the code does, NOT real-GPU smoothness.
//   node teach/tools/record-book.cjs [scene…]   scenes: turn plate room student phone   (default: all)
// Output: teach/docs/recordings/book-<scene>.mp4 (needs ffmpeg)
const { chromium } = require('playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'teach/docs/recordings');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const FPS = 30, DT = 1000 / FPS;

const VCLOCK = `(() => {
  let now = performance.now(); const q = [];
  const realNow = performance.now.bind(performance);
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.cancelAnimationFrame = () => {};
  window.__vc = { step(dt) {
    now += dt;
    for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = (a.currentTime || 0) + dt; } catch (e) {} }
    const run = q.splice(0); run.forEach((cb) => { try { cb(now); } catch (e) { console.error(e); } });
  } };
})();`;

async function setup(b, scene, vw, vh, url) {
  const ctx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
  await ctx.addInitScript({ content: 'try { localStorage.clear(); localStorage.setItem("haiz-book-hint","") } catch (e) {}' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url);
  await p.waitForFunction(() => document.body.classList.contains('ready'), null, { timeout: 120000 });
  await p.waitForTimeout(2500);
  await p.addScriptTag({ content: VCLOCK });
  const dir = `/tmp/rec-${scene}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  const frames = async (k) => { for (let i = 0; i < k; i++) { await p.evaluate((dt) => window.__vc.step(dt), DT); await p.screenshot({ path: `${dir}/f${String(n++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 88 }); } };
  const finish = async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const out = path.join(OUT, `book-${scene}.mp4`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${dir}/f%05d.jpg`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '26', '-movflags', '+faststart', out]);
    console.log(scene, n, 'frames →', path.relative(ROOT, out), errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'no page errors');
    await ctx.close();
  };
  return { p, frames, finish };
}
const at = (p, x, y) => p.evaluate(([x, y]) => window.__book.plateToScreen(x, y), [x, y]);
async function drag(p, frames, from, to, k, release = true) {
  await p.mouse.move(from.x, from.y); await p.mouse.down(); await frames(2);
  for (let i = 1; i <= k; i++) { const e = i / k, s = e * e * (3 - 2 * e); await p.mouse.move(from.x + (to.x - from.x) * s, from.y + (to.y - from.y) * s); await frames(1); }
  if (release) await p.mouse.up();
}
const book = (p) => p.evaluate(() => { const s = window.__book.stage, v = (x, y, z) => { const q = s.cam.position.clone().set(x, y, z).project(s.cam), r = s.canvas.getBoundingClientRect(); return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height }; }; return { corner: v(9.6, s.book.hR, 6.0), spineish: v(-3.0, s.book.hR, 5.5), half: v(5.2, s.book.hR, 5.6) }; });

const SCENES = {
  // the paper: hover lift, a corner dragged and let go (springs back), dragged across the spine (turns), a key turn
  async turn(b, base) {
    const { p, frames, finish } = await setup(b, 'turn', 1280, 720, `${base}/teach/book.html?fixed=1#p2`);
    await frames(20);
    let B = await book(p);
    await p.mouse.move(B.corner.x - 40, B.corner.y - 30); await frames(6); await p.mouse.move(B.corner.x, B.corner.y); await frames(24);
    await drag(p, frames, B.corner, B.half, 18); await frames(36);
    B = await book(p);
    await drag(p, frames, B.corner, B.spineish, 26); await frames(60);
    await p.keyboard.press('ArrowRight'); await frames(75);
    await p.keyboard.press('ArrowLeft'); await frames(75);
    await finish();
  },
  // paper → standing plate → across the spine → back
  async plate(b, base) {
    const { p, frames, finish } = await setup(b, 'plate', 1280, 720, `${base}/teach/book.html?fixed=1#p4`);
    await frames(30);
    await p.keyboard.press('l'); await frames(40);
    await p.keyboard.press('l'); await frames(50);
    await p.keyboard.press('w'); await frames(60);
    await p.keyboard.press('w'); await frames(60);
    await finish();
  },
  // book → classroom (camera descends onto the plate) → a step → experiment → record → back to the page
  async room(b, base) {
    const { p, frames, finish } = await setup(b, 'room', 1280, 720, `${base}/teach/book.html?fixed=1#p2`);
    await frames(25);
    await p.click('[data-mode=teach]'); await frames(70);
    await p.keyboard.press('ArrowRight'); await frames(45);
    await p.click('[data-mode=explore]'); await frames(50);
    await p.evaluate(() => { const c = window.__book.chapter.ctx; c.store.set({ t: c.inst.landing(), ended: true }); });
    await frames(10); await p.click('[data-rec=add]'); await frames(25);
    await p.click('[data-b=back]'); await frames(90);
    await finish();
  },
  // a student who has never seen it: drags the ball on the plate, then the floor
  async student(b, base) {
    const { p, frames, finish } = await setup(b, 'student', 1280, 720, `${base}/teach/book.html?fixed=1#p2`);
    await frames(40); // the hint shows how it moves
    const ball = await at(p, 143, 52), mid = await at(p, 143, 300);
    await drag(p, frames, ball, mid, 30); await frames(30);
    const t1 = await p.evaluate(() => window.__book.chapter.ctx.store.get().t);
    await p.keyboard.press(' '); await frames(60);
    console.log('student: t after dragging the ball =', t1.toFixed(3), 's');
    await finish();
  },
  // the whole classroom lesson on a 1920×1080 projector: open the chapter, teach three steps, unfold the plate,
  // go to the experiment bench, change one variable, come back to the book
  async classroom(b, base) {
    const { p, frames, finish } = await setup(b, 'classroom', 1920, 1080, `${base}/teach/book.html?fixed=1#p20`);
    await frames(25);
    await p.keyboard.press('ArrowRight'); await frames(80);
    await p.keyboard.press('w'); await frames(50);
    await p.keyboard.press('w'); await frames(40);
    await p.click('[data-mode=teach]'); await frames(70);
    for (let i = 0; i < 3; i++) { await p.keyboard.press('ArrowRight'); await frames(45); }
    await p.click('[data-mode=explore]'); await frames(50);
    await p.evaluate(() => { const c = window.__book.chapter.ctx; c.store.set({ day: 172 }); });
    await frames(40);
    await p.click('[data-b=back]').catch(() => p.keyboard.press('1')); await frames(90);
    await finish();
  },
  async phone(b, base) {
    const { p, frames, finish } = await setup(b, 'phone', 390, 844, `${base}/teach/book.html?fixed=1#p2`);
    await frames(30);
    const r = await p.evaluate(() => { const c = document.getElementById('gl').getBoundingClientRect(); return { x: c.left + c.width * 0.85, y: c.top + c.height * 0.93, w: c.width }; });
    await drag(p, frames, r, { x: r.x - r.w * 0.7, y: r.y }, 16); await frames(70);
    await finish();
  },
};

(async () => {
  const srv = http.createServer((req, res) => {
    let u = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (u.endsWith('/')) u += 'index.html';
    fs.readFile(path.join(ROOT, u), (e, buf) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(u)] || 'application/octet-stream' }); res.end(buf); });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const b = await chromium.launch();
  const want = process.argv.slice(2); const list = want.length ? want : Object.keys(SCENES);
  for (const s of list) { try { await SCENES[s](b, base); } catch (e) { console.error(s, 'failed:', e.message); } }
  await b.close(); srv.close();
})();
