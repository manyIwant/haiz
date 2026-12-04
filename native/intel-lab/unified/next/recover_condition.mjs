import { changeCue,uncertainty } from "../../../web/src/intel/fusion/adapters.ts";
import { similarity,valid } from "../../../web/src/intel/fusion/types.ts";

const negative=/(?:先别|不要|不得|不应|不用|不必|无需|无须|免(?:交|领|做|带|写)|暂缓|没收到正式|没问老师|还没问)/u;
const inside=(a,b)=>a.s>=b.s&&a.e<=b.e;
const overlaps=(a,b)=>a.s<b.e&&a.e>b.s;
const equals=(a,b)=>a.s===b.s&&a.e===b.e;
const confirmedRoles=new Set(["teacher","representative","monitor"]);
const fragmentRoles=new Set(["task","requirement","uncertain"]);

export function mergeConditionalFragments(input,captured,entry) {
  const {raw,source}=input;
  if (source!=="official"||uncertainty.test(raw)||changeCue.test(raw)||negative.test(raw)) return captured;
  const proposals=entry?.proposals??[];
  if (proposals.length!==1) return captured;
  const p=proposals[0];
  if (![p,p.condition,p.action].every(s=>valid(raw,s))||!inside(p.condition,p)||!inside(p.action,p)||
      overlaps(p.condition,p.action)) return captured;
  const frames=captured.deep.frames;
  const indexes=frames.flatMap((f,i)=>overlaps(p,f.span)?[i]:[]);
  if (indexes.length<2) return recoverCondition(input,captured,entry);
  if (indexes.length>4||/[，,、。；;！？!?\n]/u.test(p.text)) return captured;
  const selected=new Set(indexes);
  const local=indexes.map(i=>frames[i]);
  const start=indexes[0];
  if (indexes.some((i,j)=>i!==start+j)||local[0].span.s!==p.s||local.at(-1).span.e!==p.e||
      local.every(f=>f.role==="requirement")||
      local.some(f=>!inside(f.span,p)||!fragmentRoles.has(f.role)||f.change||f.sharedTime||
        f.time||f.semanticTimes?.length||(f.parent!=null&&!selected.has(f.parent))||
        f.fields.some(s=>s.type==="condition"&&!overlaps(s,p.condition)))) return captured;
  if (captured.fast.frames.some(f=>f.role!=="task"&&overlaps(f.span,p))) return captured;
  const distinct=local.flatMap(f=>f.role==="task"?f.fields.filter(a=>a.type==="action"):[])
    .some(action=>!overlaps(action,p.action)&&!inside(action,p.condition));
  const taskFragments=local.filter(f=>f.role==="task"&&!inside(f.span,p.condition));
  if (distinct||taskFragments.length>1) return captured;
  const externalDependency=frames.some((f,i)=>!selected.has(i)&&
    (selected.has(f.parent)||selected.has(f.time?.owner)||selected.has(f.action?.owner)||
       f.semanticTimes?.some(t=>selected.has(t.owner))));
  if (externalDependency) return captured;
  const condition={...p.condition,type:"condition",confidence:p.condition.score};
  const action={...p.action,type:"action",confidence:p.action.score};
  const fields=local.flatMap(f=>f.fields).filter(f=>f.type!=="condition"&&f.type!=="action"&&f.type!=="time"&&
    f.type!=="requirement"&&valid(raw,f)&&inside(f,p));
  const replacement={...local[0],role:"task",span:{s:p.s,e:p.e,text:p.text},parent:null,
    fields:[...fields,condition,action],action:{evidence:action,owner:start},
    reviewReason:"由原文条件和动作支持重新合并，需确认触发条件"};
  const index=i=>i>=start+indexes.length?i-indexes.length+1:i;
  const result=frames.flatMap((f,i)=>{
    if (i===start) return [replacement];
    if (selected.has(i)) return [];
    return [{...f,parent:f.parent==null?null:index(f.parent),
      ...(f.time?{time:{...f.time,owner:index(f.time.owner)}}:{}),
      ...(f.action?{action:{...f.action,owner:index(f.action.owner)}}:{}),
      ...(f.semanticTimes?{semanticTimes:f.semanticTimes.map(t=>({...t,owner:index(t.owner)}))}:{})}];
  });
  return {...captured,deep:{...captured.deep,frames:result,starts:result.slice(1).map(f=>f.span.s),
    name:"R9 条件跨度合并模型"}};
}

