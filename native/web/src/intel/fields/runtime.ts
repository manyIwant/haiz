import { isNative } from "../../platform/native";
import { openSession } from "../../services/ort";
import { makeContext } from "../context";
import type { SpanModel, StructureMeta } from "../continuation/encode";
import { WordPiece } from "../lite/uie";
import type { SourceTrust } from "../structure/decode";
import { decodeFieldStudy, type FieldMeta } from "./decode";

export type LabModel = "r8" | "r9" | "r10";
const paths: Record<LabModel,string> = {
  r8:"models/exp4-structure/rbt3/",r9:"models/rbt3-fields/r9/",r10:"models/rbt3-fields/r10/"
};

async function read(path:string) {
  const response=await fetch(path);
  if (!response.ok) throw Error("模型资源不可用 "+path);
  return response;
}
async function digest(bytes:ArrayBuffer) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(b=>b.toString(16).padStart(2,"0")).join("");
}
export async function openFieldModel(folder:string, key:string) {
  const meta=await (await read(folder+"clause-model.json")).json() as StructureMeta & {r10?:FieldMeta;partCount?:number;
    tokenizerSha256:string};
  const count=meta.partCount??1;
  if (!Number.isInteger(count)||count<1||count>12||meta.bytes>100_000_000) throw Error("模型资源超出实验室限额");
  const vocab=await (await read(folder+"vocab.txt")).arrayBuffer();
  if (await digest(vocab)!==meta.tokenizerSha256) throw Error("词表校验失败");
  if (isNative() && key==="r9-unified-product") {
    if (count!==1 || meta.sha256!=="c9929fe9f6383cb691fe1d7825d97ffa8a91b3c698014ee135c9585961815483") {
      throw Error("Unified 需要冻结的本机 R9 权重");
    }
    const sess=await openSession("r9-unified-product",{path:"asset:"+folder+"model.onnx"});
    return {meta,sess,tok:new WordPiece(new TextDecoder().decode(vocab))} satisfies SpanModel;
  }
  const modelBytes=new Uint8Array(meta.bytes);
  let at=0;
  for (let i=0;i<count;i++) {
    const bytes=new Uint8Array(await (await read(folder+(count===1?"model.onnx":"model.onnx.part"+i))).arrayBuffer());
    modelBytes.set(bytes,at);
    at+=bytes.length;
  }
  if (at!==meta.bytes||await digest(modelBytes.buffer)!==meta.sha256) throw Error("模型校验失败");
  const sess=await openSession("rbt3-field-"+key,{bytes:modelBytes.buffer});
  const model={meta,sess,tok:new WordPiece(new TextDecoder().decode(vocab))} satisfies SpanModel;
  return model;
}

export async function compareFieldModel(raw:string, name:LabModel, source:SourceTrust, now:string, history:string[]) {
  const model=await openFieldModel(paths[name],name);
  const {meta,sess}=model;
  const ctx=makeContext({now,group:"R10 Lab"});
  ctx.events=history.map(s=>s.trim()).filter(Boolean).slice(0,6).map((title,i)=>({
    id:"历史 "+(i+1)+" · "+title,title,group:ctx.group,lastMentionAt:ctx.now.getTime()-120_000
  }));
  try {
    const start=performance.now();
    const value=await decodeFieldStudy(raw,ctx,model,meta.r10??null,{source});
    return {...value,ms:performance.now()-start,meta:{name:meta.name,bytes:meta.bytes,sha256:meta.sha256}};
  } finally { await sess.release(); }
}
