import { createHash } from "node:crypto";
import { readFileSync,readdirSync,writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeContext } from "../../web/src/intel/context.ts";
import { similarity,valid } from "../../web/src/intel/fusion/types.ts";
import { complexity,consensus,fuseFields,routeChoice } from "../../web/src/intel/fusion/policy.ts";
import { score,summary } from "../r7/scoring.mjs";

const [input,directory,output,mode="select",configFile]=process.argv.slice(2);
if (!output||!["select","locked"].includes(mode)) throw Error("Usage: compare DATA CAPTURES OUT select|locked CONFIG");
const raw=readFileSync(input);
const hash=createHash("sha256").update(raw).digest("hex");
const all=raw.toString().trim().split("\n").map(JSON.parse);
const captured=Object.fromEntries(readdirSync(directory).filter(n=>n.endsWith(".json")).sort().map(n=>{
  const v=JSON.parse(readFileSync(join(directory,n)));
  if (v.data!==hash||Object.keys(v.predicted).length!==all.length) throw Error("Capture lineage or coverage mismatch "+n);
  return [n.slice(0,-5),v];
}));
const names=Object.keys(captured);
const families={
  Claude:["Claude"],R8:["R8"],R9:["R9-full","R9-expanded"],
  R10:["R10-biaffine","R10-edges","R10-gplinker"],
};
const primary=Object.values(families).flat();
if (primary.some(n=>!captured[n])) throw Error("Missing primary baseline");
const ctx=r=>makeContext({now:"2026-11-29T20:00:00",events:r.events,group:r.events?.[0]?.group??"Fusion"});
const views=r=>Object.fromEntries(names.map(n=>[n,captured[n].predicted[r.id]]));
const trueField=(a,b)=>a.type===b.type&&a.s===b.s&&a.e===b.e;
const qualifiers=(r)=>r.frames.filter(g=>g.role==="task").length===1&&r.frames.length===1;

function measure(row,out) {
  const value=score(row,out);
  const exact=new Set(),owned=new Set(),hypotheses=new Set(),negative=[0,0],condition=[0,0],history=[0,0];
  let times=[0,0],actions=[0,0];
  row.frames.forEach((f,i)=>{
    const role=out.frames.filter(g=>g.role===f.role&&similarity(g.span,f)>=.45);
    const fieldList=role.flatMap(g=>g.fields);
    for (const g of out.frames) for (const field of g.fields) {
      if (valid(row.text,field)) hypotheses.add(field.type+"/"+field.s+"/"+field.e);
    }
    for (const [j,g] of f.fields.entries()) {
      const global=out.frames.some(x=>x.fields.some(h=>trueField(g,h)&&valid(row.text,h)));
      const local=fieldList.some(h=>trueField(g,h)&&valid(row.text,h));
      if (global) exact.add(i+"/"+j);
      if (local) owned.add(i+"/"+j);
      if (g.type==="condition") {condition[1]++;condition[0]+=Number(local);}
    }
    if (f.role==="negation") {negative[1]++;negative[0]+=Number(Boolean(role.length));}
    if (f.role==="task"&&f.fields.some(a=>a.type==="action")&&f.fields.some(a=>a.type==="object")) {
      actions[1]++;
      actions[0]+=Number(role.some(p=>f.fields.filter(g=>g.type==="action"||g.type==="object")
        .every(g=>p.fields.some(h=>trueField(g,h)))));
    }
    if (row.sender==="official"&&row.target&&(f.role==="cancel"||f.role==="reschedule")) {
      history[1]++;history[0]+=Number(role.some(p=>p.change?.state==="review"&&p.change.candidates[0]===row.target));
    }
    if (f.sharedTime&&f.parent!==null) {
      times[1]++;
      const reference=row.frames[f.parent];
      const token=reference.fields.find(x=>x.type==="time");
      if (token&&role.some(p=>p.semanticTimes?.some(t=>t.value.evidence.s===token.s&&t.value.evidence.e===token.e&&
        out.frames[t.owner]&&similarity(out.frames[t.owner].span,reference)>=.45))) times[0]++;
    }
  });
  return {value,exact:[...exact],owned:[...owned],hypotheses:hypotheses.size,negative,condition,history,times,actions};
}

