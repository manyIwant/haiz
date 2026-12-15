// Review capture: every course × mode × device, plus perf numbers. usage: node review.cjs [courseFilter]
// Requires Playwright with Chromium. Serves the repository through request interception (http://teach.local/...).
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = require('path').resolve(__dirname, '../..'), OUT = ROOT + '/teach/docs/shots';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const COURSES = (process.argv[2] || 'free-fall,monotonic,earth-motion,cell-membrane,early-china').split(',');
const DEV = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  classroom: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  mobile: { ...devices['iPhone 13'], deviceScaleFactor: 2 },
};
(async () => {
  const b = await chromium.launch();
  const perf = [];
  for (const c of COURSES) for (const [dname, dopt] of Object.entries(DEV)) {
    const ctx = await b.newContext(dopt);
    const p = await ctx.newPage();
    let bytes = 0; const files = new Set();
    await p.route('http://teach.local/**', (route) => {
      let u = new URL(route.request().url()).pathname; if (u.endsWith('/')) u += 'index.html';
      const f = path.join(ROOT, decodeURIComponent(u));
      if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: '' });
      const body = fs.readFileSync(f); if (!files.has(f)) { files.add(f); bytes += body.length; }
      route.fulfill({ status: 200, body, headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } });
    });
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    const t0 = Date.now();
    await p.goto(`http://teach.local/teach/lesson.html?c=${c}`, { waitUntil: 'load' });
    await p.waitForFunction(() => window.__lesson && window.__lesson.inst, null, { timeout: 15000 });
    const ready = Date.now() - t0;
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(900);
    const shot = async (name) => p.screenshot({ path: `${OUT}/${c}-${name}-${dname}.jpg`, type: 'jpeg', quality: 78 });
    await shot('read');
    // scroll READ to the third node on mobile/desktop to show the figure following the text
    await p.evaluate(() => { const n = document.querySelectorAll('.node')[2]; n && n.scrollIntoView({ block: 'start' }); });
    await p.waitForTimeout(1600);
    await shot('read-node3');
    await p.evaluate(() => { window.scrollTo(0, 0); __lesson.setMode('teach'); });
    await p.waitForTimeout(700);
    const mid = await p.evaluate(() => { const L = __lesson; const i = Math.floor(L.steps.length * 0.55); L.goStep(i); return i; });
    await p.waitForTimeout(2600);
    await shot('teach');
    // FPS while the object animates (play if it can)
    const fps = await p.evaluate(async () => {
      const L = __lesson; if (L.inst.play) { L.store.set({ t: 0 }); L.inst.play(); }
      let n = 0; const t = performance.now(); await new Promise((r) => { const f = () => { n++; performance.now() - t < 4000 ? requestAnimationFrame(f) : r(); }; requestAnimationFrame(f); });
      L.inst.pause && L.inst.pause(); return n / ((performance.now() - t) / 1000);
    });
    await p.evaluate(() => __lesson.setMode('explore'));
    await p.waitForTimeout(1400);
    await shot('explore');
    perf.push({ course: c, device: dname, readyMs: ready, transferKB: Math.round(bytes / 1024), files: files.size, fps: Math.round(fps), errors: errs.slice(0, 3) });
    console.log(JSON.stringify(perf[perf.length - 1]));
    await ctx.close();
  }
  fs.writeFileSync(require('path').join(__dirname, '../docs/perf.json'), JSON.stringify(perf, null, 1));
  await b.close();
})();
