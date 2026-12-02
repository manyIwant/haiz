import type { CharacterRun } from "../experiment/characters";

export type StructureRole = "task" | "shared_object" | "requirement" | "completed_exemption" | "conditional_exemption"
  | "negation" | "defer" | "uncertain" | "cancel" | "reschedule";
export type FieldType = "action" | "object" | "time" | "requirement" | "audience" | "negative" | "condition" | "target";
export type StructureMeta = {
  name: string; bytes: number; sha256: string; vocabulary: Record<string, number>; buckets: boolean;
  window: number; stride: number; threshold: number; relationWidth: number; roles: StructureRole[];
  fields: FieldType[]; outputs: string[];
};
export type StructureModel = { meta: StructureMeta; run: CharacterRun };

function normalize(c: string) {
  if (/^[\s\u001c-\u001f\u0085]$/u.test(c)) return c === "\n" ? c : " ";
  const k = c.normalize("NFKC").toLowerCase();
  if (Array.from(k).length !== 1) return c;
  return /^[0-9]$/.test(k) ? "0" : k;
}

export function scriptBucket(c: string) {
  const cp = c.codePointAt(0)!;
  if ((cp >= 0x3400 && cp <= 0x9fff) || (cp >= 0x20000 && cp <= 0x323af) || (cp >= 0xf900 && cp <= 0xfaff)) return 2;
  if ((cp >= 0x1f000 && cp <= 0x1faff) || (cp >= 0x2600 && cp <= 0x27bf)) return 3;
  if (/^[a-z]$/i.test(c)) return 4;
  if (/^\p{L}$/u.test(c)) return 5;
  if (/^[0-9]$/.test(c)) return 6;
  if (/^\p{N}$/u.test(c)) return 7;
  if (/^\p{P}$/u.test(c)) return 8;
  if (/^\s$/u.test(c)) return 9;
  if (/^\p{S}$/u.test(c)) return 10;
  return 11;
}

export function encodeStructure(text: string, meta: StructureMeta, forceUnknown = false) {
  let s = 0;
  return Array.from(text, (char) => {
    const key = normalize(char);
    const known = Object.hasOwnProperty.call(meta.vocabulary, key);
    const id = known ? meta.vocabulary[key] : meta.buckets && !forceUnknown ? scriptBucket(key) : 1;
    const value = { char, s, e: s + char.length, id, inVocabulary: known };
    s = value.e;
    return value;
  });
}

const logistic = (n: number) => 1 / (1 + Math.exp(-n));
export function distribution(values: Float32Array) {
  const max = Math.max(...values);
  const weights = Array.from(values, (v) => Math.exp(v - max));
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / sum);
}
export async function predictStructure(text: string, model: StructureModel, forceUnknown = false) {
  const { meta, run } = model;
  const tokens = encodeStructure(text, meta, forceUnknown);
  const boundary = new Float32Array(text.length + 1).fill(NaN);
  const logits = new Map<number, { role: number[]; field: number[]; shared: number; q: Float32Array; key: Float32Array }>();
  const margin = (meta.window - meta.stride) / 2;
  const starts: number[] = [];
  for (let i = 0; i < tokens.length; i += meta.stride) {
    starts.push(i);
    if (i + meta.window >= tokens.length) break;
  }
  for (let i = 0; i < starts.length; i += 16) {
    const batch = starts.slice(i, i + 16);
    const values = new BigInt64Array(batch.length * meta.window);
    for (const [row, start] of batch.entries()) {
      for (let j = 0; j < meta.window && start+j < tokens.length; j++) values[row*meta.window+j] = BigInt(tokens[start+j].id);
    }
    const outputs = new Map((await run([{ name: "characters", type: "int64", dims: [batch.length, meta.window], data: values }]))
      .map((value) => [value.name, value.data]));
    const b = outputs.get("boundary_logits");
    if (!b || b.length !== values.length*2) throw new Error("R7 模型输出尺寸不匹配");
    for (const [row, start] of batch.entries()) {
      const left = start > 0 ? margin : 0;
      const end = Math.min(start + meta.window, tokens.length) - (start + meta.window < tokens.length ? margin : 0);
      for (let j = start + left; j < end; j++) {
        const offset = tokens[j].s;
        const cell = row*meta.window+j-start;
        if (j && !/^\s$/u.test(tokens[j].char)) boundary[offset] = logistic(b[cell*2+1]-b[cell*2]);
        if (!outputs.has("role_logits")) continue;
        function vector(name: string, width: number) {
          const data = outputs.get(name);
          if (!data || data.length !== values.length*width) throw new Error(`R7 缺少模型输出 ${name}`);
          return data.subarray(cell*width, (cell+1)*width);
        }
        const shared = vector("shared_logits", 2);
        logits.set(offset, { role: distribution(vector("role_logits", meta.roles.length)),
          field: distribution(vector("field_logits", 1+meta.fields.length*2)),
          shared: logistic(shared[1]-shared[0]), q: vector("relation_query", meta.relationWidth), key: vector("relation_key", meta.relationWidth) });
      }
    }
  }
  return { tokens, logits, boundary };
}
export type Scores = Awaited<ReturnType<typeof predictStructure>>;
