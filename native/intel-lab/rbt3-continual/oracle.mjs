import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { register, createRequire } from "node:module";
import { resolve } from "node:path";
import { makeContext } from "../../web/src/intel/context.ts";
import { readTime } from "../../web/src/intel/time.ts";
import { cleanWithOffsets } from "../../web/src/intel/experiment/evidence.ts";
import { structureTokens } from "../../web/src/intel/continuation/encode.ts";
import { WordPiece } from "../../web/src/intel/lite/uie.ts";
import { score, summary } from "../r7/scoring.mjs";

// Expose internal decoder stages for this process only. The frozen source and browser API stay intact.
const decoder=new URL("../../web/src/intel/continuation/decode.ts",import.meta.url);
register("data:text/javascript,"+encodeURIComponent(`
  import { readFileSync } from "node:fs";
  export function load(url, context, next) {
    if (url !== ${JSON.stringify(decoder.href)}) return next(url,context);
    return {format:"module-typescript",shortCircuit:true,source:readFileSync(new URL(url),"utf8")
           +"\\nexport { collectFields, graphFor, reviewChanges };\\n"};
  }
`));
const {collectFields,graphFor,reviewChanges,decodeContinuation}=await import(decoder.href);
const [records,split,out,...specs]=process.argv.slice(2);
if (!records||!out||!specs.length) throw Error("Usage: oracle.mjs RECORDS SPLIT OUTPUT MODEL_DIR [...]");
const require=createRequire(new URL("../../web/package.json",import.meta.url));
const ort=await import(require.resolve("onnxruntime-web"));
ort.env.wasm.numThreads=1;
const hash=(bytes)=>createHash("sha256").update(bytes).digest("hex");
const raw=readFileSync(records);
const samples=raw.toString().trim().split("\n").map(JSON.parse).filter(r=>r.split===split);
const modes={actual:{},boundaries:{bounds:true},fields:{fields:true},roles:{roles:true},relations:{relations:true},
  boundaryFields:{bounds:true,fields:true},boundaryFieldRole:{bounds:true,fields:true,roles:true},
  all:{bounds:true,fields:true,roles:true,relations:true},
  allWithRelativeEvidence:{bounds:true,fields:true,roles:true,relations:true,relativeEvidence:true}};
const relevant=(value)=>value==="cancel"||value==="reschedule";
const overlap=(a,b)=>Math.max(0,Math.min(a.e,b.e)-Math.max(a.s,b.s))/Math.max(1,Math.max(a.e,b.e)-Math.min(a.s,b.s));
const isExact=(x,y)=>x.type===y.type&&x.s===y.s&&x.e===y.e;
const compact=(f)=>({ s:f.s,e:f.e,text:f.text });

function extras(row,output) {
  const k={condition:[0,0],actionObject:[0,0],historyTarget:[0,0],fullyExact:[0,1],scopeFreeCondition:[0,0]};
  for (const g of row.frames) {
    const pred=output.frames.find(f=>f.role===g.role&&overlap(f.span,g)>=.45);
    for (const field of g.fields.filter(f=>f.type==="condition")) {
      k.condition[1]++;
      k.condition[0]+=Number(Boolean(pred?.fields.some(f=>isExact(field,f))));
      k.scopeFreeCondition[1]++;
      k.scopeFreeCondition[0]+=Number(output.frames.some(f=>f.fields.some(p=>isExact(field,p))));
    }
    const objs=g.fields.filter(f=>f.type==="object"), acts=g.fields.filter(f=>f.type==="action");
    if (g.role==="task" && acts.length && objs.length) {
      k.actionObject[1]++;
      k.actionObject[0]+=Number([...acts,...objs].every(f=>pred?.fields.some(p=>isExact(p,f))));
    }
    if (row.sender==="official"&&row.target&&relevant(g.role)) {
      k.historyTarget[1]++;
      k.historyTarget[0]+=Number(pred?.change?.state==="review"&&pred.change.candidates[0]===row.target);
    }
  }
  return k;
}

function applyRelations(frames,gold,mapping) {
  for (const [i,frame] of frames.entries()) {
    const annotation=gold[mapping[i]];
    if (!annotation||annotation.role!==frame.role) continue;
    const parent=mapping.findIndex((n,j)=>n===annotation.parent&&j<i&&frames[j].role==="task");
    const relative=annotation.sharedTime||annotation.role==="shared_object";
    if (annotation.parent!==null || frame.parent!==null) frame.parent=parent<0?null:parent;
    if (relative && parent>=0 && frames[parent].time) {
      frame.time=frames[parent].time;
      frame.sharedTime=true;
    } else if (frame.time?.owner!==i) {
      delete frame.time;
      frame.sharedTime=false;
    }
    if (frame.role==="shared_object") {
      if (parent>=0&&frames[parent].action) frame.action=frames[parent].action;
      else delete frame.action;
    }
  }
}

function outputFor(frames,ms=0) {
  return {frames,starts:frames.slice(1).map(f=>f.span.s),ms};
}

