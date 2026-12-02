import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { boundaryGenerated, boundaryHand } from "../samples/boundary5.mjs";

const source = JSON.parse(readFileSync(new URL("hand-v1.json", import.meta.url), "utf8"));
const tags = { ih: ["item", "homework"], ie: ["item", "exam"], id: ["item", "deadline"], ib: ["item", "bring"], iv: ["item", "event"], in: ["item", "notice"], a: ["attach"], n: ["none"], e: ["exempt"], r: ["reschedule"], c: ["cancel"], x: ["retract"], m: ["amend"] };

const formats = {
  punct: "，", none: "", space: " ", newline: "\n", mixed: " 🧭 + ", slash: "／",
};

const normalize = (s) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const digest = (content) => createHash("sha256").update(content).digest("hex");

function hand(split, [line, difficulty]) {
  const [group, ...parts] = line.split("|");
  return Object.entries(formats).map(([style, sep]) => {
    let text = "";
    const units = parts.map((part, i) => {
      const [phrase, tag] = part.split("#");
      const [role, kind] = tags[tag];
      if (i) text += sep;
      const s = text.length;
      text += phrase;
      return { s, e: text.length, role, ...(kind ? { kind } : {}) };
    });
    return { id: group + "/" + style, group, source: "hand-v1", split, style, text, units, difficulty };
  });
}

function legacy(row, split, group = row.id) {
  return { ...row, group, split, units: row.units.map(({ s, e, role, kind }) => ({ s, e, role, ...(role === "item" && kind ? { kind } : {}) })) };
}

const records = Object.entries(source).flatMap(([split, rows]) => rows.flatMap((row) => hand(split, row)));
const claimed = new Map(records.map((row) => [normalize(row.text), row.split]));
function reserve(row) {
  const key = normalize(row.text);
  if (!key || (claimed.has(key) && claimed.get(key) !== row.split)) return;
  claimed.set(key, row.split);
  records.push(row);
}

for (const src of ["hand3", "hand4"]) {
  const divisor = src === "hand3" ? 5 : 4;
  const remainder = src === "hand3" ? 2 : 1;
  const styles = ["orig", "none", "space", "newline", "mixed"];
  for (const [split, predicate] of [["dev", (i) => i % divisor === remainder], ["train", (i) => i % divisor !== remainder]]) {
    for (const row of boundaryHand(src, predicate, styles)) {
      reserve(legacy(row, split, row.id.slice(0, -row.style.length - 1)));
    }
  }
}

for (const row of boundaryGenerated(3600, 5)) reserve(legacy(row, "train"));

const groups = new Map(), ids = new Set();
for (const row of records) {
  if (ids.has(row.id)) throw new Error("Duplicate row id " + row.id);
  ids.add(row.id);
  if (groups.has(row.group) && groups.get(row.group) !== row.split) throw new Error("Split group " + row.group);
  groups.set(row.group, row.split);
  let end = 0;
  for (const u of row.units) {
    if (u.s < end || u.e <= u.s || u.e > row.text.length || !row.text.slice(u.s, u.e).trim()) throw new Error("Invalid span " + row.id);
    end = u.e;
  }
}

const output = records.map(({ starts, ...row }) => JSON.stringify(row)).join("\n") + "\n";
writeFileSync(process.argv[2] ?? "records.jsonl", output);
console.log(JSON.stringify({ version: "r6-v1", sha256: digest(output), counts: Object.fromEntries(Object.keys(source).map((sp) => [sp, records.filter((row) => row.split === sp).length])) }));
