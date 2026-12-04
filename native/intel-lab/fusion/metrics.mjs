import { similarity,valid } from "../../web/src/intel/fusion/types.ts";
import { score,summary } from "../r7/scoring.mjs";

const trueField=(a,b)=>a.type===b.type&&a.s===b.s&&a.e===b.e;
const qualifiers=(r)=>r.frames.filter(g=>g.role==="task").length===1&&r.frames.length===1;

export function measure(row,out) {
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

export function counts(rows,name) {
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
