import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { loadClause } from "../r6/ort.mjs";
import { counts, measure } from "../fusion/metrics.mjs";
import { matchSpans } from "../r7/scoring.mjs";
import { makeContext } from "../../web/src/intel/context.ts";
import { assembleUnified, allModules, frozenUnifiedModules, captureUnified } from "../../web/src/intel/unified/engine.ts";
import { addConditionEvidence,mergeConditionalFragments,recoverCondition } from "./next/recover_condition.mjs";

const [filename, oldArchive, r9Path, reportPath, previousPath, extraRegressionPath] = process.argv.slice(2);
if (!reportPath) throw new Error("Usage: evaluate SCENARIOS OLD_RESULTS R9_DIR OUT.gz");
const expected = "98e562ddec2e1fea2d8f6ba6b497c3ef9b10cb4ab78024dea630b416732f768f";
const payload = readFileSync(filename);
const hash = createHash("sha256").update(payload).digest("hex");
if (hash!==expected && hash!=="f03b3bc512b04a5380ea4e32fd92fdc9ac83a63edfa43493c4c497b2b2eee28e" && hash!==process.env.HAIZ_REVIEWED_SET_SHA256) throw new Error("Frozen scenario hash mismatch");
const prior = JSON.parse(gunzipSync(readFileSync(oldArchive)));
const rows = payload.toString().trim().split("\n").map(JSON.parse);
const readRows=path=>readFileSync(path,"utf8").trim().split("\n").map(JSON.parse);
const regressions = [...prior.examples.map(({row})=>row),...(previousPath?readRows(previousPath):[])];
const extraRegression = extraRegressionPath ? readRows(extraRegressionPath) : [];
const proposalPath=process.env.HAIZ_CONDITION_PROPOSALS;
const proposalBytes=proposalPath?readFileSync(proposalPath):null;
const proposalData=proposalBytes?JSON.parse(proposalBytes):null;
if ((proposalData?.fieldOnly||proposalData?.mergeFragments)&&!proposalData.consensus) {
  throw new Error("Condition scope experiments require model agreement");
}
const conditionRoute=proposalData?.fieldOnly?addConditionEvidence:
  proposalData?.mergeFragments?mergeConditionalFragments:recoverCondition;
const proposalSuite=proposalData&&Object.values(proposalData.eval).find(s=>s.hash===hash);
if (proposalData&&(!proposalSuite||proposalSuite.messages.length!==rows.length||
  new Set(proposalSuite.messages.map(row=>row.id)).size!==rows.length)) throw new Error("Condition proposal input fingerprint differs");
const auxiliary=proposalData?.eval.regression;
if (auxiliary&&(auxiliary.messages.length!==regressions.length||
  auxiliary.messages.some((entry,i)=>entry.id!==regressions[i].id||entry.text!==regressions[i].text))) {
  throw new Error("Mismatched regression coverage in condition proposals");
}
const proposalRows=proposalSuite?new Map([...proposalSuite.messages,...(auxiliary?.messages??[])].map(row=>[row.id,row])):null;
if (proposalRows&&rows.some(row=>proposalRows.get(row.id)?.text!==row.text)) {
  throw new Error("One or more primary condition proposal inputs do not match");
}
const r9 = await loadClause(r9Path);
const clause = await loadClause();
const donorPath=process.env.HAIZ_FIELD_DONOR_ARCHIVE;
const donor=donorPath?JSON.parse(gunzipSync(readFileSync(donorPath))):null;
if (donor&&(donor.hash!==hash||donor.meta.clause!==clause.meta.sha256||
    donor.meta.r9!==process.env.HAIZ_FIELD_DONOR_SHA256||donor.meta.r9===r9.meta.sha256)) {
  throw new Error("Field donor lineage mismatch");
}
const donorRows=donor?new Map([...donor.examples,...donor.regression.examples].map(e=>[e.id,e])):null;
const expandedLattice=process.env.HAIZ_EXPANDED_LATTICE==="1";
const expectedModel = process.env.HAIZ_CANDIDATE_SHA256 ?? prior.meta["R9-full"].meta.sha256;
if (r9.meta.sha256!==expectedModel ||
    createHash("sha256").update(readFileSync(r9Path+"/vocab.txt")).digest("hex")!==r9.meta.tokenizerSha256) {
  throw new Error("R9 deployment or vocabulary changed");
}
const fullR9Checkpoint="da2e9cb66c7c73e9020ba96ec79b689e068a85d9e901ddb21a08d62f1a669bc6";
if (proposalData&&(proposalData.modelSha256!==fullR9Checkpoint||r9.meta.sha256!==prior.meta["R9-full"].meta.sha256||
  proposalData.vocabSha256!==r9.meta.tokenizerSha256)) throw new Error("Condition span model lineage differs from frozen R9");
