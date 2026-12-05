import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import {gunzipSync, gzipSync} from "node:zlib";
import {measure} from "../../fusion/metrics.mjs";
import {valid} from "../../../web/src/intel/fusion/types.ts";
import {hasPolarityCue} from "./polarity-scope.mjs";

const [captureFile, historicalFramesFile, historicalScopeFile, routesFile, modelDir, reportFile, outputFile] = process.argv.slice(2);
if (!outputFile) throw Error("Usage: score-executable-scope DEV_CAPTURE.gz DEV_FRAMES.gz DEV_SCOPE.gz ROUTES.gz MODEL_DIR REPORT.json OUT.gz");
const read = file => JSON.parse(gunzipSync(readFileSync(file)));
const hash = file => createHash("sha256").update(readFileSync(file)).digest("hex");
const capture = read(captureFile), historyFrames = read(historicalFramesFile), past = read(historicalScopeFile);
const fixed = read(routesFile), recipe = JSON.parse(readFileSync(modelDir + "/recipe.json"));
const predictions = read(modelDir + "/mixed/probabilities.gz");
if (past.data !== capture.hash || historyFrames.data !== capture.hash || past.candidate !== hash(historicalFramesFile) ||
    past.model !== recipe.models.mixed.checkpoint || recipe.routes !== hash(routesFile) || recipe.encoder !== fixed.lineage.encoder) {
  throw Error("Executable-scope scoring lineage differs");
}

