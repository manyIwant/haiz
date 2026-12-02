/**
 * HAIZ Intelligence · the one entry point. understand(text) runs Core, asks the router whether a
 * model would help, runs that provider if it is installed and the device can afford it right now,
 * validates whatever comes back, then links it to existing arrangements. Providers are swappable:
 * the browser uses ONNX Runtime Web / Transformers.js, Android uses the native ORT plugin, tests use
 * fixtures. A provider failing, timing out or being absent just leaves the Core result.
 */
import { understandCore, clauses, clean, setClauseModel, resplit, ML_T, type SplitMode, type Clause } from "./core";
import type { RoleGuess } from "./ml";
import { relate } from "./relation";
import { route } from "./router";
import { checkSpans, validateModelOutput } from "./validate";
import type { Candidate, Context, Tier, Understanding } from "./types";

export type Budget = { allowLite: boolean; allowDeep: boolean; reason?: string };
export interface SemanticProvider {
  tier: "lite" | "deep";
  id: string;
  /** ready to run without downloading anything */
  ready(): boolean;
  /**
   * Lite returns extractive spans keyed by role; Deep returns raw model JSON. Both go through the
   * validator. `signal` cancels (the student scrolled away, the app went to the background).
   */
  run(text: string, ctx: Context, draft: Understanding, signal?: AbortSignal): Promise<{ raw: unknown; ms: number; tokens?: number }>;
}

let providers: SemanticProvider[] = [];
export const setProviders = (p: SemanticProvider[]) => { providers = p; };
export const getProviders = () => providers;

/**
 * Round 4 · an optional clause model (bundled encoder). Its guesses for every clause are computed first,
 * then Core runs with them as advice. Failing or slow (over `timeoutMs`), Core runs alone.
 */
export interface ClauseGuesser {
  id: string; enabled(): boolean; guess(pairs: { prev: string; text: string }[], clauses?: readonly Clause[]): Promise<RoleGuess[]>; thresholds?(): Partial<typeof ML_T> | undefined;
  /** round 5 · P(a unit starts at each offset) from the boundary head, when the model has one */
  boundary?(text: string): Promise<ArrayLike<number>>;
}
let clauseGuesser: ClauseGuesser | null = null;
/** how a message is cut into clauses when the model is on: joint (default), model only, or Core's rules only */
let splitMode: SplitMode = "joint";
export const setSplitMode = (m: SplitMode) => { splitMode = m; };
export const getSplitMode = () => splitMode;
export const setClauseGuesser = (g: ClauseGuesser | null) => { clauseGuesser = g; };
export const getClauseGuesser = () => clauseGuesser;

export type ClauseTrace = {
  rules: Clause[];
  selected: Clause[];
  probabilities?: ArrayLike<number>;
  guesses?: RoleGuess[];
  split: number;
  merge: number;
  fallback?: string;
};
export type ClauseRun = { strictExemptions?: boolean; guesser?: ClauseGuesser; splitMode?: SplitMode; trace?: (value: ClauseTrace) => void };

/** Core with the clause model's advice. Experiments may choose a model for this invocation. */
export async function coreWithModel(text: string, ctx: Context, why: string[] = [], timeoutMs = 1500, run?: ClauseRun): Promise<Understanding> {
  const g = run?.guesser ?? clauseGuesser;
  if (!g || !g.enabled()) return understandCore(text, ctx, undefined, run);
  const t0 = performance.now();
  const ct = clean(text);
  const rules = clauses(ct);
  let cs = rules;
  const thresholds = g.thresholds?.();
  const T = { ...ML_T, ...thresholds };
  const mode = run?.splitMode ?? splitMode;
  let map: Map<Clause, RoleGuess>;
  let cut = "";
  let pb: ArrayLike<number> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expired = false;
  try {
    const prediction = (async () => {
      if (g.boundary && mode !== "rules") {
        pb = await g.boundary(ct);
        if (expired) throw new Error("超时");
        const r = resplit(ct, cs, pb, T.split, T.merge, mode);
        cs = r.cs;
        if (r.splits || r.merges) cut = `语义边界：拆分 ${r.splits} 处，合并 ${r.merges} 处；`;
      }
      const pairs = cs.map((c, i) => ({ prev: i ? cs[i - 1].text : "", text: c.text }));
      const guesses = await g.guess(pairs, cs);
      return guesses;
    })();
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { expired = true; reject(new Error("超时")); }, timeoutMs);
    });
    const guesses = await Promise.race([prediction, deadline]);
    run?.trace?.({ rules, selected: cs, probabilities: pb, guesses, split: T.split, merge: T.merge });
    map = new Map(cs.map((c, i) => [c, guesses[i]]));
  } catch (e) {
    const fallback = (e as Error).message;
    run?.trace?.({ rules, selected: rules, fallback, split: T.split, merge: T.merge });
    why.push(`子句模型未完成（${fallback}），使用规则结果`);
    return understandCore(text, ctx, undefined, run);
  } finally {
    clearTimeout(timer);
  }
  const saved = { ...ML_T };
  setClauseModel((_t, _p, c) => (c && map.get(c)) ?? { role: "item", p: 0, probs: [] }, thresholds);
  try {
    const u = understandCore(text, ctx, cs, run);
    why.push(`${cut}${g.id} 参与判断，用时 ${Math.round(performance.now() - t0)} ms`);
    return u;
  } finally { setClauseModel(null, saved); }
}

