import { bertTokens } from "../clause-encode";
import { decodeContinuation } from "../continuation/decode";
import type { SpanModel } from "../continuation/encode";
import { cleanWithOffsets } from "../experiment/evidence";
import type { Frame, SourceTrust } from "../structure/decode";
import type { Context, Span } from "../types";
import type { TensorOut } from "../../services/ort";
import { representTime, type SemanticTime } from "./time";

export type Field = Span & {type:string;confidence:number;head?:number;tail?:number;window?:number};
export type FieldMeta = { mode:string; fieldTypes:string[]; threshold:number };
export type ViewFrame = Omit<Frame,"fields"> & {
  fields: Field[];
  semanticTimes?: {value:SemanticTime;owner:number}[];
  reviewReason?: string;
};
type Window = {offset:number; length:number; tensors:TensorOut[];row:number};
type Prediction = {fields:Field[]; windows:Window[]; tokens: ReturnType<typeof bertTokens>};
const actionTypes=new Set(["action","object","time","condition","location","audience","target"]);
const suppressed = /先别|不用|别再|不许|不准|不要|无需|不必|没核实|不一定|听说|有人猜|不确定|免做|免领|免填/;

function fieldsFrom(win:Window, tokens:Prediction["tokens"], config:FieldMeta) {
  const {row,length,tensors,offset}=win;
  const names=config.fieldTypes;
  const candidates:Field[]=[];
  function add(k:number,u:number,v:number,confidence:number) {
    const head=offset+u-1, tail=offset+v-1;
    const a=tokens[head],b=tokens[tail];
    if (!a||!b||u<1||v>=length-1) return;
    candidates.push({type:names[k],s:a.s,e:b.e,text:"",confidence,head,tail,window:offset});
  }
  const tags=tensors.find(t=>t.name==="r10_tags");
  if (tags) {
    const stride=config.mode==="bio" ? 2 : 4;
    const width=tags.dims[2];
    let current:{type:number;start:number;score:number}|undefined;
    for (let i=1;i<length;i++) {
      const base=(row*tags.dims[1]+i)*width;
      let best=0;
      if (i<length-1) for (let j=1;j<width;j++) if (tags.data[base+j]>tags.data[base+best]) best=j;
      const type=Math.floor((best-1)/stride), step=(best-1)%stride;
      const confidence=tags.data[base+best]-tags.data[base];
      if (current && (type!==current.type||step!==1)) {
        if (stride===4 && step===2 && type===current.type) {
          add(type,current.start,i,current.score);
          current=undefined;
          continue;
        }
        if (stride===2) add(current.type,current.start,i-1,current.score);
        current=undefined;
      }
      if (step===3) add(type,i,i,confidence);
      if (step===0 || (step===1&&stride===2&&!current)) current={type,start:i,score:confidence};
    }
    return candidates;
  }
  const scores=tensors.find(t=>t.name==="r10_spans");
  if (!scores) {
    const start=tensors.find(t=>t.name==="r10_start"), end=tensors.find(t=>t.name==="r10_end");
    if (!start||!end) throw Error("Field outputs missing");
    for (let u=1;u<length-1;u++) for (let k=0;k<names.length;k++) {
      const s=start.data[(row*start.dims[1]+u)*names.length+k];
      if (s<config.threshold) continue;
      for (let v=u;v<Math.min(length-1,u+30);v++) {
        const e=end.data[(row*end.dims[1]+v)*names.length+k];
        if (e<config.threshold) continue;
        add(k,u,v,(s+e)/2);
        break;
      }
    }
    return candidates;
  }
  const width=scores.dims[2];
  for (let k=0;k<names.length;k++) {
    const plane=(row*names.length+k)*width*width;
    for (let u=1;u<length-1;u++) for (let v=u;v<Math.min(length-1,u+41);v++) {
      const score=scores.data[plane+u*width+v];
      if (score>=config.threshold) add(k,u,v,score);
    }
  }
  return candidates;
}

function linked(frame:ViewFrame, field:Field, pred:Prediction, types:string[]) {
  const win=pred.windows.find(w=>w.offset===field.window);
  const first=pred.tokens.findIndex(t=>t.s===frame.span.s);
  const after=pred.tokens.findIndex(t=>t.e>frame.span.e);
  const last=(after<0?pred.tokens.length:after)-1;
  if (!win||first<win.offset||last<first||last>=win.offset+win.length-2||field.head==null||field.tail==null) return null;
  const a=win.tensors.find(t=>t.name==="r10_link_start"), b=win.tensors.find(t=>t.name==="r10_link_end");
  if (!(a&&b)) return null;
  const size=a.dims[2], k=types.indexOf(field.type), shift=1-win.offset;
  const base=(win.row*types.length+k)*size*size;
  return Math.min(a.data[base+(first+shift)*size+field.head+shift],b.data[base+(last+shift)*size+field.tail+shift]);
}

