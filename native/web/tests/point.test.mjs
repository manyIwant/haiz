// 海中智能 · a notice that announces something by "moving" it, and correcting by pointing at the words.
import { test } from "node:test";
import assert from "node:assert/strict";
const { understandCore } = await import("../src/intel/core.ts");
const { relate } = await import("../src/intel/relation.ts");
const { makeContext } = await import("../src/intel/context.ts");
const { pointAt } = await import("../src/intel/point.ts");

const ctx = (events = []) => makeContext({ now: new Date("2026-12-06T10:00:00"), events });
const TEXT = "各位同学：周四晚自习前交物理实验报告到课代表；数学练习册做到第38页，下周一检查。月考改到12月18日，考场另行通知。";

test("「月考改到12月18日」 with no 月考 to move is the 月考 itself, on that day; 「考场另行通知」 belongs to it", () => {
  const u = relate(understandCore(TEXT, ctx()), ctx());
  assert.equal(u.changes.length, 0);
  const exam = u.items.find((i) => i.kind === "exam");
  assert.equal(exam.title, "月考");
  assert.equal(exam.when.value.start, "2026-12-18T00:00");
  assert.equal(exam.when.value.precision, "day", "only the day was given");
  assert.match(exam.requirements[0].value, /考场另行通知/);
  assert.ok(!u.items.some((i) => i.title === "考场另行通知"));
});

test("when the student has that 月考, it is still a change to it", () => {
  const c = ctx([{ id: "e9", title: "第二次月考", kind: "exam", start: "2026-12-11T08:00" }]);
  const u = relate(understandCore("月考改到12月18日，考场另行通知。", c), c);
  assert.equal(u.changes.length, 1);
  assert.equal(u.changes[0].match?.eventId, "e9");
});

test("pointing: the selected words become the field, marked as the student's, with the words as evidence", () => {
  const c = ctx();
  const u = relate(understandCore("周五交英语作文，地点：三楼办公室门口的筐", c), c);
  const s = u.text.indexOf("三楼办公室门口的筐");
  const out = pointAt(u, { s, e: s + 9 }, "place", c);
  const it = out.u.items[0];
  assert.equal(it.place.value, "三楼办公室门口的筐");
  assert.equal(it.place.origin, "user");
  assert.equal(it.place.evidence.text, "三楼办公室门口的筐");
});

test("pointing at words that hold no time says so instead of inventing one", () => {
  const c = ctx();
  const u = relate(understandCore("周五交英语作文", c), c);
  const out = pointAt(u, { s: 2, e: 4 }, "when", c);
  assert.match(out.error, /读不出时间/);
});

test("pointing at a thing HAIZ did not see makes it a new item", () => {
  const c = ctx();
  const u = relate(understandCore("周五交英语作文。另外带上校服", c), c);
  const s = u.text.indexOf("带上校服");
  const out = pointAt(u, { s, e: s + 4 }, "title", c);
  assert.ok(out.u.items.some((i) => i.title === "带上校服"));
});