function combine(row,base,config) {
  const model=base[config.deep];
  const fast=base.Claude;
  const route=routeChoice(row.text,fast,model,row.sender,config);
  const context=ctx(row);
  const pair=route.used?[fast,model].filter(p=>p!==route.primary):[];
  const f=fuseFields(row.text,route.primary,pair,context,row.sender);
  const anchored=fuseFields(row.text,fast,route.used?[model]:[],context,row.sender);
  const big=[base.R8,base["R9-expanded"],base["R10-gplinker"],base["R10-biaffine"],base["R10-edges"]];
  const vote=consensus(row.text,big,row.sender);
  const separate=fuseFields(row.text,vote,big.filter(a=>a!==vote),context,row.sender);
  const duo=[base["R9-expanded"],base["R10-biaffine"]];
  const pairVote=consensus(row.text,duo,row.sender);
  const under=fuseFields(row.text,pairVote,duo.filter(p=>p!==pairVote),context,row.sender);
  const twoAnchored=fuseFields(row.text,duo[0],duo.slice(1),context,row.sender);
  const overheadMs=performance.now();
  fuseFields(row.text,route.primary,pair,context,row.sender);
  const overhead=performance.now()-overheadMs;
  const latency=fast.ms+(route.used?model.ms:0);
  return {
    "E-route":{...route.primary,ms:latency,route},
    "F-fusion":{...f.output,ms:latency+overhead,route,trace:f.trace},
    "F-Core-anchor":{...anchored.output,ms:latency+overhead,route:{...route,primary:fast},trace:anchored.trace},
    "G-all":{...separate.output,ms:big.reduce((n,x)=>n+x.ms,0)+overhead,trace:separate.trace},
    "G-two":{...under.output,ms:duo.reduce((n,x)=>n+x.ms,0)+overhead,trace:under.trace},
    "G-two-anchored":{...twoAnchored.output,ms:duo.reduce((n,x)=>n+x.ms,0)+overhead,trace:twoAnchored.trace},
  };
}

function counts(rows,name) {
  const data=rows.map(r=>({id:r.id,group:r.group,ms:r.outputs[name].ms,...r.measures[name]}));
  const totals=summary(data);
  const rate=(n,d)=>d?n/d:null;
  const fields={exact:data.reduce((n,r)=>n+r.exact.length,0),owned:data.reduce((n,r)=>n+r.owned.length,0),
    truth:rows.reduce((n,r)=>n+r.row.frames.reduce((s,f)=>s+f.fields.length,0),0),
    emitted:data.reduce((n,r)=>n+r.hypotheses,0)};
  fields.precision=rate(fields.exact,fields.emitted);
  fields.recall=rate(fields.exact,fields.truth);
  const primaryRetention=rows.filter(r=>r.measures.Claude.value.complete);
  const simple=rows.filter(r=>qualifiers(r.row));
  const pairs=Object.fromEntries(["negative","condition","history","times","actions"].map(key=>
    [key,[0,1].map(i=>data.reduce((n,r)=>n+r[key][i],0))]));
  return {...totals,...pairs,fields,retained:[primaryRetention.filter(r=>r.measures[name].value.complete).length,primaryRetention.length],
    simple:[simple.filter(r=>r.measures[name].value.complete).length,simple.length],
    deepCalls:rows.filter(r=>r.outputs[name].route?.used).length,
    selectedDeep:rows.filter(r=>r.outputs[name].route?.primary?.name!=="Claude"&&r.outputs[name].route?.used).length};
}

const configs=[];
for (const deep of ["R8","R9-full","R9-expanded","R10-gplinker"]) for (const threshold of [1,2]) {
  for (const margin of [0,.6,1.4,2.5]) configs.push({deep,threshold,margin});
}
if (process.env.FUSION_CALIBRATION==="exploratory") {
  for (const deep of ["R8","R9-full","R9-expanded","R10-gplinker","R10-biaffine"]) for (const threshold of [1,2]) {
    configs.push({deep,threshold,margin:0,preferStructured:true,fallbackForSimple:true});
  }
}
function select() {
  const includeFirst=process.env.FUSION_CALIBRATION==="exploratory";
  const dev=all.filter(row=>row.split==="dev"||(includeFirst&&row.split==="holdout"));
  const results=configs.map(config=>{
    let complete=0,risk=0,regress=0,calls=0,fp=0,fields=0;
    for (const row of dev) {
      const base=views(row);
      const route=routeChoice(row.text,base.Claude,base[config.deep],row.sender,config);
      const pair=route.used?[base.Claude,base[config.deep]].filter(p=>p!==route.primary):[];
      const estimate=fuseFields(row.text,route.primary,pair,ctx(row),row.sender).output;
      const m=measure(row,estimate);
      const baseline=score(row,base.Claude);
      complete+=Number(m.value.complete);risk+=m.value.highRisk;regress+=Number(baseline.complete&&!m.value.complete);
      calls+=Number(route.used);fp+=m.value.fp;fields+=m.owned.length;
    }
    return {config,complete,risk,regress,calls,fp,fields,score:complete-1.8*risk-1.35*regress-.11*fp-.025*calls+.045*fields};
  }).sort((a,b)=>b.score-a.score||a.calls-b.calls);
  return {selected:results[0].config,developmentRows:dev.length,results};
}

