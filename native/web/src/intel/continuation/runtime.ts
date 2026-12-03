import { openSession } from "../../services/ort";
import { loadClauseModel } from "../clause";
import { makeContext } from "../context";
import { inspectMessage } from "../experiment/inspect";
import { WordPiece } from "../lite/uie";
import type { KnownEvent } from "../types";
import type { SourceTrust } from "../structure/decode";
import { decodeContinuation } from "./decode";
import type { SpanModel, StructureMeta } from "./encode";

export type ContinuationStudent = "exp4" | "rbt3";
const loaded=new Map<ContinuationStudent,Promise<SpanModel>>();

async function open(student:ContinuationStudent):Promise<SpanModel> {
  const folder="models/exp4-structure/"+student+"/";
  const files=await Promise.all(["clause-model.json","vocab.txt"].map(async name=>{
    const r=await fetch(folder+name);
    if (!r.ok) throw Error("模型资源加载失败 "+name);
    return r;
  }));
  const meta=await files[0].json() as StructureMeta;
  const tok=new WordPiece(await files[1].text());
  const r=await fetch(folder+"model.onnx");
  if (!r.ok) throw Error("ONNX 模型资源加载失败");
  const bytes=await r.arrayBuffer();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
  if (meta.bytes!==bytes.byteLength||meta.sha256!==hash) throw Error("模型资源哈希不匹配");
  const sess=await openSession("exp4-structure-"+student,{bytes});
  return {meta,tok,sess};
}

export async function continuation(text:string, student:ContinuationStudent, source:SourceTrust, time:string, titles:string[]) {
  const ctx=makeContext({now:time,group:"Exp.4 Lab"});
  ctx.events=titles.filter(title=>title.trim()).slice(0,6).map((title,i):KnownEvent=>({
    id:`历史 ${i+1} · ${title}`,title,group:ctx.group,lastMentionAt:ctx.now.getTime()-120000,
  }));
  let pending=loaded.get(student);
  if (!pending) {
    pending=open(student).catch(e=>{loaded.delete(student);throw e;});
    loaded.set(student,pending);
  }
  const [model,teacher]=await Promise.all([pending,loadClauseModel()]);
  const baseline=await inspectMessage(text,ctx,{clause:teacher});
  const result=await decodeContinuation(text,ctx,model,{source});
  return {baseline,result};
}
