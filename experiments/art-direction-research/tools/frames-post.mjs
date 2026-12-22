// 截取未来信箱样本的分镜帧。用法：node tools/frames-post.mjs [dsf]
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
let pw; try { pw = req("/opt/node22/lib/node_modules/playwright"); } catch { pw = req("playwright"); }
const base = "http://127.0.0.1:8123/experiments/art-direction-research/";
const dsf = +(process.argv[2] || 2), only = process.argv[3] || "";
const out = new URL("../shots/", import.meta.url).pathname;
export const POST_BOARDS = { diptych: [0.8, 2.4, 3.0, 4.4, 5.6, 6.0, 7.2, 8.8, 9.4, 10.2, 11.8] };
const b = await pw.chromium.launch();
const p = await (await b.newContext({ viewport: { width: 520, height: 960 }, deviceScaleFactor: dsf })).newPage();
p.on("pageerror", (e) => console.log("ERR", e.message));
for (const [name, ts] of Object.entries(POST_BOARDS)) {
  if (only && only !== name) continue;
  for (const t of ts) {
    await p.goto(`${base}future-post/${name}.html?t=${t}`);
    await p.waitForFunction(() => window.__ready === true, null, { timeout: 15000 });
    await p.evaluate((t) => window.__set(t), t); await p.waitForTimeout(120);
    const f = `post-${name}-${t.toFixed(2).replace(".", "_")}.png`;
    await p.locator(".phone").screenshot({ path: out + f, omitBackground: true }); console.log(f);
  }
}
await b.close();
