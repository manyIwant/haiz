// Afterword II · who is speaking is the source of an item, not part of its title
import { test } from "node:test";
import assert from "node:assert/strict";
const { understandCore } = await import("../src/intel/core.ts");
const { makeContext } = await import("../src/intel/context.ts");
const ctx = makeContext({ now: new Date("2026-12-07T09:41:00"), events: [] });

test("「班主任：…」 does not stay in the title", () => {
  const u = understandCore("班主任：周五前交数学周测卷", ctx);
  assert.ok(u.items.length >= 1);
  assert.doesNotMatch(u.items[0].title, /班主任/);
  assert.match(u.items[0].title, /数学周测卷/);
});
test("a subject prefix is kept as the subject word", () => {
  const u = understandCore("物理：明天带实验报告", ctx);
  assert.match(u.items[0].title, /物理|实验报告/);
});
