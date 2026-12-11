// Captures the screenshots, interaction recordings and frame timings used in README.md.
// usage: node tools/capture.mjs <base-url> <out-dir> [shots|video|perf|all]
// Needs a static server at the repo root, e.g. `python3 -m http.server 8123`.
import { createRequire } from "node:module";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
const req = createRequire(import.meta.url);
let pw; try { pw = req("/opt/node22/lib/node_modules/playwright"); } catch { pw = req("playwright"); }
const [base = "http://127.0.0.1:8123/experiments/visual-002/", out = "shots", what = "all"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const b = await pw.chromium.launch();
const wait = (p, ms) => p.waitForTimeout(ms);
const click = (p, sel) => p.evaluate((s) => document.querySelector(s)?.click(), sel);
async function page(path, w, h, dsf = 2, video = null) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, ...(video ? { recordVideo: { dir: out + "/_v", size: { width: w, height: h } } } : {}) });
  const p = await ctx.newPage(); p.on("pageerror", (e) => console.log("PAGEERR", path, e.message));
  await p.goto(base + path); await wait(p, 6500); return { p, ctx };
}
const snap = (p, name) => p.screenshot({ path: `${out}/${name}.jpg`, quality: 86, type: "jpeg" });

if (what === "shots" || what === "all") {
  { const { p, ctx } = await page("unity/web.html", 1440, 900);
    await snap(p, "unity-web-overview");
    await click(p, "[data-go=schedule]"); await wait(p, 2200); await snap(p, "unity-web-schedule");
    await click(p, "[data-go=focus]"); await wait(p, 2000); await click(p, "[data-act=start]"); await wait(p, 3500); await snap(p, "unity-web-focus");
    await click(p, "[data-act=stop]"); await click(p, "[data-go=notify]"); await wait(p, 1800);
    await click(p, "[data-act=notify]"); await wait(p, 1400); await click(p, "[data-act=notify]"); await wait(p, 1600); await snap(p, "unity-web-notify");
    await click(p, "[data-go=confirm]"); await wait(p, 2000); await click(p, "[data-act=confirm][data-id=s1]"); await wait(p, 4500); await snap(p, "unity-web-confirm");
    await click(p, "[data-go=history]"); await wait(p, 2600); await snap(p, "unity-web-history");
    await click(p, "[data-go=overview]"); await wait(p, 2200); await snap(p, "unity-web-overview-after");
    await ctx.close(); }
  { const { p, ctx } = await page("unity/app.html", 430, 880);
    await snap(p, "unity-app-schedule");
    await click(p, "[data-go=focus]"); await wait(p, 1800); await click(p, "[data-act=start]"); await wait(p, 3000); await snap(p, "unity-app-focus");
    await click(p, "[data-act=stop]"); await click(p, "[data-go=notify]"); await wait(p, 1800); await click(p, "[data-act=notify]"); await wait(p, 1800); await snap(p, "unity-app-notify");
    await click(p, "[data-go=confirm]"); await wait(p, 2000); await click(p, "[data-act=confirm][data-id=s1]"); await wait(p, 4500); await snap(p, "unity-app-confirm");
    await click(p, "[data-go=history]"); await wait(p, 2600); await snap(p, "unity-app-history");
    await ctx.close(); }
  { const { p, ctx } = await page("directions/a-leaf.html", 1440, 900); await click(p, "#next"); await wait(p, 2200); await snap(p, "dir-a"); await ctx.close(); }
  { const { p, ctx } = await page("directions/b-stone.html", 1440, 900);
    await p.mouse.click(980, 420); await wait(p, 300); await p.mouse.click(1180, 520); await wait(p, 300); await click(p, "#revoke"); await wait(p, 300); await p.mouse.click(1040, 600); await wait(p, 400); await snap(p, "dir-b"); await ctx.close(); }
  { const { p, ctx } = await page("directions/c-paper.html", 1440, 900); await click(p, "#fill"); await wait(p, 1800); await snap(p, "dir-c"); await ctx.close(); }
  { const { p, ctx } = await page("index.html", 1440, 900); await snap(p, "index"); await ctx.close(); }
}
if (what === "video" || what === "all") {
  const rec = async (path, w, h, name, steps) => { const { p, ctx } = await page(path, w, h, 1, true); for (const [s, ms] of steps) { if (s) await (typeof s === "function" ? s(p) : click(p, s)); await wait(p, ms); } const v = p.video(); await ctx.close(); renameSync(await v.path(), `${out}/${name}.webm`); };
  await rec("unity/web.html", 1280, 800, "rec-unity-web", [[null, 1000], ["[data-go=notify]", 2000], ["[data-act=notify]", 1800], ["[data-go=confirm]", 2200], ["[data-act=confirm][data-id=s1]", 4800], ["[data-go=schedule]", 2400], ["[data-go=history]", 3000], ["[data-go=overview]", 2500]]);
  await rec("unity/app.html", 430, 880, "rec-unity-app", [[null, 800], ["[data-go=focus]", 1800], ["[data-act=start]", 3500], ["[data-go=notify]", 1600], ["[data-act=notify]", 1600], ["[data-go=focus]", 1500], ["[data-act=stop]", 2500], ["[data-go=confirm]", 2000], ["[data-act=confirm]", 4500], ["[data-go=history]", 3000]]);
  await rec("directions/a-leaf.html", 1280, 800, "rec-dir-a", [[null, 600], ["#next", 2200], ["#next", 2200], [async (p) => { const r = await p.locator("#hold").boundingBox(); await p.mouse.move(r.x + 20, r.y + 10); await p.mouse.down(); await wait(p, 2200); await p.mouse.up(); }, 1500], [async (p) => { await p.locator("#rev").fill("4"); }, 1500]]);
  await rec("directions/c-paper.html", 1280, 800, "rec-dir-c", [[null, 600], ["#fill", 1600], ["#fill", 1600], ["#erase", 1200], ["#fold", 1800], ["#rev", 1200]]);
}
if (what === "perf" || what === "all") {
  const rows = [];
  for (const [path, w, h] of [["unity/web.html", 1440, 900], ["unity/app.html", 430, 880], ["directions/a-leaf.html", 1440, 900], ["directions/c-paper.html", 1440, 900]]) {
    const { p, ctx } = await page(path, w, h, 1); await wait(p, 3000);
    const ms = await p.evaluate(() => (window.__haiz || window.__dir)?.stage?.perf?.ms ?? (window.__dir?.st?.perf?.ms) ?? null);
    const info = await p.evaluate(() => { const r = (window.__haiz?.stage || window.__dir?.st)?.renderer; return r ? { calls: r.info.render.calls, tris: r.info.render.triangles, geos: r.info.memory.geometries, tex: r.info.memory.textures } : null; });
    rows.push({ path, viewport: `${w}x${h}`, frameMs: ms && +ms.toFixed(1), ...info }); await ctx.close();
  }
  const { p, ctx } = await page("lab/index.html", 1400, 860, 1);
  const ids = await p.evaluate(() => window.__lab.REGISTRY.map((a) => a.id));
  for (const id of ids) { await p.evaluate((i) => window.__lab.open(i), id); await wait(p, 3200); rows.push({ path: "lab#" + id, perf: await p.evaluate(() => document.getElementById("perf").textContent) }); }
  await ctx.close();
  writeFileSync(`${out}/perf.json`, JSON.stringify({ when: new Date().toISOString(), renderer: "headless Chromium, SwiftShader (software GL) — real GPUs are much faster", rows }, null, 2));
  console.log(JSON.stringify(rows, null, 1));
}
await b.close();
