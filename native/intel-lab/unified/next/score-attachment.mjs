import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import {gunzipSync, gzipSync} from "node:zlib";
import {counts, measure} from "../../fusion/metrics.mjs";
import {similarity, valid} from "../../../web/src/intel/fusion/types.ts";

const [routeFile, headFile, candidateFile, predictionFile, reportFile] = process.argv.slice(2);
if (!reportFile) throw Error("Usage: score-attachment ROUTES.gz RELATIONS.gz STRUCTURE.gz OUTPUT.gz REPORT.json");
const read = bytes => JSON.parse(gunzipSync(bytes));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const routeBytes = readFileSync(routeFile);
const {sets} = read(routeBytes);
const head = read(readFileSync(headFile));
const structural = read(readFileSync(candidateFile));
if (head.routes !== hash(routeBytes) || !Number.isFinite(head.threshold)) throw Error("Relation replay lineage differs");

function corroborates(frames, candidate, child, parent) {
  return candidate.plans.some(({frames: proposal}) => proposal.some(frame =>
    frame.role === "requirement" && frame.parent != null &&
    similarity(frame.span, frames[child].span) >= .75 &&
    proposal[frame.parent]?.role === "task" && similarity(proposal[frame.parent].span, frames[parent].span) >= .75));
}

function attach(row, original, evidence, candidate, requireConsensus) {
  const {frames} = original;
  if (row.sender !== "official") return original;
  const owners = new Set(frames.flatMap(f => [f.parent, f.time?.owner, f.action?.owner, ...(f.semanticTimes ?? []).map(t => t.owner)]
    .filter(owner => owner != null && frames[owner] !== f)));
  const attachments = new Map();
  for (const {index, options, scores} of evidence.logits) {
    const frame = frames[index];
    if (frame.role !== "task" || frame.parent != null || owners.has(index) || frame.time || frame.change ||
        frame.sharedTime || frame.semanticTimes?.length || frame.fields.some(f => ["condition", "time", "negative", "audience"].includes(f.type)) ||
        !valid(row.text, frame.span)) continue;
    const best = scores.slice(1).reduce((winner, score, i) => score > scores[winner] ? i + 1 : winner, 1);
    const parent = options[best];
    if (scores[best] - scores[0] < head.threshold ||
        (requireConsensus && !corroborates(frames, candidate, index, parent))) continue;
    attachments.set(index, parent);
  }
  if (!attachments.size) return original;
  return {...original, frames: frames.map((frame, i) => {
    const parent = attachments.get(i);
    if (parent == null || attachments.has(parent)) return frame;
    const {action, ...spanFrame} = frame;
    return {...spanFrame, role: "requirement", parent, fields: [{...frame.span, type: "requirement"}],
      reviewReason: "附加要求的归属需要核对"};
  })};
}

const output = {};
const summary = {};
for (const [name, rows] of Object.entries(sets)) {
  const proposals = structural.eval[name]?.rows;
  const evidence = head.suites[name];
  if (!proposals || !evidence || proposals.length !== rows.length || evidence.length !== rows.length) {
    throw Error("Missing attachment suite " + name);
  }
  const results = rows.map((entry, i) => {
    if (entry.id !== proposals[i].id || entry.id !== evidence[i].id || entry.row.text !== proposals[i].text) {
      throw Error("Attachment notifications differ: " + entry.id);
    }
    const original = entry.outputs["Local-Edit"];
    const outputs = {Claude: entry.outputs.Claude, Stable: original,
      Context: attach(entry.row, original, evidence[i], proposals[i], false),
      Consensus: attach(entry.row, original, evidence[i], proposals[i], true)};
    const measures = Object.fromEntries(Object.entries(outputs).map(([key, value]) => [key, measure(entry.row, value)]));
    return {id: entry.id, group: entry.group, row: entry.row, outputs, measures, review: entry.needsReview["Local-Edit"]};
  });
  const correct = results.filter(e => e.measures.Stable.value.complete);
  summary[name] = Object.fromEntries(["Stable", "Context", "Consensus"].map(key => {
    const totals = counts(results, key);
    return [key, {complete: totals.complete, strict: totals.labelComplete, task: totals.task,
      highRisk: results.filter(e => e.measures[key].value.highRisk > 0).length,
      invalidEvidence: totals.invalidEvidence, condition: totals.condition,
      retained: [correct.filter(e => e.measures[key].value.complete).length, correct.length],
      changed: results.filter(e => e.outputs[key] !== e.outputs.Stable).length,
      review: results.filter(e => e.review || e.outputs[key] !== e.outputs.Stable).length}];
  }));
  output[name] = results;
}
const lineage = {routes: head.routes, checkpoint: head.checkpoint, threshold: head.threshold,
  relations: hash(readFileSync(headFile)), structure: hash(readFileSync(candidateFile))};
writeFileSync(predictionFile, gzipSync(JSON.stringify({lineage, summary, sets: output}) + "\n"));
writeFileSync(reportFile, JSON.stringify({lineage, summary}, null, 2) + "\n");
