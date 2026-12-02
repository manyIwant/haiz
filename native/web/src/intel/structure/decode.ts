import { clauses, kindOf, resplit, type Clause } from "../core";
import { guessBoundaryFrom, guessClausesFrom, type ClauseInputs } from "../clause";
import { readTime } from "../time";
import type { Context, Span, TimeValue } from "../types";
import { cleanWithOffsets } from "../experiment/evidence";
import { predictStructure, type FieldType, type Scores, type StructureRole, type StructureModel } from "./model";

export type SourceTrust = "official" | "peer" | "unknown";
export type GraphField = Span & { type: FieldType; confidence: number };
export type Frame = {
  role: StructureRole; span: Span; fields: GraphField[]; confidence: number; parent: number | null; sharedTime: boolean;
  time?: { value: TimeValue; evidence: Span; owner: number };
  action?: { evidence: Span; owner: number };
  change?: { state: "blocked" | "review"; reason: string; candidates: string[] };
};
export type Segmentation = { name: string; score: number; terms: { boundary: number; role: number; structure: number }; frames: Frame[] };
type Options = { mode?: "pipeline" | "joint"; clause?: ClauseInputs; source?: SourceTrust; forceUnknown?: boolean; noLinkHead?: boolean };
const isExemption = (role: StructureRole) => role === "completed_exemption" || role === "conditional_exemption";
const modifies = (role: StructureRole) => role === "cancel" || role === "reschedule";
const isDetail = (role: StructureRole) => role === "shared_object" || role === "requirement";
const LOG_FLOOR = .03;
const log = (v: number) => Math.log(Math.max(LOG_FLOOR, v));
const OMIT = /[\s，,。；;！？!?、/／+＋~～\p{Extended_Pictographic}]/u;
const UNCERTAIN = /(?:据说|听说|好像|可能|猜[测的]|不确定|没确认|不知道|不晓得|真假|是不是真的|[？?])/u;
// These are broad evidence classes, used only to score graph candidates.
const PAST_DONE = /(?:已(?:经)?|曾经|上次|去年|过的|(?:交|做|办|领|验|核|填|签|登|录|报|查|写)完的|做完|(?:完成|办好)[的了])/u;
const NO_REPEAT = /(?:不(?:用|必|需要|要求)|无需|别|免|跳过)[^，。！；\n]{0,16}(?:重|再|一次|返工|补办|重复)/u;
const WAIVE = /(?:不用|无需|不必|免|可不|不要求|不需要|跳过)/u;
const DELAY = /(?:待定|缓一缓|再定|还没定|先等|以后再|晚些补发|暂不|等[^，。；\n]{0,12}确认)/u;
const NEG = /(?:别|不要|不用|无需|不必|不查|不要求)/u;
const CHANGE_CUE = { cancel: /取消|叫停|撤销|停[掉止了]|不再举行/, reschedule: /改到|改成|改在|改至|挪到|换到|推迟|延[后期到]|提前|移至|调至|改期/ };

function makeParts(text: string, starts: number[]) {
  const out: Clause[] = [];
  for (let i = 0; i < starts.length; i++) {
    let s = starts[i], e = starts[i+1] ?? text.length;
    while (s < e) {
      const cp = String.fromCodePoint(text.codePointAt(s)!);
      if (!OMIT.test(cp)) break;
      s += cp.length;
    }
    while (e > s && /[\s，,。；;！？!?、/／+＋~～]/.test(text[e-1])) e--;
    if (e > s) out.push({ s, e, text: text.slice(s,e), sent: 0 });
  }
  return out;
}

function extractSpans(text: string, scores: Scores, model: StructureModel) {
  const spans: GraphField[] = [];
  let current: GraphField | undefined;
  for (const token of scores.tokens) {
    const probs = scores.logits.get(token.s)?.field;
    if (!probs) { current = undefined; continue; }
    const winner = probs.indexOf(Math.max(...probs));
    if (!winner) { current = undefined; continue; }
    const type = model.meta.fields[Math.floor((winner-1)/2)];
    if ((winner % 2) === 0 && current?.type === type && current.e === token.s) {
      current.e = token.e;
      current.text = text.slice(current.s, current.e);
      current.confidence = Math.min(current.confidence, probs[winner]);
    } else {
      current = { ...token, type, text: token.char, confidence: probs[winner] };
      spans.push(current);
    }
  }
  return spans;
}