const calibration=mode==="select"?select():JSON.parse(readFileSync(configFile));
if (mode==="select") {
  writeFileSync(output,JSON.stringify(calibration,null,2)+"\n");
  console.log("locked",calibration.selected);
  process.exit(0);
}
const split=process.env.FUSION_SPLIT??"holdout";
const rows=all.filter(r=>r.split===split).map(row=>{
  const base=views(row);
  const outputs={...base,...combine(row,base,calibration.selected)};
  const measures=Object.fromEntries(Object.entries(outputs).map(([name,out])=>[name,measure(row,out)]));
  return {id:row.id,group:row.group,row,outputs,measures};
});
const labels=Object.keys(rows[0].outputs);
const metrics=Object.fromEntries(labels.map(name=>[name,counts(rows,name)]));
function oracle(selected) {
  let complete=0,anyExact=0,anyOwned=0,truth=0,bestSingle=0,conflict=0,falsePositiveFree=0;
  const types={};
  const records=rows.map(r=>{
    const choices=selected.filter(n=>r.measures[n].value.complete);
    const exact=new Set(selected.flatMap(n=>r.measures[n].exact));
    const owned=new Set(selected.flatMap(n=>r.measures[n].owned));
    const total=r.row.frames.reduce((n,f)=>n+f.fields.length,0);
    complete+=Number(Boolean(choices.length));anyExact+=exact.size;anyOwned+=owned.size;truth+=total;
    bestSingle+=Math.max(...selected.map(n=>r.measures[n].exact.length));
    conflict+=Number(selected.some(n=>r.measures[n].value.highRisk>0)&&selected.some(n=>r.measures[n].value.highRisk===0));
    falsePositiveFree+=Number(selected.some(n=>r.measures[n].value.complete&&!r.measures[n].value.highRisk));
    r.row.frames.forEach((f,i)=>f.fields.forEach((g,j)=>{
      const tally=types[g.type]??=[0,0,0];
      tally[2]++;
      tally[0]+=Number(exact.has(i+"/"+j));tally[1]+=Number(owned.has(i+"/"+j));
    }));
    return {id:r.id,choices,exact:exact.size,owned:owned.size,fields:total};
  });
  return {selected,complete,anyExact,anyOwned,truth,bestSingle,conflict,falsePositiveFree,types,records};
}
const main=oracle(primary), allOracle=oracle(names);
const uniqueCounts={Claude:0,R8:0,R9:0,R10:0,allFailed:0,multiple:0};
const matrix=rows.map(r=>{
  const success=Object.entries(families).filter(([,names])=>names.some(n=>r.measures[n].value.complete)).map(([family])=>family);
  if (!success.length) uniqueCounts.allFailed++;
  else if (success.length===1) uniqueCounts[success[0]]++;
  else uniqueCounts.multiple++;
  return {id:r.id,group:r.group,style:r.row.style,text:r.row.text,families:success,
    signals:complexity(r.row.text,r.outputs.Claude,r.row.sender).signals,
    models:Object.fromEntries(labels.map(n=>[n,{
      complete:r.measures[n].value.complete,fields:r.measures[n].exact,owned:r.measures[n].owned,
      errors:r.measures[n].value.reasons,highRisk:r.measures[n].value.highRisk,
      fp:r.measures[n].value.fp,fn:r.measures[n].value.fn,ms:r.outputs[n].ms,
    }]))};
});
const common={};
for (const row of matrix) {
  const every=row.models[primary[0]].errors.filter(e=>primary.every(n=>row.models[n].errors.includes(e)));
  for (const reason of every) common[reason]=(common[reason]??0)+1;
}
const report={hash,split,groups:new Set(rows.map(r=>r.group)).size,config:calibration.selected,
  meta:Object.fromEntries(names.map(n=>[n,{...captured[n],predicted:undefined}])),metrics,uniqueCounts,
  common,oracle:main,allOracle,matrix,examples:rows};
writeFileSync(output,JSON.stringify(report)+"\n");
console.log(JSON.stringify({groups:report.groups,messages:rows.length,oracle:[main.complete,main.anyExact,main.anyOwned,main.truth],uniqueCounts,
  metrics:Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,[v.complete,v.task.f1,v.highRisk,v.fields.owned,v.retained,v.deepCalls]]))}));
