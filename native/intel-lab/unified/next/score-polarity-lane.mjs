import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { counts, measure } from "../../fusion/metrics.mjs";
import { matchSpans } from "../../r7/scoring.mjs";
import { overlap, valid } from "../../../web/src/intel/fusion/types.ts";

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const read = path => JSON.parse(gunzipSync(readFileSync(path)));
const prior = "Condition-Linker-Merge-Combined";
const pattern = /先不要|不要|不用|不必|无需|无须|不准|不许|禁止|先别|也别|暂且别|请勿|勿|暂不|暂缓|暂停|先缓|先搁|免做|免交|免领|免写/gu;
const contextCue = /写着|印着|标着|引号|提示语|原来说|后来|原话|别人说|有人说|听说/u;
const quotes = /「[^」]*」|『[^』]*』|“[^”]*”|‘[^’]*’|《[^》]*》|"[^"]*"/gu;
const isTask = frame => frame.role === "task";
const guarded = new Set(["negation", "defer", "conditional_exemption", "completed_exemption"]);

function supported(raw, out, predicted) {
  const tasks = out.frames.flatMap((frame, index) => isTask(frame) ? [index] : []);
  const quoteRanges = [...raw.matchAll(quotes)].map(match => ({s: match.index, e: match.index + match[0].length}));
  return predicted.scopes.flatMap(scope => {
    if (!valid(raw, scope) || contextCue.test(scope.text)) return [];
    const markers = [...scope.text.matchAll(pattern)].map(match => ({
      s: scope.s + match.index, e: scope.s + match.index + match[0].length, text: match[0],
    })).filter(marker => !quoteRanges.some(range => overlap(marker, range)));
    if (!markers.length) return [];
    const intersects = tasks.filter(i => overlap(out.frames[i].span, scope) > 0);
    if (intersects.length !== 1) return [];
    const [index] = intersects;
    const frame = out.frames[index];
    if (frame.parent != null || frame.change || frame.sharedTime || !valid(raw, frame.span) ||
      frame.fields.some(f => f.type === "condition" && markers.every(marker => overlap(marker, f))) ||
      out.frames.some((f, i) => i !== index && (f.parent === index || f.time?.owner === index ||
        f.action?.owner === index || f.semanticTimes?.some(t => t.owner === index)))) return [];
    const size = overlap(scope, frame.span);
    return [{index, scope, markers, taskCoverage: size / (frame.span.e - frame.span.s),
      scopeCoverage: size / (scope.e - scope.s)}];
  });
}

function attach(examples, predictions, name) {
  if (examples.length !== predictions.length) throw Error("Polarity candidate count differs");
  return examples.map(({row, outputs, student, needsReview}, i) => {
    const predicted = predictions[i];
    if (predicted.id !== row.id || predicted.text !== row.text) throw Error("Polarity candidate row differs: " + row.id);
    const control = outputs[name];
    return {id: row.id, group: row.group, row, control, Claude: outputs.Claude, predicted,
      evidence: supported(row.text, control, predicted), baseline: measure(row, control),
      needsReview: Boolean(student?.[name]?.status.needsHuman ?? needsReview)};
  });
}

function apply(examples, confidence, coverage) {
  return examples.map(entry => {
    const blocked = entry.evidence.filter(e => e.scope.confidence >= confidence &&
      e.taskCoverage >= coverage && e.scopeCoverage >= .55);
    const indexes = new Set(blocked.map(e => e.index));
    const frames = indexes.size ? entry.control.frames.map((f, i) => indexes.has(i) ?
      {...f, role: "uncertain", reviewReason: "否定或豁免覆盖这个建议，保留原文待核对"} : f) : entry.control.frames;
    const candidate = {...entry.control, frames};
    const outputs = {Claude: entry.Claude, Control: entry.control, Candidate: candidate};
    const measures = {Claude: measure(entry.row, entry.Claude), Control: entry.baseline,
      Candidate: indexes.size ? measure(entry.row, candidate) : entry.baseline};
    return {id: entry.id, group: entry.group, row: entry.row, outputs, measures, evidence: entry.evidence,
      blocked, predicted: entry.predicted, review: {Control: entry.needsReview, Candidate: entry.needsReview || indexes.size > 0}};
  });
}

function summary(rows, name) {
  const m = counts(rows, name);
  const base = rows.filter(r => r.measures.Control.value.complete);
  return {complete: m.complete, strict: m.labelComplete, task: m.task, invalidEvidence: m.invalidEvidence,
    highRisk: rows.filter(r => r.measures[name].value.highRisk).length,
    falseSuppressions: rows.reduce((n, row) => n + row.measures[name].value.falseSuppression, 0),
    retained: [base.filter(r => r.measures[name].value.complete).length, base.length],
    matchedLost: rows.reduce((n, row) => n + Math.max(0, row.measures.Control.value.tp - row.measures[name].value.tp), 0),
    needsReview: rows.filter(e => e.review[name]).length};
}

