import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(new URL("../../web/package.json", import.meta.url));
const ort = await import(require.resolve("onnxruntime-web"));
ort.env.wasm.numThreads = 1;

export async function openStructure(path) {
  const meta = JSON.parse(readFileSync(path + ".json"));
  const bytes = readFileSync(path + ".onnx");
  if (meta.bytes !== bytes.length || meta.sha256 !== createHash("sha256").update(bytes).digest("hex")) throw new Error("Model hash mismatch: " + path);
  const sess = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
  return { meta, async run(values) {
    const out = await sess.run(Object.fromEntries(values.map((x) => [x.name, new ort.Tensor(x.type, x.data, x.dims)])));
    return Object.entries(out).map(([name, v]) => ({ name, data: v.data, dims: v.dims }));
  }, release: () => sess.release() };
}
