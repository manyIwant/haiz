import { clauses, kindOf } from "../core";
import { representTime } from "../fields/time";
import type { Context } from "../types";
import type { SourceTrust } from "../structure/decode";
import { changeCue, uncertainty } from "./adapters";
import { overlap, similarity, valid, type Decision, type Graph, type Output } from "./types";

const negativeBaseline=/不用|无需|不必|不需要|可免|免领|免填|免签|暂停|作废|取消|撤销|先别|别再|不要|不许|不准/;
const strongNegative=/^(?:先别|别再|不要|不许|不准|不用|无需|不必|暂时别|暂别)/;
const condition=/要是|假如|如果|的话|才(?:能|需要|送|做|领|交|收|可|换|传|补)|只有|条件/;
const recognizable=/交|带|领|填|收|归还|还|搬|作业|领|取|去|上课|改|点名|拿|补|写|签|完成|集合|发布|传|提交|下载|学习|通知|汇报|检查|整理|登记/;
const protectedTypes=new Set(["condition","negative","exemption"]);
const repeatableTypes=new Set(["object","requirement","condition","negative","exemption"]);
const commandRoles=new Set(["cancel","reschedule"]);
const evidenceTypes=new Set(["action","object","time","location","audience","requirement","condition","negative","exemption","target"]);
const isTask=(v:Graph)=>v.role==="task";
const isSuppressed=(v:Graph)=>["conditional_exemption","completed_exemption","uncertain","defer","negation","cancel","reschedule"].includes(v.role);

export function complexity(raw:string,base:Output,source:SourceTrust) {
  const signals:string[]=[];
  const count=base.frames.filter(isTask).length;
  if (negativeBaseline.test(raw)||uncertainty.test(raw)) signals.push("否定、豁免或未核实信息");
  if (condition.test(raw)) signals.push("有条件或适用范围");
  if (changeCue.test(raw)) signals.push(source==="official"?"已核实来源的变更候选":"来源未核实的变更候选");
  if (count>1||clauses(raw).length>2) signals.push("多事项或多个分句");
  if (!/[，,。；;\n]/.test(raw)&&raw.length>=25) signals.push("较长且无分隔标点");
  if (raw.length>=45) signals.push("长消息");
  if (count===0&&recognizable.test(raw)) signals.push("有动作证据但快速模型未找到事项");
  if (base.frames.some(f=>!valid(raw,f.span))) signals.push("存在原文证据错位");
  return {signals,points:signals.length};
}

function graphScore(raw:string,out:Output,source:SourceTrust) {
  const count=out.frames.filter(isTask).length;
  let score=0;
  for (const f of out.frames) {
    if (!valid(raw,f.span)) {score-=4;continue;}
    const weight=1+Math.min(20,f.span.e-f.span.s)/20;
    if (isTask(f)) {
      score+=weight*(recognizable.test(f.span.text)||f.fields.some(x=>x.type==="action")? .60:-.7);
      if(strongNegative.test(f.span.text)||uncertainty.test(f.span.text)) score-=1.8;
      if (f.fields.some(x=>x.type==="action")&&f.fields.some(x=>x.type==="object")) score+=.24;
    } else if (isSuppressed(f)&&negativeBaseline.test(f.span.text)) score+=.24;
    if (f.change?.state==="review"&&source!=="official") score-=2;
  }
  return score-.32*Math.max(0,count-2);
}

export const defaults={threshold:1,margin:.60,deep:"R9-full"};
export type RouteConfig=typeof defaults & { preferStructured?:boolean; fallbackForSimple?:boolean };

export function routeChoice(raw:string,base:Output,deep:Output|undefined,source:SourceTrust,config:RouteConfig=defaults) {
  const reason=complexity(raw,base,source);
  const protectedMessage=negativeBaseline.test(raw)||uncertainty.test(raw)||condition.test(raw)||changeCue.test(raw);
  const use=reason.points>=config.threshold||Boolean(config.preferStructured&&protectedMessage)||
    Boolean(config.fallbackForSimple&&base.frames.filter(isTask).length!==1);
  if (!use||!deep) return {primary:base,requested:use,used:false,reasons:use?[...reason.signals,"深度模型不可用，保留快速结果"]:
    ["快速结果具有足够的结构证据"],delta:null as number|null};
  const delta=graphScore(raw,deep,source)-graphScore(raw,base,source);
  const hasStructure=deep.frames.some(f=>isTask(f)||isSuppressed(f));
  const officialReview=source==="official"&&base.frames.some(f=>f.change?.state==="review"&&f.change.candidates.length);
  const precedence=config.preferStructured&&(protectedMessage||reason.points>=config.threshold);
  const take=hasStructure&&!officialReview&&(precedence||delta>=config.margin);
  return {primary:take?deep:base,requested:true,used:true,reasons:[...reason.signals,take?
    "深度结构证据超过开发集选择的阈值":"保留快速模型的事项结构"],delta};
}

