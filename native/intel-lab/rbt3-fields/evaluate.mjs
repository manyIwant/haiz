import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { join, basename } from "node:path";
import { makeContext } from "../../web/src/intel/context.ts";
import { decodeFieldStudy } from "../../web/src/intel/fields/decode.ts";
import { representTime } from "../../web/src/intel/fields/time.ts";
import { WordPiece } from "../../web/src/intel/lite/uie.ts";
import { score, summary } from "../r7/scoring.mjs";

const [data,split,destination,...args]=process.argv.slice(2);
if (!destination||!args.length) throw Error("Usage: evaluate DATA SPLIT OUT MODELDIR[::flags] ...");
const req=createRequire(new URL("../../web/package.json",import.meta.url));
const ort=await import(req.resolve("onnxruntime-web"));
ort.env.wasm.numThreads=1;
const raw=readFileSync(data);
const rows=raw.toString().split("\n").filter(Boolean).map(JSON.parse).filter(r=>r.split===split);
const hash=(bytes)=>createHash("sha256").update(bytes).digest("hex");
const match=(a,b)=>a.type===b.type&&a.s===b.s&&a.e===b.e;
const iou=(a,b)=>Math.max(0,Math.min(a.e,b.e)-Math.max(a.s,b.s))/Math.max(1,Math.max(a.e,b.e)-Math.min(a.s,b.s));
function unique(fields) {
  return [...new Map(fields.map(f=>[f.type+"/"+f.s+"/"+f.e,f])).values()];
}
function tally(gold,pred,predicate) {
  const remaining=[...pred];
  let hit=0;
  for (const g of gold) {
    const i=remaining.findIndex(p=>predicate(g,p));
    if (i>=0) {remaining.splice(i,1);hit++;}
  }
  return [hit,pred.length,gold.length];
}
function metrics(row,value,ctx) {
  const scored=score(row,{frames:value.frames,starts:value.frames.slice(1).map(f=>f.span.s),ms:0});
  const rawFields=unique(value.rawFields);
  const gold=unique(row.frames.flatMap(f=>f.fields));
  const ret={fields:tally(gold,rawFields,match), tolerant:tally(gold,rawFields,(a,b)=>a.type===b.type&&
      Math.abs(a.s-b.s)<=1&&Math.abs(a.e-b.e)<=1),
    scoped:[0,0],condition:[0,0],actions:[0,0],timeEvidence:[0,0],sharedTimeSem:[0,0],calendar:[0,0],
    history:[0,0],unsubstantiatedTimestamp:[0,0],falseTasks:[scored.fp,0]};
  for (const [i,g] of row.frames.entries()) {
    const pred=value.frames.find(p=>p.role===g.role&&iou(p.span,g)>=.45);
    for (const cond of g.fields.filter(f=>f.type==="condition")) {
      ret.condition[1]++;
      if (rawFields.some(f=>match(cond,f))) ret.condition[0]++;
      ret.scoped[1]++;
      if (pred?.fields.some(f=>match(cond,f))) ret.scoped[0]++;
    }
    const actions=g.fields.filter(f=>f.type==="action"), objects=g.fields.filter(f=>f.type==="object");
    if (actions.length&&objects.length&&g.role==="task") {
      ret.actions[1]++;
      ret.actions[0]+=Number([...actions,...objects].every(f=>pred?.fields.some(p=>match(f,p))));
    }
    const times=g.fields.filter(f=>f.type==="time");
    for (const f of times) {
      const truth=representTime({...f,text:row.text.slice(f.s,f.e)},ctx);
      if (truth.type==="event-relative"||truth.type==="pending") {
        ret.timeEvidence[1]++;
        ret.timeEvidence[0]+=Number(Boolean(pred?.semanticTimes?.some(p=>p.value.evidence.s===f.s&&p.value.evidence.e===f.e
          && p.value.type===truth.type&&p.value.relation===truth.relation&&p.value.reference===truth.reference)));
      }
      if (truth.knownDate&&truth.knownClock) {
        ret.calendar[1]++;
        ret.calendar[0]+=Number(Boolean(pred?.semanticTimes?.some(p=>p.value.knownDate===truth.knownDate&&p.value.knownClock===truth.knownClock
          &&p.value.evidence.s===f.s&&p.value.evidence.e===f.e)));
      }
    }
    if (g.sharedTime) {
      ret.sharedTimeSem[1]++;
      const owner=row.frames[g.parent];
      const source=owner?.fields.find(f=>f.type==="time");
      ret.sharedTimeSem[0]+=Number(Boolean(source&&pred?.semanticTimes?.some(t=>t.value.evidence.s===source.s&&t.value.evidence.e===source.e
        && value.frames[t.owner]&&iou(value.frames[t.owner].span,owner)>=.45)));
    }
    if (row.sender==="official"&&row.target&&(g.role==="reschedule"||g.role==="cancel")) {
      ret.history[1]++;
      ret.history[0]+=Number(pred?.change?.state==="review"&&pred.change.candidates[0]===row.target);
    }
  }
  for (const item of value.frames.flatMap(f=>f.semanticTimes??[])) {
    if (item.value.type==="event-relative"||item.value.type==="pending") {
      ret.unsubstantiatedTimestamp[1]++;
      ret.unsubstantiatedTimestamp[0]+=Number(Boolean(item.value.normalized?.start));
    }
  }
  return {value:scored,extra:ret};
}

