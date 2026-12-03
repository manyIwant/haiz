import { loadClauseModel } from "../clause";
import { makeContext } from "../context";
import { inspectMessage } from "../experiment/inspect";
import { decodeFieldStudy } from "../fields/decode";
import { openFieldModel } from "../fields/runtime";
import type { SourceTrust } from "../structure/decode";
import { claude,structural } from "./adapters";
import { complexity,fuseFields,routeChoice,type RouteConfig } from "./policy";
import type { Output } from "./types";

const paths:Record<string,string>={
  R8:"models/exp4-structure/rbt3/",
  "R9-full":"models/rbt3-fields/r9/",
  "R9-expanded":"models/fusion/r9-expanded/",
  "R10-biaffine":"models/fusion/r10-biaffine/",
  "R10-edges":"models/fusion/r10-edges/",
  "R10-gplinker":"models/rbt3-fields/r10/"
};
export const labPolicy:RouteConfig={deep:"R10-biaffine",threshold:1,margin:0,
  preferStructured:true,fallbackForSimple:true};

export async function runFusion(raw:string,source:SourceTrust,now:string,history:string[],diagnostics:boolean,
  progress:(name:string)=>void) {
  const ctx=makeContext({now,group:"Fusion Lab"});
  ctx.events=history.map(x=>x.trim()).filter(Boolean).slice(0,6).map((title,i)=>({
    id:"历史 "+(i+1)+" · "+title,title,group:ctx.group,lastMentionAt:ctx.now.getTime()-120_000
  }));
  progress("Claude");
  const clause=await loadClauseModel();
  if (!clause) throw Error("Claude Exp.4 模型尚未加载");
  const baseline=claude("Claude",await inspectMessage(raw,ctx,{clause,timeoutMs:8000}),ctx,source);
  const diagnosticsByName:Record<string,Output>={Claude:baseline};
  const failures:string[]=[];
  const initial=routeChoice(raw,baseline,undefined,source,labPolicy);
  const queue=initial.requested?[labPolicy.deep]:[];
  if (diagnostics) for (const id of ["R8","R9-full","R9-expanded","R10-gplinker","R10-edges"]) queue.push(id);
  if (diagnostics&&!queue.includes(labPolicy.deep)) queue.push(labPolicy.deep);
  for (const model of queue) {
    progress(model);
    try {
      const opened=await openFieldModel(paths[model],model);
      try {
        const begin=performance.now();
        const view=await decodeFieldStudy(raw,ctx,opened,opened.meta.r10??null,{source});
        diagnosticsByName[model]={...structural(model,view.frames,ctx,performance.now()-begin),rawFields:view.rawFields};
      } finally { await opened.sess.release(); }
    } catch (e) {failures.push(model+" · "+(e as Error).message);}
  }
  const deep=diagnosticsByName[labPolicy.deep];
  const route=routeChoice(raw,baseline,deep,source,labPolicy);
  const peers=route.used&&deep?[baseline,deep].filter(x=>x!==route.primary):[];
  const result=fuseFields(raw,route.primary,peers,ctx,source);
  return {result,route,diagnosticsByName,failures,complexity:complexity(raw,baseline,source)};
}
