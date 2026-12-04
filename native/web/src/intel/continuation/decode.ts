import { clauses, resplit, type Clause } from "../core";
import { readTime } from "../time";
import type { Context, Span } from "../types";
import { cleanWithOffsets } from "../experiment/evidence";
import { predictCharacters } from "../experiment/characters";
import type { CharacterModel } from "../experiment/inspect";
import type { Frame, GraphField, Segmentation, SourceTrust } from "../structure/decode";
import type { FieldType, StructureRole } from "../structure/model";
import { historyScores, structureTokens, type SpanModel } from "./encode";

type Options = { source?:SourceTrust; boundaryAid?:CharacterModel; pipeline?:boolean; noPointer?:boolean; expandedLattice?:boolean };
const hasTarget = (role:StructureRole):role is "cancel"|"reschedule" => role==="cancel" || role==="reschedule";
const beginsAction = /^(?:请|先|记得|把)?(?:带|交|领|取|填|去|发|写|换|还|搬|传|提交|核对|完成)/;
const separator = /[\s，,、。；;！？!?/／\p{Extended_Pictographic}]/u;
const doubtful = /听说|听人讲|有人讲|转述|我猜|猜测|没证实|未确认|不清楚|不知道|是不是真的|是不是|好像|[？?]/;
const completed = /(?:已经|已|以前|前阵子|曾经|过的|签过|做完|办完|填完|验过)[^。；]{0,20}(?:不用|无须|无需|不必|免|不需要)[^。；]{0,12}(?:再|重|补|办)/;
const postpone = /待定|暂且|暂时|再分|缓一缓|先等等|没定|等通知|等[^，。；]{0,10}确认/;
const waive = /不用|不必|无须|无需|可不|免做|免办|不要求/;
const changeCue = { cancel:/取消|撤销|叫停|作废|不举行|停了|停掉|暂停|停止/,reschedule:/改(?:到|在|至)|推迟|移(?:到|至)|往后延|挪到|调(?:到|至)|换到/ };
const lp = (x:number) => Math.log(Math.max(.015,x));
const dot = (a:Float32Array,b:Float32Array) => a.reduce((n,v,i) => n+v*b[i],0)/Math.sqrt(a.length);

function candidatePlans(text:string, boundary:Float32Array, threshold:number, tokens:{s:number}[], latticeFields:GraphField[]) {
  const rules = clauses(text);
  const cuts = rules.slice(1).map(c=>c.s);
  const seen = new Set<string>();
  const out: {name:string; parts:Clause[]}[] = [];
  function add(name:string, offsets:number[]) {
    const at = [...new Set([0,...offsets])].sort((a,b)=>a-b);
    const parts = at.flatMap((start,i) => {
      let end=at[i+1]??text.length;
      while (start<end) {
        const ch=String.fromCodePoint(text.codePointAt(start)!);
        if (!separator.test(ch)) break;
        start+=ch.length;
      }
      while (end>start&&/[\s，,、。；;！？!?/／]/.test(text[end-1])) end--;
      return end>start?[{s:start,e:end,sent:0,text:text.slice(start,end)}]:[];
    });
    if (!parts.length||parts.slice(1).some(p=>Array.from(p.text).length<2)) return;
    const id=parts.map(p=>p.s).join(",");
    if (!seen.has(id)) { seen.add(id); out.push({name,parts}); }
  }
  const base=resplit(text,rules,boundary,threshold,.15,"joint").cs.slice(1).map(c=>c.s);
  add("边界 + Core",base);
  add("Core 标点",cuts);
  add("保留整句",[]);
  const local = tokens.map(t=>t.s).filter(s=>s>1 && !separator.test(String.fromCodePoint(text.codePointAt(s)!))
    && Number.isFinite(boundary[s]) && !(/[A-Za-z\d]/.test(text[s-1]) && /[A-Za-z\d]/.test(text[s])));
  for (const t of [Math.max(.27,threshold-.33),threshold]) {
    const proposed=local.filter(s=>boundary[s]>=t
      && !(Number.isFinite(boundary[s-1])&&boundary[s-1]>boundary[s])
      && !(Number.isFinite(boundary[s+1])&&boundary[s+1]>=boundary[s]));
    add("概率候选 "+t.toFixed(2),proposed);
    add("概率与规则 "+t.toFixed(2),[...cuts,...proposed]);
  }
  for (const s of [...base].sort((a,b)=>(boundary[a]||0)-(boundary[b]||0)).slice(0,2))
    add("合并低置信切点",base.filter(p=>p!==s));
  for (const s of local.filter(s=>!base.includes(s)&&boundary[s]>.28).sort((a,b)=>boundary[b]-boundary[a]).slice(0,4))
    add("调整切点",[...base.filter(p=>Math.abs(s-p)>2),s]);
  const fieldStarts=latticeFields.filter(f=>(f.type==="action"||f.type==="condition") && local.includes(f.s) &&
    f.confidence>=.35 && !latticeFields.some(other=>other.s<f.s&&other.e>f.s));
  for (const field of fieldStarts.sort((a,b)=>b.confidence-a.confidence).slice(0,5)) {
    add("字段支持切点",[...base.filter(s=>Math.abs(s-field.s)>2),field.s]);
    add("Core 与字段切点",[...cuts,field.s]);
  }
  return { plans:out,rules:new Set(cuts) };
}