const none = {core:false,sender:false,fusion:false,guard:false};
const variants = {
  Unified:frozenUnifiedModules,
  "with-Core-Time":allModules,
  "without-Core":{...frozenUnifiedModules,core:false},
  "without-Sender":{...frozenUnifiedModules,sender:false},
  "without-Fusion":{...frozenUnifiedModules,fusion:false},
  "without-Guard":{...frozenUnifiedModules,guard:false},
};
const names = ["Claude","R9-full",...Object.keys(variants),...(proposalRows?["Condition-Spans"]:[])];

function product(row, result) {
  const g = row.frames.filter(f=>f.role==="task");
  const out = result.tasks.map(t=>t.evidence);
  const matches = matchSpans(g,out);
  const expectedIds = row.target ? [row.target] : [];
  const actualIds = result.reviews.filter(r=>r.state==="review").map(r=>r.target).filter(Boolean);
  const wantedTime = g.flatMap((f,i)=>{
    const own = f.fields.find(d=>d.type==="time");
    const target = f.sharedTime&&f.parent!=null ? row.frames[f.parent]?.fields.find(d=>d.type==="time") : own;
    return target?[[i,target]]:[];
  });
  const timeCorrect = wantedTime.filter(([i,f])=>{
    const t = result.tasks[matches.get(i)]?.time?.evidence;
    return t?.s===f.s&&t.e===f.e;
  }).length;
  const pending = g.flatMap((f,i)=>f.fields.some(d=>d.type==="condition")?[i]:[]);
  const matchedPred = new Set(matches.values());
  return {status:{match:matches.size,missing:g.length-matches.size,extra:out.length-matches.size,
    correctTime:[timeCorrect,wantedTime.length],
    review:[actualIds.length===expectedIds.length && expectedIds.every(id=>actualIds.includes(id)),1],
    linked:expectedIds.length?Number(expectedIds.every(id=>actualIds.includes(id))):0,
    falseReview:actualIds.filter(id=>!expectedIds.includes(id)).length,
    conditional:[pending.filter(i=>result.tasks[matches.get(i)]?.reminder==="review").length,pending.length],
    needsHuman:Number(result.reviews.length>0||result.tasks.some(t=>t.reminder==="review")),
    reminders:result.tasks.filter(t=>t.reminder==="suggested-after-confirmation").length,
    confirmations:result.reviews.length+result.tasks.filter(t=>t.reminder==="review").length,
    subject:row.contextSubject?[Number(result.tasks.some(t=>t.subject?.value===row.contextSubject)),1]:[0,0],
    writes:result.automaticWrites},
    missed:g.filter((_,i)=>!matches.has(i)).map(f=>row.text.slice(f.s,f.e)),
    extra:out.filter((_,i)=>!matchedPred.has(i)).map(f=>f.text)};
}

