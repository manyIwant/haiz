import { loadClauseModel } from "../clause";
import { makeContext } from "../context";
import { openFieldModel } from "../fields/runtime";
import type { SenderContext } from "../sender/context";
import type { SourceTrust } from "../structure/decode";
import { frozenUnifiedModules, captureUnified, assembleUnified } from "./engine";

export async function runUnified(raw: string, now: string, history: string[], sender: SenderContext, source: SourceTrust) {
  const context = makeContext({now,group:"Unified Lab"});
  context.events = history.map(s=>s.trim()).filter(Boolean).slice(0,6).map((title,index)=>({
    id:"history-"+(index+1),title,group:context.group,lastMentionAt:context.now.getTime()-120_000,
    status:"active",
  }));
  const clause = await loadClauseModel();
  if (!clause) throw new Error("本地 Exp.4 权重不可用");
  const model = await openFieldModel("models/rbt3-fields/r9/","r9-unified");
  try {
    const input={raw,context,sender,source};
    const captured=await captureUnified(input,model,model.meta.r10??null,clause);
    return {unified:assembleUnified(input,captured,frozenUnifiedModules),
      coreTimeComparison:assembleUnified(input,captured,{...frozenUnifiedModules,coreTime:true}),r9:captured.deep,claude:captured.fast};
  } finally {
    await model.sess.release();
  }
}
