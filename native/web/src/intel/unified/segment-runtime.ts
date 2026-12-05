import { openSession, type TensorOut } from "../../services/ort";
import { isNative } from "../../platform/native";
import { bertTokens } from "../clause-encode";
import { loadClauseModel } from "../clause";
import type { SpanModel, StructureMeta } from "../continuation/encode";
import type { FieldMeta } from "../fields/decode";
import { WordPiece } from "../lite/uie";
import { cleanWithOffsets } from "../experiment/evidence";
import type { Graph } from "../fusion/types";
import { distribution } from "../structure/model";
import { assembleUnified, captureUnified, frozenUnifiedModules, type UnifiedInput } from "./engine";
import { changed, editCandidates, selectEdit, type EditModel, type SegmentPlan } from "./segment-routing.mjs";
import { openFieldModel } from "../fields/runtime";
import { attachActionEvidence } from "./segment-action.mjs";
import { realignHistory } from "./segment-history.mjs";

const HIDDEN = "/enc/encoder/layer.2/output/LayerNorm/LayerNormalization_output_0";
const ENCODER = "fd6a4f29e119b17292f7ee837c82528455601a994d7a31ed7eab5281b61a41f9";
const HEAD = "e1fb74ea0b9d0f2eec22b639427a1abda488b0f67afdc076a945313adf331cf5";
const VERIFIER = "3208910fc3a8d62e4f32b7ad2940f950ec2267f2dfbd4d3507d97f5299ab8ba0";
const ACTION_FIELDS = "94b6f907731e04fd874b31ac7ae6fc6e1f710ebbdf04f508d5c4f1996c3acb78";
const WIDTH = 768;
const VOCAB = "45bbac6b341c319adc98a532532882e91a9cefc0329aa57bac9ae761c27b291c";
const ROLES = ["outside", "task", "requirement", "shared_object", "completed_exemption", "conditional_exemption",
  "negation", "defer", "uncertain", "cancel", "reschedule"] as const;
const FIELDS = ["action", "object", "condition", "time", "negative", "exemption", "audience", "requirement", "target"] as const;
const TAGS = ["O", ...FIELDS.flatMap(name => ["B:" + name, "I:" + name])];

function points(raw: string) {
  const result = [0];
  for (const s of raw) result.push(result[result.length - 1] + s.length);
  return result;
}

function hiddenFeatures(raw: string, model: SpanModel) {
  const cleaned = cleanWithOffsets(raw);
  const tokens = bertTokens(model.tok, cleaned.text);
  const capacity = (model.meta.boundaryMaxLen ?? 128) - 2;
  const stride = capacity - 32;
  const windows: number[] = [];
  for (let i = 0; i < tokens.length; i += stride) {
    windows.push(i);
    if (i + capacity >= tokens.length) break;
  }
  const offsets = points(raw);
  const position = new Map(offsets.map((offset, i) => [offset, i]));
  const features = new Float32Array((offsets.length - 1) * WIDTH);
  const seen = new Int32Array(tokens.length).fill(-1);
  let processed = 0;
  const capture = (out: TensorOut[]) => {
    if (processed >= windows.length) return;
    const hidden = out.find(t => t.name === HIDDEN);
    if (!hidden || hidden.dims.length !== 3 || hidden.dims[2] !== WIDTH) throw Error("缺少 R9 上下文编码");
    const [batch, width] = hidden.dims;
    if (processed + batch > windows.length || hidden.data.length !== batch * width * WIDTH) throw Error("R9 编码窗口不匹配");
    for (let b = 0; b < batch; b++) {
      const first = windows[processed + b];
      const count = Math.min(capacity, tokens.length - first);
      for (let i = 0; i < count; i++) {
        const sequence = first + i;
        const distance = Math.min(i, count - i - 1);
        if (distance <= seen[sequence]) continue;
        seen[sequence] = distance;
        const source = cleaned.original(tokens[sequence].s, tokens[sequence].e);
        if (!source) continue;
        const start = position.get(source.s), end = position.get(source.e);
        if (start === undefined || end === undefined) throw Error("R9 原文坐标不匹配");
        const at = (b * width + i + 1) * WIDTH;
        const vector = hidden.data.subarray(at, at + WIDTH);
        for (let row = start; row < end; row++) features.set(vector, row * WIDTH);
      }
    }
    processed += batch;
  };
  const wrapped = {...model, sess: {...model.sess, async run(feeds: Parameters<SpanModel["sess"]["run"]>[0]) {
    const out = await model.sess.run(feeds);
    capture(out);
    return out;
  }}};
  return {model: wrapped, features, characters: offsets.length - 1, ready: () => processed === windows.length};
}

