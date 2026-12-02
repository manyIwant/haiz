import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { guessBoundaryFrom } from "../../web/src/intel/clause.ts";
import { loadClause } from "../r6/ort.mjs";

const [input, output] = process.argv.slice(2);
const inputBytes = readFileSync(input);
const rows = inputBytes.toString().trim().split("\n").map(JSON.parse).filter((row) => row.split === "train");
const teacher = await loadClause();
try {
  const predictions = {};
  for (const row of rows) {
    const p = await guessBoundaryFrom(teacher, row.text);
    predictions[row.id] = Array.from(p, (v) => Number.isFinite(v) ? Math.round(v * 10000) / 10000 : null);
  }
  writeFileSync(output, JSON.stringify({ teacher: teacher.meta.sha256,
    data: createHash("sha256").update(inputBytes).digest("hex"), predictions }) + "\n");
} finally { await teacher.sess.release(); }
