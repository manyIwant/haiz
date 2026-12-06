// 错题本 · the red-ink reader and the fading schedule. Synthetic papers drawn into raw pixels:
// dark "text" rows, red crosses and ticks in the margin.
import { test } from "node:test";
import assert from "node:assert/strict";
const { findMarks, proposeCuts, liftRed, isRed } = await import("../src/mistakes/redink.ts");
const { cut, redo, ink, isDue, isKept, shelve, returnsLabel, DAY, STEPS } = await import("../src/mistakes/model.ts");

function paper(W = 600, H = 800) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { data[i * 4] = 246; data[i * 4 + 1] = 243; data[i * 4 + 2] = 234; data[i * 4 + 3] = 255; }
  const img = { data, width: W, height: H };
  const px = (x, y, c) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; };
  const line = (x0, y0, x1, y1, c, t = 3) => { const n = Math.max(1, Math.hypot(x1 - x0, y1 - y0) | 0); for (let k = 0; k <= n; k++) { const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n; for (let a = -t; a <= t; a++) for (let b = -t; b <= t; b++) px(x + a, y + b, c); } };
  // "text": broken dark dashes along a row, like glyphs
  const text = (y, x0 = 40, x1 = 460) => { for (let x = x0; x < x1; x += 14) for (let yy = y; yy < y + 14; yy++) for (let xx = x; xx < x + 9; xx++) px(xx, yy, [40, 40, 44]); };
  return { img, line, text, W, H };
}
const RED = [210, 42, 42];
const cross = (p, cx, cy, r = 18) => { p.line(cx - r, cy - r, cx + r, cy + r, RED); p.line(cx + r, cy - r, cx - r, cy + r, RED); };
const tick = (p, cx, cy, r = 18) => { p.line(cx - r, cy, cx - r * 0.3, cy + r, RED); p.line(cx - r * 0.3, cy + r, cx + r, cy - r, RED); };

test("red pen is red; cream paper, warm light and dark ink are not", () => {
  assert.ok(isRed(210, 42, 42));
  assert.ok(isRed(220, 120, 130), "faded red");
  assert.ok(!isRed(246, 243, 234));
  assert.ok(!isRed(235, 200, 160), "paper under warm light");
  assert.ok(!isRed(40, 40, 44));
});

test("a cross is a cross, a tick is a tick", () => {
  const p = paper();
  cross(p, 520, 100); tick(p, 520, 300);
  const m = findMarks(p.img);
  assert.equal(m.length, 2);
  assert.equal(m[0].kind, "cross");
  assert.equal(m[1].kind, "tick");
});

test("each cross cuts the paragraph it sits in; ticks cut nothing; one question with two marks is one cut", () => {
  const p = paper();
  // question 1: rows 60-110 (tick) · question 2: rows 200-280 (cross + a score) · question 3: rows 400-450 (cross)
  for (const y of [60, 84]) p.text(y); for (const y of [200, 224, 248, 272]) p.text(y); for (const y of [400, 424]) p.text(y);
  tick(p, 530, 80); cross(p, 530, 236); p.line(470, 250, 490, 250, RED, 3); p.line(470, 262, 490, 262, RED, 2); cross(p, 530, 420);
  const cuts = proposeCuts(p.img);
  assert.equal(cuts.length, 2, JSON.stringify(cuts.map((c) => [c.y0, c.y1, c.marks.map((m) => m.kind)])));
  assert.ok(cuts[0].y0 <= 200 && cuts[0].y1 >= 286, "the whole second question");
  assert.ok(cuts[0].y0 > 110, "not the first question");
  assert.ok(cuts[1].y0 <= 400 && cuts[1].y1 >= 438 && cuts[1].y0 > 290);
  assert.ok(cuts.every((c) => c.sure));
});

