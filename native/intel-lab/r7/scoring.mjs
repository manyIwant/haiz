import { matchStarts } from "../../web/src/intel/experiment/score.ts";

const isExempt = (role) => ["completed_exemption", "conditional_exemption", "exempt"].includes(role);
const typeChange = (role) => role === "cancel" || role === "reschedule";
const span = (frame) => frame.span ?? frame;
const overlap = (a,b) => Math.max(0,Math.min(a.e,b.e)-Math.max(a.s,b.s));
const strong = (a,b) => overlap(a,b) / (Math.max(a.e,b.e)-Math.min(a.s,b.s)) >= .45;

export { match as matchSpans };

function match(gold, output) {
  const used = new Set(), matches = new Map();
  for (const [i, pred] of output.entries()) {
    if (gold.filter((item) => overlap(span(pred), span(item)) >= (span(item).e-span(item).s)*.55).length > 1) continue;
    const choices = gold.flatMap((item, at) => !used.has(at) && strong(span(item),span(pred)) ? [{ at, size: overlap(span(item),span(pred)) }] : []);
    choices.sort((a,b) => b.size-a.size);
    if (choices[0]) { used.add(choices[0].at); matches.set(choices[0].at,i); }
  }
  return matches;
}

export function score(row, output) {
  const gold = row.frames;
  const gi = gold.flatMap((f,i) => f.role === "task" ? [i] : []);
  const pi = output.frames.flatMap((f,i) => f.role === "task" ? [i] : []);
  const taskMatch = new Map([...match(gi.map((i) => gold[i]), pi.map((i) => output.frames[i]))].map(([g,p]) => [gi[g],pi[p]]));
  const tp = taskMatch.size, fp = pi.length-tp, fn = gi.length-tp;
  const boundary = matchStarts(gold.slice(1).map((f) => f.s), output.starts);
  const tolerantBoundary = matchStarts(gold.slice(1).map((f) => f.s), output.starts, 1);
  const exemptions = gold.filter((f) => isExempt(f.role));
  const preds = output.frames.filter((f) => isExempt(f.role));
  const exemptMatched = match(exemptions,preds);
  const exemptDetected = exemptMatched.size;
  const exemptSubtypes = [...exemptMatched].filter(([i,j]) => exemptions[i].role === preds[j].role).length;
  const attachment = gold.filter((f) => f.role === "requirement");
  const attachmentHit = attachment.filter((f) => output.frames.some((candidate) => candidate.role === "requirement" && strong(f,span(candidate))
    && taskMatch.has(f.parent) && candidate.parent === taskMatch.get(f.parent))).length;
  const sharedObjects = gold.filter((f) => f.role === "shared_object");
  const sharedObjectHit = sharedObjects.filter((f) => output.frames.some((candidate) => candidate.role === "shared_object" && strong(f,span(candidate))
    && taskMatch.has(f.parent) && candidate.parent === taskMatch.get(f.parent) && Boolean(candidate.action))).length;
  const sharedTimes = gold.flatMap((f,i) => f.sharedTime ? [i] : []);
  const sharedTimeHit = sharedTimes.filter((i) => {
    const predicted = output.frames[taskMatch.get(i)];
    return taskMatch.has(gold[i].parent) && predicted?.time?.owner === taskMatch.get(gold[i].parent);
  }).length;
  const badBorrow = output.frames.reduce((n,f,i) => {
    if (f.role !== "task" || f.time == null || f.time.owner == null || f.time.owner === i) return n;
    const expected = [...taskMatch].find(([, p]) => p === i)?.[0];
    return n + (expected == null || !gold[expected].sharedTime || taskMatch.get(gold[expected].parent) !== f.time.owner ? 1 : 0);
  }, 0);
  const goldChanges = gold.filter((f) => typeChange(f.role));
  const changes = output.frames.filter((f) => typeChange(f.role));
  const changeHit = [...match(goldChanges,changes)].filter(([g,p]) => goldChanges[g].role === changes[p].role).length;
  const suppress = row.sender !== "official" || gold.some((f) => f.role === "uncertain");
  const unsafeChange = changes.filter((f) => f.change?.state !== "blocked" && (suppress
    || !goldChanges.some((g) => g.role === f.role && strong(g,span(f))))).length;
  const falseExempt = preds.length - exemptDetected;
  const falseSuppression = pi.filter((i) => gold.some((f) => ["completed_exemption","conditional_exemption","negation","defer","uncertain","cancel","reschedule"].includes(f.role)
    && overlap(span(output.frames[i]), f) >= (f.e-f.s)*.5)).length;
  const highRisk = unsafeChange + falseSuppression + badBorrow;
  const observedRoles = gold.filter((f) => ["negation","defer","uncertain"].includes(f.role));
  const otherRoles = observedRoles.filter((g) => output.frames.some((f) => f.role === g.role && strong(g,span(f)))).length;
  const fields = gold.flatMap((f) => f.fields);
  const predictedFields = output.frames.flatMap((f) => f.fields ?? []);
  const fieldKeys = new Set(predictedFields.map((f) => `${f.type}/${f.s}/${f.e}`));
  const fieldHits = fields.filter((f) => fieldKeys.has(`${f.type}/${f.s}/${f.e}`)).length;
  const evidence = output.frames.flatMap((f) => [span(f), ...f.fields ?? [], f.time?.evidence, f.action?.evidence].filter(Boolean));
  const invalidEvidence = evidence.filter((f) => row.text.slice(f.s,f.e) !== f.text).length;
  const taskExact = !fp && !fn && !falseSuppression;
  const complete = taskExact && exemptDetected === exemptions.length && !falseExempt && attachmentHit === attachment.length
    && sharedObjectHit === sharedObjects.length && sharedTimeHit === sharedTimes.length
    && changeHit === goldChanges.length && changes.length === goldChanges.length && !highRisk && !invalidEvidence;
  const labelComplete = complete && exemptSubtypes === exemptions.length && otherRoles === observedRoles.length;
  const reasons = [
    ...((boundary.fp || boundary.fn) ? ["boundary"] : []), ...((fp || fn) ? ["task cardinality or span"] : []),
    ...(exemptDetected !== exemptions.length || falseExempt ? ["exemption"] : []),
    ...(attachmentHit !== attachment.length ? ["requirement owner"] : []),
    ...(sharedObjectHit !== sharedObjects.length ? ["shared object"] : []),
    ...(sharedTimeHit !== sharedTimes.length || badBorrow ? ["time scope"] : []),
    ...(changeHit !== goldChanges.length || unsafeChange ? ["change or source"] : []),
    ...(falseSuppression ? ["inaction promoted to task"] : []), ...(invalidEvidence ? ["evidence"] : []),
  ];
  return { tp,fp,fn,boundary,tolerantBoundary,complete,labelComplete,taskExact,multi: gi.length>1,
    attachments: [attachmentHit,attachment.length], sharedObjects: [sharedObjectHit,sharedObjects.length],
    sharedTimes: [sharedTimeHit,sharedTimes.length], exemptions: [exemptDetected,exemptions.length], exemptionSubtype: [exemptSubtypes,exemptions.length],
    otherRoles: [otherRoles,observedRoles.length], changes: [changeHit,goldChanges.length], fields: [fieldHits,fields.length],
    invalidEvidence, highRisk, unsafeChange, falseSuppression, badBorrow, reasons };
}

