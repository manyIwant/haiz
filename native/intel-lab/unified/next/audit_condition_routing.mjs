import { readFileSync,writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { inspectRecovery } from "./recover_condition.mjs";

const [archive,predictions,suite,out]=process.argv.slice(2);
if (!out) throw Error("Usage: audit_condition_routing UNIFIED.gz PREDICTIONS.json SUITE OUT.json");
const frozen=JSON.parse(gunzipSync(readFileSync(archive)));
const chosen=JSON.parse(readFileSync(predictions)).eval[suite];
if (!chosen||frozen.hash!==chosen.hash||frozen.examples.length!==chosen.messages.length) {
  throw Error("Frozen inputs and proposal suite do not match");
}
const eq=(a,b)=>a.s===b.s&&a.e===b.e;
const traced=[];
for (const [i,entry] of frozen.examples.entries()) {
  const row=entry.row;
  const p=chosen.messages[i];
  if (entry.id!==p.id||row.text!==p.text) throw Error("Case mismatch: "+entry.id);
  const input={raw:row.text,source:row.sender,sender:row.senderContext};
  const capture={deep:entry.outputs["R9-full"],fast:entry.outputs.Claude};
  const truth=row.frames.flatMap(f=>f.role==="task"?f.fields.filter(s=>s.type==="condition").map(c=>({
    task:f,condition:c,actions:f.fields.filter(a=>a.type==="action")})):[]);
  const hits=truth.map(({task,condition,actions})=>{
    const exact=q=>eq(task,q)&&eq(condition,q.condition)&&actions.some(a=>eq(a,q.action));
    const proposal=p.proposals.find(exact);
    const fromTop=p.top.find(exact);
    const route=inspectRecovery(input,capture,p).reason;
    const oracle=fromTop?inspectRecovery(input,capture,{proposals:[fromTop]}).reason:undefined;
    const reason=proposal?route:"not-selected";
    return {condition:{...condition,text:row.text.slice(condition.s,condition.e)},
      selected:Boolean(proposal),top3:Boolean(fromTop),reason,oracle};
  });
  if (hits.length) traced.push({id:entry.id,text:row.text,hits,selectedReason:inspectRecovery(input,capture,p).reason,
    proposalCount:p.proposals.length,base:capture.deep.frames.map(f=>({role:f.role,span:f.span}))});
}
const hits=traced.flatMap(e=>e.hits);
const reasons=(items,key)=>items.reduce((tot,r)=>({...tot,[r[key]]:(tot[r[key]]??0)+1}),{});
const stats={dataset:frozen.hash,conditions:hits.length,exactSelected:hits.filter(h=>h.selected).length,
  exactTop3:hits.filter(h=>h.top3).length,selection:reasons(hits,"reason"),
  top3Route:reasons(hits.filter(h=>h.oracle),"oracle")};
writeFileSync(out,JSON.stringify({...stats,traced},null,2)+"\n");
console.log(JSON.stringify(stats,null,2));
