import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { matchSpans } from "../../r7/scoring.mjs";
import { counts, measure } from "../../fusion/metrics.mjs";
import { valid } from "../../../web/src/intel/fusion/types.ts";

const task = frame => frame.role === "task";
const target = ["action", "object", "condition"];
const read = file => JSON.parse(gunzipSync(readFileSync(file)));
const exact = (a, b) => a.s === b.s && a.e === b.e && a.type === b.type;
const best = "Condition-Linker-Merge-Combined";
const sha = input => createHash("sha256").update(input).digest("hex");

function agree(joint, factorized) {
  return joint.frames.filter(task).flatMap(frame => {
    const partner = factorized.frames.find(f => task(f) && exact(f.span, frame.span));
    if (!partner) return [];
    const fields = frame.fields.filter(field => partner.fields.some(f => exact(f, field)));
    return ["action", "object"].every(type => fields.some(f => f.type === type)) ? [{...frame, fields}] : [];
  });
}

function diagnose(row, outputs) {
  const gold = row.frames.filter(task);
  const matches = Object.fromEntries(Object.entries(outputs).map(([name, out]) => {
    const frames = out.frames.filter(task);
    return [name, {frames, matched: matchSpans(gold, frames), evidence: out.rawFields ?? []}];
  }));
  return gold.map((frame, i) => {
    const fields = frame.fields.filter(f => target.includes(f.type));
    const predictors = Object.fromEntries(Object.entries(matches).map(([name, {frames, matched, evidence}]) => {
      const prediction = frames[matched.get(i)];
      const found = (type, pool) => fields.some(f => f.type === type && pool.some(p => exact(p, f)));
      const hasActionObject = fields.some(f => f.type === "action") && fields.some(f => f.type === "object");
      return [name, {matched: Boolean(prediction), actionObject: hasActionObject &&
        ["action", "object"].every(type => found(type, prediction?.fields ?? [])),
        rawActionObject: hasActionObject && ["action", "object"].every(type => found(type, evidence)),
        condition: fields.some(f => f.type === "condition") && found("condition", prediction?.fields ?? [])}];
    }));
    return {s: frame.s, e: frame.e, text: row.text.slice(frame.s, frame.e), predictors};
  });
}

function summary(rows, names) {
  const result = {};
  const missed = rows.flatMap(row => row.coverage.filter(gold => !gold.predictors.Baseline.matched));
  for (const name of names) {
    const metric = counts(rows, name);
    const pool = missed.map(gold => gold.predictors[name]);
    result[name] = {complete: metric.complete, strict: metric.labelComplete, tasks: metric.task, actions: metric.actions,
      conditions: metric.condition, invalidEvidence: metric.invalidEvidence,
      highRisk: rows.filter(row => row.measures[name].value.highRisk > 0).length,
      baselineMissingMatched: pool.filter(o => o.matched).length,
      baselineMissingExactActionObject: pool.filter(o => o.actionObject).length,
      baselineMissingRawActionObject: pool.filter(o => o.rawActionObject).length,
      baselineMissingExactCondition: pool.filter(o => o.condition).length};
  }
  return {messages: rows.length, baselineMissing: missed.length, results: result};
}

const [predictionFile, primaryFile, frozenArchive, primaryCapture, output, metrics] = process.argv.slice(2);
if (!metrics) throw Error("Usage: score-sequence PREDICTIONS.gz PROSPECTIVE.jsonl MAIN.gz PROSPECTIVE_CAPTURE.gz OUT.gz METRICS.json");
const prediction = read(predictionFile);
const archive = read(frozenArchive);
const reference = read(primaryCapture);
if (prediction.suiteHashes.main !== archive.hash || prediction.suiteHashes.prospective !== reference.hash ||
    reference.hash !== sha(readFileSync(primaryFile)) || reference.meta.r9 !== archive.meta.r9 ||
    reference.meta.clause !== archive.meta.clause) throw Error("Sequence study input lineage differs");

function score(examples, baselineName, preds) {
  if (examples.length !== preds.length) throw Error("Sequence output count differs");
  return examples.map((entry, index) => {
    const {row} = entry;
    const p = preds[index];
    if (row.text !== p.text || row.id !== p.id) throw Error("Sequence output row differs: " + row.id);
    const agreement = agree(p.outputs.joint, p.outputs.factorized);
    const outputs = {Claude: entry.outputs.Claude, Baseline: entry.outputs[baselineName],
      ...Object.fromEntries(Object.entries(p.outputs).map(([name, result]) => [name, {...result, name, ms: 0}])),
      agreement: {name: "agreement", frames: agreement, starts: agreement.slice(1).map(f => f.span.s), ms: 0}};
    for (const name of ["joint", "factorized"]) {
      const out = outputs[name];
      if ([...out.rawFields, ...out.frames.map(f => f.span)].some(span => !valid(row.text, span))) {
        throw Error("Sequence evidence does not match raw text: " + row.id);
      }
    }
    const measures = Object.fromEntries(Object.entries(outputs).map(([name, out]) => [name, measure(row, out)]));
    return {id: row.id, group: row.group, row, outputs, measures, coverage: diagnose(row, outputs)};
  });
}
const sets = {
  prospective: score(reference.examples, "Expanded", prediction.outputs.prospective),
  main: score(archive.examples, best, prediction.outputs.main),
};
const lineage = {data: prediction.suiteHashes, corpus: prediction.corpus, predictions: sha(readFileSync(predictionFile)),
  mainBaseline: sha(readFileSync(frozenArchive)), prospectiveBaseline: sha(readFileSync(primaryCapture))};
const results = Object.fromEntries(Object.entries(sets).map(([name, rows]) =>
  [name, summary(rows, ["Baseline", "joint", "factorized", "agreement"])]));
writeFileSync(metrics, JSON.stringify({lineage, results}, null, 2) + "\n");
writeFileSync(output, gzipSync(JSON.stringify({lineage, results, sets}) + "\n"));
console.log(JSON.stringify(results, null, 2));
