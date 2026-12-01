// Round 4/5 · the app's TypeScript encoder against the training tokenizer: writes the TS token ids for every
// clause pair (ml/data/clauses.jsonl, predict.jsonl) and, round 5, every whole message the boundary head reads
// (ml/data/boundary.jsonl, with each token's start offset in code points) to <out>; ml/tok_parity.py compares.
// Usage: node --import ../web/tests/register.mjs ml/tok-parity.mjs <vocab.txt> <out.jsonl>
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { WordPiece } from "../../web/src/intel/lite/uie.ts";
import { encodePair, bertTokens } from "../../web/src/intel/clause-encode.ts";
const [vocab, out] = process.argv.slice(2);
const tok = new WordPiece(readFileSync(vocab, "utf8"));
const read = (f) => (existsSync(f) ? readFileSync(f, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
const rows = [...read("ml/data/clauses.jsonl"), ...read("ml/data/predict.jsonl")];
const single = read("ml/data/boundary.jsonl");
const lines = rows.map((r) => JSON.stringify({ prev: r.prev, text: r.text, ...encodePair(tok, r.prev, r.text) }));
for (const r of single) {
  const tt = bertTokens(tok, r.text).slice(0, 126);
  lines.push(JSON.stringify({ single: true, text: r.text, ids: [tok.cls, ...tt.map((x) => x.id), tok.sep], cp: tt.map((x) => Array.from(r.text.slice(0, x.s)).length) }));
}
writeFileSync(out, lines.join("\n") + "\n");
console.log("ts-encoded", rows.length, "pairs,", single.length, "messages");
