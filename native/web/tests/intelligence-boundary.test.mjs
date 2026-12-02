import assert from "node:assert/strict";
import test from "node:test";
import { clean } from "../src/intel/core.ts";
import { makeContext } from "../src/intel/context.ts";
import { coreWithModel } from "../src/intel/engine.ts";
import { cleanWithOffsets } from "../src/intel/experiment/evidence.ts";
import { inspectMessage } from "../src/intel/experiment/inspect.ts";
import { matchStarts } from "../src/intel/experiment/score.ts";
import { predictCharacters } from "../src/intel/experiment/characters.ts";
import { loadCharacter } from "../../intel-lab/r6/ort.mjs";

test("tolerant boundaries consume each annotation only once", () => {
  assert.deepEqual(matchStarts([10], [9, 11], 1), { tp: 1, fp: 1, fn: 0 });
});

test("Core cleaning maps CRLF, collapsed spaces, and supplementary characters to the original", () => {
  const raw = " \uFEFF甲　\t 🧑\u200D🔬\r\n\r\n𠮷乙 ";
  const mapped = cleanWithOffsets(raw);
  assert.equal(mapped.text, clean(raw));
  assert.equal(mapped.original(0, 2).text, "甲　\t ");
  const emoji = mapped.text.indexOf("🧑");
  assert.equal(mapped.original(emoji, emoji + 4).text, "🧑‍🔬");
  const newline = mapped.text.indexOf("\n");
  assert.equal(mapped.original(newline, newline + 1).text, "\r\n\r\n");
});

test("INT8 character ONNX covers UTF-16 positions across windows, with an unknown emoji", async () => {
  const model = await loadCharacter();
  try {
    const text = "领生物材料去南区画⚿再拿P42英语题册🧑‍🔬".repeat(20);
    const result = await predictCharacters(text, model.meta, model.run);
    assert.ok(result.windows > 4);
    for (const token of result.tokens.slice(1)) {
      assert.equal(text.slice(token.s, token.e), token.char);
      assert.ok(Number.isFinite(result.boundary[token.s]));
      if (token.e - token.s > 1) assert.ok(Number.isNaN(result.boundary[token.s + 1]));
    }
    assert.ok(result.tokens.some((t) => t.id === 1));
    assert.equal(result.roles.size, result.tokens.length);
  } finally { await model.release(); }
});

test("whole-clause completed exemption yields a proposal with raw evidence", async () => {
  const raw = "  已经交过问卷的同学不用重复提交  ";
  const ctx = makeContext({ now: "2026-11-29T20:00:00" });
  const safe = await inspectMessage(raw, ctx, { strictExemptions: true });
  assert.equal(safe.result.items.length, 0);
  assert.equal(safe.result.changes[0].op, "exempt");
  assert.equal(safe.result.changes[0].requiresConfirm, true);
  assert.equal(safe.evidence.find((x) => x.label === "变更").original.s, 2);
  const question = await inspectMessage(raw.trim() + "吗", ctx, { strictExemptions: true });
  assert.equal(question.result.changes.length, 0);
});

test("a timed-out predictor returns Core and skips the pending role pass", async () => {
  let finish;
  let guesses = 0;
  const pending = new Promise((resolve) => { finish = resolve; });
  const result = await coreWithModel("明天7点20到校", makeContext(), [], 5, {
    guesser: { id: "slow", enabled: () => true, boundary: () => pending, guess: async () => { guesses++; return []; } },
  });
  finish([]);
  await Promise.resolve();
  assert.equal(result.items.length, 1);
  assert.equal(guesses, 0);
});

test("optional field scope inherits a shared bring time and links explicit report requirements", async () => {
  const { loadClause } = await import("../../intel-lab/r6/ort.mjs");
  const { addFieldScope } = await import("../src/intel/experiment/field-scope.ts");
  const [clause, character] = await Promise.all([loadClause(), loadCharacter()]);
  try {
    const ctx = makeContext({ now: "2026-11-29T20:00:00" });
    const opts = { clause, character, strictExemptions: true };
    const a = addFieldScope(await inspectMessage("明天带数学练习册英语报纸物理实验报告周五交", ctx, opts));
    assert.equal(a.result.items.length, 3);
    assert.equal(a.result.items[1].kind, "bring");
    assert.equal(a.result.items[1].when.value.start, a.result.items[0].when.value.start);
    assert.equal(a.result.items[1].when.evidence.text, "明天");
    assert.notEqual(a.result.items[2].when.value.start, a.result.items[0].when.value.start);
    const b = addFieldScope(await inspectMessage("周五交研究性学习报告每组一份封面写全组名字附资料来源", ctx, opts));
    assert.equal(b.result.items.length, 1);
    assert.deepEqual(b.result.items[0].requirements.map((req) => req.value), ["每组一份", "封面写全组名字", "附资料来源"]);
    assert.ok(b.result.items[0].requirements.every((req) => b.result.text.slice(req.evidence.s, req.evidence.e) === req.value));
  } finally { await Promise.all([clause.sess.release(), character.release()]); }
});
