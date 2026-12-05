import { irrelevance } from "../core";
import { inspectMessage, type Inspection } from "../experiment/inspect";
import { decodeFieldStudy, type FieldMeta } from "../fields/decode";
import { representTime, type SemanticTime } from "../fields/time";
import { changeCue, claude, structural, uncertainty } from "../fusion/adapters";
import { fuseFields } from "../fusion/policy";
import { similarity, valid, type Graph, type Output } from "../fusion/types";
import { classifySource, reviewChange, taskViews, type SenderContext } from "../sender/context";
import type { SpanModel } from "../continuation/encode";
import type { ClauseInputs } from "../clause";
import type { SourceTrust } from "../structure/decode";
import type { ChangeProposal, Context, Span } from "../types";

export const allModules = {core:true, sender:true, fusion:true, guard:true};
export type Modules = typeof allModules & { coreTime?: boolean };
export const frozenUnifiedModules: Readonly<Modules> = Object.freeze({...allModules,coreTime:false});
export type UnifiedInput = {
  raw: string;
  context: Context;
  sender: SenderContext;
  source: SourceTrust;
};

type Captured = {inspection: Inspection; fast: Output; deep: Output; fieldDonors?: readonly Output[]};
const changeRole = (f: Graph) => f.role === "cancel" || f.role === "reschedule";
const negative = /^(?:今晚|今天|明天|已经[^，。；]{0,18}的同学|没[^，。；]{0,18}的同学)?(?:先别|先不要|别再|不用|不必|无需|不要|不许|可免|免交|免做|免带|免拿)/;
const noRequirement = /^(?:先|暂时|目前)?(?:暂停|停做|等(?:另外|另行)?通知|还没确定)/;
const protectedRole = new Set(["negation","conditional_exemption","completed_exemption","uncertain","defer","cancel","reschedule"]);
const exactChange = (f: Graph, p: ChangeProposal) => (p.op === "retract" ? "cancel" : p.op) === f.role;
type Reminder = "review" | "suggested-after-confirmation" | "retain-words" | "no-time";

export async function captureUnified(input: UnifiedInput, r9: SpanModel, r9Meta: FieldMeta | null, clause: ClauseInputs,
                                     expandedLattice=false): Promise<Captured> {
  const {raw, context, source} = input;
  const inspection = await inspectMessage(raw,context,{clause,timeoutMs:8000});
  const fast = claude("Claude",inspection,context,source);
  const start = performance.now();
  const decoded = await decodeFieldStudy(raw,context,r9,r9Meta,{source,expandedLattice});
  const deep = {...structural("R9-full",decoded.frames,context,performance.now()-start),rawFields:decoded.rawFields};
  return {inspection,fast,deep};
}

function coreProposal(frame: Graph, view: Inspection, raw: string) {
  const candidates = view.result.changes.flatMap((proposal) => {
    const span = view.evidence.find(e=>e.label==="变更"&&e.normalized.s===proposal.span.s&&e.normalized.e===proposal.span.e)?.original;
    return span && valid(raw,span) && exactChange(frame,proposal) && similarity(span,frame.span)>=.45 ? [proposal] : [];
  });
  return candidates.length===1?candidates[0]:undefined;
}

function hasHistory(input: UnifiedInput, frame: Graph, captures: Captured, useSender: boolean) {
  const {raw,context,source,sender} = input;
  if (source!=="official" || uncertainty.test(raw) || !changeCue.test(frame.span.text) || !context.group) return undefined;
  const proposal = coreProposal(frame,captures.inspection,raw);
  if (!proposal) return undefined;
  // Sender hints never replace the independently verified source.
  if (useSender && classifySource(raw,sender)==="formal") return reviewChange(frame.span,proposal,context,sender,"formal").target;
  const event = context.events.find(e=>e.id===proposal.match?.eventId);
  return event && event.group===context.group&&!event.done&&event.status!=="done"&&event.status!=="cancelled" ? event.id : undefined;
}

function timeMatches(frame: Graph, captures: Captured, raw: string) {
  return captures.fast.frames.filter(f=>f.role==="task" && similarity(frame.span,f.span)>=.52)
    .flatMap(f=>(f.semanticTimes??[]).map(t=>t.value))
    .filter(t=>t.evidence.s>=frame.span.s&&t.evidence.e<=frame.span.e&&valid(raw,t.evidence));
}

function protect(frame: Graph, others: Graph[], raw: string, allChat: boolean) {
  const text = frame.span.text.trim();
  if (allChat) return "Core 识别为闲聊";
  if (/^(?!如果|要是|假如|只有)/.test(text) && (negative.test(text)||noRequirement.test(text)||uncertainty.test(text))) {
    return "候选原文含否定、豁免、传闻或待定表达";
  }
  if (others.some(f=>protectedRole.has(f.role)&&similarity(f.span,frame.span)>=.72 &&
      (negative.test(f.span.text.trim())||uncertainty.test(f.span.text)||changeCue.test(f.span.text)))) {
    return "Core 同一范围识别为非独立事项";
  }
  if (!valid(raw,frame.span)) return "候选缺少原文证据";
}

