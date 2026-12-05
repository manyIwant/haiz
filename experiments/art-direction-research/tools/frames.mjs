// 从原型的确定性时间线截取分镜帧。用法：node tools/frames.mjs [base] [dsf]
// base 默认 http://127.0.0.1:8123/experiments/art-direction-research/
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const req = createRequire(import.meta.url);
let pw; try { pw = req("/opt/node22/lib/node_modules/playwright"); } catch { pw = req("playwright"); }
const base = process.argv[2] || "http://127.0.0.1:8123/experiments/art-direction-research/";
const dsf = +(process.argv[3] || 2);
const only = process.argv[4] || "";
const out = new URL("../shots/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
export const BOARDS = {
  home: [0, 0.5, 1.0, 1.6, 3.2],
  intake: [0.6, 1.5, 2.6, 3.6, 4.6, 5.3, 5.62, 5.95, 7.4],
  notify: [1.2, 2.2, 2.9, 3.6, 4.0, 5.6],
  courses: [0.2, 1.6, 2.2, 3.4],
  zoom: [0, 1.45, 1.7, 3.4, 5.1, 5.8],
  focus: [0.7, 1.4, 2.6, 4.4, 6.6, 7.6, 8.2, 9.4],
};
const b = await pw.chromium.launch();
const ctx = await b.newContext({ viewport: { width: 520, height: 960 }, deviceScaleFactor: dsf });
const p = await ctx.newPage();
p.on("pageerror", (e) => console.log("ERR", e.message));
for (const [flow, ts] of Object.entries(BOARDS)) {
  if (only && !only.split(",").includes(flow)) continue;
  for (const t of ts) {
    await p.goto(`${base}proto/index.html?flow=${flow}&t=${t}`);
    await p.waitForFunction(() => window.__ready === true, null, { timeout: 15000 });
    await p.waitForTimeout(150);
    await p.evaluate((t) => window.__set(t), t); // 第二次 set：布局测量后
    await p.waitForTimeout(80);
    const name = `${flow}-${String(t.toFixed(2)).replace(".", "_")}.png`;
    await p.locator(".phone").screenshot({ path: out + name, omitBackground: true });
    console.log(name);
  }
}
await b.close();
