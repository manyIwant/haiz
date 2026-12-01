/**
 * The Lite tier in the app: UIE (INT8 ONNX) through the same openSession as OCR, so Android runs it
 * on the native ONNX Runtime and a browser on ONNX Runtime Web. Registered with the engine only
 * when its pack is installed; loads lazily on the first message that the router sends to Lite,
 * and lets go after a minute without use.
 */
import { WordPiece, runUie, type UieInputs } from "../intel/lite/uie";
import { setProviders, getProviders, type SemanticProvider } from "../intel/engine";
import { openSession, type OrtSession } from "./ort";
import { manifest, packFile, packState, onRemove, onPacks } from "./assets";

let loaded: Promise<{ s: OrtSession; tok: WordPiece }> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
const release = () => { const l = loaded; loaded = null; void l?.then((m) => m.s.release()).catch(() => {}); };
onRemove("lite", release);

async function engine() {
  return (loaded ??= (async () => {
    const p = manifest().find((x) => x.id === "lite")!;
    const model = p.files.find((f) => f.path.endsWith(".onnx"))!, vocab = p.files.find((f) => f.path.endsWith(".txt"))!;
    const [m, v] = await Promise.all([packFile("lite", model.path), packFile("lite", vocab.path)]);
    const vtxt = v.bytes ? new TextDecoder().decode(v.bytes) : await (await fetch(v.path!)).text();
    return { s: await openSession("uie", m, { threads: 2 }), tok: new WordPiece(vtxt) };
  })().catch((e) => { loaded = null; throw e; }));
}

export const liteProvider: SemanticProvider = {
  tier: "lite",
  id: "UIE-nano INT8",
  ready: () => packState("lite").state === "ready",
  async run(text, ctx, draft, signal) {
    const e = await engine();
    clearTimeout(idle);
    try {
      const names = e.s.inputNames;
      const pick = (re: RegExp) => names.find((n) => re.test(n));
      const nId = pick(/input_ids/)!, nType = pick(/token_type/), nPos = pick(/pos/), nMask = pick(/att|mask/);
      const t64 = (name: string, rows: number[][]) => ({ name, type: "int64" as const, dims: [rows.length, rows[0].length], data: rows.flat() });
      const run = async (x: UieInputs) => {
        if (signal?.aborted) throw new Error("cancelled");
        const ins = [t64(nId, x.inputIds)];
        if (nType) ins.push(t64(nType, x.tokenTypeIds));
        if (nPos) ins.push(t64(nPos, x.positionIds));
        if (nMask) ins.push(t64(nMask, x.attentionMask));
        const [a, b] = await e.s.run(ins);
        return { start: a.data, end: b.data };
      };
      return await runUie(e.tok, run, text, draft, ctx);
    } finally { idle = setTimeout(release, 60_000); }
  },
};

/** keep the engine's provider list in step with what is installed */
function sync() {
  const others = getProviders().filter((p) => p !== liteProvider);
  setProviders(liteProvider.ready() ? [liteProvider, ...others] : others);
}
onPacks(sync);
sync();
