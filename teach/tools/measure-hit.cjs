// Hit-test accuracy on a bending page (Surface Lab). For a grid of known page points, the mouse is moved to the
// point's real screen position (through the bent sheet) and the browser's own answer is read back: the
// pointer event's offsetX/offsetY on a full-page probe element. Error = distance between the two, in page px.
//   node teach/tools/measure-hit.cjs   → teach/docs/round3/data/hit-accuracy.json
const { chromium } = require('playwright'); const { serve } = require('./serve.cjs'); const fs = require('node:fs'), path = require('node:path');
(async () => {
  const s = await serve(); const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })).newPage();
  await p.goto(s.base + '/teach/surface-lab.html'); await p.waitForFunction(() => window.__lab && window.__lab.native, null, { timeout: 60000 }); await p.waitForTimeout(1500);
  await p.evaluate(() => { const pr = document.getElementById('probe'); pr.hidden = false; window.__off = null; pr.addEventListener('pointermove', (e) => { window.__off = { x: e.offsetX, y: e.offsetY, t: e.target.id }; }); });
  const out = [];
  for (const curl of [0, 0.25, 0.45]) for (const mode of ['tangent', 'plane']) {
    await p.evaluate(([c, m]) => { __lab.setCurl(c); __lab.setHitMode(m); __lab.render(); }, [curl, mode]); await p.waitForTimeout(400);
    const errs = []; let miss = 0, n = 0;
    for (let j = 1; j <= 11; j++) for (let i = 1; i <= 8; i++) {
      const x = (i / 9) * 540, y = (j / 12) * 724;
      const sc = await p.evaluate(([x, y]) => __lab.toScreen(x, y), [x, y]);
      if (sc.x < 0 || sc.y < 60 || sc.x > 1000 || sc.y > 800) continue;
      // the sheet may hide this point behind its own curl (seen from the camera): skip what the camera cannot see
      const vis = await p.evaluate(([sx, sy, x, y]) => { const q = __lab.pagePointAt(sx, sy); return q && Math.hypot(q.x - x, q.y - y) < 3; }, [sc.x, sc.y, x, y]);
      if (!vis) continue;
      n++;
      await p.evaluate(() => (window.__off = null));
      await p.mouse.move(sc.x + 1.5, sc.y + 1); await p.mouse.move(sc.x, sc.y);
      const o = await p.evaluate(() => window.__off);
      if (!o || o.t !== 'probe') { miss++; continue; }
      errs.push(Math.hypot(o.x - x, o.y - y));
    }
    errs.sort((a, b) => a - b);
    const r = { curl, mode, points: n, missed: miss, median: +(errs[Math.floor(errs.length / 2)] || 0).toFixed(2), p95: +(errs[Math.floor(errs.length * 0.95)] || 0).toFixed(2), max: +(errs.at(-1) || 0).toFixed(2) };
    console.log(JSON.stringify(r)); out.push(r);
  }
  const f = path.join(s.ROOT, 'teach/docs/round3/data/hit-accuracy.json');
  fs.writeFileSync(f, JSON.stringify({ when: new Date().toISOString(), browser: b.version(), renderer: 'SwiftShader (software)', note: 'error in page px (page = 540×724); points the camera cannot see are skipped', results: out }, null, 2));
  await b.close(); s.close();
})();
