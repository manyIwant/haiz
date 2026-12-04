import { readFileSync,writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { matchSpans } from "../../r7/scoring.mjs";

const [output,...suites]=process.argv.slice(2);
if (!suites.length) throw Error("Usage: score_scope OUT.json NAME=ARCHIVE.gz ...");
const key=span=>span.s+":"+span.e;
const shared=(a,b)=>Math.max(0,Math.min(a.e,b.e)-Math.max(a.s,b.s));
const conditions=frame=>[...new Map(frame.fields.filter(f=>f.type==="condition").map(f=>[key(f),f])).values()];

function scope(example,name) {
  const {row:{text,frames:gold}}=example;
  const pred=example.outputs[name].frames;
  const wanted=gold.flatMap((f,i)=>f.role==="task"?[{i,...f}]:[]);
  const proposed=pred.flatMap((f,i)=>f.role==="task"?[{i,...f}]:[]);
  const matching=matchSpans(wanted,proposed);
  const predicted=proposed.flatMap(f=>conditions(f).filter(x=>text.slice(x.s,x.e)===x.text).map(s=>({...s,owner:f.i})));
  const truth=wanted.flatMap((f,i)=>conditions(f).map(s=>({...s,owner:f.i,predOwner:proposed[matching.get(i)]?.i})));
  const all=pred.flatMap(conditions);
  const used=new Set();
  const exact=truth.map(span=>{
    const chosen=predicted.findIndex((s,i)=>!used.has(i)&&s.owner===span.predOwner&&key(s)===key(span));
    if (chosen!==-1) used.add(chosen);
    const globally=all.some(s=>key(s)===key(span));
    const overlap=predicted.some(s=>s.owner===span.predOwner&&shared(s,span)*2>=Math.max(s.e-s.s,span.e-span.s));
    const reason=chosen!==-1?"exact":span.predOwner===undefined?"task-missing":globally?"wrong-owner":overlap?
      "boundary":"missing-field";
    return {gold:{...span,text:text.slice(span.s,span.e)},reason};
  });
  return {truth:truth.length,predicted:predicted.length,tp:used.size,fp:predicted.length-used.size,fn:truth.length-used.size,
    perfect:truth.length===used.size&&predicted.length===used.size,exact,
    unmatched:predicted.filter((_,i)=>!used.has(i))};
}

function readSuite(file) {
  const archive=JSON.parse(gunzipSync(readFileSync(file)));
  const models=Object.keys(archive.examples[0].outputs);
  const results={};
  for (const name of models) {
    const rows=archive.examples.map(ex=>({id:ex.id,text:ex.row.text,...scope(ex,name)}));
    const sum=(k)=>rows.reduce((n,r)=>n+r[k],0);
    const tp=sum("tp"), fp=sum("fp"), fn=sum("fn");
    const reasons={};
    for (const row of rows) for (const {reason} of row.exact) reasons[reason]=(reasons[reason]??0)+1;
    results[name]={gold:sum("truth"),predicted:sum("predicted"),tp,fp,fn,reasons,
      precision:tp+fp?tp/(tp+fp):null,recall:tp+fn?tp/(tp+fn):null,strictConditionMessages:[
        rows.filter(r=>r.truth&&r.perfect).length,rows.filter(r=>r.truth).length],
      falseConditionMessages:rows.filter(r=>!r.truth&&r.fp).length,
      differences:rows.filter(r=>!r.perfect)};
  }
  return {hash:archive.hash,messages:archive.examples.length,results};
}

const report=Object.fromEntries(suites.map(value=>{
  const eq=value.indexOf("=");
  if (eq<=0) throw Error("Use NAME=PATH");
  return [value.slice(0,eq),readSuite(value.slice(eq+1))];
}));
writeFileSync(output,JSON.stringify(report)+"\n");
console.log(JSON.stringify(Object.fromEntries(Object.entries(report).map(([n,v])=>[n,Object.fromEntries(
  Object.entries(v.results).map(([m,{differences,...metrics}])=>[m,metrics]))])),null,2));
