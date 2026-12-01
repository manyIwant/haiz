/** writes the Deep prompts (system + user, with each sample's context and the Core draft) for runners in other languages (MNN python). */
import { writeFileSync } from "node:fs";
import { allSamples } from "../samples/index.mjs";
import { SYSTEM, userPrompt } from "../../web/src/intel/deep/prompt.ts";
import { understandCore } from "../../web/src/intel/core.ts";
import { makeContext } from "../../web/src/intel/context.ts";
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const split = arg("split", "all"), out = arg("out", "prompts.jsonl"), limit = +arg("limit", "0");
import { route } from "../../web/src/intel/router.ts";
import { relate } from "../../web/src/intel/relation.ts";
let s = allSamples().filter((x) => {
  if (split === "all" || x.split === split) return true;
  if (split === "test+routed") { if (x.split === "test") return true; const c = makeContext({ now: x.now, events: x.events ?? [], group: "高二（3）班" }); return route(relate(understandCore(x.text, c), c)).wants === "deep"; }
  return false;
});
if (limit) s = s.slice(0, limit);
writeFileSync(out, s.map((x) => { const c = makeContext({ now: x.now, events: x.events ?? [], group: "高二（3）班" }); return JSON.stringify({ id: x.id, split: x.split, system: SYSTEM, user: userPrompt(x.text.trim(), c) + " /no_think" }); }).join("\n") + "\n");
console.log(`wrote ${s.length} prompts to ${out}`);
