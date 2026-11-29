/** Collect bench results (results/*.json, local and CI) into the small summary the in-app Intelligence Lab shows. */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const pick = (s) => s && Object.fromEntries(Object.entries(s).filter(([k]) => !["detail", "misses"].includes(k)));
const rows = [];
for (const f of readdirSync("results").filter((f) => f.endsWith(".json")).sort()) {
  const r = JSON.parse(readFileSync("results/" + f, "utf8"));
  for (const g of r.groups ?? []) rows.push({ file: f, at: r.at, env: r.environment?.label ?? r.environment ?? "?", group: g.group + (f.startsWith("blind2-AB-core20") ? "（盲测集 2 · 第一轮规则）" : f.startsWith("blind2-B-core21") ? "（盲测集 2 · v2.1）" : ""), test: pick(g.test), dev: pick(g.dev), blind: g.blind ? pick(g.blind) : undefined, latencyMs: g.latencyMs, rssPeakMB: g.rssPeakMB, rssDeltaMB: g.rssDeltaMB, failures: g.failures, structuredOutput: g.structuredOutput, model: g.model ?? null });
}
// newest result per (group, env) wins
const seen = new Map();
for (const r of rows) seen.set(r.group + "|" + JSON.stringify(r.env) + (r.blind ? "|blind" : ""), r);
const out = { generatedAt: new Date().toISOString(), samples: { total: 330, dev: 165, test: 165, blind: 48, blind2: 60 }, rows: [...seen.values()] };
writeFileSync("../web/src/intel/lab-results.json", JSON.stringify(out, null, 1));
console.log("rows", out.rows.length, out.rows.map((r) => r.group));
