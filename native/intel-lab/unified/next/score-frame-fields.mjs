import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { counts, measure } from "../../fusion/metrics.mjs";
import { matchSpans } from "../../r7/scoring.mjs";
import { valid } from "../../../web/src/intel/fusion/types.ts";

const [file, fixture, oldFixture, archive, out, metrics,
  fingerprint = "10e34919ccbacb6b17bc5a55d8f4b1555bba0aa137b5d58f793f8600ffac5332"] = process.argv.slice(2);
if (!metrics) throw Error("Usage: score-frame-fields PREDICTIONS.gz NEW.jsonl OLD.jsonl MAIN.gz OUT.gz METRICS.json [FRESH_SHA]");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const packed = path => JSON.parse(gunzipSync(readFileSync(path)));
const old = packed(archive), preds = packed(file);
const primary = readFileSync(fixture), regression = readFileSync(oldFixture);
if (preds.recipe.r9 !== old.meta.r9 || preds.eval.main.hash !== old.hash || preds.eval.prospective.hash !== fingerprint ||
    sha(primary) !== fingerprint || preds.eval.regression.hash !== sha(regression)) throw Error("Task field evaluation lineage mismatch");
const readRows = content => content.toString().trim().split("\n").map(JSON.parse);
const modes = ["Segment", "Task-Conditioned", "Fill-Missing"];
const task = frame => frame.role === "task";
const target = ["action", "object", "condition"];
const exact = (a, b) => a.type === b.type && a.s === b.s && a.e === b.e;

function supplement(base, donor) {
  return {...base, frames: base.frames.map((frame, i) => {
    if (!task(frame)) return frame;
    const fresh = donor.frames[i].fields.filter(f => target.includes(f.type) && !frame.fields.some(g => g.type === f.type));
    return {...frame, fields: [...frame.fields, ...fresh]};
  })};
}

function scopeMetrics(examples, variant) {
  let available = 0, known = 0;
  const fields = Object.fromEntries(target.map(type => [type, {gold: 0, attached: 0, proposed: 0}]));
  for (const {row, outputs} of examples) {
    const actual = outputs[variant].frames.filter(task);
    const gold = row.frames.filter(task);
    const matches = matchSpans(gold, actual);
    for (const [i, frame] of gold.entries()) {
      const predicted = actual[matches.get(i)];
      available += Number(Boolean(predicted));
      known++;
      for (const f of frame.fields) if (fields[f.type]) {
        fields[f.type].gold += 1;
        fields[f.type].attached += Number(Boolean(predicted?.fields.some(g => exact(f, g))));
      }
    }
    for (const frame of actual) for (const f of frame.fields) if (fields[f.type]) fields[f.type].proposed += 1;
  }
  return {matchedTasks: [available, known], fields};
}

const inputs = {prospective: readRows(primary), main: old.examples.map(e => e.row), regression: readRows(regression)};
const sets = {}, result = {};
for (const [name, rows] of Object.entries(inputs)) {
  const run = preds.eval[name].rows;
  if (run.length !== rows.length) throw Error("Mismatched task field suite length");
  sets[name] = rows.map((row, i) => {
    const entry = run[i];
    if (entry.id !== row.id || entry.text !== row.text) throw Error("Mismatched task frame input");
    const outputs = {Claude: {frames: [], starts: [], ms: 0}, Segment: {...entry.baseline, ms: 0},
      "Task-Conditioned": {...entry.frameFields, ms: 0}, "Fill-Missing": {...supplement(entry.baseline, entry.frameFields), ms: 0}};
    for (const mode of modes) for (const frame of outputs[mode].frames) {
      if (!valid(row.text, frame.span) || frame.fields.some(field => !valid(row.text, field) ||
        field.s < frame.span.s || field.e > frame.span.e)) throw Error("Invalid task-owned evidence: " + row.id);
    }
    const measures = Object.fromEntries(Object.entries(outputs).map(([key, output]) => [key, measure(row, output)]));
    return {id: row.id, group: row.group, row, outputs, measures};
  });
  result[name] = Object.fromEntries(modes.map(mode => {
    const m = counts(sets[name], mode);
    return [mode, {actionObject: m.actions, condition: m.condition, fieldOwners: m.fields.owned,
      invalidEvidence: m.invalidEvidence, ...scopeMetrics(sets[name], mode)}];
  }));
}
const lineage = {weights: preds.recipe.checkpoint, modelInput: preds.recipe.base, data: preds.recipe.corpus,
  prospect: fingerprint, main: old.hash, regression: sha(regression)};
writeFileSync(out, gzipSync(JSON.stringify({lineage, sets, result}) + "\n"));
writeFileSync(metrics, JSON.stringify({lineage, result}, null, 2) + "\n");
console.log(JSON.stringify(result));
