import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { loadClause } from "../../r6/ort.mjs";
import { counts, measure } from "../../fusion/metrics.mjs";
import { makeContext } from "../../../web/src/intel/context.ts";
import { representTime } from "../../../web/src/intel/fields/time.ts";
import { changeCue, uncertainty } from "../../../web/src/intel/fusion/adapters.ts";
import { overlap, valid } from "../../../web/src/intel/fusion/types.ts";
import { assembleUnified, captureUnified, frozenUnifiedModules } from "../../../web/src/intel/unified/engine.ts";
import { agreedTasks } from "./sequence-consensus.mjs";

const base = "Expanded";
const withSequence = "Windowless-Recovery";
const best = "Condition-Linker-Merge-Combined";
const sha = content => createHash("sha256").update(content).digest("hex");
const read = path => JSON.parse(gunzipSync(readFileSync(path)));
const suppression = /先别|也别|不要|不得|不准|不许|不用|不必|无需|无须|不能|先缓|暂不|免(?:交|领|带|写|填|做)|没核实/u;
const condition = /如果|要是|假如|只有|只要|的话|才能|才可以/u;
const disallowedFields = new Set(["negative", "exemption", "target", "requirement"]);
const separators = /^[\s，,。；;、！？!?]*$/u;
const clauseBreak = /[\s，,。；;！？!?]/u;
const inside = (inner, outer) => inner.s >= outer.s && inner.e <= outer.e;
const overlapSet = (frames, candidate) => frames.flatMap((f, i) => overlap(f.span, candidate.span) ? [i] : []);

function eligible(raw, frame) {
  if (!valid(raw, frame.span) || suppression.test(frame.span.text) || frame.fields.some(f =>
      !valid(raw, f) || !inside(f, frame.span) || disallowedFields.has(f.type))) return false;
  const evidence = type => frame.fields.filter(f => f.type === type);
  const [trigger] = evidence("condition");
  const [action] = evidence("action");
  const [object] = evidence("object");
  return evidence("action").length === 1 && evidence("object").length === 1 && !overlap(action, object) &&
    evidence("condition").length <= 1 && (!condition.test(frame.span.text) || Boolean(trigger)) &&
    (!trigger || (!overlap(trigger, action) && !overlap(trigger, object))) && evidence("time").length <= 1;
}

function protectedFrame(frames, index) {
  const victim = frames[index];
  return victim.parent != null || victim.sharedTime || victim.change ||
    frames.some((frame, i) => i !== index && (frame.parent === index || frame.time?.owner === index ||
      frame.action?.owner === index || frame.semanticTimes?.some(t => t.owner === index)));
}

function taskFrame(frame, context, owner) {
  const clockField = frame.fields.find(f => f.type === "time");
  const clock = clockField ? representTime(clockField, context) : null;
  return {...frame, reviewReason: "原文动作和对象一致，需确认是否为独立事项",
    action: {evidence: frame.fields.find(f => f.type === "action"), owner},
    ...(clock ? {semanticTimes: [{value: clock, owner}],
      ...(clock.normalized?.start ? {time: {value: clock.normalized, evidence: clock.evidence, owner}} : {})} : {})};
}