function semanticFit(role:StructureRole, part:string, fields:GraphField[], hasParent:boolean) {
  const set = new Set(fields.map(f=>f.type));
  const action = set.has("action")||beginsAction.test(part);
  const object = set.has("object");
  const actionCue = beginsAction.test(part);
  const actionField = set.has("action");
  let score=0;
  switch (role) {
    case "task":
      score=(action?.55:-.45)+(object?.40:-.25) - (set.has("requirement")&&!actionCue?.75:0);
      break;
    case "shared_object":
      score=(object?.75:-.50)-(actionCue?1.6:actionField?.30:0)-(set.has("time")?.6:0)-(hasParent?0:2);
      break;
    case "requirement": score=(set.has("requirement")?.95:-.45)-(hasParent?0:1.6); break;
    case "conditional_exemption":
    case "completed_exemption":
      score=(set.has("audience")?.5:-.45)+(set.has("negative")?.4:-.35)+(waive.test(part)?.4:-.25);
      break;
    case "cancel":
    case "reschedule":
      score=(set.has("target")?.55:-.4)+(changeCue[role].test(part)?.9:-1.1); break;
    default: score=set.has("negative")?.5:-.35;
  }
  if (doubtful.test(part)) score+=role==="uncertain"?1.6:role==="task"||hasTarget(role)?-1:0;
  else if (completed.test(part)) score+=role==="completed_exemption"?1.35:role==="task"?-1:0;
  else if (waive.test(part)&&set.has("audience")) score+=role==="conditional_exemption"?1.25:role==="task"?-.8:0;
  else if (postpone.test(part)) score+=role==="defer"?1.3:role==="task"?-.85:0;
  else if (/^(?:先别|别|不要|不用)[^，。]{1,20}/.test(part)) score+=role==="negation"?.85:role==="task"?-.5:0;
  return score;
}

function collectFields(text:string, prediction:Awaited<ReturnType<typeof structureTokens>>, types:FieldType[]) {
  const fields:GraphField[]=[];
  let last:GraphField|undefined;
  for (const t of prediction.tokens) {
    const row=prediction.data.get(t.s);
    const values=row?.fields??[];
    const best=values.indexOf(Math.max(...values));
    if (best<1) { last=undefined; continue; }
    const role=types[Math.floor((best-1)/2)];
    if (best%2===0&&last?.type===role&&/^\s*$/.test(text.slice(last.e,t.s))) {
      last.e=t.e; last.text=text.slice(last.s,t.e); last.confidence=Math.min(last.confidence,values[best]);
    } else {
      last={s:t.s,e:t.e,type:role,confidence:values[best],text:text.slice(t.s,t.e)};
      fields.push(last);
    }
  }
  return fields;
}

