import { readFileSync,writeFileSync } from "node:fs";
import { gunzipSync,gzipSync } from "node:zlib";

const [frozenFile,candidateFile,output,...controls]=process.argv.slice(2);
if (!output) throw Error("Usage: compare-models BASELINE.gz CONTINUAL.gz REPORT.gz [NAME=OTHER.gz ...]");
const read=path=>JSON.parse(gunzipSync(readFileSync(path)));
const baseline=read(frozenFile);
function trial(arg) {
  const eq=arg.indexOf("=");
  if (eq<1) throw Error("Use NAME=PATH to identify each additional model");
  const [name,source="Unified"]=arg.slice(0,eq).split("@");
  return [name,read(arg.slice(eq+1)),source];
}
const trials=[trial(candidateFile.includes("=")?candidateFile:"Continual="+candidateFile),...controls.map(trial)];
const trialNames=trials.map(([name])=>name);
if (new Set(trialNames).size!==trialNames.length||trialNames.some(name=>baseline.metrics[name])) {
  throw Error("Duplicate model name");
}
for (const [,run] of trials) {
  if (baseline.hash!==run.hash||(baseline.meta.r9===run.meta.r9&&!run.meta.donor&&!run.meta.decoder&&!run.meta.conditionProposals)||baseline.meta.clause!==run.meta.clause||
    JSON.stringify(baseline.frozenModelConfig)!==JSON.stringify(run.frozenModelConfig)) throw Error("Candidate run lineage mismatch");
}

function merge(original,trial,name,source) {
  if (original.examples.length!==trial.examples.length) throw Error("Candidate coverage mismatch");
  for (const [i,row] of original.examples.entries()) {
    const c=trial.examples[i];
    if (row.id!==c.id||row.row.text!==c.row.text) throw Error("Candidate case mismatch");
    if (!c.outputs[source]||!c.measures[source]||!c.student[source]) throw Error("Missing candidate output: "+source);
    row.outputs[name]={...c.outputs[source],name};
    row.measures[name]=c.measures[source];
    row.student[name]=c.student[source];
  }
  original.metrics[name]=trial.metrics[source];
  const wins=original.examples.filter(r=>r.measures.Unified.value.complete);
  const correct=r=>r.measures[name].value.complete;
  const retained=wins.filter(correct);
  original.student[name]={...trial.student[source],retained:[retained.length,wins.length],
    fixed:original.examples.filter(r=>!r.measures.Unified.value.complete&&correct(r)).map(r=>r.id),
    lost:wins.filter(r=>!correct(r)).map(r=>r.id)};
}

function metrics(original) {
  const names=["R9-full","Unified","with-Directive",...trialNames];
  const threads=Object.groupBy(original.examples,e=>e.row.thread??e.group);
  return Object.fromEntries(names.filter(k=>original.metrics[k]).map(k=>{
    const m=original.metrics[k],s=original.student[k],n=m.n;
    const extraMessages=original.examples.filter(e=>e.student[k].status.extra>0).length;
    const highRiskMessages=original.examples.filter(e=>e.measures[k].value.highRisk>0).length;
    const groups=Object.values(threads);
    const completeThreads=groups.filter(g=>g.every(e=>e.measures[k].value.complete)).length;
    const strictThreads=groups.filter(g=>g.every(e=>e.measures[k].value.labelComplete)).length;
    return [k,{n,complete:m.complete,strict:m.labelComplete,recall:m.task.recall,fields:m.fields.owned,
      attachments:m.attachments,shareObject:m.sharedObjects,shareTime:m.sharedTimes,extra:s.extra,missed:s.missing,
      extraMessages,highRiskMessages,falseHistory:s.falseReview,requiresReview:s.confirmationMessages,time:s.correctTime,
      completeThreads:[completeThreads,groups.length],strictThreads:[strictThreads,groups.length],
      retained:s.retained,fixed:s.fixed,lost:s.lost,taskFalsePositiveRate:m.task.fp/Math.max(1,m.task.tp+m.task.fp)}];
  }));
}
for (const [name,run,source="Unified"] of trials) {
  merge(baseline,run,name,source);
  merge(baseline.regression,run.regression,name,source);
}
baseline.nextExperiments={independent:metrics(baseline),regression:metrics(baseline.regression),
  runs:Object.fromEntries(trials.map(([name,run])=>[name,{meta:run.meta,primaryHash:run.hash}]))};
writeFileSync(output,gzipSync(JSON.stringify(baseline)+"\n"));
console.log(JSON.stringify(baseline.nextExperiments,null,2));
