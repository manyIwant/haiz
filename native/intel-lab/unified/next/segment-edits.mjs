import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { counts, measure } from "../../fusion/metrics.mjs";
import {changed, editCandidates, selectEdit} from "../../../web/src/intel/unified/segment-routing.mjs";

const best = "Condition-Linker-Merge-Combined";
const sha = contents => createHash("sha256").update(contents).digest("hex");
const read = path => JSON.parse(gunzipSync(readFileSync(path)));
function aligned(examples, predicted, base, splice = false) {
  if (examples.length !== predicted.length) throw Error("Edit prediction count differs");
  return examples.map((entry, i) => {
    const p = predicted[i];
    const {row, outputs} = entry;
    if (p.id !== row.id || p.text !== row.text) throw Error("Edit input differs: " + row.id);
    const source = outputs[base];
    const start = measure(row, source);
    const available = editCandidates(row, source, outputs.Claude, p.plans, splice);
    const edits = available.map(edit => {
      const result = changed(source, edit);
      const stop = measure(row, result);
      return {...edit, result, stop};
    });
    const review = Boolean(entry.student?.[base]?.status.needsHuman ?? entry.needsReview);
    return {id: row.id, group: row.group, row, source, Claude: outputs.Claude, edits, start, review};
  });
}

function residual(examples, candidate, control, stable, name, baseline) {
  if (control.eval[name].hash !== candidate.eval[name].hash || control.head !== stable.head || control.r9 !== candidate.r9 ||
      control.encoder !== stable.encoder || control.encoder !== candidate.encoder || !candidate.splice) {
    throw Error("The locked upstream route and local splice data differ");
  }
  const original = aligned(examples, control.eval[name].rows, baseline);
  return aligned(examples, candidate.eval[name].rows, baseline, candidate.splice).map((row, i) => {
    const upstream = original[i];
    const {selected} = selectEdit(upstream.edits, stable);
    if (selected < 0) return {...row, edits: row.edits.filter(e => e.type === "splice")};
    const {result, stop} = upstream.edits[selected];
    return {...row, source: result, start: stop, edits: [], review: true};
  });
}

const compact = ({value}) => ({tp: value.tp, fp: value.fp, fn: value.fn, highRisk: value.highRisk,
  complete: value.complete, strict: value.labelComplete, invalidEvidence: value.invalidEvidence});

function evaluate(rows, model, threshold) {
  const adjusted = "Local-Edit";
  const data = rows.map(entry => {
    const {scores, selected} = selectEdit(entry.edits, model, threshold);
    const edit = entry.edits[selected];
    const outputs = {Claude: entry.Claude, Baseline: entry.source, [adjusted]: edit?.result ?? entry.source};
    const measures = {Claude: measure(entry.row, entry.Claude), Baseline: entry.start, [adjusted]: edit?.stop ?? entry.start};
    return {id: entry.id, group: entry.group, row: entry.row, outputs, measures,
      edits: entry.edits.map(({result, stop, ...value}, i) => ({...value, measures: compact(stop), logit: scores[i]})),
      selected, needsReview: {Baseline: entry.review, [adjusted]: entry.review || Boolean(edit)}};
  });
  const good = data.filter(e => e.measures.Baseline.value.complete);
  const summary = Object.fromEntries(["Baseline", adjusted].map(name => {
    const m = counts(data, name);
    return [name, {complete: m.complete, strict: m.labelComplete, task: m.task,
      highRisk: data.filter(e => e.measures[name].value.highRisk > 0).length, invalidEvidence: m.invalidEvidence,
      condition: m.condition, actionObject: m.actions,
      retained: [good.filter(e => e.measures[name].value.complete).length, good.length],
      needsReview: data.filter(e => e.needsReview[name]).length}];
  }));
  return {data, summary, changed: data.filter(e => e.selected >= 0).map(e => e.id)};
}