function graphFor(parts:Clause[], fields:GraphField[], model:SpanModel, tokens:Awaited<ReturnType<typeof structureTokens>>, ctx:Context, options:Options,
                  replace?:{i:number;label:StructureRole}) {
  const frames:Frame[]=[];
  const alternateRoles:{i:number;label:StructureRole;gap:number}[]=[];
  let structure=0, role=0;
  for (const [i,part] of parts.entries()) {
    const local=fields.filter(f=>f.s>=part.s&&f.e<=part.e);
    const parentIndices=frames.flatMap((f,j)=>f.role==="task" ? [j]:[]);
    const x=tokens.data.get(part.s)??tokens.data.get(tokens.tokens.find(t=>t.s>=part.s&&t.s<part.e)?.s??-1);
    let best=-Infinity, picked:StructureRole="task", confidence=.04, fit=0;
    const alternatives:{label:StructureRole;value:number}[]=[];
    for (const [j,label] of model.meta.structureRoles.entries()) {
      if (replace?.i===i&&replace.label!==label) continue;
      const p=x?.role[j]??(label==="task"?.5:.04);
      const bonus=semanticFit(label,part.text,local,parentIndices.length>0);
      const value=lp(p)+(options.pipeline?0:bonus);
      if (value>best) { best=value; picked=label; confidence=p; fit=bonus; }
      if (options.expandedLattice&&p>=.12&&(!hasTarget(label)||changeCue[label].test(part.text))) {
        alternatives.push({label,value});
      }
    }
    const alternative=alternatives.filter(a=>a.label!==picked).sort((a,b)=>b.value-a.value)[0];
    if (alternative&&best-alternative.value<=1) alternateRoles.push({i,label:alternative.label,gap:best-alternative.value});
    const frame:Frame={role:picked,span:{s:part.s,e:part.e,text:part.text},fields:local,confidence,parent:null,sharedTime:false};
    if (picked==="task"||picked==="reschedule") {
      const evidence=local.find(f=>f.type==="time"&&readTime(f.text,ctx));
      const time=evidence ? readTime(evidence.text,ctx) : readTime(part.text,ctx);
      if (time) frame.time={value:time.field.value,owner:i,evidence:evidence??{
        ...time.span,s:part.s+time.span.s,e:part.s+time.span.e,
      }};
    }
    const act=local.find(f=>f.type==="action");
    if (act) frame.action={evidence:act,owner:i};
    const detail=picked==="shared_object"||picked==="requirement";
    const shares=picked==="task"&&!frame.time&&(x?.shared??0)>.56;
    if (detail||shares) {
      let bestParent=-Infinity;
      for (const j of parentIndices) {
        const prior=frames[j];
        if ((shares&&!prior.time)||(picked==="shared_object"&&!prior.action)) continue;
        const k=tokens.data.get(prior.span.s)?.key;
        const link=(!options.pipeline&&!options.noPointer&&k&&x ? dot(x.query,k) : 0)-.28*(i-j);
        if (link>bestParent) { bestParent=link; frame.parent=j; }
      }
      if (frame.parent!==null) {
        const parent=frames[frame.parent];
        if (picked==="shared_object"&&parent.action) frame.action=parent.action;
        if ((picked==="shared_object"||shares)&&parent.time) { frame.time=parent.time; frame.sharedTime=true; }
        structure+=.16*Math.tanh(bestParent);
      } else structure-=detail?.8:.12;
    }
    role+=lp(confidence);
    structure+=fit;
    if (fields.some(f=>f.s<part.s&&f.e>part.s)) structure-=.70;
    frames.push(frame);
  }
  return { frames,role,structure,alternateRoles };
}

async function reviewChanges(candidates:Segmentation[], raw:string, ctx:Context, model:SpanModel, source:SourceTrust) {
  const events=ctx.events.filter(e=>e.status!=="cancelled").slice(-6);
  const cache=new Map<string,number[]>();
  for (const candidate of candidates) {
    for (const frame of candidate.frames) {
      if (!hasTarget(frame.role)) continue;
      if (source!=="official"||doubtful.test(raw)) {
        frame.change={state:"blocked",reason:"来源未经核实或有疑问",candidates:[]}; continue;
      }
      const cue=changeCue[frame.role as "cancel"|"reschedule"];
      if (!cue.test(frame.span.text)) {
        frame.change={state:"blocked",reason:"原文缺少确认的变更动作",candidates:[]}; continue;
      }
      const target=frame.fields.filter(f=>f.type==="target").map(f=>f.text).join("");
      const exact=events.filter(e=>target.length>=2&&(e.title.includes(target)||target.includes(e.title)));
      if (exact.length) {
        frame.change={state:"review",reason:"原文对象匹配，等待确认",candidates:exact.map(e=>e.id)}; continue;
      }
      const recent=events.filter(e=>!e.group||e.group===ctx.group);
      if (!cache.has(frame.span.text)) cache.set(frame.span.text,await historyScores(model,frame.span.text,recent.map(e=>e.title)));
      const scores=cache.get(frame.span.text)!;
      const ranked=recent.map((event,i)=>({id:event.id,p:scores[i]})).sort((a,b)=>b.p-a.p);
      frame.change={state:"review",reason:ranked[0]?.p>=.55 ? "按上下文排序候选，等待确认" : "历史对象仍不明确",
        candidates:ranked.map(e=>e.id)};
    }
  }
}