const [phase, ...args] = process.argv.slice(2);
if (phase === "calibrate" && args.length === 4) {
  const [captureFile, originalFile, revisedFile, out] = args;
  const capture = read(captureFile);
  const data = capture.examples.filter(e => ["dev", "holdout"].includes(e.row.split));
  const settings = [];
  const lineage = {};
  let controls;
  for (const [name, file] of [["original", originalFile], ["contrasts", revisedFile]]) {
    const predictions = read(file);
    lineage[name] = predictions.model;
    const aligned = attach(data, predictions.eval.calib.predictions, "Expanded");
    controls ??= summary(apply(aligned, 2, 1), "Control");
    for (const confidence of [.25, .45, .65, .80]) for (const coverage of [.65, .80, .92]) {
      const rows = apply(aligned, confidence, coverage);
      settings.push({name, confidence, coverage, ...summary(rows, "Candidate"),
        changed: rows.filter(row => row.blocked.length).map(r => r.id)});
    }
  }
  const options = settings.filter(m => m.matchedLost === 0 && m.retained[0] === m.retained[1] &&
    m.invalidEvidence === controls.invalidEvidence && m.highRisk <= controls.highRisk &&
    (m.highRisk < controls.highRisk || m.task.fp < controls.task.fp));
  options.sort((a, b) => a.highRisk - b.highRisk || a.task.fp - b.task.fp || b.strict - a.strict ||
    b.confidence - a.confidence || b.coverage - a.coverage);
  const selected = options[0] ? {name: options[0].name, confidence: options[0].confidence, coverage: options[0].coverage} :
    {name: "control", confidence: 2, coverage: 1};
  const lock = {selected, settings, controls, meta: capture.meta, data: data.length, lineage, capture: sha(readFileSync(captureFile))};
  writeFileSync(out, JSON.stringify(lock, null, 2) + "\n");
  console.log(JSON.stringify({selected, qualifying: options.length, baseline: controls}));
} else if (phase === "score" && (args.length === 7 || args.length === 8)) {
  const [lockFile, originalFile, revisedFile, freshFile, archiveFile, out, metrics,
    expected = "06a09c9aa670a9a9c63c61fa0b258e4046e201f7455209cf12ff64914191b13e"] = args;
  const lock = JSON.parse(readFileSync(lockFile));
  const models = {original: read(originalFile), contrasts: read(revisedFile)};
  const spec = models[lock.selected.name] ?? models.contrasts;
  const fresh = read(freshFile), archive = read(archiveFile);
  if (Object.entries(lock.lineage).some(([name, model]) => models[name].model !== model) ||
    Object.entries(lock.meta).some(([k, v]) => fresh.meta[k] !== v) || lock.meta.r9 !== archive.meta.r9 ||
    lock.meta.clause !== archive.meta.clause || spec.eval.main.hash !== archive.hash ||
    spec.eval.prospective.hash !== fresh.hash || fresh.hash !== expected) {
    throw Error("Unexpected polarity model or fixture");
  }
  const lineage = {lock: sha(readFileSync(lockFile)), weights: spec.model, prospective: fresh.hash, main: archive.hash};
  const arch = {prospective: [fresh.examples, "Expanded"], main: [archive.examples, prior],
    regression: [archive.regression.examples, prior]};
  const sets = {};
  const result = {};
  for (const [name, [examples, source]] of Object.entries(arch)) {
    const rows = apply(attach(examples, spec.eval[name].predictions, source), lock.selected.confidence, lock.selected.coverage);
    sets[name] = rows;
    result[name] = {baseline: summary(rows, "Control"), candidate: summary(rows, "Candidate"),
      changed: rows.filter(row => row.blocked.length).map(r => r.id),
      proposed: Object.fromEntries(Object.entries(models).map(([key, model]) => {
        const matches = attach(examples, model.eval[name].predictions, source);
        const scopes = matches.map(e => {
          const gold = e.row.frames.filter(f => guarded.has(f.role));
          const predicted = e.predicted.scopes;
          const pairs = matchSpans(gold, predicted);
          return {gold: gold.length, predicted: predicted.length, matched: pairs.size,
            roleMatched: [...pairs].filter(([g, p]) => gold[g].role === predicted[p].type).length};
        });
        const totals = Object.fromEntries(["gold", "predicted", "matched", "roleMatched"].map(k =>
          [k, scopes.reduce((n, e) => n + e[k], 0)]));
        return [key, {...totals, eligible: matches.reduce((n, e) => n + e.evidence.length, 0),
          activeHighRisk: matches.filter(e => e.baseline.value.falseSuppression && e.evidence.length).length}];
      }))};
  }
  writeFileSync(out, gzipSync(JSON.stringify({lineage, selected: lock.selected, sets, result}) + "\n"));
  writeFileSync(metrics, JSON.stringify({lineage, selected: lock.selected, result}, null, 2) + "\n");
  console.log(JSON.stringify(result));
} else {
  throw Error("Usage: score-polarity-lane calibrate CAPTURE OLD_PRED NEW_PRED LOCK | score LOCK OLD_PRED NEW_PRED FRESH MAIN OUT METRICS [FRESH_SHA]");
}
