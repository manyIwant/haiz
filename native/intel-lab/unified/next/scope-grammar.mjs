import { changeCue, uncertainty } from "../../../web/src/intel/fusion/adapters.ts";
import { valid } from "../../../web/src/intel/fusion/types.ts";

const left=/(?:如果|假如|要是|若是|只有|仅当|若|倘若|当)/gu;
const right=/(?:的情况下|的时候|的话|才(?:能|可|可以|需要)?|就|时(?:才|就)?)/gu;
const separation=/[。！，；;!?？\n]/u;
const excluded=/^(?:先别|别|勿|不要|不用|无需|无须|不必|免|暂缓|取消)/u;
const protectedRoles=new Set(["conditional_exemption","completed_exemption","negation","cancel","reschedule","uncertain","defer"]);

// Add a condition to an existing task only when both a syntactic pair and action evidence agree.
export function grammarConditions(raw, frames, allowActionEnd=false) {
  if (uncertainty.test(raw) || changeCue.test(raw)) return [];
  const proposals=[];
  for (const [owner,task] of frames.entries()) {
    if (task.role!=="task" || !valid(raw,task.span)) continue;
    const action=[...(task.fields??[])].filter(f=>f.type==="action"&&valid(raw,f))
      .sort((a,b)=>a.s-b.s);
    if (!action.length) continue;
    const sub=task.span.text;
    for (const match of sub.matchAll(left)) {
      const start=task.span.s+match.index;
      const after=start+match[0].length;
      if (start>task.span.s && !separation.test(raw[start-1]) &&
          !task.fields.some(f=>f.type==="time"&&f.e===start)) continue;
      const tail=raw.slice(after,task.span.e);
      const firstBreak=tail.search(separation);
      const clause=firstBreak<0?tail:tail.slice(0,firstBreak);
      const pairs=[...clause.matchAll(right)]
        .filter(m=>m.index>=2&&m.index<=28)
        .filter(m=>match[0]!=="当"||m[0].startsWith("时")||m[0]==="的时候")
        .filter(m=>!["仅当","只有"].includes(match[0])||m[0].startsWith("才"));
      const ends=pairs.map(m=>after+m.index+m[0].length);
      if (allowActionEnd&&!["只有","仅当","当"].includes(match[0])) {
        ends.push(...action.filter(a=>a.s-after>=2&&a.s-after<=28&&a.confidence>=.45).map(a=>a.s));
      }
      for (const end of new Set(ends)) {
        const endCue=action.find(a=>a.s>=end&&a.s-end<=3);
        if (!endCue || separation.test(raw.slice(after,end)) || excluded.test(raw.slice(end,task.span.e).trim())) continue;
        if (!raw.slice(endCue.e,task.span.e).trim()) continue;
        if (frames.some((f,i)=>i!==owner&&protectedRoles.has(f.role)&&f.span.s<end&&f.span.e>start)) continue;
        const field={type:"condition",s:start,e:end,text:raw.slice(start,end),confidence:.60,from:"条件连接词结合原文动作"};
        proposals.push({owner,field});
        break;
      }
    }
  }
  return proposals;
}