const substantive = /[^\p{P}\s]/u;
const quoted = /[「」『』“”‘’《》"']/u;
const otherCue = /别|等一等|先等|放缓|暂停|免[领交写做填画贴]|听说|据说|是否|真的吗/u;
const protect = new Set(["time", "condition", "audience"]);
const contained = (a,b) => a.s >= b.s && a.e <= b.e;

function replacement(row, frames, estimate, config, trace) {
  const index = estimate.index, frame = frames[index];
  const raw = row.text;
  const chars = [...frame.span.text];
  const reject = reason => {
    if (trace) trace[reason] = (trace[reason] ?? 0) + 1;
    return null;
  };
  if (frame.role !== "task" || !valid(raw, frame.span) || chars.length !== estimate.probabilities.length) return reject("invalid");
  if (row.sender !== "official") return reject("source");
  if (quoted.test(frame.span.text)) return reject("quotation");
  if (frame.parent != null || frame.change || frame.sharedTime || frame.time || frame.semanticTimes?.length ||
      frames.some((f, i) => i !== index && (f.parent === index || f.time?.owner === index || f.action?.owner === index ||
        f.semanticTimes?.some(t => t.owner === index)))) return reject("dependencies");
  const positions = [frame.span.s];
  chars.forEach(char => positions.push(positions.at(-1) + char.length));
  const masks = estimate.probabilities.map(scores => scores.slice(2).reduce((sum,p) => sum + p, 0) >= config.confidence);
  const content = chars.flatMap((c,i) => substantive.test(c) ? [i] : []);
  const marked = content.filter(i => masks[i]);
  if (marked.length < 3) return reject("fewConfidentCharacters");
  const first = marked[0], end = marked.at(-1) + 1;
  const asSpan = (s,e) => ({s:positions[s],e:positions[e],text:raw.slice(positions[s],positions[e])});
  const negative = asSpan(first,end);
  if ((!hasPolarityCue(negative.text) && !otherCue.test(negative.text)) ||
      marked.length / content.filter(i => i >= first && i < end).length < .85) return reject("missingGroundedMarker");
  const weights = recipe.roles.map((_, i) => marked.reduce((sum,j) => sum + estimate.probabilities[j][i], 0));
  const role = recipe.roles.slice(2).reduce((winner, _, i) => weights[i+2] > weights[winner] ? i+2 : winner, 2);
  const negFrame = {role: recipe.roles[role], span: negative, fields: [], parent: null,
    reviewReason: "局部作用域显示此范围需要核对"};
  if (marked.length / content.length >= config.whole) {
    if (config.trimOnly || frame.fields.some(f => protect.has(f.type))) return reject("protectedField");
    return [negFrame];
  }
  const kept = content.filter(i => !masks[i]);
  if (kept.length < 3 || (first > kept[0] && end <= kept.at(-1))) return reject("nonContiguousRemainder");
  const span = asSpan(kept[0], kept.at(-1) + 1);
  if (span.s < negative.e && negative.s < span.e) return reject("overlappingRemainder");
  const fields = frame.fields.filter(f => contained(f, span));
  if (frame.fields.some(f => protect.has(f.type) && !contained(f, span)) ||
      !fields.some(f => f.type === "action") || !fields.some(f => f.type === "object") ||
      estimate.probabilities.slice(kept[0], kept.at(-1) + 1).filter(row => row[1] >= config.confidence).length <
        .8 * (kept.at(-1) + 1 - kept[0])) return reject("weakRemainderEvidence");
  const modified = {...frame, span, fields, action: {owner:index, evidence: fields.find(f => f.type === "action")}};
  return [negFrame, modified].sort((a,b) => a.span.s-b.span.s);
}

function adjust(entry, config) {
  if (!config) return entry.base;
  const {frames} = entry.base;
  const selected = entry.estimates.flatMap(e => {
    const options = replacement(entry.row, frames, e, config);
    return options ? [{index:e.index, options}] : [];
  });
  if (selected.length !== 1) return entry.base;
  const {index, options} = selected[0];
  const delta = options.length - 1;
  const indexOfTask = options.findIndex(f => f.role === "task");
  const remap = (owner) => owner == null || owner < index ? owner : owner === index ? index + indexOfTask : owner + delta;
  const link = ref => ({...ref, owner: remap(ref.owner)});
  const next = frames.flatMap((old, i) => (i === index ? options : [old]).map(frame => ({...frame,
    parent: remap(frame.parent), ...(frame.action ? {action:link(frame.action)} : {}),
    ...(frame.time ? {time:link(frame.time)} : {}), ...(frame.semanticTimes ? {semanticTimes:frame.semanticTimes.map(link)} : {})})));
  if (next.some((f,i) => i && f.span.s < next[i-1].span.e)) return entry.base;
  return {...entry.base, frames:next, starts:next.slice(1).map(f => f.span.s)};
}

function entry(row, base, replay, review) {
  if (row.id !== replay.id) throw Error("Mismatch executable-scope row " + row.id);
  return {row, base, estimates:replay.tasks, review, old: measure(row,base).value};
}

const history = capture.examples.map(({row, outputs, needsReview}, i) => {
  const frames = historyFrames.rows[i];
  if (row.id !== frames.id || row.text !== frames.text) throw Error("Mismatch historical scope row " + row.id);
  return entry(row, {...outputs.Expanded, frames: frames.frames[0], starts:frames.frames[0].slice(1).map(f => f.span.s)},
    past.rows[i], Boolean(needsReview));
});

function evaluate(rows, config) {
  const metrics = {complete:0, strict:0, tp:0, fp:0, risk:0, invalid:0, lostComplete:0, lostTask:0, extraRisk:0,
    review:0, changed:0};
  const actual = [];
  for (const item of rows) {
    const out = adjust(item, config);
    const changed = out !== item.base;
    const stop = changed ? measure(item.row, out).value : item.old;
    metrics.complete += Number(stop.complete);
    metrics.strict += Number(stop.labelComplete);
    metrics.tp += stop.tp;
    metrics.fp += stop.fp;
    metrics.risk += Number(stop.highRisk > 0);
    metrics.invalid += stop.invalidEvidence;
    metrics.lostComplete += Number(item.old.complete && !stop.complete);
    metrics.lostTask += Math.max(0, item.old.tp - stop.tp);
    metrics.extraRisk += Math.max(0, stop.highRisk - item.old.highRisk);
    metrics.review += Number(item.review || changed);
    metrics.changed += Number(changed);
    actual.push({id:item.row.id, original:item.base, result:out, before:item.old, after:stop});
  }
  return {metrics, actual};
}

const fit = history.filter(e => e.row.split === "fit"), dev = history.filter(e => e.row.split === "dev");
const initial = {fit:evaluate(fit, null).metrics, dev:evaluate(dev, null).metrics};
const choices = [];
for (const confidence of [.7,.8,.88,.94]) for (const whole of [.8,.9,.97]) for (const trimOnly of [false,true]) {
  const config = {confidence, whole, trimOnly};
  const stats = {fit:evaluate(fit,config).metrics,dev:evaluate(dev,config).metrics};
  choices.push({config, stats});
}
const validChoices = choices.filter(({stats}) => ["fit","dev"].every(set => {
  const r = stats[set], old = initial[set];
  return !r.lostComplete && !r.lostTask && !r.extraRisk && r.invalid <= old.invalid &&
    r.fp <= old.fp && r.risk <= old.risk && (r.fp < old.fp || r.risk < old.risk);
})).sort((a,b) => a.stats.dev.risk - b.stats.dev.risk || a.stats.dev.fp - b.stats.dev.fp ||
  b.stats.dev.complete - a.stats.dev.complete || b.config.confidence - a.config.confidence);
const selected = validChoices[0]?.config ?? null;
const report = {model:past.model, historicalScope:hash(historicalScopeFile), initial, selected, choices, suites:{}};
report.historyGate = Object.fromEntries([["fit",fit],["dev",dev]].map(([key, rows]) => {
  const trace = {};
  let accepted = 0;
  for (const item of rows) for (const estimate of item.estimates) {
    if (replacement(item.row, item.base.frames, estimate, {confidence:.7, whole:.8, trimOnly:false}, trace)) accepted++;
  }
  return [key, {...trace, accepted}];
}));
const outputs = {};
for (const [name, source] of Object.entries(fixed.sets)) {
  const rows = source.map(({row, outputs, needsReview}, i) => entry(row, outputs["Local-Edit"], predictions[name][i],
    needsReview["Local-Edit"]));
  const original = evaluate(rows,null), run = evaluate(rows,selected);
  report.suites[name] = {original:original.metrics, adjusted:run.metrics};
  outputs[name] = run.actual;
}
writeFileSync(reportFile, JSON.stringify(report,null,2)+"\n");
writeFileSync(outputFile,gzipSync(JSON.stringify({model:past.model,suites:outputs})+"\n"));
console.log(JSON.stringify({selected, suites:report.suites}));
