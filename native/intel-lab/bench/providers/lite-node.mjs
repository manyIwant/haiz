/** Lite provider for the bench: UIE ONNX on onnxruntime-node (CPU). dir holds model.onnx + vocab.txt. */
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { WordPiece, runUie } from "../../../web/src/intel/lite/uie.ts";

export async function nodeLiteProvider(dir, file = process.env.HAIZ_UIE_FILE || "model.onnx") {
  const ort = await import("onnxruntime-node");
  const t0 = performance.now();
  const session = await ort.InferenceSession.create(join(dir, file), { intraOpNumThreads: +(process.env.HAIZ_THREADS || 2), graphOptimizationLevel: "all" });
  const loadMs = performance.now() - t0;
  const tok = new WordPiece(readFileSync(join(dir, "vocab.txt"), "utf8"));
  const names = session.inputNames;
  const pick = (re) => names.find((n) => re.test(n));
  const nId = pick(/input_ids/), nType = pick(/token_type/), nPos = pick(/pos/), nMask = pick(/att|mask/);
  const t64 = (rows) => new ort.Tensor("int64", BigInt64Array.from(rows.flat().map(BigInt)), [rows.length, rows[0].length]);
  const run = async (x) => {
    const feeds = { [nId]: t64(x.inputIds) };
    if (nType) feeds[nType] = t64(x.tokenTypeIds);
    if (nPos) feeds[nPos] = t64(x.positionIds);
    if (nMask) feeds[nMask] = t64(x.attentionMask);
    const out = await session.run(feeds);
    const [a, b] = session.outputNames;
    return { start: out[a].data, end: out[b].data };
  };
  const size = statSync(join(dir, file)).size;
  console.log(`[lite] ${file} ${(size / 1048576).toFixed(1)} MB, load ${loadMs.toFixed(0)} ms, inputs ${names.join(",")} outputs ${session.outputNames.join(",")}, vocab ${tok.size}`);
  return { tier: "lite", id: `UIE (${file}, ${(size / 1048576).toFixed(1)} MB)`, loadMs, sizeBytes: size, ready: () => true, run: async (text, ctx, draft) => runUie(tok, run, text, draft, ctx) };
}