export type Options = { source?: "notice" | "paste" | "ocr" | "share"; budget?: Budget; force?: Tier; timeoutMs?: number; signal?: AbortSignal };

export async function understand(text: string, ctx: Context, o: Options = {}): Promise<Understanding> {
  const t0 = performance.now();
  const mlWhy: string[] = [];
  let u = await coreWithModel(text, ctx, mlWhy);
  const r = route(u, o.source);
  u.wants = o.force ?? r.wants;
  u.routeWhy = [...mlWhy, ...r.why];
  const budget = o.budget ?? { allowLite: true, allowDeep: true };
  const order: ("lite" | "deep")[] = u.wants === "deep" ? ["deep", "lite"] : u.wants === "lite" ? ["lite"] : [];
  for (const tier of order) {
    if ((tier === "lite" && !budget.allowLite) || (tier === "deep" && !budget.allowDeep)) { u.routeWhy.push(`${tier === "lite" ? "Lite" : "Deep"} 暂缓：${budget.reason ?? "设备忙"}`); continue; }
    const p = providers.find((x) => x.tier === tier && x.ready());
    if (!p) { u.routeWhy.push(`${tier === "lite" ? "Lite" : "Deep"} 模型未安装，使用规则结果`); continue; }
    try {
      const ctl = new AbortController();
      o.signal?.addEventListener("abort", () => ctl.abort());
      const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? (tier === "deep" ? 15000 : 4000));
      const res = await p.run(u.text, ctx, u, ctl.signal);
      clearTimeout(timer);
      u = merge(u, res.raw, ctx, tier);
      u.tier = tier;
      u.routeWhy.push(`${p.id} 用时 ${Math.round(res.ms)} ms`);
      break;
    } catch (e) {
      u.routeWhy.push(`${p.id} 未完成（${(e as Error).name === "AbortError" ? "超时或取消" : (e as Error).message}），使用规则结果`);
    }
  }
  u = relate(u, ctx);
  const bad = checkSpans(u);
  if (bad.length) u.rejected = [...(u.rejected ?? []), `内部校验：${bad.join(",")} 依据错位`];
  u.ms = performance.now() - t0;
  return u;
}

/** union by span: the model may add items Core missed and fill fields Core left missing; it never overwrites a field Core read from the text */
export function merge(core: Understanding, raw: unknown, ctx: Context, tier: "lite" | "deep"): Understanding {
  const ids = ctx.events.map((e) => e.id);
  const v = validateModelOutput(core.text, raw, ctx, ids);
  const items = core.items.map((i) => ({ ...i }));
  for (const m of v.items) {
    const host = items.find((i) => overlap(i, m));
    if (host) {
      for (const k of ["when", "place", "recipient", "audience", "scope", "subject"] as const) if (!host[k] && m[k]) (host as any)[k] = { ...m[k], note: tier === "lite" ? "Lite 抽取" : "Deep 模型（已校验）" };
      if (host.when) host.missing = host.missing.filter((x) => x !== "when");
      if (host.place) host.missing = host.missing.filter((x) => x !== "place");
      for (const s of m.steps) if (!host.steps.some((h) => h.text === s.text)) host.steps.push(s);
    } else if (core.changes.some((c) => c.span.s < m.span.e && m.span.s < c.span.e)) {
      // the words already read as a change to an existing 事项 (改到 / 取消 / 推迟): not a new item
      v.rejected.push(`「${m.title}」是对已有事项的变更，不另建事项`);
    } else if (tier === "lite" && core.irrelevant) {
      // an extractive model cannot overrule 「not a task」 on its own; Deep (with reasons) may
      v.rejected.push(`「${m.title}」：规则判断为闲聊，Lite 不单独新建`);
    } else items.push({ ...m, confidence: 0.55 });
  }
  const changes = [...core.changes];
  for (const c of v.changes) {
    const host = changes.find((x) => x.span.s < c.span.e && c.span.s < x.span.e);
    if (host) { if (!host.match && c.match) host.match = c.match; if (!host.newWhen && c.newWhen) host.newWhen = c.newWhen; }
    else changes.push(c);
  }
  return { ...core, items, changes, irrelevant: items.length === 0 && changes.length === 0 ? core.irrelevant : false, rejected: [...(core.rejected ?? []), ...v.rejected] };
}
const overlap = (a: Candidate, b: Candidate) => a.span.s < b.span.e && b.span.s < a.span.e;
