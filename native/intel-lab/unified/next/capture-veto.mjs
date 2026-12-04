import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { loadClause } from "../../r6/ort.mjs";
import { makeContext } from "../../../web/src/intel/context.ts";
import { assembleUnified, captureUnified, frozenUnifiedModules } from "../../../web/src/intel/unified/engine.ts";

const [modelDir, input, expected, out, mode] = process.argv.slice(2);
if (!out || !["train", "prospective"].includes(mode)) throw Error("Usage: capture-veto R9_DIR INPUT SHA OUTPUT.gz train|prospective");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const bytes = readFileSync(input);
if (hash(bytes) !== expected) throw Error("Input SHA-256 mismatch");
const r9 = await loadClause(modelDir);
const clause = await loadClause();
const vocab = hash(readFileSync(modelDir + "/vocab.txt"));
const examples = [];
try {
  if (r9.meta.sha256 !== "c9929fe9f6383cb691fe1d7825d97ffa8a91b3c698014ee135c9585961815483" ||
      r9.meta.tokenizerSha256 !== vocab) throw Error("Frozen R9 lineage mismatch");
  const rows = bytes.toString().trim().split("\n").map(JSON.parse);
  for (const row of rows) {
    const context = makeContext({now: row.now ?? "2026-11-29T20:00:00+08:00",
      events: row.events, group: row.channel ?? row.events?.[0]?.group ?? "Regression"});
    const study = {raw: row.text, context, source: row.sender, sender: row.senderContext ?? {state: "unknown"}};
    const capture = await captureUnified(study, r9, r9.meta.r10 ?? null, clause, true);
    const result = assembleUnified(study, capture, frozenUnifiedModules);
    examples.push({row, outputs: {Claude: capture.fast, "R9-full": capture.deep, Expanded: result.output},
      needsReview: result.reviews.length > 0 || result.tasks.some(t => t.reminder === "review")});
    if (examples.length % 100 === 0) console.log(examples.length, "/", rows.length);
  }
  writeFileSync(out, gzipSync(JSON.stringify({hash: expected, meta: {r9: r9.meta.sha256, clause: clause.meta.sha256, vocab}, examples}) + "\n"));
  console.log(examples.length, "messages captured");
} finally {
  await Promise.all([r9.sess.release(), clause.sess.release()]);
}