const [mode, ...args] = process.argv.slice(2);
if ((mode === "features" && args.length === 3) || (mode === "residual-features" && args.length === 5)) {
  const [candidateFile, baselineFile, output, controlFile, stableFile] = args;
  const candidate = read(candidateFile), baseline = read(baselineFile);
  if (candidate.eval.dev.hash !== baseline.hash || candidate.r9 !== baseline.meta.r9) throw Error("Development lineage differs");
  const control = controlFile ? read(controlFile) : null;
  const stableBytes = stableFile ? readFileSync(stableFile) : null;
  const entries = control ? residual(baseline.examples, candidate, control, JSON.parse(stableBytes), "dev", "Expanded") :
    aligned(baseline.examples, candidate.eval.dev.rows, "Expanded", candidate.splice);
  const rows = entries.map(entry => ({
    id: entry.id, group: entry.group, split: entry.row.split, evidence: compact(entry.start),
    edits: entry.edits.map(edit => ({features: edit.features, allowed: edit.allowed, result: compact(edit.stop)})),
  }));
  const state = {featuresSource: sha(readFileSync(baselineFile)), data: baseline.hash, meta: baseline.meta,
    head: candidate.head, encoder: candidate.encoder, rows, ...(candidate.splice ? {splice: candidate.splice} : {}), ...(control ? {residual: sha(stableBytes)} : {})};
  writeFileSync(output, JSON.stringify(state) + "\n");
} else if ((mode === "score" && (args.length === 6 || args.length === 7)) ||
    (["residual-score", "residual-transfer-score"].includes(mode) && args.length === 9)) {
  const [candidateFile, modelFile, initialFile, archiveFile, output, metrics,
    expected="0558f62320c08c7104335dfadc32161d3fb81d3eb800980f48cf8c44f22ce330", controlFile, stableFile] = args;
  const candidate = read(candidateFile), model = JSON.parse(readFileSync(modelFile));
  const initial = read(initialFile), fixed = read(archiveFile);
  const control = controlFile ? read(controlFile) : null;
  const stableBytes = stableFile ? readFileSync(stableFile) : null;
  const spliceMatches = mode === "residual-transfer-score" ?
    candidate.splice === "protect-attachments" && model.splice === true :
    (candidate.splice ?? false) === (model.splice ?? false);
  if (candidate.eval.prospective.hash !== initial.hash || candidate.eval.main.hash !== fixed.hash ||
      candidate.eval.dev.hash !== model.data || candidate.head !== model.head || candidate.encoder !== model.encoder ||
      !spliceMatches || (stableBytes ? sha(stableBytes) : undefined) !== model.residual ||
      candidate.r9 !== model.meta.r9 || fixed.meta.r9 !== model.meta.r9 || fixed.meta.clause !== model.meta.clause ||
      Object.entries(model.meta).some(([k, v]) => v !== initial.meta[k]) ||
      initial.hash !== expected) {
    throw Error("Local-edit evaluation lineage differs");
  }
  const references = {prospective: [initial.examples, "Expanded"], main: [fixed.examples, best],
    regression: [fixed.regression.examples, best]};
  const sets = {};
  const summary = {};
  for (const [name, [examples, baseline]] of Object.entries(references)) {
    const entries = control ? residual(examples, candidate, control, JSON.parse(stableBytes), name, baseline) :
      aligned(examples, candidate.eval[name].rows, baseline, candidate.splice);
    const comparison = evaluate(entries, model, model.threshold);
    sets[name] = comparison.data;
    summary[name] = {metrics: comparison.summary, changed: comparison.changed,
      candidates: comparison.data.reduce((n, e) => n + e.edits.length, 0)};
  }
  const lineage = {head: candidate.head, encoder: candidate.encoder, model: sha(readFileSync(modelFile)),
    prospective: initial.hash, main: fixed.hash, ...(candidate.field ? {actionObjectHead: candidate.field} : {}), ...(candidate.splice ? {splice: candidate.splice} : {}),
    ...(model.residual ? {residualAgainst: model.residual} : {}),
    ...(mode === "residual-transfer-score" ? {transferFrom: model.splice} : {})};
  writeFileSync(output, gzipSync(JSON.stringify({lineage, summary, sets}) + "\n"));
  writeFileSync(metrics, JSON.stringify({lineage, summary}, null, 2) + "\n");
  console.log(JSON.stringify(summary));
} else {
  throw Error("Usage: segment-edits features CANDIDATES.gz DEV_CAPTURE.gz FEATURES.json | score CANDIDATES.gz MODEL.json FRESH.gz MAIN.gz OUT.gz METRICS.json [FRESH_SHA]. For residual-features, residual-score and residual-transfer-score append CONTROL.gz LOCKED_MODEL.json.");
}
