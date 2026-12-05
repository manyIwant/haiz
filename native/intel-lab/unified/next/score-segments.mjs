import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { counts, measure } from "../../fusion/metrics.mjs";
import { matchSpans } from "../../r7/scoring.mjs";
import { valid } from "../../../web/src/intel/fusion/types.ts";

const [candidateFile, freshFile, archiveFile, output, metrics,
  expected = "140df63d4da73521d654329b15163bfcafd52d119fe6d53567f4c6cdff96da96"] = process.argv.slice(2);
if (!metrics) throw Error("Usage: score-segments SEGMENT_PREDICTIONS.gz FRESH_CAPTURE.gz ARCHIVE.gz OUT.gz METRICS.json [FRESH_SHA]");

const read = path => JSON.parse(gunzipSync(readFileSync(path)));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const predictions = read(candidateFile);
const capture = read(freshFile);
const archive = read(archiveFile);
const best = "Condition-Linker-Merge-Combined";
const task = frame => frame.role === "task";
const exact = (a, b) => a.s === b.s && a.e === b.e && a.type === b.type;
if (predictions.recipe.r9 !== capture.meta.r9 || predictions.recipe.r9 !== archive.meta.r9 ||
  predictions.recipe.suites.prospective !== capture.hash || predictions.recipe.suites.main !== archive.hash ||
  capture.hash !== expected ||
  capture.meta.clause !== archive.meta.clause) throw Error("Segment-study lineage differs");

function matches(row, plan) {
  if (plan.frames.some(f => !valid(row.text, f.span) || f.fields.some(field => !valid(row.text, field)))) {
    throw Error("Segment output has invalid evidence: " + row.id);
  }
  const tasks = plan.frames.filter(task);
  const pairing = matchSpans(row.frames.filter(task), tasks);
  return new Map([...pairing].map(([gold, actual]) => [gold, tasks[actual]]));
}

function comparison(examples, name, predicted) {
  if (examples.length !== predicted.length) throw Error("Unexpected segment response count");
  return examples.map((entry, index) => {
    const {row, outputs} = entry;
    const proposal = predicted[index];
    if (row.id !== proposal.id || row.text !== proposal.text || !proposal.plans.length) {
      throw Error("Unexpected segment response " + row.id);
    }
    const baseline = outputs[name];
    const plan = proposal.plans[0];
    const alternatives = [baseline, ...proposal.plans].map(out => matches(row, out));
    const coverage = row.frames.filter(task).map((frame, i) => {
      const decoded = alternatives.slice(1).flatMap(m => m.has(i) ? [m.get(i)] : []);
      const matchesField = type => frame.fields.some(f => f.type === type);
      const owns = (output, type) => frame.fields.some(f => f.type === type && output.fields.some(e => exact(f, e)));
      const actionObject = matchesField("action") && matchesField("object") &&
        decoded.some(p => owns(p, "action") && owns(p, "object"));
      return {s: frame.s, e: frame.e, text: row.text.slice(frame.s, frame.e), baseline: alternatives[0].has(i),
        top: alternatives[1].has(i), available: decoded.length > 0, actionObject,
        condition: decoded.some(p => owns(p, "condition"))};
    });
    const variants = {Claude: outputs.Claude, Baseline: baseline, "Semi-Markov": {...plan, ms: 0}};
    const measures = Object.fromEntries(Object.entries(variants).map(([key, out]) => [key, measure(row, out)]));
    return {id: row.id, group: row.group, row, outputs: variants, measures, coverage,
      plans: proposal.plans, planMeasures: proposal.plans.map(p => measure(row, p))};
  });
}

function summarize(rows) {
  const missing = rows.flatMap(row => row.coverage.filter(item => !item.baseline));
  const variants = Object.fromEntries(["Baseline", "Semi-Markov"].map(name => {
    const scoped = counts(rows, name);
    return [name, {complete: scoped.complete, strict: scoped.labelComplete, task: scoped.task,
      actionObject: scoped.actions, condition: scoped.condition, invalidEvidence: scoped.invalidEvidence,
      highRisk: rows.filter(row => row.measures[name].value.highRisk > 0).length}];
  }));
  return {messages: rows.length, variants, missing: missing.length,
    missingInTop: missing.filter(x => x.top).length, missingInBeam: missing.filter(x => x.available).length,
    missingWithExactActionObject: missing.filter(x => x.actionObject).length,
    missingWithExactCondition: missing.filter(x => x.condition).length,
    planOracleComplete: rows.filter(row => row.planMeasures.some(p => p.value.complete)).length,
    planOracleUnionWithBaseline: rows.filter(row => row.measures.Baseline.value.complete ||
      row.planMeasures.some(p => p.value.complete)).length};
}

const sets = {
  prospective: comparison(capture.examples, "Expanded", predictions.eval.prospective),
  main: comparison(archive.examples, best, predictions.eval.main),
  regression: comparison(archive.regression.examples, best, predictions.eval.regression),
};
const summary = Object.fromEntries(Object.entries(sets).map(([name, rows]) => [name, summarize(rows)]));
const lineage = {checkpoint: predictions.checkpoint, prediction: sha(readFileSync(candidateFile)),
  rawBaseline: sha(readFileSync(freshFile)), suiteHashes: predictions.recipe.suites, data: predictions.recipe.data};
writeFileSync(output, gzipSync(JSON.stringify({lineage, summary, sets}) + "\n"));
writeFileSync(metrics, JSON.stringify({lineage, summary}, null, 2) + "\n");
console.log(JSON.stringify(summary));