export function assembleUnified(input: UnifiedInput, captures: Captured, modules: Modules = allModules) {
  const {raw,context,sender,source} = input;
  const {fast,deep} = captures;
  const notes: string[] = [];
  const sourceView = classifySource(raw,modules.sender?sender:{state:"unknown"});
  const trust = source==="official" && !uncertainty.test(raw) ? "official" : "unknown";
  const validated = (f:Graph) => Boolean(f.change?.state==="review" &&
    (modules.core ? hasHistory(input,f,captures,modules.sender) : f.change.candidates.length));
  const useFast = modules.fusion && trust==="official" && fast.frames.some(validated) && !deep.frames.some(validated);
  const base = useFast?fast:deep;
  if (useFast) notes.push("采用 Claude 的已确认来源历史审核结构");
  const donorFields = captures.fieldDonors?.map(output=>({...output,frames:output.frames.filter(f=>f.role==="task")}));
  const blend = modules.fusion ? fuseFields(raw,base,[useFast?deep:fast,...(donorFields??[])],context,trust) : undefined;
  const frames = (blend?.output??base).frames.map(f=>({...f}));
  const preferredTimes = new Map<number,SemanticTime>();
  for (const [i,f] of frames.entries()) {
    if (changeRole(f) && (modules.core || modules.guard)) {
      const id = modules.core?hasHistory(input,f,captures,modules.sender):f.change?.candidates[0];
      if (id && trust==="official" && changeCue.test(f.span.text) && valid(raw,f.span)) {
        f.change = {state:"review",candidates:[id],reason:"有同群历史参照，等待学生确认"};
      } else {
        f.change = {state:"blocked",candidates:[],reason:"来源、原文或历史目标需要核对"};
      }
    }
    if (f.role!=="task") continue;
    if (modules.guard) {
      const reason = protect(f,fast.frames,raw,Boolean(irrelevance(raw)));
      if (reason) {
        f.role = "uncertain";
        f.reviewReason = reason;
        notes.push(f.span.text+" · "+reason);
      }
    }
    if (f.role==="task" && modules.core && modules.coreTime!==false) {
      const coreTimes = timeMatches(f,captures,raw);
      if (coreTimes.length===1) {
        const time=coreTimes[0];
        const own = f.semanticTimes?.filter(t=>t.owner===i).map(t=>t.value)??[];
        if (!own.length || own.some(t=>similarity(t.evidence,time.evidence)>=.5)) {
          preferredTimes.set(i,time);
          f.semanticTimes=[{value:time,owner:i}];
          if (time.normalized?.start) f.time={value:time.normalized,evidence:time.evidence,owner:i};
          else if (f.time?.owner===i) delete f.time;
          f.sharedTime=false;
        }
      }
    }
  }
  if (modules.guard) {
    for (const [i,f] of frames.entries()) {
      if (f.parent!=null && frames[f.parent]?.reviewReason) f.parent=null;
      if (f.time && f.time.owner!==i && frames[f.time.owner]?.reviewReason) {
        delete f.time;
        f.sharedTime=false;
      }
      f.semanticTimes=f.semanticTimes?.filter(t=>t.owner===i||!frames[t.owner]?.reviewReason);
    }
  }
  const taskFrames = frames.filter(f=>f.role==="task");
  const contexts = taskViews(raw,taskFrames.map(f=>{
    const audience=f.fields.find(x=>x.type==="audience");
    return {span:f.span,kind:f.kind,audience:audience?{value:audience.text,evidence:audience,origin:"explicit"}:undefined};
  }),context,modules.sender?sender:{state:"unknown"});
  const tasks = taskFrames.map((f,i)=>{
    const index=frames.indexOf(f);
    const clock=preferredTimes.get(index)??f.semanticTimes?.[0]?.value ??
      (f.time?.evidence&&valid(raw,f.time.evidence)?representTime(f.time.evidence,context):null);
    const time=clock&&valid(raw,clock.evidence)?clock:null;
    const conditions=f.fields.filter(x=>x.type==="condition"&&valid(raw,x));
    const pending=Boolean(f.reviewReason || conditions.length || /(?:如果|要是|假如|只有)/.test(f.span.text));
    const requirements=frames.filter(x=>x.role==="requirement"&&x.parent===index&&valid(raw,x.span)).map(x=>x.span);
    const exemptions=frames.filter(x=>protectedRole.has(x.role)&&x.role.endsWith("_exemption")&&x.parent===index&&valid(raw,x.span)).map(x=>x.span);
    const reminder: Reminder = pending?"review":time?.normalized?.start?"suggested-after-confirmation":time?"retain-words":"no-time";
    return {index,evidence:f.span,subject:contexts[i].subject,audience:contexts[i].audience,
      conditions,requirements,exemptions,time,reminder};
  });
  const reviews = frames.filter(f=>changeRole(f)||f.role==="uncertain"||f.role==="defer").map(f=>({
    evidence:f.span,role:f.role,state:f.change?.state??"pending",target:f.change?.state==="review"?f.change.candidates[0]:undefined,
    reason:f.change?.reason??f.reviewReason??"保留原文待确认",
  }));
  const output: Output = {...base,name:"Unified",frames,ms:base.ms,notes};
  return {output,tasks,reviews,sourceView,trace:blend?.trace??[],anchor:base.name,automaticWrites:0};
}
