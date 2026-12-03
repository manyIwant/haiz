import type { ClauseInputs } from "../clause";
import { bertTokens, encodeBatch } from "../clause-encode";
import { distribution } from "../structure/model";
import type { FieldType, StructureRole } from "../structure/model";

export type StructureMeta = ClauseInputs["meta"] & {
  structureRoles: StructureRole[];
  fields: FieldType[];
  relationWidth: number;
};
export type SpanModel = ClauseInputs & { meta: StructureMeta };
const sigmoid = (a: number, b: number) => 1/(1+Math.exp(a-b));

type Row = {
  boundary: number; role: number[]; fields: number[]; shared: number; query: Float32Array; key: Float32Array;
};

export async function structureTokens(text: string, model: SpanModel) {
  const { meta,tok,sess } = model;
  const tokens = bertTokens(tok,text);
  const capacity = (meta.boundaryMaxLen ?? 128)-2;
  const stride = capacity-32;
  const data = new Map<number,Row>();
  const windows: number[] = [];
  for (let start=0; start<tokens.length; start+=stride) {
    windows.push(start);
    if (start+capacity>=tokens.length) break;
  }
  for (let batch=0; batch<windows.length; batch+=8) {
    const starts = windows.slice(batch,batch+8);
    const width = Math.max(...starts.map((start) => Math.min(capacity,tokens.length-start)))+2;
    const inputs = [new BigInt64Array(width*starts.length).fill(BigInt(tok.pad)),
      new BigInt64Array(width*starts.length), new BigInt64Array(width*starts.length)];
    for (const [i,start] of starts.entries()) {
      const ids = [tok.cls,...tokens.slice(start,start+capacity).map((token) => token.id),tok.sep];
      inputs[0].set(ids.map(BigInt),i*width);
      inputs[1].fill(1n,i*width,i*width+ids.length);
    }
    const feeds = ["input_ids","attention_mask","token_type_ids"].map((name,i) => ({
      name,type:"int64" as const,dims:[starts.length,width],data:inputs[i],
    }));
    const predicted = new Map((await sess.run(feeds)).map((output) => [output.name,output.data]));
    for (const [i,start] of starts.entries()) {
      const left = start ? 16 : 0;
      const right = Math.min(start+capacity,tokens.length)-(start+capacity<tokens.length ? 16 : 0);
      for (let j=start+left; j<right; j++) {
        const offset = i*width+j-start+1;
        const take = (name: string, size: number) => {
          const values = predicted.get(name);
          if (!values || values.length!==starts.length*width*size) throw new Error("Invalid model tensor "+name);
          return values.subarray(offset*size,(offset+1)*size);
        };
        const boundary = take("boundary_logits",2);
        const shared = take("shared_logits",2);
        data.set(tokens[j].s,{
          boundary:sigmoid(boundary[0],boundary[1]),
          role:distribution(take("structure_logits",meta.structureRoles.length)),
          fields:distribution(take("field_logits",1+meta.fields.length*2)),
          shared:sigmoid(shared[0],shared[1]),
          query:take("relation_query",meta.relationWidth),
          key:take("relation_key",meta.relationWidth),
        });
      }
    }
  }
  return { tokens,data,windows:windows.length };
}

export async function historyScores(model: SpanModel, text: string, titles: string[]) {
  if (!titles.length) return [];
  const pairs = titles.map((prev) => ({prev,text}));
  const batch = encodeBatch(model.tok,pairs,model.meta.maxLen);
  const tensors = [batch.ids,batch.mask,batch.types];
  const feeds = ["input_ids","attention_mask","token_type_ids"].map((name,i) => ({
    name,type:"int64" as const,dims:[batch.n,batch.len],data:tensors[i],
  }));
  const history = (await model.sess.run(feeds)).find((x) => x.name==="history_logits")?.data;
  if (!history || history.length!==titles.length*2) throw new Error("Invalid history tensor");
  return titles.map((_,i) => sigmoid(history[2*i],history[2*i+1]));
}
