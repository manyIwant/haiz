import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { loadClause } from "../../r6/ort.mjs";
import { counts, measure } from "../../fusion/metrics.mjs";
import { matchSpans } from "../../r7/scoring.mjs";
import { makeContext } from "../../../web/src/intel/context.ts";
import { changeCue, uncertainty } from "../../../web/src/intel/fusion/adapters.ts";
import { overlap, similarity, valid } from "../../../web/src/intel/fusion/types.ts";
import { assembleUnified, captureUnified, frozenUnifiedModules } from "../../../web/src/intel/unified/engine.ts";

const FROZEN_R9 = "c9929fe9f6383cb691fe1d7825d97ffa8a91b3c698014ee135c9585961815483";
const BEST = "Condition-Linker-Merge-Combined";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const task = frame => frame.role === "task";
const inside = (small, big) => small.s >= big.s && small.e <= big.e;
const exact = (left, right) => left.s === right.s && left.e === right.e && left.type === right.type;
const silence = /暂缓|取消|暂停|先别|不要|不许|不用|不必|无需|可免|免交|免做|免带|免填|只有|只要|如果|要是|假如|的话|才可以|同上|一起|也要|另外一个/u;

function windows(raw) {
  return [...raw.matchAll(/[^，,。；;！？!?\n]+/gu)].map(match => {
    const text = match[0].trim();
    const s = match.index + match[0].indexOf(text);
    return {s, e: s + text.length, text};
  }).filter(window => window.text);
}

function withOffset(span, offset) {
  return {...span, s: span.s + offset, e: span.e + offset};
}

function project(frame, offset) {
  const shift = span => withOffset(span, offset);
  return {...frame, span: shift(frame.span), fields: frame.fields.map(shift),
    ...(frame.action ? {action: {...frame.action, evidence: shift(frame.action.evidence)}} : {}),
    ...(frame.time ? {time: {...frame.time, evidence: shift(frame.time.evidence)}} : {}),
    ...(frame.semanticTimes ? {semanticTimes: frame.semanticTimes.map(t =>
      ({...t, value: {...t.value, evidence: shift(t.value.evidence)}}))} : {})};
}

function select(input, whole, local, elapsed) {
  const {raw, source} = input;
  if (source !== "official" || uncertainty.test(raw) || changeCue.test(raw) || silence.test(raw)) {
    return {reason: "source-or-scope"};
  }
  const baseFrames = whole.deep.frames;
  if (baseFrames.length !== 1 || !baseFrames.every(task) || baseFrames.some(f => f.time || f.parent != null ||
    f.sharedTime || f.semanticTimes?.length || f.fields.some(field => ["condition","time","negative","exemption"].includes(field.type)))) {
    return {reason: "whole-structure"};
  }
  if (local.length < 2 || local.some(({window}) => !overlap(window, baseFrames[0].span))) {
    return {reason: "whole-does-not-cross-all-windows"};
  }
  const frames = [];
  for (const {window, deep, fast} of local) {
    const [candidate] = deep.frames;
    if (deep.frames.length !== 1 || !task(candidate) || !inside(candidate.span, window) ||
        !["action", "object"].every(type => candidate.fields.some(f => f.type === type && inside(f, candidate.span))) ||
        candidate.time || candidate.sharedTime || candidate.parent != null || candidate.semanticTimes?.length ||
        !fast.frames.some(frame => task(frame) && similarity(candidate.span, frame.span) >= .60)) {
      return {reason: "window-evidence"};
    }
    frames.push({...candidate, ...(candidate.action ? {action: {...candidate.action, owner: frames.length}} : {})});
  }
  const deep = {...whole.deep, frames, starts: frames.slice(1).map(frame => frame.span.s), ms: whole.deep.ms + elapsed};
  return {result: assembleUnified(input, {...whole, deep}, frozenUnifiedModules), reason: "split"};
}

function diagnose(row, baseline, whole, local) {
  const gold = row.frames.filter(task);
  const controls = baseline.frames.filter(task);
  const wholeTasks = whole.deep.frames.filter(task);
  const localTasks = local.flatMap(win => win.deep.frames.filter(task));
  const baseMatches = matchSpans(gold, controls);
  const fullMatches = matchSpans(gold, wholeTasks);
  const localMatches = matchSpans(gold, localTasks);
  return gold.map((frame, index) => {
    const fields = frame.fields.filter(f => ["action", "object", "condition"].includes(f.type));
    const wholeFields = fields.map(f => (whole.deep.rawFields ?? []).some(p => exact(p, f)));
    const localFields = fields.map(f => local.some(win => win.deep.rawFields.some(p => exact(p, f))));
    const owner = localTasks[localMatches.get(index)];
    return {span: {s: frame.s, e: frame.e, text: row.text.slice(frame.s, frame.e)}, baseline: baseMatches.has(index),
      whole: fullMatches.has(index), local: localMatches.has(index),
      fitsWindow: local.some(win => inside(frame, win.window)),
      fields: fields.map((f, i) => ({...f, whole: wholeFields[i], local: localFields[i],
        localOwner: owner?.fields.some(p => exact(p, f)) ?? false}))};
  });
}

function aggregate(rows) {
  return Object.fromEntries(["Unified", BEST, "Window-Split"].filter(name => rows[0].measures[name]).map(name => {
    const metric = counts(rows, name);
    const scorable = rows.filter(row => row.measures.Unified.value.complete);
    return [name, {complete: metric.complete, strict: metric.labelComplete, tasks: metric.task,
      highRisk: rows.filter(row => row.measures[name].value.highRisk > 0).length, invalidEvidence: metric.invalidEvidence,
      condition: metric.condition, actions: metric.actions,
      needsReview: rows.filter(row => row.needsReview[name]).length,
      retained: [scorable.filter(row => row.measures[name].value.complete).length, scorable.length]}];
  }));
}