function evidenceScore(role: StructureRole, text: string, fields: GraphField[]) {
  const unknown = UNCERTAIN.test(text);
  const completed = PAST_DONE.test(text) && NO_REPEAT.test(text);
  const audience = fields.some((s) => s.type === "audience") || /^[^，。]{1,16}(?:同学|小组|舍友|人员|候补|组|队)[^，。]{0,4}(?:可以|可|不用|无需|不必|免|不要求)/u.test(text);
  if (unknown) return role === "uncertain" ? 1.50 : role === "task" || modifies(role) || isExemption(role) ? -1.1 : 0;
  if (completed) return role === "completed_exemption" ? 1.25 : role === "task" ? -1.1 : 0;
  if (audience && WAIVE.test(text)) return role === "conditional_exemption" ? 1.15 : role === "task" ? -.9 : 0;
  if (DELAY.test(text)) return role === "defer" ? 1.2 : role === "task" ? -.8 : 0;
  if (CHANGE_CUE.cancel.test(text)) return role === "cancel" ? 1.1 : role === "task" ? -.8 : 0;
  if (CHANGE_CUE.reschedule.test(text)) return role === "reschedule" ? 1.1 : role === "task" ? -.7 : 0;
  if (/^(?:[^，。！；]{0,8}?)(?:别(?:再|去|按|写|填|扫|用)|不要|不用把)/u.test(text))
    return role === "negation" ? 1.1 : role === "task" && NEG.test(text) ? -.6 : 0;
  return 0;
}

function compatible(role: StructureRole, fields: GraphField[]) {
  const types = new Set(fields.map((s) => s.type));
  if (role === "task") return (types.has("action") ? .55 : -.30) + (types.has("object") ? .45 : -.40)
    - (types.has("negative") && !types.has("action") ? 1 : 0) - (types.has("requirement") ? .12 : 0);
  if (role === "shared_object") return (types.has("object") ? .70 : -.55)
    - (types.has("action") ? .55 : 0) - (types.has("time") ? .60 : 0);
  if (role === "requirement") return types.has("requirement") ? .8 : -.50;
  if (isExemption(role)) return (types.has("audience") ? .55 : -.45) + (types.has("negative") ? .35 : -.45);
  if (modifies(role)) return (types.has("target") ? .7 : -.70) + (role === "reschedule" && types.has("time") ? .25 : 0);
  return types.has("negative") ? .6 : -.3;
}

function bestRole(part: Clause, fields: GraphField[], scores: Scores, model: StructureModel, joint: boolean, allowDetail: boolean) {
  const values = scores.logits.get(part.s)?.role ?? model.meta.roles.map((role) => role === "task" ? 1 : 0);
  let index = 0, best = -Infinity;
  for (let i=0; i<values.length; i++) {
    const role = model.meta.roles[i];
    if (joint && !allowDetail && isDetail(role)) continue;
    const value = log(values[i]) + (joint ? compatible(role, fields) + evidenceScore(role, part.text, fields) : 0);
    if (value > best) { best = value; index = i; }
  }
  return { role: model.meta.roles[index], p: values[index] };
}

function relation(query: Float32Array, key: Float32Array) {
  let sum = 0;
  for (let i=0; i<query.length; i++) sum += query[i]*key[i];
  return sum / Math.sqrt(query.length);
}

function resolveChange(frame: Frame, raw: string, ctx: Context, trust: SourceTrust): NonNullable<Frame["change"]> {
  const role = frame.role as "cancel" | "reschedule";
  if (trust !== "official") return { state: "blocked", reason: "来源未经确认", candidates: [] } as const;
  if (UNCERTAIN.test(raw) || !CHANGE_CUE[role].test(frame.span.text)) {
    return { state: "blocked", reason: "原文存在疑问或缺少明确的变更动作", candidates: [] } as const;
  }
  const target = frame.fields.filter((field) => field.type === "target").map((field) => field.text).join("");
  const exact = ctx.events.filter((e) => e.status !== "cancelled" && target.length >= 2 && (target.includes(e.title) || e.title.includes(target)));
  if (exact.length) return { state: "review", reason: exact.length === 1 ? "匹配原文对象，等待确认" : "存在多个同名对象", candidates: exact.map((e) => e.id) } as const;
  const recent = ctx.events.filter((e) => e.status !== "cancelled" && e.group === ctx.group && e.lastMentionAt != null
    && ctx.now.getTime() >= e.lastMentionAt && ctx.now.getTime()-e.lastMentionAt < 86400000).slice(-4);
  return { state: "review", reason: recent.length ? "原文对象不明确，列出近期候选" : "缺少历史匹配，等待人工确认",
    candidates: recent.map((e) => e.id) } as const;
}

