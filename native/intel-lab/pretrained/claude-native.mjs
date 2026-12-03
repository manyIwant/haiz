import { readFileSync, writeFileSync } from "node:fs";
import { makeContext } from "../../web/src/intel/context.ts";
import { inspectMessage } from "../../web/src/intel/experiment/inspect.ts";
import { loadClause } from "../r6/ort.mjs";

const [input, output] = process.argv.slice(2);
if (!output) throw Error("Usage: claude-native DATA OUTPUT");
const rows = readFileSync(input,"utf8").trim().split("\n").map(JSON.parse);
const clause = await loadClause();
try {
  const predictions = {};
  for (const row of rows) {
    const ctx = makeContext({now:"2026-11-29T20:00:00+08:00", events:row.events, group:row.events?.[0]?.group});
    const o = await inspectMessage(row.text,ctx,{clause,timeoutMs:8000});
    predictions[row.id] = {result:o.result,evidence:o.evidence,selected:o.selected,fallback:o.fallback};
  }
  writeFileSync(output,JSON.stringify({model:clause.meta.sha256,predictions})+"\n");
} finally { await clause.sess.release(); }
