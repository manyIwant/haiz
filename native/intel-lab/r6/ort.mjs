import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { WordPiece } from "../../web/src/intel/lite/uie.ts";

const require = createRequire(new URL("../../web/package.json", import.meta.url));
const root = new URL("../../web/public/models/", import.meta.url);
const ort = await import(require.resolve("onnxruntime-web"));
ort.env.wasm.numThreads = 1;

async function load(path, meta) {
  const bytes = readFileSync(path);
  if (bytes.length !== meta.bytes || createHash("sha256").update(bytes).digest("hex") !== meta.sha256) throw new Error("Model checksum mismatch: " + path);
  const session = await ort.InferenceSession.create(bytes);
  return {
    async run(inputs) {
      const output = await session.run(Object.fromEntries(inputs.map((x) => [x.name, new ort.Tensor(x.type, x.data, x.dims)])));
      return Object.entries(output).map(([name, tensor]) => ({ name, dims: tensor.dims, data: tensor.data }));
    },
    release: () => session.release(),
  };
}

export async function loadClause(folder) {
  const file = (name) => folder ? resolve(folder, name) : new URL("clause/" + name, root);
  const meta = JSON.parse(readFileSync(file("clause-model.json")));
  const tok = new WordPiece(readFileSync(file("vocab.txt"), "utf8"));
  const sess = await load(file("model.onnx"), meta);
  return { meta, tok, sess };
}

export async function loadCharacter(mode = "joint") {
  const base = mode === "joint" ? new URL("char-boundary/", root) : new URL("artifacts/", import.meta.url);
  const meta = JSON.parse(readFileSync(new URL(mode + ".json", base)));
  return { meta, ...await load(new URL(mode + ".onnx", base), meta) };
}