async function predict(row,model,oracles) {
  const ctx=makeContext({now:"2026-11-29T20:00:00",events:row.events,group:row.group.startsWith("r9-")?"R9":"R8"});
  const trust={source:row.sender};
  const selected=await decodeContinuation(row.text,ctx,model,trust);
  const baseline=outputFor(selected.selected,selected.ms);
  if (!oracles) return {actual:baseline};
  const map=cleanWithOffsets(row.text);
  const text=map.text;
  // Gold ranges are authored in original UTF-16 offsets. Find their range in clean input.
  const chars=[];
  for (let start=0;start<text.length;) {
    const end=start+String.fromCodePoint(text.codePointAt(start)).length;
    const range=map.original(start,end);
    if (range) chars.push({start,end,...range});
    start=end;
  }
  function clean(range) {
    const inside=chars.filter(c=>c.s>=range.s&&c.e<=range.e);
    if (!inside.length) return null;
    const s=inside[0].start,e=inside.at(-1).end;
    return {s,e,text:text.slice(s,e),sent:0};
  }
  const actualParts=baseline.frames.map(f=>clean(f.span)).filter(Boolean);
  const goldParts=row.frames.map(clean);
  if (goldParts.some(p=>!p)) throw Error("Unmappable gold geometry "+row.id);
  const stock=await structureTokens(text,model);
  const predictedFields=collectFields(text,stock,model.meta.fields);
  const goldFields=row.frames.flatMap(f=>f.fields.flatMap(field=>{
    const span=clean(field);
    return span?[{...span,type:field.type,confidence:1}]:[];
  }));
  const original=(range)=>map.original(range.s,range.e)??range;
  const result={actual:baseline};
  for (const [name,mode] of Object.entries(modes).slice(1)) {
    const parts=mode.bounds?goldParts:actualParts;
    const mapping=parts.map(part=>goldParts.findIndex(g=>overlap(g,part)>=.55));
    const tokens=mode.roles?{...stock,data:new Map(stock.data)}:stock;
    if (mode.roles) for (const [i,p] of parts.entries()) {
      const role=row.frames[mapping[i]]?.role;
      if (!role) continue;
      const source=tokens.data.get(p.s)??tokens.data.get(tokens.tokens.find(t=>t.s>=p.s&&t.s<p.e)?.s);
      const logits=model.meta.structureRoles.map(label=>Number(label===role));
      tokens.data.set(p.s,{...source,role:logits,query:source?.query??new Float32Array(model.meta.relationWidth)});
    }
    const fields=mode.fields?goldFields:predictedFields;
    const graph=graphFor(parts,fields,model,tokens,ctx,trust);
    if (mode.roles) {
      for (const [i,frame] of graph.frames.entries()) {
        if (row.frames[mapping[i]]?.role && frame.role!==row.frames[mapping[i]].role) {
          throw Error("Gold role overridden for "+row.id);
        }
      }
    }
    if (mode.relations) applyRelations(graph.frames,row.frames,mapping);
    if (mode.bounds&&mode.fields&&mode.relations) {
      for (const [i,frame] of graph.frames.entries()) {
        const time=frame.fields.find(f=>f.type==="time");
        const value=time&&(readTime(time.text,ctx)?.field.value??(mode.relativeEvidence
          ? {start:null,end:null,deadline:false,precision:"vague",label:time.text} : null));
        if (value&&!frame.time&&frame.role==="task") frame.time={value,owner:i,evidence:time};
      }
      applyRelations(graph.frames,row.frames,mapping);
    }
    await reviewChanges([{frames:graph.frames}],row.text,ctx,model,row.sender);
    if (mode.relations&&row.target&&row.sender==="official") for (const frame of graph.frames) {
      if (frame.change?.state==="review") frame.change.candidates=[row.target];
    }
    for (const frame of graph.frames) {
      frame.span=original(frame.span);
      frame.fields=frame.fields.map(f=>({...f,...original(f)}));
      if (frame.time) frame.time={...frame.time,evidence:original(frame.time.evidence)};
      if (frame.action) frame.action={...frame.action,evidence:original(frame.action.evidence)};
    }
    result[name]=outputFor(graph.frames);
  }
  return result;
}

const report={dataSha256:hash(raw),split,groups:new Set(samples.map(r=>r.group)).size,rows:{}};
for (const spec of specs) {
  const [dir,mode]=spec.split("::");
  const meta=JSON.parse(readFileSync(resolve(dir,"clause-model.json"),"utf8"));
  const bytes=readFileSync(resolve(dir,"model.onnx"));
  const vocab=readFileSync(resolve(dir,"vocab.txt"));
  if (meta.sha256!==hash(bytes)||meta.tokenizerSha256!==hash(vocab)) throw Error("Model integrity check failed");
  const engine=await ort.InferenceSession.create(bytes);
  const model={meta,tok:new WordPiece(vocab.toString()),sess:{async run(feeds) {
    const res=await engine.run(Object.fromEntries(feeds.map(f=>[f.name,new ort.Tensor(f.type,f.data,f.dims)])));
    return Object.entries(res).map(([name,t])=>({name,data:t.data,dims:t.dims}));
  }}};
  const result={};
  try {
    for (const row of samples) {
      for (const [name,output] of Object.entries(await predict(row,model,mode==="oracle"))) {
        const value=score(row,output);
        const extra=extras(row,output);
        extra.fullyExact[0]=Number(value.labelComplete&&value.fields[0]===value.fields[1]
          && value.fields[0]===output.frames.flatMap(f=>f.fields).length&&extra.historyTarget[0]===extra.historyTarget[1]);
        (result[name]??=[]).push({id:row.id,group:row.group,style:row.style,ms:output.ms,value,extra,output});
      }
    }
  } finally { await engine.release(); }
  for (const [name,rows] of Object.entries(result)) {
    const summarize=(values)=>{
      const totals=summary(values);
      for (const key of Object.keys(values[0].extra)) {
        totals[key]=[0,1].map(i=>values.reduce((n,r)=>n+r.extra[key][i],0));
      }
      return totals;
    };
    const overall=summarize(rows);
    report.rows[dir.split("/").at(-1)+"/"+name]={weights:meta.sha256,overall,rows,
      byStyle:Object.fromEntries([...Map.groupBy(rows,r=>r.style)].map(([style,r])=>[style,summarize(r)]))};
    console.log(dir.split("/").at(-1),name,JSON.stringify(overall));
  }
  writeFileSync(out,JSON.stringify(report,null,2)+"\n");
}
