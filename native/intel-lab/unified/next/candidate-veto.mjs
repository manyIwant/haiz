import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { counts, measure } from "../../fusion/metrics.mjs";
import { matchSpans } from "../../r7/scoring.mjs";
import { overlap, similarity, valid } from "../../../web/src/intel/fusion/types.ts";
import { changeCue, uncertainty } from "../../../web/src/intel/fusion/adapters.ts";

const protectedRoles = new Set(["negation", "completed_exemption", "conditional_exemption", "uncertain", "defer", "cancel", "reschedule"]);
const negation = /不要|暂不|不用|不必|无需|无须|不准|不许|先别|也别|先不|免交|免领|勿|先缓/u;
const conditional = /如果|要是|假如|只有|只要|的话|才可以|才能/u;
const retrospective = /原来|后来|刚才|昨天|已经|完了|本来|之前是|发现|结果/u;
const imperative = /请|记得|务必|各组|今天|明天|后天|截止|要交|要带/u;
const source = ["official", "peer", "unknown"];
const task = f => f.role === "task";
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const read = path => JSON.parse(gunzipSync(readFileSync(path)));
const canon = text => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function features(raw, row, index, output, core) {
  const frame = output.frames[index];
  const {span} = frame;
  const left = raw.slice(0, span.s).split(/[，,。；;！!？?\n]/u).at(-1).slice(-20);
  const near = left + span.text;
  const value = {};
  for (const role of ["task", ...protectedRoles, "requirement", "shared_object"]) {
    value["core-" + role] = Math.max(0, ...core.frames.filter(f => f.role === role).map(f => similarity(f.span, span)));
  }
  for (const type of ["action", "object", "time", "condition", "negative", "audience", "requirement", "target"]) {
    const fields = frame.fields.filter(f => f.type === type && valid(raw, f));
    value["field-" + type] = Number(fields.length > 0);
    value["confidence-" + type] = Math.max(0, ...fields.map(f => Number.isFinite(f.confidence) ? f.confidence : 0));
  }
  Object.assign(value, {
    ["source-" + (source.includes(row.sender) ? row.sender : "unknown")]: 1,
    "length-message": Math.min(raw.length, 120) / 120,
    "length-frame": Math.min(span.e - span.s, 80) / 80,
    "relative-position": span.s / Math.max(1, raw.length),
    "relative-length": (span.e - span.s) / Math.max(1, raw.length),
    "structure-count": Math.min(4, output.frames.length) / 4,
    "task-count": Math.min(4, output.frames.filter(task).length) / 4,
    "frame-confidence": Number.isFinite(frame.confidence) ? frame.confidence : 0,
    "local-negation": Number(negation.test(near)),
    "local-condition": Number(conditional.test(near)),
    "local-uncertainty": Number(uncertainty.test(near)),
    "local-change": Number(changeCue.test(near)),
    "local-retrospective": Number(retrospective.test(near)),
    "local-imperative": Number(imperative.test(near)),
    "message-negation": Number(negation.test(raw)),
    "message-uncertainty": Number(uncertainty.test(raw)),
    "message-change": Number(changeCue.test(raw)),
    "message-retrospective": Number(retrospective.test(raw)),
  });
  const text = [...canon(span.text)];
  for (const n of [1, 2]) for (let i = 0; i + n <= text.length; i++) {
    value["char/" + text.slice(i, i + n).join("")] = 1;
  }
  return value;
}

function candidates(entry, name) {
  const {row, outputs} = entry;
  const output = outputs[name];
  const ids = output.frames.flatMap((frame, index) => task(frame) ? [index] : []);
  const gold = row.frames.filter(task);
  const matched = new Set([...matchSpans(gold, ids.map(i => output.frames[i])).values()].map(i => ids[i]));
  return ids.flatMap(index => {
    const frame = output.frames[index];
    const referenced = output.frames.some((f, i) => i !== index && (f.parent === index || f.time?.owner === index ||
      f.action?.owner === index || f.semanticTimes?.some(t => t.owner === index)));
    if (referenced || frame.parent != null || !valid(row.text, frame.span)) return [];
    const safetyRisk = row.frames.some(f => protectedRoles.has(f.role) && overlap(frame.span, f) >= (f.e - f.s) * .5);
    return [{index, risk: safetyRisk && !matched.has(index), keep: matched.has(index),
      features: features(row.text, row, index, output, outputs.Claude)}];
  });
}