export async function decodeContinuation(raw:string, ctx:Context, model:SpanModel, options:Options={}) {
  const begin=performance.now();
  const mapped=cleanWithOffsets(raw), text=mapped.text;
  const tokens=await structureTokens(text,model);
  const boundary=new Float32Array(text.length+1).fill(NaN);
  for (const [start,value] of tokens.data) if (start) boundary[start]=value.boundary;
  if (options.boundaryAid) {
    const reference=await predictCharacters(text,options.boundaryAid.meta,options.boundaryAid.run);
    for (let i=1;i<boundary.length;i++) {
      const value=reference.boundary[i];
      if (Number.isFinite(value)) boundary[i]=Number.isFinite(boundary[i])?.62*boundary[i]+.38*value:.60*value;
    }
  }
  let charOffset=0;
  const pts=options.boundaryAid ? Array.from(text,(char)=>{
    const s=charOffset;
    charOffset+=char.length;
    return {s};
  }) : tokens.tokens;
  const fields=collectFields(text,tokens,model.meta.fields);
  const { plans,rules }=candidatePlans(text,boundary,model.meta.tBoundary??.8,pts,options.expandedLattice?fields:[]);
  const candidates:Segmentation[]=[];
  const alternatePlans:{name:string;parts:Clause[];boundary:number;score:number;alternates:ReturnType<typeof graphFor>["alternateRoles"]}[]=[];
  const append=(name:string,b:number,r:ReturnType<typeof graphFor>)=>{
    const score=b+.65*r.role+1.03*r.structure-.16*r.frames.length;
    candidates.push({name,score,terms:{boundary:b,role:r.role,structure:r.structure},frames:r.frames});
    return score;
  };
  for (const plan of options.pipeline?plans.slice(0,1):plans) {
    const r=graphFor(plan.parts,fields,model,tokens,ctx,options);
    const set=new Set(plan.parts.slice(1).map(p=>p.s));
    let b=0;
    for (const {s} of pts) {
      if (!s||s===plan.parts[0]?.s) continue;
      const v=Number.isFinite(boundary[s])?boundary[s]:0;
      const p=rules.has(s)?Math.max(.53,v):v;
      if (set.has(s)) b+=lp(p);
      else if (p>=.32) b+=.48*lp(1-p);
    }
    const score=append(plan.name,b,r);
    if (r.alternateRoles.length) alternatePlans.push({...plan,boundary:b,score,alternates:r.alternateRoles});
  }
  for (const plan of alternatePlans.sort((a,b)=>b.score-a.score).slice(0,3)) {
    for (const alt of plan.alternates.sort((a,b)=>a.gap-b.gap).slice(0,2)) {
      const revised=graphFor(plan.parts,fields,model,tokens,ctx,options,alt);
      append(plan.name+" · 备选角色",plan.boundary,revised);
    }
  }
  candidates.sort((a,b)=>b.score-a.score);
  await reviewChanges(candidates,raw,ctx,model,options.source??"unknown");
  const original=(s:Span)=>mapped.original(s.s,s.e)??s;
  for (const c of candidates) for (const f of c.frames) {
    f.span=original(f.span);
    f.fields=f.fields.map(field=>({...field,...original(field)}));
    if (f.action) f.action={...f.action,evidence:original(f.action.evidence)};
    if (f.time) f.time={...f.time,evidence:original(f.time.evidence)};
  }
  return { raw,name:model.meta.name,sha256:model.meta.sha256,bytes:model.meta.bytes,candidates,
    selected:candidates[0]?.frames??[],windows:tokens.windows,ms:performance.now()-begin };
}