function fieldEvidence(raw: string, offsets: number[], field: TensorOut) {
  const result: Graph["fields"] = [];
  const scores = Array.from({length: offsets.length - 1}, (_, i) => distribution(field.data.subarray(i * TAGS.length, (i + 1) * TAGS.length)));
  const labels = scores.map(prob => prob.indexOf(Math.max(...prob)));
  for (let i = 0; i < labels.length;) {
    const label = labels[i];
    if (!label) { i++; continue; }
    const start = i;
    const type = TAGS[label].slice(2);
    let confidence = scores[i][label];
    i++;
    while (i < labels.length && TAGS[labels[i]] === "I:" + type) {
      confidence = Math.min(confidence, scores[i][labels[i]]);
      i++;
    }
    const s = offsets[start], e = offsets[i];
    result.push({s, e, text: raw.slice(s, e), type, confidence});
  }
  return result;
}

export function decodeSegmentPlans(raw: string, segment: TensorOut, field: TensorOut, beam = 4): SegmentPlan[] {
  const offsets = points(raw);
  const length = offsets.length - 1;
  const [, characters, maximum, classes] = segment.dims;
  if (segment.dims[0] !== 1 || characters !== length || classes !== ROLES.length || field.dims[1] !== length ||
      field.dims[2] !== TAGS.length || !maximum) throw Error("半马尔可夫头输出尺寸不匹配");
  const fields = fieldEvidence(raw, offsets, field);
  type Step = {score: number; start: number; previous: number; role: number};
  const paths: Step[][] = [[{score: 0, start: 0, previous: 0, role: 0}]];
  for (let end = 1; end <= length; end++) {
    const top: Step[] = [];
    for (let width = 1; width <= Math.min(end, maximum); width++) {
      const start = end - width;
      const values = ((end - 1) * maximum + width - 1) * classes;
      for (let prev = 0; prev < paths[start].length; prev++) for (let role = 0; role < classes; role++) {
        const emission = segment.data[values + role];
        if (emission < -9999) continue;
        const score = paths[start][prev].score + emission;
        if (top.length === beam && score <= top[beam - 1].score) continue;
        const position = top.findIndex(step => score > step.score);
        const step = {score, start, previous: prev, role};
        if (position < 0) top.push(step); else top.splice(position, 0, step);
        if (top.length > beam) top.pop();
      }
    }
    paths.push(top);
  }
  return paths[length].map(({score}, index) => {
    const steps: {s: number; e: number; role: Graph["role"]}[] = [];
    for (let end = length, i = index; end > 0;) {
      const step = paths[end][i];
      const role = ROLES[step.role];
      if (role !== "outside") steps.push({s: offsets[step.start], e: offsets[end], role});
      end = step.start;
      i = step.previous;
    }
    const frames: Graph[] = [];
    let owner: number | null = null;
    for (const {s, e, role} of steps.reverse()) {
      const local = fields.filter(f => f.s >= s && f.e <= e);
      const frame: Graph = {role, span: {s, e, text: raw.slice(s, e)}, parent: null, fields: local, confidence: 1, sharedTime: false};
      if ((role === "requirement" || role === "shared_object") && owner !== null) {
        frame.parent = owner;
        if (role === "shared_object" && frames[owner].action) frame.action = frames[owner].action;
      }
      if (role === "task") {
        owner = frames.length;
        const action = local.find(f => f.type === "action");
        if (action) frame.action = {evidence: action, owner};
      }
      if (role === "cancel" || role === "reschedule") frame.change = {state: "blocked", candidates: [], reason: "尚无历史证据核对"};
      frames.push(frame);
    }
    return {score, frames, starts: frames.slice(1).map(f => f.span.s)};
  });
}

async function verified(path: string, expected: string) {
  const response = await fetch(path);
  if (!response.ok) throw Error("研究模型文件不可用");
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const actual = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  if (actual !== expected) throw Error("研究模型指纹不匹配");
  return bytes;
}

async function openStudyEncoder() {
  const folder = "models/rbt3-fields/r9/";
  if (!isNative()) return openFieldModel(folder, "r9-segment-study");
  const [response, vocab] = await Promise.all([fetch(folder + "clause-model.json"), verified(folder + "vocab.txt", VOCAB)]);
  if (!response.ok) throw Error("本地编码器配置不可用");
  const meta = await response.json() as StructureMeta & {r10?: FieldMeta; tokenizerSha256: string};
  if (meta.sha256 !== ENCODER || meta.tokenizerSha256 !== VOCAB) throw Error("研究编码器指纹不匹配");
  const sess = await openSession("unified-segment-encoder", {path: "asset:" + folder + "model.onnx"});
  return {meta, sess, tok: new WordPiece(new TextDecoder().decode(vocab))};
}