function materialize(parts: Clause[], fields: GraphField[], scores: Scores, model: StructureModel, ctx: Context, options: Options, joint: boolean, raw: string) {
  const frames: Frame[] = [];
  const starts: number[] = [];
  let roleScore = 0, structure = 0;
  for (const part of parts) {
    const local = fields.filter((f) => f.s >= part.s && f.e <= part.e);
    const parents = frames.flatMap((f, i) => f.role === "task" || f.role === "reschedule" || f.role === "cancel" ? [i] : []);
    const { role, p } = bestRole(part, local, scores, model, joint, parents.length > 0);
    const logit = scores.logits.get(part.s);
    const sharedTime = role === "task" && (logit?.shared ?? 0) >= .55 && !local.some((f) => f.type === "time");
    const frame: Frame = { role, span: { s: part.s, e: part.e, text: part.text }, fields: local, confidence: p, parent: null, sharedTime };
    if ((isDetail(role) || sharedTime) && parents.length) {
      const pool = parents.filter((i) => !sharedTime || frames[i].time);
      let best = -Infinity;
      for (const i of pool) {
        if (role === "shared_object" && !frames[i].action) continue;
        const key = scores.logits.get(starts[i])?.key;
        const score = joint && !options.noLinkHead && logit && key ? relation(logit.q, key) - .4*(frames.length-i) : i;
        if (score > best) { best = score; frame.parent = i; }
      }
      if (frame.parent === null) structure -= .75;
      else structure += joint && !options.noLinkHead ? .12 * Math.tanh(best) : .05;
    } else if (isDetail(role)) structure -= .75;
    const timeParts = local.filter((f) => f.type === "time");
    for (const f of timeParts) {
      const parsed = readTime(f.text, ctx);
      if (!parsed) continue;
      frame.time = { value: parsed.field.value, evidence: f, owner: frames.length };
      break;
    }
    // Explicit time words recognized by Core remain local to this task. Inheritance requires the learned edge.
    if (!frame.time && (role === "task" || role === "reschedule")) {
      const localTime = readTime(part.text, ctx);
      if (localTime) {
        const { s, e, text } = localTime.span;
        frame.time = { value: localTime.field.value, evidence: { s: part.s+s, e: part.s+e, text }, owner: frames.length };
      }
    }
    const action = local.find((f) => f.type === "action");
    if (action) frame.action = { evidence: action, owner: frames.length };
    if (frame.parent !== null) {
      const parent = frames[frame.parent];
      if (role === "shared_object" && parent.action) frame.action = parent.action;
      if ((sharedTime || role === "shared_object") && !frame.time && parent.time) frame.time = parent.time;
    }
    if (modifies(role)) frame.change = resolveChange(frame, raw, ctx, options.source ?? "unknown");
    roleScore += log(p);
    structure += compatible(role, local) + (joint ? evidenceScore(role, part.text, local) : 0);
    if (fields.some((f) => f.s < part.s && f.e > part.s)) structure -= .75;
    starts.push(part.s);
    frames.push(frame);
  }
  return { frames, roleScore, structure };
}

function candidateSets(text: string, scores: Scores, threshold: number, extra?: Float32Array) {
  const rules = clauses(text);
  const offsets = new Set(rules.slice(1).map((c) => c.s));
  const fused = new Float32Array(scores.boundary);
  if (extra) for (let i = 1; i < fused.length; i++) {
    if (Number.isFinite(extra[i]) && Number.isFinite(fused[i])) fused[i] = .70*fused[i]+.30*extra[i];
  }
  const point = (i: number) => Number.isFinite(fused[i]) ? fused[i] : 0;
  const out = new Map<string, { name: string; parts: Clause[] }>();
  function add(name: string, starts: number[]) {
    const parts = makeParts(text, [...new Set([0, ...starts])].sort((a,b) => a-b));
    if (parts.length && parts.slice(1).every((p) => p.e-p.s >= 2)) {
      const key = parts.map((x) => x.s).join(",");
      if (!out.has(key)) out.set(key, { name, parts });
    }
  }
  add("模型阈值 + Core", resplit(text, rules, fused, threshold, .1, "joint").cs.slice(1).map((c) => c.s));
  add("Core 候选", [...offsets]);
  add("整条消息", []);
  for (const t of [Math.max(.20, threshold-.22), threshold, Math.min(.95, threshold+.20)]) {
    const starts = scores.tokens.flatMap(({ s, char }) => point(s) >= t && !OMIT.test(char)
      && !(/[A-Za-z0-9]/.test(text[s-1] ?? "") && /[A-Za-z0-9]/.test(char))
      && point(s) > point(s-1) && point(s) >= point(s+1) ? [s] : []);
    add(`字符切分 ${Math.round(t*100)}%`, starts);
    add(`规则与字符切分 ${Math.round(t*100)}%`, [...offsets, ...starts]);
  }
  // Try both dropping a weak punctuation cut and adding/switching to a high-scoring model cut.
  const base = [...out.values()][0]?.parts.slice(1).map((p) => p.s) ?? [];
  for (const cut of [...base].sort((a,b) => point(a)-point(b)).slice(0,3)) add("合并弱切点", base.filter((s) => s !== cut));
  const alt = scores.tokens.filter(({ s, char }) => s >= 2 && !OMIT.test(char) && point(s) > .25
    && !(/[A-Za-z0-9]/.test(text[s-1] ?? "") && /[A-Za-z0-9]/.test(char))
    && !base.includes(s) && point(s) > point(s-1) && point(s) >= point(s+1))
    .sort((a,b) => point(b.s)-point(a.s)).slice(0,4);
  for (const { s } of alt) add("替换或加入切点", [...base.filter((x) => Math.abs(x-s)>2), s]);
  return { paths: [...out.values()], fused, rules: offsets };
}