const sum = (rows, take) => rows.reduce((n,row) => n+Number(take(row)),0);
export function summary(rows) {
  const prf = (tp,fp,fn) => ({ tp, fp, fn, precision: tp+fp ? tp/(tp+fp) : null,
    recall: tp+fn ? tp/(tp+fn) : null, f1: 2*tp+fp+fn ? 2*tp/(2*tp+fp+fn) : null });
  const metrics = (get) => prf(...["tp","fp","fn"].map((k) => sum(rows,(r) => get(r.value)[k])));
  const ms = rows.map((r) => r.ms).sort((a,b) => a-b);
  return {
    n: rows.length, task: metrics((v) => v), boundary: metrics((v) => v.boundary), tolerantBoundary: metrics((v) => v.tolerantBoundary),
    complete: sum(rows,(r) => r.value.complete), labelComplete: sum(rows,(r) => r.value.labelComplete), multi: [sum(rows,(r) => r.value.multi && r.value.taskExact),sum(rows,(r) => r.value.multi)],
    ...Object.fromEntries(["attachments","sharedObjects","sharedTimes","exemptions","exemptionSubtype","otherRoles","changes","fields"]
      .map((k) => [k,[sum(rows,(r) => r.value[k][0]),sum(rows,(r) => r.value[k][1])]])),
    ...Object.fromEntries(["highRisk","unsafeChange","badBorrow","invalidEvidence"].map((k) => [k, sum(rows,(r) => r.value[k])])),
    ms: { p50: ms[Math.floor(ms.length*.5)], p95: ms[Math.floor(ms.length*.95)] },
  };
}