function oracle(value,row,ctx,mode) {
  const frame=(g)=>({s:g.s,e:g.e,text:row.text.slice(g.s,g.e)});
  const golden=unique(row.frames.flatMap(g=>g.fields.map(f=>({...f,text:row.text.slice(f.s,f.e),confidence:1}))));
  const useFrames=mode==="boundaryFields" || mode==="structure";
  const useRoles=mode==="structure";
  const fields=mode==="boundary"?value.rawFields:golden;
  const bases=(useFrames||mode==="boundary")?row.frames.map((g,i)=>{
    const found=value.frames.find(p=>iou(p.span,g)>=.45);
    return {span:frame(g), fields:[],role:useRoles?g.role:found?.role??"task",parent:null,
      ...(useRoles?{parent:g.parent,sharedTime:g.sharedTime,change:row.target&&row.sender==="official"&&
        (g.role==="cancel"||g.role==="reschedule")?{state:"review",candidates:[row.target]}:undefined}:{})};
  }):value.frames;
  const frames=bases.map((f,i)=>{
    const selected=fields.filter(v=>v.s>=f.span.s&&v.e<=f.span.e);
    const t=selected.filter(v=>v.type==="time").map(v=>({value:representTime(v,ctx),owner:i}));
    const action=selected.find(v=>v.type==="action");
    const past=useRoles&&row.frames[i].sharedTime?row.frames[row.frames[i].parent]?.fields.find(v=>v.type==="time"):null;
    const inherited=past?{value:representTime({...past,text:row.text.slice(past.s,past.e)},ctx),owner:row.frames[i].parent}:null;
    const priorAction=useRoles&&f.role==="shared_object"?row.frames[f.parent]?.fields.find(v=>v.type==="action"):null;
    const semanticTimes=[...t,...(inherited?[inherited]:[])];
    const normalized=semanticTimes.find(x=>x.value.normalized?.start);
    return {...f,fields:selected,semanticTimes,...(normalized?{time:{value:normalized.value.normalized,evidence:normalized.value.evidence,
      owner:normalized.owner}}:{}),...(action?{action:{evidence:action,owner:i}}:priorAction?{
        action:{evidence:{...priorAction,text:row.text.slice(priorAction.s,priorAction.e)},owner:f.parent}}:{})};
  });
  return {...value,frames,rawFields:fields};
}

const report={hash:hash(raw),split,groups:new Set(rows.map(r=>r.group)).size,rows:{}};
for (const arg of args) {
  const [dir,mode=""]=arg.split("::");
  const meta=JSON.parse(readFileSync(join(dir,"clause-model.json")));
  const bytes=readFileSync(join(dir,"model.onnx")), vocab=readFileSync(join(dir,"vocab.txt"));
  if (hash(bytes)!==meta.sha256||hash(vocab)!==meta.tokenizerSha256) throw Error("Artifact verification failed");
  const engine=await ort.InferenceSession.create(bytes);
  const model={meta,tok:new WordPiece(vocab.toString()),sess:{async run(feeds) {
    const out=await engine.run(Object.fromEntries(feeds.map(v=>[v.name,new ort.Tensor(v.type,v.data,v.dims)])));
    return Object.entries(out).map(([name,t])=>({name,data:t.data,dims:t.dims}));
  }}};
  const modes=mode==="oracle"?["actual","fields","boundary","boundaryFields","structure"]:["actual"];
  const results=Object.fromEntries(modes.map(k=>[k,[]]));
  const startMem=process.memoryUsage().rss;
  for (const row of rows) {
    const ctx=makeContext({now:"2026-11-29T20:00:00",events:row.events,group:row.events?.[0]?.group??"R10"});
    const start=performance.now();
    const actual=await decodeFieldStudy(row.text,ctx,model,meta.r10??null,{source:row.sender,joint:mode!=="separate",
        link:mode!=="norelations",guard:mode!=="noguard",blend:mode==="blend"});
    const ms=performance.now()-start;
    for (const type of modes) {
      const output=type==="actual"?actual:oracle(actual,row,ctx,type);
      const measured=metrics(row,output,ctx);
      results[type].push({id:row.id,group:row.group,style:row.style,ms:type==="actual"?ms:0,
        ...measured,frames:output.frames,rawFields:output.rawFields});
    }
  }
  const endMem=process.memoryUsage().rss;
  await engine.release();
  for (const [type,result] of Object.entries(results)) {
    const measures=summary(result);
    const extra={};
    for (const [key,values] of Object.entries(result[0].extra)) {
      extra[key]=values.map((_,i)=>result.reduce((n,r)=>n+r.extra[key][i],0));
    }
    const name=basename(dir)+(mode&&mode!=="oracle"?"/"+mode:"")+"/"+type;
    report.rows[name]={measures,extra,bytes:meta.bytes,rssBeforeMiB:startMem/2**20,rssAfterMiB:endMem/2**20,
      strictNoPunctuation:summary(result.filter(x=>x.style==="none")),examples:result};
    console.log(name,JSON.stringify({complete:measures.complete,f1:measures.task.f1,risk:measures.highRisk,extra}));
  }
  writeFileSync(destination,JSON.stringify(report)+"\n");
}