async function evaluate(row) {
  const ctx = makeContext({now:row.now??"2026-11-29T20:00:00+08:00",events:row.events,group:row.channel??row.events?.[0]?.group??"Regression"});
  const input = {raw:row.text,context:ctx,sender:row.senderContext??{state:"unknown"},source:row.sender};
  const cap = await captureUnified(input,r9,r9.meta.r10??null,clause,expandedLattice);
  if (donorRows) {
    const entry=donorRows.get(row.id);
    if (!entry||entry.row.text!==row.text||!entry.outputs["R9-full"]) throw new Error("Field donor case mismatch: "+row.id);
    cap.fieldDonors=[{...entry.outputs["R9-full"],name:"R10-field-donor"}];
  }
  const results = {
    Claude:assembleUnified(input,{...cap,deep:cap.fast},none),
    "R9-full":assembleUnified(input,cap,none),
    ...Object.fromEntries(Object.entries(variants).map(([name,modules])=>[name,assembleUnified(input,cap,modules)])),
  };
  if (proposalRows) {
    const item=proposalRows.get(row.id);
    if (item&&row.text!==item.text) throw new Error("Mismatched condition input: "+row.id);
    results["Condition-Spans"]=assembleUnified(input,conditionRoute(input,cap,item),frozenUnifiedModules);
  }
  const outputs = Object.fromEntries(Object.entries(results).map(([name,r])=>[name,{...r.output,name}]));
  const measures = Object.fromEntries(names.map(n=>[n,measure(row,outputs[n])]));
  return {id:row.id,group:row.group,row,outputs,measures,student:Object.fromEntries(names.map(n=>[n,{
    tasks:results[n].tasks,review:results[n].reviews,source:results[n].sourceView,decisions:results[n].trace,
    anchor:results[n].anchor,...product(row,results[n]),
  }]))};
}

function summarize(examples) {
  const metrics=Object.fromEntries(names.map(n=>[n,counts(examples,n)]));
  const score = n => examples.map(r=>r.student[n].status);
  const calculate=n=>{
    const s=score(n);
    const sum=k=>s.reduce((a,r)=>a+Number(r[k]),0);
    const pair=k=>[0,1].map(i=>s.reduce((a,r)=>a+Number(r[k][i]),0));
    const base="R9-full";
    const retained=examples.filter(r=>r.measures[base].value.complete);
    return {correctTime:pair("correctTime"),review:pair("review"),linked:sum("linked"),falseReview:sum("falseReview"),
      conditional:pair("conditional"),subject:pair("subject"),reminders:sum("reminders"),confirmations:sum("confirmations"),
      confirmationMessages:[sum("needsHuman"),s.length],writes:sum("writes"),extra:sum("extra"),missing:sum("missing"),retained:[retained.filter(r=>r.measures[n].value.complete).length,retained.length],
      fixed:examples.filter(r=>!r.measures[base].value.complete&&r.measures[n].value.complete).map(r=>r.id),
      lost:retained.filter(r=>!r.measures[n].value.complete).map(r=>r.id)};
  };
  return {metrics,student:Object.fromEntries(names.map(n=>[n,calculate(n)]))};
}
try {
  const primary=[];
  const regression=[];
  for (const row of rows) primary.push(await evaluate(row));
  for (const row of regressions) regression.push(await evaluate(row));
  const additional={};
  for (const row of extraRegression) (additional[row.split]??=[]).push(await evaluate(row));
  const { metrics, student } = summarize(primary);
  const older = summarize(regression);
  const byCategory = Object.fromEntries([...new Set(rows.map(r=>r.category))].map(k=>[k,
    summarize(primary.filter(e=>e.row.category===k))]));
  const lab = {mode:"unified",productStudy:hash!==expected,hash,examples:primary,metrics,student,
    regression:{...older,examples:regression,originalHash:prior.hash},
    byCategory, historical:Object.fromEntries(Object.entries(additional).map(([k,examples])=>[k,summarize(examples)])),
    frozenModelConfig:frozenUnifiedModules,meta:{clause:clause.meta.sha256,r9:r9.meta.sha256,r9Bytes:r9.meta.bytes,
      ...(expandedLattice?{decoder:"expanded-lattice"}:{}),
      ...(proposalBytes?{conditionProposals:createHash("sha256").update(proposalBytes).digest("hex"),conditionRegression:Boolean(auxiliary)}:{}),
      ...(donor?{donor:donor.meta.r9,donorBytes:donor.meta.r9Bytes}:{})},
    sender:prior.sender,teachers:{}};
  writeFileSync(reportPath,gzipSync(JSON.stringify(lab)+"\n"));
  const compact = m=>Object.fromEntries(names.map(n=>[n,[m[n].complete,m[n].labelComplete,m[n].fields.owned,m[n].highRisk]]));
  console.log(JSON.stringify({primary:compact(metrics),regression:compact(older.metrics),student},null,2));
} finally {
  await clause.sess.release();
  await r9.sess.release();
}
