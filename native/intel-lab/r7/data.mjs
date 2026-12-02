import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const output = process.argv[2];
if (!output) throw new Error("Usage: data.mjs OUTPUT.jsonl");
const roots = {
  T: "task", O: "shared_object", R: "requirement",
  F: "completed_exemption", E: "conditional_exemption", D: "negation", P: "defer", U: "uncertain",
  C: "cancel", M: "reschedule",
};
const field = { a: "action", o: "object", t: "time", r: "requirement", e: "audience",
  n: "negative", c: "condition", x: "target" };
const typos = { 提: "题", 交: "教", 领: "玲", 报: "抱", 集: "及", 确: "却", 册: "侧", 图: "途", 整: "正" };
const styles = { standard: "，", none: "", mixed: " 🪁 / ", newline: "\n" };
const norm = (s) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const source = { "!": "official", "?": "peer" };
const rows = [];
function convert(line, split, i, style, separator) {
  const id = `r7-${split}-${i + 1}`;
  const sender = source[line[0]] ?? "unknown";
  if (sender !== "unknown") line = line.slice(2);
  let text = "";
  const frames = line.split("|").map((segment, index) => {
    const annotation = /^([A-Z])(\+)?(?:@(\d+))? (.+)$/.exec(segment);
    if (!annotation || !roots[annotation[1]]) throw new Error(id + ": " + segment);
    const [, type, sharedTime, parentId, body] = annotation;
    const parent = parentId == null ? null : Number(parentId);
    if (parent != null && parent >= index) throw new Error(id + ": parent must precede dependent");
    if (index) text += separator;
    const start = text.length;
    const fields = [];
    for (const match of body.matchAll(/(?:^| )([a-z]):(.+?)(?= [a-z]:|$)/g)) {
      const [, key, phrase] = match;
      // A subset of authored training groups gets an interior typo; offsets are computed afterwards.
      const value = style === "typo" ? phrase.replace(/[提交领报集确册图整]/u, (c) => typos[c]) : phrase;
      if (!field[key]) throw new Error(id + ": field " + key);
      const s = text.length;
      text += value;
      fields.push({ type: field[key], s, e: text.length });
    }
    if (!fields.length || start === text.length) throw new Error(id + ": empty unit");
    return { s: start, e: text.length, role: roots[type], parent, ...(sharedTime ? { sharedTime: true } : {}), fields };
  });
  const last = frames.at(-1).role;
  if (style === "standard") text += last === "uncertain" ? "？" : "。";
  return { id: id + "/" + style, group: id, split, style, sender, text, frames };
}
for (const split of ["train", "dev", "holdout"]) {
  const lines = readFileSync(new URL(`${split}.txt`, import.meta.url), "utf8").trim().split("\n");
  const formats = split === "train" ? ["standard", "none"] : Object.keys(styles);
  for (const [i, line] of lines.entries()) {
    for (const style of formats) rows.push(convert(line, split, i, style, styles[style]));
    if (split === "train" && i % 3 === 0) rows.push(convert(line, split, i, "typo", " "));
  }
}
const identities = new Map();
const semanticKeys = new Map();
for (const row of rows) {
  const full = norm(row.text);
  if (identities.has(full) && identities.get(full) !== row.group) throw new Error("Duplicate semantic root " + row.group);
  identities.set(full, row.group);
  const key = JSON.stringify(row.frames.map((frame) => [frame.role, frame.fields.filter((f) => ["object", "target", "negative"].includes(f.type))
    .map((f) => norm(row.text.slice(f.s, f.e)))]));
  const meaningful = row.frames.some((frame) => frame.fields.some((f) => ["object", "target", "negative"].includes(f.type)));
  if (meaningful && semanticKeys.has(key) && semanticKeys.get(key).split !== row.split) throw new Error("Cross-split label signature " + row.group);
  if (meaningful) semanticKeys.set(key, row);
}
const jsonl = rows.map((row) => JSON.stringify(row)).join("\n") + "\n";
writeFileSync(output, jsonl);
console.log(JSON.stringify({ sha256: createHash("sha256").update(jsonl).digest("hex"),
  rows: Object.fromEntries(["train", "dev", "holdout"].map((s) => [s, rows.filter((r) => r.split === s).length])) }));
