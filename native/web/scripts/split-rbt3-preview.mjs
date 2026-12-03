import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";

const root = process.argv[2];
if (!root) throw Error("Usage: node split-rbt3-preview.mjs STANDALONE_PREVIEW_DIR");
const directory = resolve(root, process.argv[3] ?? "models/exp4-structure/rbt3");
const manifest = resolve(directory, "clause-model.json");
const model = resolve(directory, "model.onnx");
const meta = JSON.parse(readFileSync(manifest, "utf8"));
const bytes = readFileSync(model);
if (meta.bytes !== bytes.byteLength || meta.sha256 !== createHash("sha256").update(bytes).digest("hex")) {
  throw Error("Preview model integrity failure");
}
const partBytes = 14_000_000;
const partCount = Math.ceil(bytes.byteLength / partBytes);
if (partCount <= 1) throw Error("The preview model fits in one asset");
for (let i = 0; i < partCount; i++) {
  writeFileSync(model + ".part" + i, bytes.subarray(i * partBytes, (i + 1) * partBytes));
}
writeFileSync(manifest, JSON.stringify({ ...meta, partCount }, null, 2) + "\n");
unlinkSync(model);
