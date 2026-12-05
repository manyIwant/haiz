import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("/opt/node22/lib/node_modules/playwright");
const dsf = +(process.argv[2] || 1);
const out = "/home/user/haiz/experiments/art-direction-research/shots/";
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 520, height: 960 }, deviceScaleFactor: dsf })).newPage();
p.on("pageerror", (e) => console.log("ERR", e.message));
await p.goto("http://127.0.0.1:8123/experiments/art-direction-research/future-post/workshop.html");
await p.waitForFunction(() => window.__ready); await p.waitForTimeout(600);
const ph = await p.locator(".phone").boundingBox();
const A = (x, y) => [ph.x + x, ph.y + y];
const shot = async (n) => { await p.locator(".phone").screenshot({ path: out + "post-workshop-" + n + ".png" }); console.log(n); };
await shot("0");
async function print(px, tx, ty, hold, drift = 0) {
  await p.mouse.move(...A(px, 690)); await p.mouse.down();
  for (let i = 1; i <= 12; i++) { await p.mouse.move(...A(px + (tx - px) * i / 12, 690 + (ty - 690) * i / 12)); await p.waitForTimeout(16); }
  await p.waitForTimeout(250 + hold * 0.4);
  return async (n) => { if (n) await shot(n); for (let i = 0; i < 6; i++) { await p.mouse.move(...A(tx + drift * i / 6, ty + drift * i / 6)); await p.waitForTimeout(hold * 0.1); } await p.mouse.up(); await p.waitForTimeout(700); };
}
let fin = await print(61, 190, 430, 900); await fin("1-press");
await shot("2-ground");
fin = await print(149, 170, 400, 700, 10); await fin("3-press2");
fin = await print(237, 220, 470, 900); await fin();
await shot("4-printed");
// 撕取左上一枚
await p.mouse.move(...A(110, 330)); await p.mouse.down();
for (let i = 1; i <= 8; i++) { await p.mouse.move(...A(110 + i * 4, 330 - i * 5)); await p.waitForTimeout(30); }
await shot("5-tear");
for (let i = 9; i <= 20; i++) { await p.mouse.move(...A(110 + i * 6, 330 - i * 7)); await p.waitForTimeout(20); }
await p.mouse.up(); await p.waitForTimeout(250); await shot("6-fly"); await p.waitForTimeout(1200); await shot("7-stuck");
await b.close();
