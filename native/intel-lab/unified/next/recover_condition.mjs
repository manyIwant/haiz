import { changeCue,uncertainty } from "../../../web/src/intel/fusion/adapters.ts";
import { valid } from "../../../web/src/intel/fusion/types.ts";

const negative=/(?:先别|不要|不得|不应|不用|不必|无需|无须|免(?:交|领|做|带|写)|暂缓|没收到正式|没问老师|还没问)/u;
const inside=(a,b)=>a.s>=b.s&&a.e<=b.e;
const overlaps=(a,b)=>a.s<b.e&&a.e>b.s;
const equals=(a,b)=>a.s===b.s&&a.e===b.e;

export function recoverCondition(input,captured,entry) {
  const {raw,source}=input;
  if (source!=="official" || uncertainty.test(raw) || changeCue.test(raw) || negative.test(raw)) return captured;
  const proposed=entry?.proposals??[];
  if (proposed.length!==1) return captured;
  const p=proposed[0];
  if (![p,p.condition,p.action].every(s=>valid(raw,s)) || !inside(p.condition,p) ||
    !inside(p.action,p) || overlaps(p.condition,p.action)) return captured;
  const {deep,fast}=captured;
  const targets=deep.frames.flatMap((f,i)=>overlaps(f.span,p)?[i]:[]);
  if (targets.length!==1) return captured;
  const i=targets[0], old=deep.frames[i];
  if (!equals(old.span,p)||!["task","uncertain"].includes(old.role)||old.change||old.sharedTime||
      old.fields.some(f=>f.type==="condition"&&!overlaps(f,p.condition))||
      deep.frames.some((f,j)=>j!==i&&(f.parent===i||f.time?.owner===i||f.semanticTimes?.some(t=>t.owner===i)))||
      fast.frames.some(f=>f.role!=="task"&&overlaps(f.span,p))) return captured;
  // The source remains the original notice. A recovered conditional task always goes through normal review.
  const condition={...p.condition,type:"condition",confidence:p.condition.score,from:"R9 conditional span heads"};
  const action={...p.action,type:"action",confidence:p.action.score,from:condition.from};
  const fields=[...old.fields.filter(f=>f.type!=="condition"&&(f.type!=="action"||!overlaps(f,action))),condition,action];
  const frame={...old,role:"task",fields,action:{evidence:action,owner:i},
    reviewReason:old.reviewReason??"新条件候选保留原文，需确认触发条件"};
  if (old.role==="task"&&old.fields.some(f=>f.type==="condition"&&equals(f,p.condition))) return captured;
  const frames=deep.frames.map((f,j)=>j===i?frame:f);
  return {...captured,deep:{...deep,name:"R9 条件跨度研究模型",frames}};
}
