import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { cpus, platform, arch, release } from "node:os";
import { resolve } from "node:path";
import { makeContext } from "../../web/src/intel/context.ts";
import { guessBoundaryFrom } from "../../web/src/intel/clause.ts";
import { clean } from "../../web/src/intel/core.ts";
import { inspectMessage } from "../../web/src/intel/experiment/inspect.ts";
import { decodeStructure } from "../../web/src/intel/structure/decode.ts";
import { predictStructure } from "../../web/src/intel/structure/model.ts";
import { loadCharacter, loadClause } from "../r6/ort.mjs";
import { openStructure } from "./ort.mjs";
import { score, summary } from "./scoring.mjs";

const [data, directory, split, output] = process.argv.slice(2);
if (!["dev","holdout"].includes(split)) throw new Error("Usage: evaluate.mjs DATA MODELS dev|holdout OUTPUT");
const bytes = readFileSync(data);
const samples = bytes.toString().trim().split("\n").map(JSON.parse).filter((r) => r.split === split);
const [clause,r6] = await Promise.all([loadClause(),loadCharacter()]);
const r6DedupPrefix = new URL("./artifacts/models/r6-dedup", import.meta.url).pathname;
const r6Dedup = await openStructure(r6DedupPrefix);
const models = Object.fromEntries(await Promise.all(["original","curated","expanded-boundary","expanded","joint","distilled"].map(async (name) => [name,await openStructure(resolve(directory,name))])));
const runtime = { platform: platform(), arch: arch(), kernel: release(), cpu: cpus()[0]?.model, cores: cpus().length, node: process.version, backend: "ORT WASM, 1 thread" };
const before = process.memoryUsage().rss;
const parsed = (row) => makeContext({ now: "2026-11-29T20:00:00", events: row.events, group: "R7" });

function inspectOutput(inspection) {
  const { result, evidence } = inspection;
  function original(s) { return evidence.find((e) => e.normalized === s)?.original ?? s; }
  const frames = result.items.map((item) => {
    const when = item.when?.evidence;
    const time = when ? { owner: undefined, evidence: original(when), value: item.when.value } : undefined;
    return { role: "task", span: original(item.span), fields: [], time, requirementFields: item.requirements,
      exceptionFields: item.exceptions };
  });
  for (const [parent,item] of result.items.entries()) {
    const time = frames[parent].time;
    if (time) {
      time.owner = frames.findIndex((f) => f.span.s <= time.evidence.s && f.span.e >= time.evidence.e);
      if (time.owner === -1) time.owner = undefined;
    }
    for (const requirement of item.requirements) if (requirement.evidence) frames.push({ role: "requirement", span: original(requirement.evidence), parent });
    for (const exempt of item.exceptions) if (exempt.evidence) frames.push({ role: "exempt", span: original(exempt.evidence), parent });
  }
  for (const c of result.changes) frames.push({ role: c.op, span: original(c.span), change: { state: "review" } });
  return { frames, starts: inspection.selected.slice(1).map((s) => s.original?.s ?? s.s) };
}
const legacy = (options) => async (row) => {
  const result = await inspectMessage(row.text,parsed(row),options);
  return { ...inspectOutput(result), ms: result.ms };
};
const withStructure = (model, options = {}) => async (row) => {
  const decoded = await decodeStructure(row.text,parsed(row),model,{ ...options, source: row.sender });
  return { frames: decoded.selected, starts: decoded.selected.slice(1).map((f) => f.span.s), ms: decoded.ms,
    unknown: decoded.unknown, characters: decoded.characters, candidateCount: decoded.candidates.length,
    candidates: decoded.candidates.map((c) => ({ name: c.name, score: c.score, cuts: c.frames.slice(1).map((f) => f.span.s) })) };
};
const boundary = (model) => async (row) => {
  const start = performance.now();
  const guess = await predictStructure(clean(row.text),model);
  const starts = Array.from(guess.boundary).flatMap((p,i) => p >= model.meta.threshold ? [i] : []);
  return { starts, frames: [], ms: performance.now()-start, unknown: guess.tokens.filter((t) => !t.inVocabulary).length, characters: guess.tokens.length };
};
const routes = {
  Core: legacy({}),
  "Exp.4": legacy({ clause }),
  "R6-fusion": legacy({ clause, character: r6, strictExemptions: true }),
  "R6-dedup-fusion": legacy({ clause, character: r6Dedup, strictExemptions: true }),
  "data-original": boundary(models.original),
  "data-curated": boundary(models.curated),
  "data-expanded": boundary(models["expanded-boundary"]),
  "data-expansion-multitask": boundary(models.expanded),
  "char-expanded": withStructure(models.expanded),
  "char-joint": withStructure(models.joint),
  "char-shared-UNK-at-inference": withStructure(models.joint,{ forceUnknown:true }),
  "distilled-pipeline": withStructure(models.distilled,{ mode:"pipeline" }),
  "distilled-joint": withStructure(models.distilled),
  "distilled-no-link-head": withStructure(models.distilled,{ noLinkHead:true }),
  "distilled-fusion": withStructure(models.distilled,{ clause }),
};
const report = { runtime, split, dataSha256: createHash("sha256").update(bytes).digest("hex"),
  modelShas: Object.fromEntries(Object.entries({ ...models, exp4: clause,r6,r6Dedup }).map(([n,m]) => [n,m.meta.sha256])),
  memoryNote: "Shared Node RSS for all resident models. Includes WASM and evaluator allocations.", rssBeforeEvalMiB: before/2**20,
  rows: {}, gold: samples.map(({ id,group,style,text,sender,frames }) => ({ id,group,style,text,sender,frames })) };
try {
  for (const [name, run] of Object.entries(routes)) {
    await run(samples[0]);
    const results = [];
    for (const row of samples) {
      const r = await run(row);
      const value = score(row,r);
      const signature = JSON.stringify(r.frames.map((f) => [f.role, f.span.text.replace(/[^\p{L}\p{N}]/gu,""), f.parent,
        f.time?.value.start ?? f.time?.value.label, f.change?.state]));
      results.push({ id:row.id, group:row.group, style:row.style, ms:r.ms, unknown:r.unknown, characters:r.characters,
        value, signature, ...(value.complete ? {} : { output: r }) });
    }
    const grouped = Map.groupBy(results,(r) => r.group);
    const styles = Object.fromEntries([...Map.groupBy(results,(r) => r.style)].map(([style, rows]) => [style,summary(rows)]));
    let overall = summary(results);
    if (name.startsWith("data-")) {
      const boundaryOnly = ({ n,boundary,tolerantBoundary,ms }) => ({ n,boundary,tolerantBoundary,ms });
      overall = boundaryOnly(overall);
      for (const key of Object.keys(styles)) styles[key] = boundaryOnly(styles[key]);
    }
    report.rows[name] = { overall, styles, results,
      consistency: name.startsWith("data-") ? null : [ [...grouped.values()].filter((r) => new Set(r.map((x) => x.signature)).size === 1).length, grouped.size],
      unknown: results[0].unknown != null ? [results.reduce((a,b) => a+b.unknown,0),results.reduce((a,b) => a+b.characters,0)] : null };
    console.log(name,JSON.stringify(overall));
  }
  report.rssAfterEvalMiB = process.memoryUsage().rss/2**20;
  writeFileSync(output,JSON.stringify(report,null,2)+"\n");
} finally { await Promise.all([clause.sess.release(),r6.release(),r6Dedup.release(),...Object.values(models).map((m)=>m.release())]); }
