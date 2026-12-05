import { createHash } from "node:crypto";
import { readFileSync,writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { matchSpans } from "../../r7/scoring.mjs";
import { changeCue, uncertainty } from "../../../web/src/intel/fusion/adapters.ts";

const [path,teacher,out]=process.argv.slice(2);
if (!out) throw Error("Usage: score_teacher_condition EVALUATION.gz TEACHER.json OUT.json");
const data=JSON.parse(gunzipSync(readFileSync(path)));
const bytes=readFileSync(teacher);
const run=JSON.parse(bytes);
const spec=JSON.parse(readFileSync(new URL("../product/weights.json",import.meta.url)))[run.variant];
const sha=b=>createHash("sha256").update(b).digest("hex");
if (run.dataSha256!==data.hash || run.conditionsSha256!==sha(readFileSync(new URL("./teacher_condition.py",import.meta.url))) ||
    spec.bytes!==run.weightBytes || run.files[spec.file]!==spec.sha256) throw Error("Condition teacher lineage mismatch");
const same=(a,b)=>a.s===b.s&&a.e===b.e;
const intersects=(a,b)=>Math.max(a.s,b.s)<Math.min(a.e,b.e);
const contains=(frame,span)=>span.s>=frame.s&&span.e<=frame.e;
const unique=pairs=>[...new Map(pairs.map(p=>[p.condition.s+":"+p.condition.e+"/"+p.owner,p])).values()];
const entries=data.examples.filter(e=>Object.hasOwn(run.predictions,e.id));
if (entries.length!==run.ids.length || Object.keys(run.predictions).length!==run.ids.length ||
    entries.some(e=>!run.ids.includes(e.id))) throw Error("Selected teacher input coverage differs");

function match(truth,predictions) {
  const used=new Set();
  let conditions=0, linked=0;
  for (const t of truth) {
    const overlaps=predictions.flatMap((p,i)=>same(p.condition,t.condition)?[i]:[]);
    conditions+=Number(overlaps.length>0);
    const correct=overlaps.find(i=>!used.has(i)&&predictions[i].owner===t.owner);
    if (correct!==undefined) { used.add(correct); linked++; }
  }
  return {truth:truth.length,proposed:predictions.length,conditions,linked,
    missed:truth.length-linked,extra:predictions.length-linked,complete:linked===truth.length&&linked===predictions.length};
}

const messages=entries.map(entry=>{
  const {row}=entry;
  const tasks=row.frames.filter(f=>f.role==="task");
  const truth=tasks.flatMap((f,owner)=>f.fields.filter(x=>x.type==="condition").map(condition=>({
    condition:{...condition,text:row.text.slice(condition.s,condition.e)},owner})));
  const proposals=entry.outputs.Unified.frames.filter(f=>f.role==="task");
  const matching=matchSpans(tasks,proposals);
  const ownerByProposal=new Map([...matching].map(([gold,proposal])=>[proposal,gold]));
  const baseline=unique(proposals.flatMap((f,i)=>f.fields.filter(x=>x.type==="condition")
    .map(condition=>({condition,owner:ownerByProposal.get(i)??-1}))));
  const reply=run.predictions[entry.id];
  const pairs=reply.parsed?.items??[];
  const teacher=unique(pairs.map(({condition,execution})=>{
    const matching=tasks.flatMap((task,i)=>contains(task,execution)?[i]:[]);
    const owner=matching.length===1?matching[0]:-1;
    const actionOk=owner!==-1&&tasks[owner].fields.some(f=>f.type==="action"&&intersects(f,execution));
    return {condition,execution,owner:actionOk?owner:-1};
  }));
  const protectedScope=uncertainty.test(row.text)||changeCue.test(row.text);
  const donor=protectedScope?[]:pairs.flatMap(({condition,execution})=>{
    const owners=proposals.flatMap((f,i)=>contains(f.span,condition)&&contains(f.span,execution)&&
      f.fields.some(a=>a.type==="action"&&intersects(a,execution))?[i]:[]);
    if (owners.length!==1) return [];
    const index=owners[0];
    return [{condition,execution,owner:ownerByProposal.get(index)??-1,frameIndex:index}];
  });
  const fused=unique([...proposals.flatMap((f,i)=>f.fields.filter(x=>x.type==="condition"&&
    !donor.some(d=>d.frameIndex===i&&intersects(x,d.condition))).map(condition=>({
      condition,owner:ownerByProposal.get(i)??-1}))),...donor]);
  return {id:entry.id,text:row.text,truth,reply,baseline,teacher,donor,fused,
    baseScore:match(truth,baseline),teacherScore:match(truth,teacher),fusionScore:match(truth,fused)};
});
const total=(label)=>Object.fromEntries(["truth","proposed","conditions","linked","missed","extra","complete"].map(
  key=>[key,messages.reduce((n,m)=>n+Number(m[label][key]),0)]));
const latency=messages.map(r=>r.reply.ms).sort((a,b)=>a-b);
const report={dataSha256:data.hash,model:run.variant,teacherRunSha256:sha(bytes),count:messages.length,
  valid:messages.filter(r=>r.reply.parsed!==null).length,peakRssKiB:run.peakRssKiB,p50Ms:latency[Math.floor(latency.length/2)],
  baseline:total("baseScore"),teacher:total("teacherScore"),fused:total("fusionScore"),
  donorProposed:messages.reduce((n,m)=>n+m.donor.length,0),messages};
writeFileSync(out,JSON.stringify(report)+"\n");
const {messages:_,...stats}=report;
console.log(JSON.stringify(stats,null,2));
