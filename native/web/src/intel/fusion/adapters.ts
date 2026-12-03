import type { Inspection } from "../experiment/inspect";
import { cleanWithOffsets } from "../experiment/evidence";
import { kindOf } from "../core";
import { representTime } from "../fields/time";
import type { Context, Span } from "../types";
import type { SourceTrust, Frame } from "../structure/decode";
import type { StructureRole } from "../structure/model";
import type { Graph, Output } from "./types";

export const changeCue=/取消|撤销|叫停|停办|作废|不举行|改到|改在|改成|改至|移至|移到|调到|调至|挪到|推迟|延期|改期|暂停|撤回/;
export const uncertainty=/听说|道听途说|有人猜|群里.*猜|没核实|没证实|不确定|不一定|不清楚|不是老师发|没官方确认|[？?]/;

export function claude(name:string,view:Inspection,ctx:Context,source:SourceTrust):Output {
  const mapping=cleanWithOffsets(view.raw);
  const original=(s:Span)=>mapping.original(s.s,s.e);
  const items=view.result.items;
  const frames:Graph[]=items.flatMap((item,i)=>{
    const span=original(item.span);
    if (!span) return [];
    const fields=([
      ["time",item.when?.evidence],["location",item.place?.evidence],["audience",item.audience?.evidence],
      ...item.materials.map(m=>["object",m.evidence]),...item.requirements.map(r=>["requirement",r.evidence]),
    ] as [string,Span|undefined][]).flatMap(([type,p])=>{
      const evidence=p&&original(p);
      return evidence&&evidence.s>=span.s&&evidence.e<=span.e?[{...evidence,type,confidence:1}]:[];
    });
    const time=item.when?.evidence&&original(item.when.evidence);
    return [{role:"task",span,parent:null,confidence:item.confidence,sharedTime:false,kind:item.kind,fields,...(time&&item.when?{
      time:{value:item.when.value,evidence:time,owner:i},
      semanticTimes:[{value:representTime(time,ctx),owner:i}],
    }:{})}];
  });
  for (const frame of frames) {
    if (frame.time) {
      const owner=frames.findIndex(r=>r.span.s<=frame.time!.evidence.s&&r.span.e>=frame.time!.evidence.e);
      frame.time.owner=owner;
      frame.sharedTime=owner>=0&&owner!==frames.indexOf(frame);
      if (frame.semanticTimes?.[0]) frame.semanticTimes[0].owner=owner;
    }
  }
  for (const item of items) {
    const span=original(item.span);
    const owner=frames.findIndex(f=>span&&f.span.s===span.s&&f.span.e===span.e);
    if (owner<0) continue;
    for (const [kind,rows] of [["requirement",item.requirements],["exemption",item.exceptions]] as const) {
      for (const row of rows) {
        const evidence=row.evidence&&original(row.evidence);
        if (!evidence) continue;
        const role:StructureRole=kind==="requirement"?"requirement":
          /已经|已|过的|做完|签过|交过|领过/.test(evidence.text)?"completed_exemption":"conditional_exemption";
        if (frames.some(f=>f.role===role&&f.span.s===evidence.s&&f.span.e===evidence.e&&f.parent===owner)) continue;
        frames.push({role,span:evidence,fields:[{...evidence,type:kind,confidence:1}],confidence:item.confidence,
          parent:owner,sharedTime:false});
      }
    }
  }
  for (const event of view.result.changes) {
    const evidence=original(event.span);
    if (!evidence) continue;
    const role:StructureRole=event.op==="amend"?"requirement":event.op==="exempt"?"conditional_exemption":
      event.op==="retract"?"cancel":event.op;
    if (role==="cancel"||role==="reschedule") {
      const accepted=source==="official"&&!uncertainty.test(view.raw)&&changeCue.test(evidence.text);
      frames.push({role,span:evidence,parent:null,sharedTime:false,fields:[],confidence:1,
        change:{state:accepted?"review":"blocked",reason:accepted?"Core 历史匹配，保留人工确认":"来源或原文不足，冻结变更",
          candidates:accepted?[...new Set([event.match?.eventId,...(event.alternatives??[]).map(x=>x.eventId)].filter((v):v is string=>Boolean(v)))]:[]}});
    } else {
      frames.push({role,span:evidence,parent:null,sharedTime:false,fields:[],confidence:1});
    }
  }
  return {name,frames,starts:view.selected.slice(1).map(s=>s.original?.s??s.s),ms:view.ms,notes:[...view.why,
    ...view.result.unresolved.map(x=>x.hint),...(view.result.rejected??[])]};
}

export function structural(name:string,frames:readonly (Graph|Frame)[],ctx:Context,ms:number):Output {
  const view:Graph[]=frames.map((f,i)=>({...f,kind:f.role==="task"?kindOf(f.span.text,Boolean(f.time)):undefined,
    semanticTimes:("semanticTimes" in f?f.semanticTimes:undefined)??f.fields.filter(x=>x.type==="time")
      .map(x=>({value:representTime(x,ctx),owner:i}))}));
  return {name,frames:view,starts:frames.slice(1).map(f=>f.span.s),ms};
}