function decodeFields(windows:Window[],tokens:Prediction["tokens"],meta:FieldMeta,map:ReturnType<typeof cleanWithOffsets>) {
  const all=windows.flatMap(w=>fieldsFrom(w,tokens,meta)).sort((a,b)=>b.confidence-a.confidence);
  const unique=new Map<string,Field>();
  for (const f of all) {
    const span=map.original(f.s,f.e);
    if (!span) continue;
    const key=f.type+"/"+span.s+"/"+span.e;
    if (!unique.has(key)) unique.set(key,{...f,...span});
  }
  return [...unique.values()];
}

function fieldFit(frames:Frame[],fields:Field[]) {
  let sum=0;
  // Use the strongest overlapping alternative per field type near each start.
  for (const f of fields) {
    const crosses=frames.some(r=>r.span.s>f.s&&r.span.s<f.e || r.span.e>f.s&&r.span.e<f.e);
    if (crosses && actionTypes.has(f.type)) sum-=.7;
    else if (frames.some(r=>r.span.s<=f.s&&r.span.e>=f.e)) sum+=.17;
  }
  for (const f of frames) if (f.role==="task") {
    const local=fields.filter(v=>v.s>=f.span.s&&v.e<=f.span.e);
    sum+=local.some(v=>v.type==="action")?.45:-.7;
    sum+=local.some(v=>v.type==="object")?.35:-.3;
  }
  return sum;
}

function noOverlap(fields:Field[]) {
  const selected:Field[]=[];
  for (const f of fields) {
    if (!selected.some(g=>g.type===f.type&&Math.max(g.s,f.s)<Math.min(g.e,f.e))) selected.push(f);
  }
  return selected;
}

function sharedProbability(frame:ViewFrame,pred:Prediction) {
  const i=pred.tokens.findIndex(t=>t.s===frame.span.s);
  const win=pred.windows.find(w=>i>=w.offset&&i<w.offset+w.length-2);
  const logits=win?.tensors.find(t=>t.name==="shared_logits");
  if (!win||!logits) return 0;
  const k=2*(win.row*logits.dims[1]+i-win.offset+1);
  return 1/(1+Math.exp(logits.data[k]-logits.data[k+1]));
}

