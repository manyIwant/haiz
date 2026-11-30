/**
 * HAIZ Intelligence · input encoding for the clause model (round 4). Must match the training side
 * (transformers BertTokenizerFast, pair input, truncation=longest_first, max 64): ml/tok-parity.mjs
 * checks it against the Python tokenizer in CI.
 *   [CLS] previous clause (or 无) [SEP] clause [SEP]    token_type 0 … 0 1 … 1
 */
import { WordPiece } from "./lite/uie";

export type PairBatch = { ids: BigInt64Array; mask: BigInt64Array; types: BigInt64Array; n: number; len: number };

/** token ids of one text: WordPiece, after NFD accent stripping like BERT's basic tokenizer */
export function pieceIds(tok: WordPiece, text: string): number[] {
  const t = text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\u0000�]|[\u0001-\u0008\u000b\u000e-\u001f\u007f]/g, "");
  return tok.tokenize(t).map((x) => x.id);
}

export function encodePair(tok: WordPiece, prev: string, text: string, maxLen = 64): { ids: number[]; types: number[] } {
  const a = pieceIds(tok, prev || "无"), b = pieceIds(tok, text);
  // longest_first: drop one token from the end of the longer sequence until both fit
  while (a.length + b.length > maxLen - 3) { if (a.length > b.length) a.pop(); else b.pop(); }
  const ids = [tok.cls, ...a, tok.sep, ...b, tok.sep];
  const types = ids.map((_, i) => (i <= a.length + 1 ? 0 : 1));
  return { ids, types };
}

/** pairs → one padded batch */
export function encodeBatch(tok: WordPiece, pairs: { prev: string; text: string }[], maxLen = 64): PairBatch {
  const enc = pairs.map((p) => encodePair(tok, p.prev, p.text, maxLen));
  const len = Math.max(1, ...enc.map((e) => e.ids.length)), n = enc.length;
  const ids = new BigInt64Array(n * len), mask = new BigInt64Array(n * len), types = new BigInt64Array(n * len);
  enc.forEach((e, r) => e.ids.forEach((id, i) => { ids[r * len + i] = BigInt(id); mask[r * len + i] = 1n; types[r * len + i] = BigInt(e.types[i]); }));
  if (tok.pad) for (let r = 0; r < n; r++) for (let i = enc[r].ids.length; i < len; i++) ids[r * len + i] = BigInt(tok.pad);
  return { ids, mask, types, n, len };
}
