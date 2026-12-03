import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { makeContext } from "../../web/src/intel/context.ts";
import { inspectMessage } from "../../web/src/intel/experiment/inspect.ts";
import { decodeStructure } from "../../web/src/intel/structure/decode.ts";
import { decodeContinuation } from "../../web/src/intel/continuation/decode.ts";
import { WordPiece } from "../../web/src/intel/lite/uie.ts";
import { loadCharacter, loadClause } from "../r6/ort.mjs";
import { openStructure } from "../r7/ort.mjs";
import { score, summary } from "../r7/scoring.mjs";

const [records,models,split,output,rbt3] = process.argv.slice(2);
if (!["dev","holdout","r7-regression","r6-regression"].includes(split) || !rbt3) {
  throw new Error("Usage: evaluate.mjs RECORDS MODEL_DIR dev|holdout|r7-regression|r6-regression OUTPUT RBT3_RELEASE_DIR");
}
const require=createRequire(new URL("../../web/package.json",import.meta.url));
const ort=await import(require.resolve("onnxruntime-web"));
ort.env.wasm.numThreads=1;
const bytes=readFileSync(records);
const raw=bytes.toString().trim().split("\n").map(JSON.parse);
const samples=raw.filter((r)=>r.split===(split.endsWith("regression") ? "holdout" : split)).map((r)=>{
  if (split!=="r6-regression") return r;
  const roles={item:"task",attach:"requirement",none:"uncertain",exempt:"exempt"};
  let parent=null;
  return {...r,sender:"unknown",frames:r.units.map((u,i)=>{
    if (u.role==="item") parent=i;
    return {...u,role:roles[u.role]??u.role,parent:u.role==="attach"?parent:null,fields:[]};
  })};
});
const src=(filename)=>new URL(filename,import.meta.url).pathname;
const frozen=src("../../web/public/models/");
const r7=await openStructure(resolve(frozen,"structure","distilled"));
const small=await loadCharacter();
const readJSON=(file)=>JSON.parse(readFileSync(file,"utf8"));
const teacher=readJSON(resolve(rbt3,"teacher-rbt3.json"));
const names=["frozen","partial","full","continued","partial-no-replay","partial-no-kd","rbt3-partial","rbt3-per-axis","partial-per-axis"];

function hash(value) { return createHash("sha256").update(value).digest("hex"); }
async function modelFiles(modelPath,tokenPath,meta) {
  const packed=readFileSync(modelPath), vocab=readFileSync(tokenPath,"utf8");
  if (meta.sha256!==hash(packed) || (meta.tokenizerSha256&&meta.tokenizerSha256!==hash(vocab))) throw Error("Artifact integrity failure "+modelPath);
  const engine=await ort.InferenceSession.create(packed);
  return { meta,tok:new WordPiece(vocab),sess:{release:()=>engine.release(),async run(feeds) {
    const out=await engine.run(Object.fromEntries(feeds.map(f=>[f.name,new ort.Tensor(f.type,f.data,f.dims)])));
    return Object.entries(out).map(([name,t])=>({name,data:t.data,dims:t.dims}));
  }}};
}
function fromLegacy(value) {
  const frames=[];
  const originals=new Map(value.evidence.filter(e=>e.original).map(e=>[e.normalized,e.original]));
  const original=(s)=>originals.get(s)??s;
  for (const item of value.result.items) {
    const f={role:"task",span:original(item.span),fields:[]};
    const evidence=item.when?.evidence;
    if (evidence) f.time={value:item.when.value,evidence:original(evidence)};
    frames.push(f);
  }
  for (const [i,item] of value.result.items.entries()) {
    const f=frames[i];
    if (f.time) f.time.owner=frames.findIndex(r=>r.span.s<=f.time.evidence.s&&r.span.e>=f.time.evidence.e);
    for (const r of item.requirements) if (r.evidence) frames.push({role:"requirement",span:original(r.evidence),parent:i,fields:[]});
    for (const r of item.exceptions) if (r.evidence) frames.push({role:"exempt",span:original(r.evidence),parent:i,fields:[]});
  }
  for (const c of value.result.changes) frames.push({role:c.op,span:original(c.span),fields:[],
    change:{state:"review",candidates:c.match ? [c.match.eventId] : []}});
  return {frames,starts:value.selected.slice(1).map(s=>s.original?.s??s.s),ms:value.ms};
}
const focus=(value)=>({frames:value.selected,starts:value.selected.slice(1).map(f=>f.span.s),ms:value.ms});
const ctx=(row)=>makeContext({now:"2026-11-29T20:00:00",events:row.events,group:"R8"});
function extra(row,output) {
  const ratio=(a,b)=>Math.max(0,Math.min(a.e,b.e)-Math.max(a.s,b.s))/Math.max(1,Math.max(a.e,b.e)-Math.min(a.s,b.s));
  const match=(frame)=>output.frames.find(f=>f.role===frame.role&&ratio(f.span,frame)>=.45);
  let conditionHits=0, conditionN=0, actionObjectHits=0, actionObjectN=0;
  const eq=(a,b)=>a.type===b.type&&a.s===b.s&&a.e===b.e;
  for (const g of row.frames) {
    const found=match(g);
    for (const field of g.fields.filter(f=>f.type==="condition")) {
      conditionN++;
      if (found?.fields?.some(f=>eq(f,field))) conditionHits++;
    }
    if (g.role==="task"&&g.fields.some(f=>f.type==="action")&&g.fields.some(f=>f.type==="object")) {
      actionObjectN++;
      const action=g.fields.some(f=>f.type==="action"&&found?.fields?.some(h=>eq(h,f)));
      const obj=g.fields.some(f=>f.type==="object"&&found?.fields?.some(h=>eq(h,f)));
      if (action&&obj) actionObjectHits++;
    }
  }
  const targetN=Number(Boolean(row.target)&&row.sender==="official");
  const target=targetN && row.frames.filter(f=>f.role==="cancel"||f.role==="reschedule").some(g=>
    match(g)?.change?.state==="review" && match(g)?.change?.candidates?.[0]===row.target);
  return { condition:[conditionHits,conditionN],actionObject:[actionObjectHits,actionObjectN],
    historyTarget:[Number(Boolean(target)),targetN] };
}
function summarize(results) {
  const combined=summary(results);
  for (const metric of ["condition","actionObject","historyTarget"]) {
    combined[metric]=[0,1].map(j=>results.reduce((n,r)=>n+r.extra[metric][j],0));
  }
  return combined;
}

