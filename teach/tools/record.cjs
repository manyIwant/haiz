// Records real operation of each course with mouse and keyboard (Playwright video).
// Requires Playwright with Chromium. Serves the repository through request interception (http://teach.local/...).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = require('path').resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const W = 1280, H = 720;
const which = (process.argv[2] || 'all');
async function page(b, url) {
  fs.mkdirSync('/tmp/tt/vid', { recursive: true });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: '/tmp/tt/vid', size: { width: W, height: H } } });
  const p = await ctx.newPage();
  await p.route('http://teach.local/**', (route) => {
    let u = new URL(route.request().url()).pathname; if (u.endsWith('/')) u += 'index.html';
    const f = path.join(ROOT, decodeURIComponent(u));
    if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } });
  });
  await p.goto(url); await p.evaluate(() => { localStorage.clear(); }); await p.goto(url);
  await p.waitForFunction(() => window.__lesson && window.__lesson.inst); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(800);
  return { ctx, p };
}
const sleep = (p, ms) => p.waitForTimeout(ms);
async function dragEl(p, sel, dx, steps = 25) { const bb = await p.locator(sel).first().boundingBox(); const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2; await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= steps; i++) { await p.mouse.move(x + dx * i / steps, y); await sleep(p, 30); } await p.mouse.up(); }
async function clickText(p, text) { const l = p.locator('.act', { hasText: text }).first(); await l.scrollIntoViewIfNeeded(); await sleep(p, 300); await l.click(); }
const S = {
  'free-fall': async (p) => {
    await p.locator('#n-question .live.pick').first().click(); await sleep(p, 600);
    await p.keyboard.press('Space'); await sleep(p, 2500);
    await clickText(p, '纸团和平放的纸片'); await sleep(p, 3000);
    await clickText(p, '拍一张'); await sleep(p, 2500);
    await clickText(p, '沿时间展开'); await sleep(p, 2500);
    await clickText(p, '让每一段立起来'); await sleep(p, 2500);
    await clickText(p, '画出它并量斜率'); await sleep(p, 2500);
    await p.keyboard.press('2'); await sleep(p, 1500);
    for (let i = 0; i < 6; i++) { await p.keyboard.press('ArrowRight'); await sleep(p, 1600); }
    await p.keyboard.press('p'); const c = await p.locator('#slot-teach').boundingBox();
    await p.mouse.move(c.x + c.width * 0.3, c.y + c.height * 0.3); await p.mouse.down();
    for (let i = 0; i < 30; i++) { await p.mouse.move(c.x + c.width * (0.3 + i * 0.008), c.y + c.height * (0.3 + Math.sin(i / 4) * 0.05)); await sleep(p, 20); }
    await p.mouse.up(); await sleep(p, 800); await p.keyboard.press('p');
    await p.keyboard.press('x'); await sleep(p, 2500);
    const rec = p.locator('[data-rec=add]'); if (await rec.isEnabled()) await rec.click(); await sleep(p, 1500);
  },
  monotonic: async (p) => {
    await p.locator('#n-every').scrollIntoViewIfNeeded(); await sleep(p, 2500);
    const c = await p.locator('#slot-read canvas').first().boundingBox();
    for (let i = 0; i < 6; i++) { await p.mouse.click(c.x + c.width * (0.6 + i * 0.05), c.y + c.height * (0.25 + i * 0.07)); await sleep(p, 700); }
    await p.keyboard.press('2'); await sleep(p, 1200);
    for (let i = 0; i < 5; i++) { await p.keyboard.press('ArrowRight'); await sleep(p, 1600); }
  },
  'earth-motion': async (p) => {
    await clickText(p, '让一年过去'); await sleep(p, 5000);
    await p.locator('#n-diagram').scrollIntoViewIfNeeded(); await sleep(p, 3000);
    const c = await p.locator('#slot-read canvas').first().boundingBox();
    await p.mouse.move(c.x + c.width * 0.5, c.y + c.height * 0.45); await p.mouse.down();
    for (let i = 0; i < 30; i++) { await p.mouse.move(c.x + c.width * (0.5 + i * 0.006), c.y + c.height * 0.45); await sleep(p, 30); } await p.mouse.up();
    await p.keyboard.press('2'); await sleep(p, 1200);
    for (let i = 0; i < 4; i++) { await p.keyboard.press('ArrowRight'); await sleep(p, 2200); }
  },
  'cell-membrane': async (p) => {
    await clickText(p, '靠近细胞表面'); await sleep(p, 3500);
    const c = await p.locator('#slot-read canvas').first().boundingBox();
    await p.mouse.move(c.x + c.width * 0.5, c.y + c.height * 0.5); await p.mouse.down();
    for (let i = 0; i < 30; i++) { await p.mouse.move(c.x + c.width * (0.5 - i * 0.008), c.y + c.height * 0.5); await sleep(p, 30); } await p.mouse.up();
    await p.locator('#n-lipid').scrollIntoViewIfNeeded(); await sleep(p, 3000);
    await p.keyboard.press('2'); await sleep(p, 1200);
    await p.evaluate(() => __lesson.goStep(10)); await sleep(p, 2500);
    await p.keyboard.press('ArrowRight'); await sleep(p, 9000);
    await p.keyboard.press('ArrowRight'); await sleep(p, 1500); await p.keyboard.press('ArrowRight'); await sleep(p, 9000);
  },
  'early-china': async (p) => {
    await clickText(p, '让六千五百年过去'); await sleep(p, 9000);
    await p.locator('#n-cities').scrollIntoViewIfNeeded(); await sleep(p, 2500);
    await clickText(p, '把地图换成年代图'); await sleep(p, 3000);
    await clickText(p, '再换回地图'); await sleep(p, 2500);
    await p.keyboard.press('2'); await sleep(p, 1200);
    await p.evaluate(() => __lesson.goStep(12)); await sleep(p, 2500);
    await p.keyboard.press('ArrowRight'); await sleep(p, 2500);
    const c = await p.locator('#slot-teach canvas').first().boundingBox();
    await p.mouse.move(c.x + c.width * 0.3, c.y + c.height * 0.93); await p.mouse.down();
    for (let i = 0; i < 40; i++) { await p.mouse.move(c.x + c.width * (0.3 + i * 0.012), c.y + c.height * 0.93); await sleep(p, 40); } await p.mouse.up(); await sleep(p, 1500);
  },
};
(async () => {
  const b = await chromium.launch();
  for (const [c, fn] of Object.entries(S)) {
    if (which !== 'all' && which !== c) continue;
    const { ctx, p } = await page(b, `http://teach.local/teach/lesson.html?c=${c}`);
    try { await fn(p); } catch (e) { console.log(c, 'ERR', e.message.split('\n')[0]); }
    const v = p.video(); await ctx.close();
    fs.copyFileSync(await v.path(), `/tmp/tt/vid/${c}.webm`); console.log('recorded', c);
  }
  await b.close();
})();
