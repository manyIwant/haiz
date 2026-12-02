import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { platform, release, arch, cpus } from "node:os";
import { makeContext } from "../../web/src/intel/context.ts";
import { inspectMessage } from "../../web/src/intel/experiment/inspect.ts";
import { scoreInspection } from "../../web/src/intel/experiment/score.ts";
import { boundaryNew } from "../samples/boundary-new.mjs";
import { GROUPS, MESSAGES, NOW as B_NOW } from "../samples/blind4b-r2.mjs";
import { score as legacyScore, view } from "../ml/challenge-lib.mjs";
import { loadCharacter, loadClause } from "./ort.mjs";

const [data, destination, split = "holdout"] = process.argv.slice(2);
if (!data || !destination || !["dev", "validation", "holdout", "regression"].includes(split)) {
  throw new Error("Usage: evaluate.mjs RECORDS.jsonl OUTPUT.json [dev|validation|holdout|regression]");
}
const bytes = readFileSync(data);
const rows = split === "regression" ? boundaryNew().map((r) => ({ ...r, group: r.id }))
  : bytes.toString().trim().split("\n").map(JSON.parse).filter((row) => row.split === split);
if (!rows.length) throw new Error("No messages in " + split);
const fixtures = JSON.parse(readFileSync(new URL("./probes.json", import.meta.url)));
const timeBase = "2026-11-29T20:00:00+08:00";
const r5 = await loadClause();
const r4 = process.env.HAIZ_EXP3_DIR ? await loadClause(process.env.HAIZ_EXP3_DIR) : null;
const [character, boundary] = await Promise.all([loadCharacter(), loadCharacter("boundary")]);
const routes = {
  "A-core": {},
  ...(r4 ? { "B-exp3": { clause: r4, mode: "rules" } } : {}),
  "R5-exp4": { clause: r5 },
  "C-boundary-only": { character: boundary },
  "D-boundary-ablation": { character },
  "D-three-heads": { character, characterHeads: true },
  "D-plus-rules": { character, characterHeads: true, strictExemptions: true },
  "D-plus-r5-role": { character, clause: r5, strictExemptions: true },
  "R5-plus-rule": { clause: r5, strictExemptions: true },
};
const sum = (rs, field) => rs.reduce((n, r) => n + Number(r.score[field]), 0);
const round = (x) => +x.toFixed(4);
const ratio = (n, d) => d ? round(n / d) : null;
const stats = (tp, fp, fn) => ({ tp, fp, fn, precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn), f1: ratio(2*tp, 2*tp + fp + fn) });
const nested = (rs, which) => stats(...["tp", "fp", "fn"].map((k) => rs.reduce((n, r) => n + r.score[which][k], 0)));
function summarize(rs) {
  const multi = rs.filter((r) => r.score.multi);
  const ms = rs.map((r) => r.ms).sort((a, b) => a - b);
  const byGroup = Map.groupBy(rs, (r) => r.group);
  const consistent = [...byGroup.values()].filter((members) => new Set(members.map((r) => r.signature)).size === 1).length;
  const allVariantsCorrect = [...byGroup.values()].filter((members) => members.every((r) => r.score.complete)).length;
  return {
    messages: rs.length, groups: byGroup.size, task: stats(sum(rs, "tp"), sum(rs, "fp"), sum(rs, "fn")),
    boundary: nested(rs, "boundary"), boundaryWithinOneUtf16: nested(rs, "tolerant"),
    complete: sum(rs, "complete"), multiComplete: sum(multi, "taskExact"), multi: multi.length,
    kind: [sum(rs, "kindOk"), sum(rs, "kindN")], time: [sum(rs, "timeOk"), sum(rs, "timeN")],
    field: [sum(rs, "fieldOk"), sum(rs, "fieldN")], exemption: [sum(rs, "exemptOk"), sum(rs, "exemptN")],
    change: [sum(rs, "changeOk"), sum(rs, "changeN")], target: [sum(rs, "targetOk"), sum(rs, "targetN")],
    attachmentPromotion: [sum(rs, "attachmentPromotions"), sum(rs, "attachmentGold")],
    chatterFalsePositive: [sum(rs, "falseChatter"), sum(rs, "guarded")],
    invalidEvidence: [sum(rs, "invalidEvidence"), sum(rs, "evidenceN")], evidenceLessTime: sum(rs, "evidenceLessTime"),
    highRisk: sum(rs, "highRisk"), allVariantsCorrect, consistent,
    ms: { p50: round(ms[Math.floor(ms.length * 0.5)]), p95: round(ms[Math.floor(ms.length * 0.95)]) },
  };
}