export function addConditionEvidence(input,captured,entry) {
  const {raw,source,sender}=input;
  const confirmed=sender?.state==="confirmed"&&confirmedRoles.has(sender.assignment?.role);
  if ((!confirmed&&source!=="official")||uncertainty.test(raw)||changeCue.test(raw)||negative.test(raw)) return captured;
  const proposals=entry?.proposals??[];
  if (!proposals.length) return captured;
  let changed=false;
  const frames=captured.deep.frames.map((frame,index,all)=>{
    if (frame.role!=="task"||frame.change||frame.sharedTime) return frame;
    const choices=proposals.filter(p=>[p,p.condition,p.action].every(s=>valid(raw,s))&&
      !overlaps(p.condition,p.action)&&inside(p.condition,frame.span)&&inside(p.action,frame.span)&&
      similarity(p,frame.span)>=.65&&
      !all.some((other,i)=>i!==index&&overlaps(other.span,p.condition)&&other.role==="task"));
    if (choices.length!==1) return frame;
    const {condition}=choices[0];
    const prior=frame.fields.filter(f=>f.type==="condition");
    if (prior.some(f=>equals(f,condition)||!overlaps(f,condition))) return frame;
    changed=true;
    const evidence={...condition,type:"condition",confidence:condition.score,from:"双模型条件证据"};
    return {...frame,fields:[...frame.fields.filter(f=>f.type!=="condition"),evidence]};
  });
  return changed?{...captured,deep:{...captured.deep,frames,name:"R9 条件证据补充模型"}}:captured;
}

export function inspectRecovery(input,captured,entry) {
  const {raw,source}=input;
  if (source!=="official") return {reason:"source-unverified"};
  if (uncertainty.test(raw) || changeCue.test(raw) || negative.test(raw)) return {reason:"protected-language"};
  const proposed=entry?.proposals??[];
  if (proposed.length!==1) return {reason:proposed.length?"competing-proposals":"no-proposal"};
  const p=proposed[0];
  if (![p,p.condition,p.action].every(s=>valid(raw,s)) || !inside(p.condition,p) ||
    !inside(p.action,p) || overlaps(p.condition,p.action)) return {reason:"invalid-evidence"};
  const {deep,fast}=captured;
  const targets=deep.frames.flatMap((f,i)=>overlaps(f.span,p)?[i]:[]);
  if (targets.length!==1) return {reason:targets.length?"multiple-frames":"no-aligned-frame"};
  const i=targets[0], old=deep.frames[i];
  if (!equals(old.span,p)) return {reason:"mismatched-frame-span"};
  if (!["task","uncertain"].includes(old.role)||old.change||old.sharedTime||
      old.fields.some(f=>f.type==="condition"&&!overlaps(f,p.condition))||
      deep.frames.some((f,j)=>j!==i&&(f.parent===i||f.time?.owner===i||f.semanticTimes?.some(t=>t.owner===i)))||
      fast.frames.some(f=>f.role!=="task"&&overlaps(f.span,p))) return {reason:"protected-structure"};
  if (old.role==="task"&&old.fields.some(f=>f.type==="condition"&&equals(f,p.condition))) return {reason:"already-aligned"};
  return {reason:"accepted",p,i,old};
}

export function recoverCondition(input,captured,entry) {
  const inspection=inspectRecovery(input,captured,entry);
  if (inspection.reason!=="accepted") return captured;
  const {p,i,old}=inspection;
  const {deep}=captured;
  // The source remains the original notice. A recovered conditional task always goes through normal review.
  const condition={...p.condition,type:"condition",confidence:p.condition.score,from:"R9 conditional span heads"};
  const action={...p.action,type:"action",confidence:p.action.score,from:condition.from};
  const fields=[...old.fields.filter(f=>f.type!=="condition"&&(f.type!=="action"||!overlaps(f,action))),condition,action];
  const frame={...old,role:"task",fields,action:{evidence:action,owner:i},
    reviewReason:old.reviewReason??"新条件候选保留原文，需确认触发条件"};
  const frames=deep.frames.map((f,j)=>j===i?frame:f);
  return {...captured,deep:{...deep,name:"R9 条件跨度研究模型",frames}};
}
