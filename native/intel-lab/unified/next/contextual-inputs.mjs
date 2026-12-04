import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { bertTokens, encodeWindows } from "../../../web/src/intel/clause-encode.ts";
import { cleanWithOffsets } from "../../../web/src/intel/experiment/evidence.ts";
import { WordPiece } from "../../../web/src/intel/lite/uie.ts";

const [vocabFile, input, output] = process.argv.slice(2);
if (!output) throw Error("Usage: contextual-inputs VOCAB INPUT.jsonl OUT.json");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const bytes = readFileSync(input);
const vocab = readFileSync(vocabFile);
const tok = new WordPiece(vocab.toString());
const windows = bytes.toString().trim().split("\n").map(line => {
  const row = JSON.parse(line);
  const source = cleanWithOffsets(row.text);
  const pieces = bertTokens(tok, source.text).map(piece => {
    const span = source.original(piece.s, piece.e);
    return {s: span.s, e: span.e};
  });
  const {batch, windows} = encodeWindows(tok, source.text, 128, 94);
  const ids = Array.from(batch.ids, Number);
  return {id: row.id, text: row.text, pieces, windows: windows.map((w, i) => ({
    ...w, ids: ids.slice(i * batch.len, i * batch.len + w.to - w.from + 2),
  }))};
});
writeFileSync(output, JSON.stringify({data: sha(bytes), vocab: sha(vocab), windows}) + "\n");
