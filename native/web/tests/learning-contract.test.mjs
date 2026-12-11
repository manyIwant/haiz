// Substance · the learning-object contract between HAIZ Intelligence and the 学习 page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { accept, confirm, desks, LEARNING_CONTRACT } from "../src/learning/contract.ts";
import { DEMO_LEARNING, DEMO_SOURCES } from "../src/learning/demo.ts";

const SRC = new Map(DEMO_SOURCES.map((s) => [s.id, s]));
const base = { contract: LEARNING_CONTRACT, lesson: { subject: "物理" }, title: "t", createdAt: "2026-12-11T00:00:00Z" };

test("every demo object passes the contract the App enforces", () => {
  for (const o of DEMO_LEARNING) assert.equal(accept(o, SRC).ok, true, o.id);
});
test("an inferred object with nothing to point at is refused", () => {
  const r = accept({ ...base, id: "x", kind: "concept", statement: "s", origin: "inferred", confidence: "likely", evidence: [] }, SRC);
  assert.equal(r.ok, false);
});
test("a guess can never arrive as a confirmed or sure fact", () => {
  const r = accept({ ...base, id: "x", kind: "concept", statement: "s", origin: "inferred", confidence: "sure", confirmed: true, evidence: [{ source: "src-1211-p4", span: [0, 4] }] }, SRC);
  assert.equal(r.ok, true);
  assert.equal(r.obj.confirmed, false);
  assert.equal(r.obj.confidence, "likely");
  const kept = confirm(r.obj);
  assert.equal(kept.origin, "me"); assert.equal(kept.confirmed, true);
});
test("courseware may only name a built-in simulator with numeric parameters", () => {
  const ok = { ...base, id: "w", kind: "courseware", sim: "lens", prompt: "移动物距", concepts: [], origin: "teacher", confidence: "sure", evidence: [] };
  assert.equal(accept(ok, SRC).ok, true);
  assert.equal(accept({ ...ok, sim: "<script>" }, SRC).ok, false);
  assert.equal(accept({ ...ok, params: { f: "alert(1)" } }, SRC).ok, false);
});
test("evidence must stay inside the original text and point at a known source", () => {
  const o = { ...base, id: "x", kind: "concept", statement: "s", origin: "inferred", confidence: "likely" };
  assert.equal(accept({ ...o, evidence: [{ source: "src-1211-p4", span: [0, 99999] }] }, SRC).ok, false);
  assert.equal(accept({ ...o, evidence: [{ source: "nope", span: [0, 2] }] }, SRC).ok, false);
});
test("an unknown contract version is refused rather than guessed", () => {
  assert.equal(accept({ ...DEMO_LEARNING[0], contract: 2 }, SRC).ok, false);
});
test("objects group into one desk per topic, counting what waits for the student", () => {
  const d = desks(DEMO_LEARNING);
  assert.equal(d.length, 1);
  assert.equal(d[0].topic, "楞次定律");
  assert.equal(d[0].pending, 3);
});
