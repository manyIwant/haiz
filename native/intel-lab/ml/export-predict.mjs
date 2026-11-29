// Round 3 · every (previous clause, clause) pair the bench will ask a clause model about, for the encoder's
// replay file. Blind set 3 is included only with --final (the single, last run of a frozen system).
import { writeFileSync, mkdirSync } from "node:fs";
import { allSamples, blindSamples, blind2Samples, blind3Samples } from "../samples/index.mjs";
import { clauses } from "../../web/src/intel/core.ts";
const sets = [...allSamples(), ...blindSamples(), ...blind2Samples(), ...(process.argv.includes("--final") ? blind3Samples() : [])];
const seen = new Map();
for (const s of sets) { const cs = clauses(s.text.replace(/\r\n?/g, "\n")); cs.forEach((c, i) => { const prev = i ? cs[i - 1].text : ""; seen.set(prev + "\u0001" + c.text, { prev, text: c.text }); }); }
mkdirSync("ml/data", { recursive: true });
writeFileSync("ml/data/predict.jsonl", [...seen.values()].map((r) => JSON.stringify(r)).join("\n") + "\n");
console.log("predict pairs", seen.size, process.argv.includes("--final") ? "(final: includes blind set 3)" : "");
