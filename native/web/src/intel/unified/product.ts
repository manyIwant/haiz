import { loadClauseModel } from "../clause";
import { openFieldModel } from "../fields/runtime";
import { representTime } from "../fields/time";
import { similarity, valid } from "../fusion/types";
import { relate } from "../relation";
import { assembleUnified, captureUnified, frozenUnifiedModules, type UnifiedInput } from "./engine";
import type { Candidate, ChangeProposal, Field, Understanding } from "../types";

export async function understandUnifiedNotice(input: UnifiedInput): Promise<Understanding> {
  const clause = await loadClauseModel();
  if (!clause) throw new Error("Exp.4 权重无法读取");
  const model = await openFieldModel("models/rbt3-fields/r9/","r9-unified-product");
  try {
    const captured = await captureUnified(input,model,model.meta.r10??null,clause);
    const result = assembleUnified(input,captured,frozenUnifiedModules);
    const {raw, context} = input;
    const unresolved: Understanding["unresolved"] = [];
    const items: Candidate[] = result.tasks.filter(t=>valid(raw,t.evidence)).map(t=>{
      const frame=result.output.frames[t.index];
      const makeField=(span: Candidate["span"]): Field<string>=>({value:span.text,origin:"explicit",evidence:span});
      const fields=(type:string)=>frame.fields.filter(f=>f.type===type&&valid(raw,f));
      const when=t.time?.normalized?.start&&t.reminder!=="review" ?
        {value:t.time.normalized,origin:"explicit" as const,evidence:t.time.evidence}:undefined;
      const id="u-"+t.index;
      if (t.time&&!when) unresolved.push({term:t.time.evidence.text,span:t.time.evidence,
        hint:t.reminder==="review"?"条件待核对，未设置时间提醒":"保留原文时间表达，待补具体时刻"});
      const requirements=[...t.conditions,...t.requirements].map(makeField);
      return {id,kind:frame.kind??"notice",title:t.evidence.text,span:t.evidence,subject:t.subject,
        audience:t.audience,place:fields("location").map(makeField)[0],when,
        materials:fields("object").map(makeField),
        requirements,exceptions:t.exemptions.map(makeField),
        steps:requirements.map((r,i)=>({id:id+"-req-"+i,text:r.value,origin:"notice",evidence:r.evidence})),
        missing:when?[]:["when"],confidence:frame.confidence};
    });
    const changes: ChangeProposal[] = [];
    for (const [i,r] of result.reviews.entries()) {
      if (!valid(raw,r.evidence)) continue;
      if (r.state!=="review" || !r.target || (r.role!=="cancel" && r.role!=="reschedule")) {
        unresolved.push({term:r.evidence.text,span:r.evidence,hint:r.reason});
        continue;
      }
      const match=context.events.find(e=>e.id===r.target&&e.group===context.group&&!e.done&&e.status!=="done"&&e.status!=="cancelled");
      if (!match) continue;
      const frame = result.output.frames.find(f=>f.role===r.role&&similarity(f.span,r.evidence)===1);
      const quote=frame?.fields.find(f=>f.type==="time"&&valid(raw,f));
      const time=quote?representTime(quote,context):undefined;
      if (r.role==="reschedule"&&!time?.normalized?.start) {
        unresolved.push({term:r.evidence.text,span:r.evidence,hint:"已找到历史事项，具体改期时间仍需学生填写"});
        continue;
      }
      changes.push({id:"u-change-"+i,op:r.role,span:r.evidence,requiresConfirm:true,target:{keywords:[],explicitPast:true},
        match:{eventId:match.id,score:1,why:[r.reason]},
        ...(time?.normalized&&quote?{newWhen:{value:time.normalized,origin:"explicit",evidence:quote}}:{})});
    }
    const routeWhy=["Unified · "+model.sess.engine+" · "+result.sourceView,"锚定 "+result.anchor,
      "模型载入 "+Math.round(model.sess.loadMs)+" ms",...result.output.notes??[]];
    // Reuse duplicate and profile handling, while keeping history targets selected by the stricter Unified gate.
    const view: Understanding={text:raw,items,changes:[],unresolved,routeWhy,ms:captured.fast.ms+captured.deep.ms,
      tier:"deep",wants:"deep",irrelevant:!items.length&&!changes.length&&!unresolved.length,irrelevantWhy:"没有待办候选"};
    return {...relate(view,context),changes};
  } finally {
    await model.sess.release();
  }
}
