import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [input, output] = process.argv.slice(2);
const rows = readFileSync(input, "utf8").trim().split("\n").map(JSON.parse);
const written = new Set();
const selected = rows.filter((row) => {
  if (row.split === "holdout") return false;
  if (row.split !== "train" || row.source !== "b5") return true;
  const phrase = row.text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const key = JSON.stringify([phrase, row.style]);
  if (written.has(key)) return false;
  written.add(key);
  return true;
});
const data = selected.map((row) => JSON.stringify(row)).join("\n") + "\n";
writeFileSync(output, data);
console.log(JSON.stringify({ before: rows.filter((r) => r.split === "train").length, after: selected.filter((r) => r.split === "train").length, sha256: createHash("sha256").update(data).digest("hex") }));