function signature(inspection) {
  const norm = (x) => x.replace(/[^\p{L}\p{N}]+/gu, "");
  const r = inspection.result;
  return JSON.stringify([r.items.map((i) => [norm(i.title), i.kind, i.when?.value.start, i.place?.value, i.exceptions.map((f) => norm(f.value))]),
    r.changes.map((c) => [c.op, c.newWhen?.value.start]), r.irrelevant]);
}
const report = { dataSha256: createHash("sha256").update(bytes).digest("hex"), split, node: process.version,
  hardware: { platform: platform(), kernel: release(), architecture: arch(), cpu: cpus()[0]?.model, visibleCpus: cpus().length },
  timeBase, routes: {}, rssMiB: null };
try {
  for (const [name, options] of Object.entries(routes)) {
    await inspectMessage(rows[0].text, makeContext({ now: timeBase }), options);
    const results = [];
    for (const row of rows) {
      const expected = fixtures.annotations[row.group];
      if (expected) row.units = row.units.map((u, i) => ({ ...u, ...(expected[i] ?? {}) }));
      const result = await inspectMessage(row.text, makeContext({ now: timeBase, group: "实验场" }), options);
      const score = scoreInspection(row, result);
      results.push({ id: row.id, group: row.group, style: row.style ?? "original", difficulty: row.difficulty ?? "legacy",
        length: Array.from(row.text).length > 40 ? ">40" : "≤40", text: row.text,
        score, ms: result.ms, signature: signature(result), ...(score.complete ? {} : { selected: result.selected, output: result.result }) });
    }
    const strata = {};
    for (const key of ["style", "difficulty", "length"]) {
      strata[key] = Object.fromEntries([...Map.groupBy(results, (r) => r[key])].map(([k, v]) => [k, summarize(v)]));
    }
    strata.style = Object.fromEntries(Object.entries(strata.style).map(([style, metrics]) => [style, {
      ...metrics, taskF1DeltaVsPunct: metrics.task.f1 === null || strata.style.punct?.task.f1 == null ? null : round(metrics.task.f1 - strata.style.punct.task.f1),
    }]));
    const probeRows = [];
    for (const row of fixtures.probes) {
      const result = await inspectMessage(row.text, makeContext({ now: timeBase, events: row.events, group: "实验场" }), options);
      probeRows.push({ id: row.id, score: scoreInspection(row, result), output: result.result });
    }
    const probes = summarize(probeRows.map((r) => ({ ...r, group: r.id, ms: r.output.ms })));
    const regression4B = [];
    if (split === "regression") {
      for (const m of MESSAGES) {
        const g = GROUPS[m.group];
        const result = await inspectMessage(m.text, makeContext({ now: B_NOW, events: g.events ?? [], group: "高二（3）班" }), options);
        regression4B.push({ id: m.id, score: legacyScore(g, view(result.result)) });
      }
    }
    report.routes[name] = {
      modelShas: [options.clause?.meta.sha256, options.character?.meta.sha256].filter(Boolean),
      summary: summarize(results), strata, probes, probeRows, rows: results,
      ...(regression4B.length ? { regression4B: { correct: regression4B.filter((r) => r.score.ok).length, messages: regression4B.length, rows: regression4B } } : {}),
    };
    console.log(name, JSON.stringify(report.routes[name].summary));
  }
  report.rssMiB = round(process.memoryUsage().rss / 2**20);
  writeFileSync(destination, JSON.stringify(report, null, 2) + "\n");
} finally {
  await Promise.all([r5.sess.release(), r4?.sess.release(), character.release(), boundary.release()]);
}