function comparison(examples, name, model) {
  const changes = [];
  const switched = "Candidate-Veto";
  const rows = examples.map(entry => {
    const {row, outputs} = entry;
    const original = outputs[name];
    const items = candidates(entry, name);
    const scores = items.map(item => {
      const logit = Object.entries(item.features).reduce((score, [key, value]) => score + (model.weights[key] ?? 0) * value,
        model.intercept);
      return {index: item.index, logit, matched: item.keep, highRisk: item.risk};
    });
    const rejected = scores.filter(item => item.logit < model.threshold);
    const reason = "事项独立证据不足，保留原文待核对";
    const frames = original.frames.map((f, i) => rejected.some(r => r.index === i) ? {...f, role: "uncertain", reviewReason: reason} : f);
    const revised = {...original, name: switched, frames};
    const measures = {Claude: measure(row, outputs.Claude), [name]: measure(row, original), [switched]: measure(row, revised)};
    if (rejected.length) changes.push(row.id);
    const review = entry.student?.[name]?.status.needsHuman ?? entry.needsReview?.[name] ?? entry.needsReview;
    return {id: row.id, group: row.group, row, outputs: {Claude: outputs.Claude, [name]: original, [switched]: revised},
      measures, scores, rejected, needsReview: {[name]: Boolean(review), [switched]: Boolean(review || rejected.length)}};
  });
  const baselineCorrect = rows.filter(r => r.measures[name].value.complete);
  const metrics = Object.fromEntries([name, switched].map(key => {
    const score = counts(rows, key);
    const retained = baselineCorrect.filter(r => r.measures[key].value.complete);
    return [key, {complete: score.complete, strict: score.labelComplete, task: score.task,
      highRisk: rows.filter(r => r.measures[key].value.highRisk > 0).length, invalidEvidence: score.invalidEvidence,
      condition: score.condition, actions: score.actions, needsReview: rows.filter(r => r.needsReview[key]).length,
      retained: [retained.length, baselineCorrect.length]}];
  }));
  return {rows, metrics, changes};
}

const [mode, ...args] = process.argv.slice(2);
if (mode === "features" && args.length === 2) {
  const [capture, output] = args;
  const input = read(capture);
  const rows = input.examples.map(entry => ({id: entry.row.id, group: entry.row.group, split: entry.row.split,
    normalized: canon(entry.row.text), candidates: candidates(entry, "Expanded")}));
  writeFileSync(output, JSON.stringify({hash: input.hash, meta: input.meta, capture: digest(readFileSync(capture)), rows}) + "\n");
} else if (mode === "score" && args.length === 6) {
  const [checkpoint, archive, prospective, windowArchive, output, metrics] = args;
  const model = JSON.parse(readFileSync(checkpoint));
  const baseline = read(archive);
  const main = "Condition-Linker-Merge-Combined";
  const fresh = read(prospective);
  const window = read(windowArchive);
  if (model.meta.r9 !== baseline.meta.r9 || model.meta.clause !== baseline.meta.clause ||
      Object.entries(model.meta).some(([k, v]) => v !== fresh.meta[k]) ||
      fresh.hash !== "b83464d8c6cdd1ce343e0920d6df4c0f80c7b8faff66c16207aae044b193408c" ||
      model.corpus === fresh.hash || window.lineage.r9 !== model.meta.r9 || window.lineage.clause !== model.meta.clause) {
    throw Error("Candidate veto evaluation lineage mismatch");
  }
  const sets = {prospective: comparison(fresh.examples, "Expanded", model),
    main: comparison(baseline.examples, main, model),
    regression: comparison(baseline.regression.examples, main, model),
    window: comparison(window.sets.prospective, "Unified", model)};
  const summary = Object.fromEntries(Object.entries(sets).map(([key, {metrics, changes}]) => [key, {metrics, changes}]));
  const result = {checkpoint: digest(readFileSync(checkpoint)), prospective: fresh.hash, summary};
  writeFileSync(output, gzipSync(JSON.stringify({...result, sets}) + "\n"));
  writeFileSync(metrics, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(summary));
} else {
  throw Error("Usage: candidate-veto features CAPTURE.gz FEATURES.json | score CHECKPOINT.json MAIN.gz PROSPECTIVE.gz WINDOW.gz OUT.gz METRICS.json");
}
