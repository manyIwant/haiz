#!/usr/bin/env node
/**
 * Intelligence Lab bench. Runs every group over the dev and test splits and writes
 * results/<name>.json. Groups:
 *   A  legacy  — Native 002/003 analyze(): one candidate per message (the existing rules)
 *   B  core    — Core v2 rules + relation engine
 *   C  lite    — Core + Lite extraction on every message           (needs --lite <model dir>)
 *   D  deep    — the language model alone, validated               (needs --deep <model dir>)
 *   E  hybrid  — Core, routed to Lite / Deep only when it asks       (uses whatever is given)
 * Usage: node --import ../web/tests/register.mjs bench/run.mjs [--groups A,B] [--lite dir] [--deep dir] [--out name] [--limit n]
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { allSamples, blindSamples, blind2Samples, blind3Samples } from "../samples/index.mjs";
import { score, summarize } from "./metrics.mjs";
import { analyze } from "../../web/src/intel/../intake/analyze.ts";
import { understandCore } from "../../web/src/intel/core.ts";
import { understand, setProviders } from "../../web/src/intel/engine.ts";
import { relate } from "../../web/src/intel/relation.ts";
import { makeContext } from "../../web/src/intel/context.ts";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const groups = arg("groups", "A,B").split(",");
const limit = +arg("limit", "0");
const onlySplit = arg("split", "all");
const samples = (onlySplit === "blind3" ? blind3Samples() : onlySplit === "blind2" ? blind2Samples() : onlySplit === "blind" ? blindSamples() : allSamples()).filter((s) => onlySplit === "all" || onlySplit === "blind2" || onlySplit === "blind3" || s.split === onlySplit).slice(0, limit || undefined);
const ctxOf = (s) => makeContext({ now: s.now, events: s.events ?? [], group: "高二（3）班" });

function legacy(s) {
  const a = analyze(s.text, "", new Date(s.now).getTime());
  if (!a.taskRelated) return { irrelevant: true, items: [], changes: [] };
  const map = { homework: "homework", exam: "exam", event: "event", deadline: "deadline", notice: "notice" };
  const st = a.due ?? a.start;
  return { irrelevant: false, items: [{ title: a.title, kind: map[a.kind], span: { text: s.text }, when: st ? { value: { start: st } } : undefined, place: a.where ? { value: a.where } : undefined }], changes: [] };
}

async function runGroup(name, fn, filter = () => true) {
  const rows = { dev: [], test: [], blind: [] }, ms = [], detail = [];
  let failures = 0, structOk = 0, structN = 0;
  const mem0 = process.memoryUsage().rss;
  let peak = mem0;
  for (const s of samples.filter(filter)) {
    replay?.setSample(s.id);
    const t0 = performance.now();
    let pred;
    try { pred = await fn(s); } catch (e) { failures++; pred = { irrelevant: false, items: [], changes: [], error: String(e) }; }
    const dt = performance.now() - t0;
    ms.push(dt);
    if (pred.struct !== undefined) { structN++; if (pred.struct) structOk++; }
    peak = Math.max(peak, process.memoryUsage().rss);
    const r = score(s, pred);
    rows[s.split].push(r);
    detail.push({ id: s.id, split: s.split, ms: +dt.toFixed(1), tier: pred.tier, misses: r.misses, extras: r.extras, tp: r.tp, gold: r.goldItems });
  }
  ms.sort((a, b) => a - b);
  const q = (p) => +ms[Math.min(ms.length - 1, Math.floor(p * ms.length))].toFixed(1);
  return { group: name, dev: summarize(rows.dev), test: summarize(rows.test), ...(rows.blind.length ? { blind: summarize(rows.blind) } : {}), latencyMs: { p50: q(0.5), p95: q(0.95), max: q(0.999) }, failures, structuredOutput: structN ? +(100 * structOk / structN).toFixed(1) : null, rssPeakMB: +(peak / 1048576).toFixed(0), rssDeltaMB: +((peak - mem0) / 1048576).toFixed(0), detail };
}

const ENV = process.env.HAIZ_BENCH_ENV;
const out = { at: new Date().toISOString(), environment: { kind: process.env.HAIZ_BENCH_ENV ?? "desktop-node", node: process.version, platform: process.platform, arch: process.arch, cpus: (await import("node:os")).cpus().length }, samples: { total: samples.length, dev: samples.filter((s) => s.split === "dev").length, test: samples.filter((s) => s.split === "test").length, blind: samples.filter((s) => s.split === "blind").length }, groups: [] };

const providers = [];
if (arg("lite")) { const { nodeLiteProvider } = await import("./providers/lite-node.mjs"); providers.push(await nodeLiteProvider(arg("lite"))); }
let replay = null;
if (arg("deep-replay")) { const { replayProvider } = await import("./providers/replay.mjs"); replay = replayProvider(arg("deep-replay"), arg("deep-id", "replay")); providers.push(replay); console.log(`[replay] ${replay.size} outputs from ${arg("deep-replay")}`); }
if (arg("deep")) { const { nodeDeepProvider } = await import("./providers/deep-node.mjs"); providers.push(await nodeDeepProvider(arg("deep"), { maxNew: +arg("max-new", "320") })); }

for (const g of groups) {
  if (g === "A") out.groups.push(await runGroup("A · 现有规则 (Native 003)", async (s) => legacy(s)));
  if (g === "F" || g === "G") {
    // round 3: Core with a learned clause model. F = the light char-gram model (ml.ts); G = an encoder, replayed
    // from the lab's predictions.json (--enc-replay <file>, --enc-name <label>)
    const { setClauseModel } = await import("../../web/src/intel/core.ts");
    let model, label;
    if (g === "F") { const { clauseRole } = await import("../../web/src/intel/ml.ts"); model = clauseRole; label = "F · Core v2.1 + 轻量分类器 (char n-gram, int8)"; }
    else {
      const file = arg("enc-replay"); if (!file) continue;
      const P = JSON.parse((await import("node:fs")).readFileSync(file, "utf8")); let miss = 0;
      model = (t, p) => { const v = P[`${p}\u0001${t}`]; if (!v) { miss++; return { role: "item", p: 0, probs: [] }; } return { role: v[0], p: v[1], probs: v[2], kind: v[3], kp: v[4] }; };
      label = `G · Core v2.1 + ${arg("enc-name", "encoder")}`;
      process.on("exit", () => miss && console.log(`[replay] ${miss} clauses had no prediction`));
    }
    setClauseModel(model, arg("ml-t") ? JSON.parse(arg("ml-t")) : undefined);
    out.groups.push(await runGroup(label, async (s) => { const c = ctxOf(s); return relate(understandCore(s.text, c), c); }));
    setClauseModel(null);
  }
  if (g === "B") out.groups.push(await runGroup("B · Core v2 规则 + 关系引擎", async (s) => { const c = ctxOf(s); return relate(understandCore(s.text, c), c); }));
  if (g === "C" && providers.find((p) => p.tier === "lite")) { setProviders(providers.filter((p) => p.tier === "lite")); out.groups.push(await runGroup("C · Core + Lite 抽取（每条都跑）", async (s) => understand(s.text, ctxOf(s), { force: "lite" }))); }
  if (g === "D" && providers.find((p) => p.tier === "deep")) {
    const deep = providers.find((p) => p.tier === "deep");
    const { merge } = await import("../../web/src/intel/engine.ts");
    out.groups.push(await runGroup("D · 端侧语言模型（单独，经校验）", async (s) => {
      const c = ctxOf(s);
      const empty = { text: s.text.trim(), irrelevant: true, items: [], changes: [], unresolved: [], tier: "deep", wants: "deep", routeWhy: [], ms: 0 };
      const res = await deep.run(empty.text, c, empty);
      const u = relate(merge(empty, res.raw, c, "deep"), c);
      return { ...u, struct: res.raw != null && !res.raw.__parseError, tier: "deep" };
    }, replay ? (s) => replay.has(s.id) : undefined));
  }
  if (g === "E") { setProviders(providers); out.groups.push(await runGroup(`E · 混合分流（${providers.map((p) => p.id).join(" + ") || "无模型"}）`, async (s) => understand(s.text, ctxOf(s), { timeoutMs: 60000 }))); }
}
const name = arg("out", "bench-" + groups.join(""));
mkdirSync(join(here, "../results"), { recursive: true });
writeFileSync(join(here, "../results", name + ".json"), JSON.stringify(out, null, 1));
for (const g of out.groups) {
  console.log(`\n== ${g.group}   p50 ${g.latencyMs.p50} ms  p95 ${g.latencyMs.p95} ms  peak RSS ${g.rssPeakMB} MB  failures ${g.failures}${g.structuredOutput != null ? `  JSON ok ${g.structuredOutput}%` : ""}`);
  for (const sp of ["dev", "test", "blind"]) { const m = g[sp]; if (!m || !m.samples) continue; console.log(`  ${sp.padEnd(4)} P ${m.itemPrecision} R ${m.itemRecall} kind ${m.kindAccuracy} multi ${m.multiSplitAccuracy}(${m.multiN}) time ${m.timeAccuracy} fabTime ${m.fabricatedTimeRate} fab ${m.fabricationRate} place ${m.placeAccuracy} rec ${m.recipientAccuracy} aud ${m.audienceAccuracy} irrF1 ${m.irrelevantF1} drop ${m.falseDrop} chOp ${m.changeOpAccuracy} chLink ${m.changeLinkAccuracy} chTime ${m.changeTimeAccuracy} dup ${m.duplicateLinkAccuracy}`); }
}