async function reviewActionFields(raw: string, target: Graph[], plans: SegmentPlan[], features: Float32Array, folder: string) {
  const accepted = new Set(target.filter(f => f.role === "task").map(f => f.span.s + "/" + f.span.e));
  const offsets = points(raw);
  const positions = new Map(offsets.map((start, i) => [start, i]));
  const cache = new Map<string, Graph["fields"]>();
  for (const plan of plans) for (const frame of plan.frames) {
    const key = frame.span.s + "/" + frame.span.e;
    if (frame.role === "task" && accepted.has(key)) cache.set(key, []);
  }
  if (!cache.size) return target;
  const bytes = await verified(folder + "action-fields.onnx", ACTION_FIELDS);
  const session = await openSession("unified-segment-action-fields", isNative() ?
    {path: "asset:" + folder + "action-fields.onnx"} : {bytes});
  try {
    for (const key of cache.keys()) {
      const [s, e] = key.split("/").map(Number);
      const start = positions.get(s), end = positions.get(e);
      if (start === undefined || end === undefined || end <= start) throw Error("动作对象候选坐标不匹配");
      const length = end - start;
      const bounds = Float32Array.from({length: length * 2}, (_, i) => {
        const at = Math.floor(i / 2);
        return Math.min(24, i % 2 === 0 ? at : length - 1 - at) / 24;
      });
      const logits = (await session.run([
        {name: "features", type: "float32", dims: [1, length, WIDTH], data: features.slice(start * WIDTH, end * WIDTH)},
        {name: "positions", type: "float32", dims: [1, length, 2], data: bounds},
      ])).find(t => t.name === "field_logits");
      if (!logits || logits.data.length !== length * TAGS.length) throw Error("动作对象字段头输出不匹配");
      const predicted = fieldEvidence(raw, offsets.slice(start, end + 1), logits);
      const unique = ["action", "object"].flatMap(type => {
        const evidence = predicted.filter(f => f.type === type);
        return evidence.length === 1 ? evidence : [];
      });
      cache.set(key, unique);
    }
    const enriched = plans.map(plan => ({...plan, frames: plan.frames.map(frame => {
      const newFields = cache.get(frame.span.s + "/" + frame.span.e);
      if (frame.role !== "task" || !newFields?.length) return frame;
      return {...frame, fields: [...frame.fields.filter(f => !newFields.some(g => f.type === g.type)), ...newFields]};
    })}));
    return target.map((frame, index) => attachActionEvidence(raw, frame, index, enriched));
  } finally {
    await session.release();
  }
}

export async function runSegmentStudy(input: UnifiedInput) {
  const folder = "models/unified-segments/";
  const [clause, headBytes, verifierBytes] = await Promise.all([
    loadClauseModel(), verified(folder + "head.onnx", HEAD), verified(folder + "verifier.json", VERIFIER),
  ]);
  if (!clause) throw Error("本地 Exp.4 权重不可用");
  const verifier = JSON.parse(new TextDecoder().decode(verifierBytes)) as EditModel;
  const encoder = await openStudyEncoder();
  try {
    if (encoder.meta.sha256 !== ENCODER) throw Error("研究编码器指纹不匹配");
    const shared = hiddenFeatures(input.raw, encoder);
    const captured = await captureUnified(input, shared.model, encoder.meta.r10 ?? null, clause, true);
    if (!shared.ready()) throw Error("研究编码器未收到全部窗口");
    const baseline = assembleUnified(input, captured, frozenUnifiedModules);
    if (!shared.characters) return {baseline: baseline.output, adjusted: baseline.output, plans: [], edits: [], selected: -1, historyChanges: 0};
    const decoder = await openSession("unified-segment-head", isNative() ?
      {path: "asset:" + folder + "head.onnx"} : {bytes: headBytes});
    try {
      const tensors = await decoder.run([{name: "features", type: "float32",
        dims: [1, shared.characters, WIDTH], data: shared.features}]);
      const segments = tensors.find(t => t.name === "segments"), fields = tensors.find(t => t.name === "fields");
      if (!segments || !fields) throw Error("半马尔可夫头缺少输出");
      const plans = decodeSegmentPlans(input.raw, segments, fields);
      const candidates = editCandidates({text: input.raw, sender: input.source}, baseline.output, captured.fast, plans);
      const {selected, scores} = selectEdit(candidates, verifier);
      const revised = selected >= 0 ? changed(baseline.output, candidates[selected]) : baseline.output;
      const withFields = import.meta.env.VITE_HAIZ_SEGMENT_ACTION === "1" ?
        {...revised, frames: await reviewActionFields(input.raw, revised.frames, plans, shared.features, folder)} : revised;
      const adjusted = realignHistory({text: input.raw, sender: input.source, channel: input.context.group,
        events: input.context.events}, withFields, true);
      const historyChanges = adjusted.frames.reduce((count, frame, i) => count + Number(frame !== withFields.frames[i]), 0);
      return {baseline: baseline.output, adjusted, plans, edits: candidates.map((edit, i) => ({...edit, score: scores[i]})),
        selected, historyChanges};
    } finally {
      await decoder.release();
    }
  } finally {
    await encoder.sess.release();
  }
}