test("a mark it cannot read is offered, not assumed", () => {
  const p = paper();
  p.text(100); p.text(124);
  // a circle, the way a score is ringed
  for (let a = 0; a < Math.PI * 2; a += 0.05) p.line(520 + 20 * Math.cos(a), 112 + 20 * Math.sin(a), 520 + 20 * Math.cos(a + 0.05), 112 + 20 * Math.sin(a + 0.05), RED, 2);
  const cuts = proposeCuts(p.img);
  assert.equal(cuts.length, 1, JSON.stringify(findMarks(p.img)));
  assert.equal(cuts[0].sure, false);
});

test("a ruled red line of the paper is not a mark", () => {
  const p = paper();
  p.line(10, 40, 590, 40, RED, 1);
  assert.equal(findMarks(p.img).length, 0);
});

test("lifting the red leaves the dark ink and no red", () => {
  const p = paper();
  p.text(100); cross(p, 520, 108);
  const l = liftRed(p.img);
  let red = 0, dark = 0;
  for (let i = 0; i < l.data.length; i += 4) { if (isRed(l.data[i], l.data[i + 1], l.data[i + 2])) red++; if (l.data[i] < 80) dark++; }
  assert.equal(red, 0);
  assert.ok(dark > 500);
});

test("the slip comes back 1, 3, 7, 14, 30 days after each redo that held, tomorrow after one that did not, then is kept", () => {
  const t0 = new Date("2026-12-06T21:00:00").getTime();
  let s = cut({ id: "s", subject: "物理", paper: "周测", img: "", plain: "", w: 1, h: 1, at: t0 });
  assert.equal(new Date(s.dueAt).getDate(), 7);
  assert.ok(!isDue(s, t0 + 2 * 3600e3), "not the same evening");
  assert.ok(isDue(s, new Date("2026-12-07T00:01:00").getTime()), "from the start of its day");
  let t = s.dueAt + 19 * 3600e3;
  for (const step of STEPS.slice(1)) { s = redo(s, true, t); assert.equal(Math.round((s.dueAt - new Date(new Date(t).setHours(0, 0, 0, 0)).getTime()) / DAY), step); t = s.dueAt + 20 * 3600e3; }
  s = redo(s, true, t);
  assert.ok(isKept(s));
  assert.equal(JSON.parse(JSON.stringify(s)).dueAt, s.dueAt, "survives being saved");
  const back = redo({ ...s, stage: 2 }, false, t);
  assert.equal(back.stage, 0);
});

test("the ink fades fast, then slowly, and is at its floor on the day it is due", () => {
  const t0 = new Date("2026-12-06T08:00:00").getTime();
  const s = { ...cut({ id: "s", subject: "物理", paper: "周测", img: "", plain: "", w: 1, h: 1, at: t0 }), stage: 2 };
  s.dueAt = t0 + 7 * DAY;
  assert.equal(ink(s, t0), 1);
  const a = ink(s, t0 + 1 * DAY), b = ink(s, t0 + 2 * DAY), c = ink(s, t0 + 7 * DAY);
  assert.ok(a > b && b > c);
  assert.ok((1 - a) > (a - b), "fades faster at first");
  assert.ok(Math.abs(c - 0.18) < 1e-9);
});

test("the shelf: due first, then holding by when they return; causes counted; labels in days", () => {
  const now = new Date("2026-12-06T20:00:00").getTime();
  const mk = (id, dueAt, stage = 1, cause) => ({ ...cut({ id, subject: "物理", paper: "周测", img: "", plain: "", w: 1, h: 1, at: now - 3 * DAY }), dueAt, stage, cause });
  const sh = shelve([mk("a", now + 3 * DAY, 1, "concept"), mk("b", now - DAY, 1, "slip"), mk("c", now + DAY), mk("d", now, 5)], now);
  assert.deepEqual(sh.due.map((s) => s.id), ["b"]);
  assert.deepEqual(sh.holding.map((s) => s.id), ["c", "a"]);
  assert.deepEqual(sh.kept.map((s) => s.id), ["d"]);
  assert.equal(sh.causes.concept, 1);
  assert.equal(returnsLabel(sh.holding[0], now), "明天回来");
  assert.equal(returnsLabel(sh.holding[1], now), "周三回来");
});
