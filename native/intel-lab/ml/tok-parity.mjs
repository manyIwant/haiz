// Round 4 · the app's TypeScript pair encoder against the training tokenizer: writes the TS token ids for
// every row of ml/data/clauses.jsonl and predict.jsonl to <out>; ml/tok_parity.py compares them.
// Usage: node --import ../web/tests/register.mjs ml/tok-parity.mjs <vocab.txt> <out.jsonl>
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { WordPiece } from "../../web/src/intel/lite/uie.ts";
import { encodePair } from "../../web/src/intel/clause-encode.ts";
const [vocab, out] = process.argv.slice(2);
const tok = new WordPiece(readFileSync(vocab, "utf8"));
const rows = ["ml/data/clauses.jsonl", "ml/data/predict.jsonl"].filter(existsSync).flatMap((f) => readFileSync(f, "utf8").trim().split("\n").map((l) => JSON.parse(l)));
writeFileSync(out, rows.map((r) => JSON.stringify({ prev: r.prev, text: r.text, ...encodePair(tok, r.prev, r.text) })).join("\n") + "\n");
console.log("ts-encoded", rows.length);