const [r9Dir, fixture, expectedHash, archive, output, metrics] = process.argv.slice(2);
if (!metrics) throw Error("Usage: clause-window R9_DIRECTORY FROZEN_JSONL EXPECTED_SHA PRIOR_GZ OUT_GZ METRICS_JSON");
const fixtureBytes = readFileSync(fixture);
if (sha(fixtureBytes) !== expectedHash) throw Error("Frozen window fixture checksum mismatch");
const baseline = JSON.parse(gunzipSync(readFileSync(archive)));
const primary = fixtureBytes.toString().trim().split("\n").map(JSON.parse);
const r9 = await loadClause(r9Dir);
const clause = await loadClause();
const vocab = sha(readFileSync(r9Dir + "/vocab.txt"));
try {
  if (r9.meta.sha256 !== FROZEN_R9 || r9.meta.tokenizerSha256 !== vocab ||
    baseline.meta.r9 !== FROZEN_R9 || baseline.meta.clause !== clause.meta.sha256) throw Error("Frozen model lineage differs");
  async function evaluate(row, prior) {
    const context = makeContext({now: row.now ?? "2026-11-29T20:00:00+08:00", events: row.events,
      group: row.channel ?? row.events?.[0]?.group ?? "Regression"});
    const input = {raw: row.text, context, sender: row.senderContext ?? {state: "unknown"}, source: row.sender};
    const whole = await captureUnified(input, r9, r9.meta.r10 ?? null, clause);
    const unified = assembleUnified(input, whole, frozenUnifiedModules);
    const segments = windows(row.text);
    const local = [];
    const start = performance.now();
    if (segments.length >= 2 && segments.length <= 4) for (const window of segments) {
      const capture = await captureUnified({...input, raw: window.text}, r9, r9.meta.r10 ?? null, clause);
      const deep = {...capture.deep, frames: capture.deep.frames.map(f => project(f, window.s)),
        rawFields: (capture.deep.rawFields ?? []).map(f => withOffset(f, window.s))};
      const fast = {...capture.fast, frames: capture.fast.frames.map(f => project(f, window.s))};
      if ([...deep.frames, ...fast.frames].some(f => !valid(row.text, f.span))) throw Error("Window offset mismatch: " + row.id);
      local.push({window, deep, fast});
    }
    const elapsed = performance.now() - start;
    const {result, reason} = select(input, whole, local, elapsed);
    const candidate = result ?? unified;
    const outputs = {Claude: whole.fast, Unified: unified.output, "Window-Split": candidate.output};
    const review = result => result.reviews.length > 0 || result.tasks.some(t => t.reminder === "review");
    const needsReview = {Unified: review(unified), "Window-Split": review(candidate)};
    if (prior) {
      if (prior.row.text !== row.text) throw Error("Archive row differs: " + row.id);
      outputs[BEST] = prior.outputs[BEST];
      needsReview[BEST] = Boolean(prior.student[BEST].status.needsHuman);
    }
    const measures = Object.fromEntries(Object.entries(outputs).map(([name, out]) => [name, measure(row, out)]));
    return {id: row.id, group: row.group, row, outputs, measures, needsReview, reason, elapsed, local,
      coverage: diagnose(row, outputs[BEST] ?? outputs.Unified, whole, local)};
  }
  const archives = {prospective: primary, main: baseline.examples, regression: baseline.regression.examples};
  const sets = {};
  const summary = {};
  for (const [name, examples] of Object.entries(archives)) {
    const rows = [];
    for (const entry of examples) rows.push(await evaluate(entry.row ?? entry, entry.row ? entry : null));
    sets[name] = rows;
    const missing = rows.flatMap(row => row.coverage.filter(item => !item.baseline));
    const timed = rows.filter(row => row.local.length).map(row => row.elapsed).sort((a, b) => a - b);
    summary[name] = {rows: rows.length, metrics: aggregate(rows), route: rows.filter(row => row.reason === "split").map(row => row.id),
      baselineMissing: missing.length, baselineMissingWholeCandidate: missing.filter(m => m.whole).length,
      baselineMissingWithWindowCandidate: missing.filter(m => m.local).length,
      baselineMissingOnlyWindowCandidate: missing.filter(m => !m.whole && m.local).length,
      baselineMissingWithoutEligibleWindow: missing.filter(m => !m.fitsWindow).length,
      baselineMissingExactActionObject: Object.fromEntries(["whole", "local", "localOwner"].map(key => [key,
        missing.filter(m => ["action", "object"].every(type => m.fields.some(f => f.type === type && f[key]))).length])),
      messagesWithWindows: timed.length, medianExtraMs: timed[Math.floor(timed.length / 2)] ?? null};
    console.log(name, JSON.stringify(summary[name]));
  }
  const lineage = {r9: FROZEN_R9, vocab, clause: clause.meta.sha256, prospective: expectedHash,
    previousArchive: sha(readFileSync(archive)), main: baseline.hash, node: process.version};
  writeFileSync(metrics, JSON.stringify({lineage, ...summary}, null, 2) + "\n");
  writeFileSync(output, gzipSync(JSON.stringify({lineage, summary, sets}) + "\n"));
} finally {
  await Promise.all([r9.sess.release(), clause.sess.release()]);
}
