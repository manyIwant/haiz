import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { makeContext } from "../../web/src/intel/context.ts";
import { inspectMessage } from "../../web/src/intel/experiment/inspect.ts";
import { scoreInspection } from "../../web/src/intel/experiment/score.ts";
import { loadCharacter, loadClause } from "./ort.mjs";

const [file, expected, out] = process.argv.slice(2);
if (!file || !/^[a-f\d]{64}$/.test(expected ?? "") || !out) {
  throw new Error("Usage: external.mjs SEALED.jsonl SHA256 REPORT.json");
}
execFileSync("sha256sum", ["-c", "native/intel-lab/r6/artifacts/FREEZE.sha256"], { stdio: "inherit" });
const bytes = readFileSync(file);
const sha = createHash("sha256").update(bytes).digest("hex");
if (sha !== expected) throw new Error("The external dataset does not match the independently recorded hash");
const rows = bytes.toString().trim().split("\n").map(JSON.parse);
if (!rows.length || rows.some((row) => !row.id || !row.text || !row.at || !Array.isArray(row.units))) {
  throw new Error("Each externally annotated row needs id, text, at and units");
}

const [r5, char] = await Promise.all([loadClause(), loadCharacter()]);
const routes = {
  core: {},
  exp4: { clause: r5 },
  hybrid: { clause: r5, character: char, strictExemptions: true },
};
const report = { sha, rows: [], models: [r5.meta.sha256, char.meta.sha256] };
try {
  for (const row of rows) {
    const ctx = makeContext({ now: row.at, events: row.events, group: row.group });
    const audit = {};
    for (const [name, options] of Object.entries(routes)) {
      const inspection = await inspectMessage(row.text, ctx, options);
      const refs = [row.units, ...(row.alternativeUnits ?? [])].map((units, i) => ({ i, score: scoreInspection({ ...row, units }, inspection) }));
      refs.sort((a, b) => Number(b.score.complete) - Number(a.score.complete)
        || a.score.fp + a.score.fn - b.score.fp - b.score.fn
        || a.score.boundary.fp + a.score.boundary.fn - b.score.boundary.fp - b.score.boundary.fn);
      audit[name] = { selectedReference: refs[0].i, ...refs[0].score, output: inspection.result, ms: inspection.ms };
    }
    report.rows.push({ id: row.id, audit });
  }
  writeFileSync(out, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
} finally {
  await Promise.all([r5.sess.release(), char.release()]);
}
