import { readFileSync,writeFileSync } from "node:fs";
import { gunzipSync,gzipSync } from "node:zlib";
import { counts,measure } from "../../fusion/metrics.mjs";

const [modelFile,input,out]=process.argv.slice(2);
if (!out) throw Error("Usage: evaluate-directive CHECKPOINT BASELINE.gz OUT.gz");
const checkpoint=JSON.parse(readFileSync(modelFile));
const report=JSON.parse(gunzipSync(readFileSync(input)));
const modelName="with-Directive";
function probability(text) {
  const chars=[...text.normalize("NFKC").toLowerCase().replace(/\s+/gu," ")];
  const count=new Map();
  for (let n=checkpoint.minN;n<=checkpoint.maxN;n++) for (let i=0;i<=chars.length-n;i++) {
    const f=chars.slice(i,i+n).join("");
    if (Object.hasOwn(checkpoint.vocabulary,f)) count.set(f,1+(count.get(f)??0));
  }
  let norm=0,score=0;
  for (const [term,n] of count.entries()) {
    const [idf,weight]=checkpoint.vocabulary[term], x=idf*(1+Math.log(n));
    score+=x*weight;
    norm+=x*x;
  }
  return 1/(1+Math.exp(-(checkpoint.intercept+(norm?score/Math.sqrt(norm):0))));
}

function alternate(entry) {
  const row=entry.row;
  const base=entry.outputs.Unified;
  const prior=entry.student.Unified;
  const p=probability(row.text);
  const tasks=base.frames.filter(f=>f.role==="task");
  const blocked=tasks.length===1 && row.sender!=="official" && !base.frames.some(f=>["cancel","reschedule"].includes(f.role)) &&
    p<checkpoint.threshold;
  const adjustment=blocked?"统计模型判定新待办证据弱，保留原文待核对":"任务和历史结构照常进入 Unified";
  const output={...base,name:modelName,frames:base.frames.map(f=>blocked&&f.role==="task"?
      {...f,role:"uncertain",reviewReason:adjustment}:f)};
  const status={...prior.status};
  const review=[...prior.review];
  if (blocked) {
    const gold=row.frames.filter(f=>f.role==="task");
    status.match=0;
    status.missing=gold.length;
    status.extra=0;
    status.correctTime=[0,status.correctTime[1]];
    status.conditional=[0,status.conditional[1]];
    status.subject=[0,status.subject[1]];
    status.reminders=0;
    status.confirmations++;
    status.needsHuman=1;
    review.push({evidence:tasks[0].span,role:"uncertain",state:"pending",reason:adjustment});
  }
  entry.outputs[modelName]=output;
  entry.measures[modelName]=measure(row,output);
  entry.student[modelName]={...prior,tasks:blocked?[]:prior.tasks,review,status,extra:blocked?[]:prior.extra,
    missed:blocked?row.frames.filter(f=>f.role==="task").map(f=>row.text.slice(f.s,f.e)):prior.missed,
    directive:{p,threshold:checkpoint.threshold,blocked,adjustment}};
}

function compare(set) {
  for (const e of set.examples) alternate(e);
  set.metrics[modelName]=counts(set.examples,modelName);
  const sum=(n,k)=>set.examples.reduce((acc,e)=>acc+Number(e.student[n].status[k]),0);
  const pairs=(n,k)=>[0,1].map(i=>set.examples.reduce((acc,e)=>acc+Number(e.student[n].status[k][i]),0));
  const comp=n=>({
    complete:set.metrics[n].complete,
    strict:set.metrics[n].labelComplete,
    recall:set.metrics[n].task.recall,
    extra:sum(n,"extra"),missing:sum(n,"missing"),
    highRiskMessages:set.examples.filter(e=>e.measures[n].value.highRisk>0).length,
    extraRate:set.metrics[n].task.fp/Math.max(1,set.metrics[n].task.tp+set.metrics[n].task.fp),
    review:[sum(n,"needsHuman"),set.examples.length],
  });
  const correct=set.examples.filter(e=>e.measures.Unified.value.complete);
  const retained=correct.filter(e=>e.measures[modelName].value.complete);
  const newCorrect=set.examples.filter(e=>!e.measures.Unified.value.complete&&e.measures[modelName].value.complete);
  set.student[modelName]={...set.student.Unified,retained:[retained.length,correct.length],
    fixed:newCorrect.map(e=>e.id),lost:correct.filter(e=>!e.measures[modelName].value.complete).map(e=>e.id),
    confirmationMessages:[sum(modelName,"needsHuman"),set.examples.length],
    correctTime:pairs(modelName,"correctTime"),subject:pairs(modelName,"subject"),extra:sum(modelName,"extra"),missing:sum(modelName,"missing")};
  return {n:set.examples.length,Unified:comp("Unified"),learned:comp(modelName),retained:[retained.length,correct.length],
    fixed:newCorrect.map(e=>e.id),lost:set.student[modelName].lost};
}
const results={independent:compare(report),regression:compare(report.regression),modelBytes:readFileSync(modelFile).length,
  training:checkpoint.dev};
report.learnedExperiment=results;
writeFileSync(out,gzipSync(JSON.stringify(report)+"\n"));
console.log(JSON.stringify(results,null,2));
