/** Deep provider that replays raw model text produced by another runner (e.g. MNN in Python). */
import { readFileSync } from "node:fs";
import { parseModelJson } from "../../../web/src/intel/deep/prompt.ts";
export function replayProvider(file, id) {
  const m = new Map(readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => { const o = JSON.parse(l); return [o.id, o]; }));
  let cur = null;
  return {
    tier: "deep", id, ready: () => true, setSample: (sid) => { cur = sid; }, size: m.size,
    has: (sid) => m.has(sid),
    run: async () => { const o = m.get(cur); if (!o) throw new Error("no replay for " + cur); return { raw: parseModelJson(o.text ?? ""), ms: o.ms ?? 0, tokens: o.tokens }; },
  };
}