export async function decodeFieldStudy(raw:string,ctx:Context, model:SpanModel, meta:FieldMeta|null,
  {source="unknown",joint=true,link=true,guard=true,blend=false,expandedLattice=false}:
    {source?:SourceTrust;joint?:boolean;link?:boolean;guard?:boolean;blend?:boolean;expandedLattice?:boolean}={}) {
  const mapped=cleanWithOffsets(raw);
  const tokens=bertTokens(model.tok,mapped.text);
  // Link coordinates follow original UTF-16 offsets. The rendered message may have punctuation normalized by Core.
  const originalTokens=tokens.map(t=>({...t,...mapped.original(t.s,t.e)}));
  const capacity=(model.meta.boundaryMaxLen??128)-2, stride=capacity-32;
  const windowCount=tokens.length ? Math.max(1,1+Math.ceil((tokens.length-capacity)/stride)):0;
  const windows:Window[]=[];
  let captured=0;
  const proxy={...model,sess:{...model.sess,async run(feeds:Parameters<typeof model.sess.run>[0]) {
    const tensors=await model.sess.run(feeds);
    const [batch]=feeds[0].dims;
    if (captured<windowCount) {
      for (let i=0;i<Math.min(batch,windowCount-captured);i++) {
        const start=(captured+i)*stride;
        const outputs=meta?tensors:tensors.filter(t=>t.name==="field_logits").map(t=>({...t,name:"r10_tags"}));
        windows.push({offset:start,length:Math.min(capacity,tokens.length-start)+2,tensors:outputs,row:i});
      }
      captured+=batch;
    }
    return tensors;
  }}};
  const inherited=await decodeContinuation(raw,ctx,proxy,{source,expandedLattice});
  const rawFields=decodeFields(windows,tokens,meta??{mode:"bio",fieldTypes:model.meta.fields,threshold:0},mapped);
  const stronger=noOverlap(rawFields);
  const predicted={fields:stronger,windows,tokens:originalTokens};
  const candidates=inherited.candidates.map(candidate=>({...candidate,fieldFit:meta?fieldFit(candidate.frames,stronger):0}));
  if (joint&&meta) {
    const limit=(c:typeof candidates[number])=>blend?Math.max(-.45,Math.min(.45,c.fieldFit*.20)):c.fieldFit;
    candidates.sort((a,b)=>(b.score+limit(b))-(a.score+limit(a)));
  }
  const chosen=candidates[0]?.frames??[];
  const owners:Record<string,number[]>={};
  const frames:ViewFrame[]=chosen.map((f,i)=>({...f,fields: meta?stronger.filter(v=>v.s>=f.span.s&&v.e<=f.span.e):f.fields}));
  if (blend&&meta) for (const [i,frame] of frames.entries()) {
    for (const fallback of chosen[i].fields) {
      if (fallback.confidence<.60||!actionTypes.has(fallback.type)||frame.fields.some(v=>v.type===fallback.type)) continue;
      frame.fields.push(fallback);
    }
  }
  if (link&&meta&&meta.mode.includes("linker")) {
    for (const field of stronger) {
      const home=frames.findIndex(f=>f.span.s<=field.s&&f.span.e>=field.e);
      if (home>=0) {
        owners[field.type+"/"+field.s+"/"+field.e]=[home];
        if (actionTypes.has(field.type)&&field.type!=="time"&&field.type!=="condition") continue;
      }
      for (const [index,frame] of frames.entries()) {
        if (frame.role!=="task"||index===home) continue;
        const score=linked(frame,field,predicted,meta.fieldTypes);
        // Cross-frame links are restricted to shared fields or credible ownership for incomplete local geometry.
        const compatible=(field.type==="time"||field.type==="condition") && (field.s<frame.span.s);
        if (score!=null && score>=.3 && (compatible || home<0 && score>=1.2)) {
          (owners[field.type+"/"+field.s+"/"+field.e]??=[]).push(index);
          if (field.type!=="time") frame.fields.push(field);
        }
      }
    }
  }
  for (const [i,frame] of frames.entries()) {
    const local=frame.fields.filter(v=>v.type==="time");
    const incoming=meta?stronger.filter(f=>f.type==="time" && !local.includes(f) &&
      owners["time/"+f.s+"/"+f.e]?.includes(i)):[];
    const inheritedTime=frame.time && frame.time.owner!==i ? frame.time : undefined;
    const available=[...local,...incoming];
    frame.semanticTimes=available.map(f=>({
      value:representTime(f,ctx),
      owner:frames.findIndex(r=>r.span.s<=f.s&&r.span.e>=f.e)
    }));
    if (!frame.semanticTimes.length&&inheritedTime) {
      frame.semanticTimes.push({value:representTime(inheritedTime.evidence,ctx),owner:inheritedTime.owner});
    }
    const act=frame.fields.find(f=>f.type==="action");
    if (act&&meta) frame.action={evidence:act,owner:i};
    if (guard&&meta&&frame.role==="task") {
      const negative=frame.fields.find(f=>f.type==="negative"&&f.s<=frame.span.s+3);
      const localAction=frame.fields.some(f=>f.type==="action");
      const localObject=frame.fields.some(f=>f.type==="object");
      if ((negative&&suppressed.test(negative.text)) || (suppressed.test(frame.span.text.slice(0,8))&&
          !(localAction&&localObject))) {
        frame.role="uncertain";
        frame.reviewReason="否定或传闻与模型事项有冲突";
      }
    }
  }
  for (const [i,frame] of frames.entries()) {
    const prior=frames[i-1];
    if (!meta||!link||!joint||!prior||prior.role!=="task"||frame.role!=="task"||frame.semanticTimes?.length||
        !prior.semanticTimes?.length||sharedProbability(frame,predicted)<.82) continue;
    const evidence=prior.semanticTimes.find(t=>t.owner===i-1&&
      (t.value.type==="event-relative"||t.value.type==="pending"));
    if (evidence) frame.semanticTimes=[evidence];
  }
  for (const f of frames) {
    if (meta&&f.role==="shared_object"&&f.parent!=null) f.action=frames[f.parent]?.action??f.action;
  }
  return {raw, frames, inherited, boundaries:candidates.map((c)=>({name:c.name,score:c.score,fieldFit:c.fieldFit,
    spans:c.frames.map(f=>f.span)})), rawFields, owners};
}