const report={split,dataSha256:hash(bytes),environment:{node:process.version,platform:process.platform,arch:process.arch,ort:"WASM single-thread"},
  rows:{},gold:samples.map(({id,group,style,text,frames,sender,events,target})=>({id,group,style,text,frames,sender,events,target}))};
async function route(name, run, weights={}) {
  const rss0=process.memoryUsage().rss;
  await run(samples[0]);
  const results=[];
  for (const row of samples) {
    const value=await run(row);
    const measures=score(row,value);
    results.push({id:row.id,group:row.group,style:row.style,ms:value.ms,value:measures,extra:extra(row,value),
      signature:JSON.stringify(value.frames.map(f=>[f.role,f.span.text.replace(/[^\p{L}\p{N}]/gu,""),f.parent,f.time?.owner,f.change?.state])),
      ...(!measures.complete?{frames:value.frames,starts:value.starts}:{})});
  }
  const grouped=Map.groupBy(results,r=>r.group);
  const byStyle=Object.fromEntries([...Map.groupBy(results,r=>r.style)].map(([k,r])=>[k,summarize(r)]));
  const overall=summarize(results);
  report.rows[name]={weights,overall,byStyle,groupsConsistent:[...grouped.values()].filter(group=>
    new Set(group.map(r=>r.signature)).size===1).length, groups:grouped.size,rssBeforeMiB:rss0/2**20,
    rssAfterMiB:process.memoryUsage().rss/2**20,results};
  console.log(name,JSON.stringify(overall));
}

try {
  const exp4=await loadClause();
  try {
    await route("Exp.4",async row=>fromLegacy(await inspectMessage(row.text,ctx(row),{clause:exp4})),exp4.meta);
    await route("R7-character",async row=>focus(await decodeStructure(row.text,ctx(row),r7,{source:row.sender})),r7.meta);
    await route("Exp.4+R7",async row=>focus(await decodeStructure(row.text,ctx(row),r7,{source:row.sender,clause:exp4})),
      {exp4:exp4.meta.sha256,r7:r7.meta.sha256});
  } finally { await exp4.sess.release(); }
  const big=await modelFiles(resolve(rbt3,"teacher-rbt3.onnx"),resolve(rbt3,"teacher-rbt3.vocab.txt"),teacher);
  try { await route("RBT3-frozen",async row=>fromLegacy(await inspectMessage(row.text,ctx(row),{clause:big})),teacher); }
  finally { await big.sess.release(); }
  for (const name of names) {
    const root=resolve(models,name);
    const variant=await modelFiles(resolve(root,"model.onnx"),resolve(root,"vocab.txt"),readJSON(resolve(root,"clause-model.json")));
    try {
      if (name==="continued") {
        await route("Exp.4-continued",async row=>fromLegacy(await inspectMessage(row.text,ctx(row),{clause:variant})),variant.meta);
        continue;
      }
      const infer=(row,options={})=>decodeContinuation(row.text,ctx(row),variant,{...options,source:row.sender});
      await route(name,async row=>focus(await infer(row)),variant.meta);
      if (name==="partial"||name==="rbt3-partial") {
        await route(name+"+R6-boundary",async row=>focus(await infer(row,{boundaryAid:small})),variant.meta);
      }
      if (name==="partial") {
        await route(name+"-pipeline",async row=>focus(await infer(row,{pipeline:true})),variant.meta);
        await route(name+"-no-pointer",async row=>focus(await infer(row,{noPointer:true})),variant.meta);
      }
    } finally { await variant.sess.release(); }
  }
  writeFileSync(output,JSON.stringify(report,null,2)+"\n");
} finally { await Promise.all([r7.release(),small.release()]); }
