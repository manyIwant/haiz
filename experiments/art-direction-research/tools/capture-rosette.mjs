import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("/opt/node22/lib/node_modules/playwright");
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 700, height: 700 }, deviceScaleFactor: +(process.argv[2] || 1) })).newPage();
p.on("pageerror", (e) => console.log("ERR", e.message));
for (const w of [20, 60, 120]) { await p.goto("http://127.0.0.1:8123/experiments/art-direction-research/future-post/rosette.html?w=" + w); await p.waitForFunction(() => window.__ready); await p.waitForTimeout(300); await p.locator("#art").screenshot({ path: `/home/user/haiz/experiments/art-direction-research/shots/post-rosette-${w}.png` }); }
await b.close();