function route(input, capture, prediction) {
  const {raw, source, context} = input;
  const candidates = agreedTasks(prediction.outputs);
  if (source !== "official" || uncertainty.test(raw) || changeCue.test(raw)) {
    return {capture, candidates, operations: [], sourceGated: true};
  }
  const frames = capture.deep.frames;
  const usable = candidates.filter(f => eligible(raw, f));
  const touched = new Map();
  const added = [];
  const operations = [];
  for (const candidate of usable) {
    if (suppression.test(raw.slice(Math.max(0, candidate.span.s - 10), candidate.span.s).split(clauseBreak).at(-1))) continue;
    const ids = overlapSet(frames, candidate);
    const boundedStart = candidate.span.s === 0 || clauseBreak.test(raw[candidate.span.s - 1]);
    const boundedEnd = candidate.span.e === raw.length || clauseBreak.test(raw[candidate.span.e]);
    if (!ids.length && boundedStart && boundedEnd) {
      added.push(candidate);
      operations.push({type: "add", span: candidate.span});
      continue;
    }
    const [index] = ids;
    const origin = frames[index];
    if (ids.length === 1 && origin.role === "uncertain" && origin.span.s === candidate.span.s &&
      origin.span.e === candidate.span.e && !protectedFrame(frames, index) && !suppression.test(origin.span.text)) {
      touched.set(index, [candidate]);
      operations.push({type: "recover", span: candidate.span});
    }
  }
  for (const [index, frame] of frames.entries()) {
    if (frame.role !== "task" || protectedFrame(frames, index) || frame.time || frame.semanticTimes?.length ||
        condition.test(frame.span.text) || suppression.test(frame.span.text) ||
        frame.fields.some(field => ["condition", "time", "audience"].includes(field.type))) continue;
    const parts = usable.filter(f => inside(f.span, frame.span) && f.fields.every(field => field.type !== "condition"));
    if (parts.length !== 2 || parts[0].span.s !== frame.span.s || parts[1].span.e !== frame.span.e ||
        parts[0].span.e > parts[1].span.s || !separators.test(raw.slice(parts[0].span.e, parts[1].span.s)) ||
        frame.fields.some(f => !parts.some(p => inside(f, p.span))) ||
        parts.some(f => overlapSet(frames, f).some(owner => owner !== index))) continue;
    touched.set(index, parts);
    operations.push({type: "split", span: frame.span, parts: parts.map(p => p.span)});
  }
  if (!operations.length) return {capture, candidates, operations};
  const ordered = [
    ...frames.flatMap((frame, index) => (touched.get(index) ?? [frame]).map((next, part) =>
      ({frame: next, old: part === 0 ? index : null, introduced: next !== frame}))),
    ...added.map(frame => ({frame, old: null, introduced: true})),
  ].sort((a, b) => a.frame.span.s - b.frame.span.s);
  const indexes = new Map(ordered.flatMap(({old}, index) => old == null ? [] : [[old, index]]));
  const owner = i => indexes.get(i) ?? i;
  const selected = ordered.map(({frame, introduced}, index) => introduced ? taskFrame(frame, context, index) : {
    ...frame, parent: frame.parent == null ? null : owner(frame.parent),
    ...(frame.action ? {action: {...frame.action, owner: owner(frame.action.owner)}} : {}),
    ...(frame.time ? {time: {...frame.time, owner: owner(frame.time.owner)}} : {}),
    ...(frame.semanticTimes ? {semanticTimes: frame.semanticTimes.map(t => ({...t, owner: owner(t.owner)}))} : {}),
  });
  return {capture: {...capture, deep: {...capture.deep, name: withSequence, frames: selected,
    starts: selected.slice(1).map(f => f.span.s)}}, candidates, operations};
}

function summarize(rows) {
  const correct = rows.filter(e => e.measures[base].value.complete);
  const frozen = rows.filter(e => e.measures.Unified?.value.complete);
  const metrics = Object.fromEntries([base, withSequence, "Unified", best].filter(name => rows[0].measures[name]).map(name => {
    const scored = counts(rows, name);
    return [name, {complete: scored.complete, strict: scored.labelComplete, task: scored.task,
      highRisk: rows.filter(e => e.measures[name].value.highRisk > 0).length, actions: scored.actions,
      condition: scored.condition, invalidEvidence: scored.invalidEvidence,
      needsReview: rows.filter(e => e.needsReview[name]).length,
      retainedExpanded: [correct.filter(e => e.measures[name].value.complete).length, correct.length],
      ...(rows[0].measures.Unified ? {retainedUnified: [frozen.filter(e => e.measures[name].value.complete).length, frozen.length]} : {})}];
  }));
  return {metrics, changed: rows.filter(e => e.operations.length > 0).map(e => ({id: e.id, operations: e.operations})),
    fixed: rows.filter(e => !e.measures[base].value.complete && e.measures[withSequence].value.complete).map(e => e.id),
    lost: rows.filter(e => e.measures[base].value.complete && !e.measures[withSequence].value.complete).map(e => e.id)};
}