export async function decodeStructure(raw: string, ctx: Context, model: StructureModel, options: Options = {}) {
  const begin = performance.now();
  const mapped = cleanWithOffsets(raw), text = mapped.text;
  const scores = await predictStructure(text, model, options.forceUnknown);
  const fields = extractSpans(text, scores, model);
  const useJoint = options.mode !== "pipeline";
  const exp4 = options.clause && text ? await guessBoundaryFrom(options.clause, text) : undefined;
  const { paths, fused, rules } = candidateSets(text, scores, model.meta.threshold, exp4);
  const ranked: Segmentation[] = [];
  const advice: Awaited<ReturnType<typeof guessClausesFrom>> = [];
  if (options.clause && paths.length) {
    const pairs = paths.flatMap(({ parts }) => parts.map((p, i) => ({ prev: parts[i-1]?.text ?? "", text: p.text })));
    for (let base = 0; base < pairs.length; base += 32) advice.push(...await guessClausesFrom(options.clause, pairs.slice(base,base+32)));
  }
  let n = 0;
  for (const path of useJoint ? paths : paths.slice(0,1)) {
    const { frames, roleScore, structure } = materialize(path.parts, fields, scores, model, ctx, options, useJoint, raw);
    let boundary = 0;
    let encoder = 0;
    const selected = new Set(path.parts.slice(1).map((p) => p.s));
    for (const { s } of scores.tokens) {
      if (s === path.parts[0]?.s || s === 0) continue;
      const p = Number.isFinite(fused[s]) ? fused[s] : 0;
      if (!selected.has(s) && p < .35) continue;
      const prior = rules.has(s) ? Math.max(p, .52) : p;
      boundary += selected.has(s) ? log(prior) : .40*log(1-prior);
    }
    if (advice.length) for (let i=0; i<frames.length; i++) {
      const guess = advice[n++];
      if (!guess) continue;
      const role = frames[i].role;
      if ((role === "task" && guess.role === "item") || (role === "requirement" && guess.role === "attach")) encoder += .18*guess.p;
      if (role === "task" && guess.role === "none") encoder -= .35*guess.p;
    }
    const terms = { boundary, role: roleScore + encoder, structure };
    const total = boundary + .65*(roleScore+encoder) + 1.1*structure - .28*frames.length;
    ranked.push({ name: path.name, score: total, terms, frames });
  }
  ranked.sort((a,b) => b.score-a.score);
  const candidates = ranked.map((path) => ({ ...path, frames: path.frames.map((frame) => {
    const rawSpan = (value: Span) => mapped.original(value.s, value.e) ?? value;
    return { ...frame, span: rawSpan(frame.span), fields: frame.fields.map((f) => ({ ...f, ...rawSpan(f) })),
      ...(frame.action ? { action: { ...frame.action, evidence: rawSpan(frame.action.evidence) } } : {}),
      ...(frame.time ? { time: { ...frame.time, evidence: rawSpan(frame.time.evidence) } } : {}) };
  }) }));
  const selected = candidates[0]?.frames ?? [];
  const tasks = selected.flatMap((frame, index) => {
    if (frame.role !== "task") return [];
    return [{ index, title: frame.span.text, kind: kindOf(frame.span.text, Boolean(frame.time)), span: frame.span,
      action: frame.action, time: frame.time, objects: [
        ...frame.fields.filter((f) => f.type === "object"),
        ...selected.filter((f) => f.role === "shared_object" && f.parent === index).flatMap((f) => f.fields.filter((obj) => obj.type === "object")),
      ], requirements: selected.filter((f) => f.role === "requirement" && f.parent === index).map((f) => f.span) }];
  });
  return { raw, model: model.meta.name, bytes: model.meta.bytes, sha256: model.meta.sha256, tasks, selected, candidates,
    unknown: scores.tokens.filter((t) => !t.inVocabulary).length, characters: scores.tokens.length,
    ms: performance.now()-begin, boundary: Array.from(scores.boundary, (p) => Number.isFinite(p) ? p : null) };
}
export type StructureResult = Awaited<ReturnType<typeof decodeStructure>>;
