import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [r7, output] = process.argv.slice(2);
if (!r7 || !output) throw new Error("Usage: data.mjs R7.jsonl OUTPUT.jsonl");
const prior = readFileSync(r7,"utf8").trim().split("\n").map(JSON.parse);
const rows = prior.filter((r) => r.split === "train");
const role = { T:"task", O:"shared_object", R:"requirement", F:"completed_exemption", E:"conditional_exemption",
  D:"negation", P:"defer", U:"uncertain", C:"cancel", M:"reschedule" };
const fields = { a:"action", o:"object", t:"time", r:"requirement", e:"audience", n:"negative", c:"condition", x:"target" };
const normalize = (text) => text.normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const used = new Map(prior.map((row) => [normalize(row.text),row.group]));
function render(line, group, split, style, separator) {
  const [body, context] = line.split("##");
  const sender = body.startsWith("! ") ? "official" : body.startsWith("? ") ? "peer" : "unknown";
  const input = sender === "unknown" ? body : body.slice(2);
  const events = context?.split("::").map((title,index) => ({ id: group+"-h"+index, title, group:"R8",
    lastMentionAt:1795951800000 }));
  let text = "";
  const frames = input.split("|").map((unit, index) => {
    const [,key,shared,linked,source] = /^([A-Z])(\+)?(?:@(\d+))? (.+)$/.exec(unit) ?? [];
    if (!role[key] || (linked !== undefined && +linked >= index)) throw Error(group + ": " + unit);
    if (index) text += separator;
    const s = text.length;
    const spans = [];
    for (const [,label,value] of source.matchAll(/(?:^| )([a-z]):(.+?)(?= [a-z]:|$)/g)) {
      if (!fields[label]) throw Error(group + ": invalid field " + label);
      const begin = text.length;
      text += value;
      spans.push({ type:fields[label],s:begin,e:text.length });
    }
    if (s === text.length) throw Error(group + ": unlabeled fragment");
    return { s,e:text.length,role:role[key],fields:spans,parent:linked === undefined ? null : +linked,
      ...(shared ? {sharedTime:true} : {}) };
  });
  if (style === "standard") text += frames.at(-1).role === "uncertain" ? "？" : "。";
  const canonical = normalize(text), previous = used.get(canonical);
  if (previous && previous !== group) throw Error("Duplicate groups: " + group + " / " + previous);
  used.set(canonical,group);
  return { id: group+"/"+style, group, split, style, text, frames, sender,
    ...(events ? { events, ...(frames.some((f) => f.role === "reschedule" || f.role === "cancel") ? { target:events[0].id } : {}) } : {}) };
}
for (const split of ["train","dev","holdout"]) {
  const lines = readFileSync(new URL(split+".txt",import.meta.url),"utf8").trim().split("\n");
  const variants = split === "train" ? { standard:"，", none:"" } : { standard:"，", none:"", mixed:" 🪁 / ", newline:"\n" };
  lines.forEach((line,i) => {
    const group = "r8-"+split+"-"+(i+1);
    for (const [style, sep] of Object.entries(variants)) rows.push(render(line,group,split,style,sep));
  });
}
const data = rows.map((r) => JSON.stringify(r)).join("\n")+"\n";
writeFileSync(output,data);
console.log(JSON.stringify({sha256:createHash("sha256").update(data).digest("hex"),
  groups:Object.fromEntries(["train","dev","holdout"].map((p) => [p,new Set(rows.filter((r) => r.split === p).map((r) => r.group)).size]))}));