const [r9Dir, prospective, freshFile, mainFile, regressionFile, original, output, metrics] = process.argv.slice(2);
if (!metrics) throw Error("Usage: route-sequence R9_DIR FRESH.jsonl FRESH_PRED.gz MAIN_PRED.gz OLD_PRED.gz ARCHIVE.gz OUT.gz METRICS.json");
const archive = read(original);
const freshBytes = readFileSync(prospective);
const rows = freshBytes.toString().trim().split("\n").map(JSON.parse);
const fresh = read(freshFile);
const main = read(mainFile);
const regression = read(regressionFile);
if (fresh.hash !== "aba0fcad4979971c1ca9f5966e4f039ce69c3a768e4ae2e251874efa4052b9d7" ||
    fresh.hash !== sha(freshBytes) || fresh.checkpoint !== regression.checkpoint ||
    main.suiteHashes.main !== archive.hash || main.usesSource !== false ||
    [fresh.corpus, regression.corpus].some(hash => hash !== main.corpus)) throw Error("Sequence recovery lineage differs");
const r9 = await loadClause(r9Dir);
const clause = await loadClause();
try {
  if (r9.meta.sha256 !== archive.meta.r9 || clause.meta.sha256 !== archive.meta.clause ||
    r9.meta.tokenizerSha256 !== sha(readFileSync(r9Dir + "/vocab.txt"))) throw Error("Frozen runtime model mismatch");

  async function evaluate(row, prediction, saved) {
    if (row.text !== prediction.text || row.id !== prediction.id) throw Error("Wrong raw sequence: " + row.id);
    const context = makeContext({now: row.now ?? "2026-11-29T20:00:00+08:00", events: row.events,
      group: row.channel ?? row.events?.[0]?.group ?? "Regression"});
    const input = {raw: row.text, context, sender: row.senderContext ?? {state: "unknown"}, source: row.sender};
    const capture = await captureUnified(input, r9, r9.meta.r10 ?? null, clause, true);
    const original = assembleUnified(input, capture, frozenUnifiedModules);
    const patch = route(input, capture, prediction);
    const revised = patch.capture === capture ? original : assembleUnified(input, patch.capture, frozenUnifiedModules);
    const review = result => result.reviews.length > 0 || result.tasks.some(t => t.reminder === "review");
    const outputs = {Claude: capture.fast, [base]: original.output, [withSequence]: revised.output};
    const needsReview = {[base]: review(original), [withSequence]: review(revised)};
    if (saved) for (const key of ["Unified", best]) {
      outputs[key] = saved.outputs[key];
      needsReview[key] = Boolean(saved.student[key].status.needsHuman);
    }
    const measures = Object.fromEntries(Object.entries(outputs).map(([key, out]) => [key, measure(row, out)]));
    return {id: row.id, group: row.group, row, outputs, measures, needsReview, operations: patch.operations,
      sourceGated: Boolean(patch.sourceGated), candidates: patch.candidates, traces: {baseline: original.trace, route: revised.trace}};
  }

  const work = {
    prospective: {entries: rows, predictions: fresh.predictions},
    regression: {entries: archive.regression.examples, predictions: regression.predictions},
    main: {entries: archive.examples, predictions: main.outputs.main},
  };
  const sets = {}, summary = {};
  for (const [name, {entries, predictions}] of Object.entries(work)) {
    if (entries.length !== predictions.length) throw Error("Wrong prediction count: " + name);
    sets[name] = [];
    for (const [i, entry] of entries.entries()) sets[name].push(await evaluate(entry.row ?? entry, predictions[i], entry.row ? entry : null));
    summary[name] = summarize(sets[name]);
    console.log(name, JSON.stringify(summary[name]));
  }
  const lineage = {prospective: fresh.hash, regression: regression.hash, main: archive.hash, r9: r9.meta.sha256,
    clause: clause.meta.sha256, checkpoint: fresh.checkpoint, corpus: fresh.corpus,
    predictions: [freshFile, mainFile, regressionFile].map(path => sha(readFileSync(path)))};
  writeFileSync(output, gzipSync(JSON.stringify({lineage, sets, summary}) + "\n"));
  writeFileSync(metrics, JSON.stringify({lineage, summary}, null, 2) + "\n");
} finally {
  await Promise.all([r9.sess.release(), clause.sess.release()]);
}