export function fuseFields(raw:string,base:Output,alternates:Output[],ctx:Context,source:SourceTrust,strict=true) {
  const frames=base.frames.map((f):Graph=>({...f,from:base.name,fields:f.fields.filter(e=>valid(raw,e)).map(e=>({...e,from:base.name}))}));
  const trace:Decision[]=[];
  for (const alt of alternates) {
    for (const clause of alt.frames) {
      // A donor may supplement an aligned owner, never introduce a task or history mutation.
      const candidates=frames.flatMap((f,i)=>f.role===clause.role&&similarity(f.span,clause.span)>=.52?
        [{i,f,fit:similarity(f.span,clause.span)}]:[]).sort((a,b)=>b.fit-a.fit);
      const hit=candidates[0];
      const ambiguous=Boolean(candidates[1]&&hit.fit-candidates[1].fit<.18);
      for (const field of clause.fields) {
        const why=(reason:string)=>trace.push({owner:hit?.i??-1,field,from:alt.name,status:"rejected",reason});
        if (!evidenceTypes.has(field.type)||!valid(raw,field)) {why("原文证据未通过校验");continue;}
        if (!hit||ambiguous||field.s<hit.f.span.s||field.e>hit.f.span.e) {why("未找到唯一且完整覆盖字段的同角色事项");continue;}
        const old=hit.f.fields.filter(x=>x.type===field.type);
        if (old.some(x=>x.s===field.s&&x.e===field.e)) continue;
        if (old.length&&(old.some(x=>overlap(x,field)>0)||!repeatableTypes.has(field.type))) {why("与已有同类型证据冲突");continue;}
        const supporting=alternates.some(other=>other!==alt&&other.frames.some(g=>g.role===clause.role&&
          similarity(g.span,hit.f.span)>=.52&&g.fields.some(x=>x.type===field.type&&x.s===field.s&&x.e===field.e)));
        if (strict&&protectedTypes.has(field.type)&&!supporting&&!(field.type==="condition"&&condition.test(field.text))) {
          why("敏感作用域只有单一支持");continue;
        }
        if (field.type==="time"&&hit.f.time&&hit.f.time.evidence.text!==field.text) {
          why("原有确定性时间保留");continue;
        }
        const incoming={...field,from:alt.name};
        hit.f.fields.push(incoming);
        trace.push({owner:hit.i,field:incoming,from:alt.name,status:"accepted",reason:supporting?
          "同一作用域有独立模型支持":"原文可复核，填补对应事项字段"});
      }
    }
  }
  for (const [i,f] of frames.entries()) {
    if (!f.kind&&isTask(f)) f.kind=kindOf(f.span.text,Boolean(f.time));
    if (!f.action) {
      const action=f.fields.find(x=>x.type==="action");
      if (action) f.action={owner:i,evidence:action};
    }
    const time=f.fields.find(x=>x.type==="time");
    if (time&&!f.semanticTimes?.length&&isTask(f)) {
      const value=representTime(time,ctx);
      f.semanticTimes=[{value,owner:i}];
      if (!f.time&&value.normalized?.start) f.time={owner:i,value:value.normalized,evidence:time};
    }
    if (commandRoles.has(f.role)&&(source!=="official"||uncertainty.test(raw)||!changeCue.test(f.span.text))) {
      f.change={state:"blocked",reason:"Core 来源与原文门禁，保留待复核证据",candidates:[]};
      trace.push({owner:i,from:base.name,status:"rejected",reason:f.change.reason});
    }
    if (strict&&isTask(f)&&(strongNegative.test(f.span.text)||uncertainty.test(f.span.text))) {
      const agree=alternates.some(a=>a.frames.some(g=>isSuppressed(g)&&similarity(g.span,f.span)>=.52));
      if (agree) {
        f.role="uncertain";
        f.reviewReason="同一证据有否定或传闻冲突，事项待确认";
        trace.push({owner:i,from:base.name,status:"rejected",reason:f.reviewReason});
      }
    }
  }
  return {output:{...base,name:"Fusion",frames},trace};
}

export function consensus(raw:string,outputs:Output[],source:SourceTrust) {
  return [...outputs].sort((a,b)=>graphScore(raw,b,source)+agreement(b,outputs)-graphScore(raw,a,source)-agreement(a,outputs))[0];
}
function agreement(view:Output,others:Output[]) {
  return others.filter(x=>view!==x).reduce((n,o)=>n+view.frames.filter(f=>o.frames.some(
    g=>f.role===g.role&&similarity(f.span,g.span)>.6)).length*.18,0);
}
