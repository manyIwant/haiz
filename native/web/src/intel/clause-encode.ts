/**
 * HAIZ Intelligence · input encoding for the clause model (round 4). Must match the training side
 * (transformers BertTokenizerFast, pair input, truncation=longest_first, max 64): ml/tok-parity.mjs
 * checks it against the Python tokenizer in CI.
 *   [CLS] previous clause (or 无) [SEP] clause [SEP]    token_type 0 … 0 1 … 1
 */
import { WordPiece } from "./lite/uie";

export type PairBatch = { ids: BigInt64Array; mask: BigInt64Array; types: BigInt64Array; n: number; len: number };

/**
 * Round 5 · BERT's own basic tokenizer, with UTF-16 offsets into the text: control characters dropped,
 * whitespace splits, every CJK ideograph and every punctuation mark (ASCII symbols and Unicode P*) is its
 * own token; anything else (letters, digits, emoji, 「～」) runs together into a word, lowercased and
 * accent-stripped, then WordPiece (a word with no pieces is one [UNK]). Matches BertTokenizerFast; checked
 * in CI by ml/tok-parity.mjs, on clause pairs and on whole messages.
 */
const CJK = (c: number) => (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x20000 && c <= 0x2a6df) || (c >= 0x2a700 && c <= 0x2b73f) || (c >= 0x2b740 && c <= 0x2b81f) || (c >= 0x2b820 && c <= 0x2ceaf) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0x2f800 && c <= 0x2fa1f);
const PUNCT = (c: number, ch: string) => (c >= 33 && c <= 47) || (c >= 58 && c <= 64) || (c >= 91 && c <= 96) || (c >= 123 && c <= 126) || /\p{P}/u.test(ch);
const CONTROL = (c: number, ch: string) => c === 0 || c === 0xfffd || (ch !== "\t" && ch !== "\n" && ch !== "\r" && /[\p{Cc}\p{Cf}]/u.test(ch));
const SPACE = (ch: string) => ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || /\p{Zs}/u.test(ch);
export function bertTokens(tok: WordPiece, text: string): { id: number; s: number; e: number }[] {
  const out: { id: number; s: number; e: number }[] = [];
  let word = "", ws = -1, we = -1, pos: number[] = [];
  const flush = () => {
    if (!word) return;
    const w = word.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
    if (w) {
      const cps = Array.from(w), pieces: number[] = [];
      const at: number[] = [];
      let k = 0, bad = cps.length > 100;
      while (!bad && k < cps.length) {
        let end = cps.length, found = -1;
        while (end > k) { const id = tok.piece((k ? "##" : "") + cps.slice(k, end).join("")); if (id !== undefined) { found = id; break; } end--; }
        if (found < 0) bad = true; else { pieces.push(found); at.push(k); k = end; }
      }
      // a piece starts where its first character was, when normalising kept one character per character
      const same = cps.length === pos.length;
      if (bad) out.push({ id: tok.unk, s: ws, e: we });
      else pieces.forEach((id, i) => out.push({ id, s: same ? pos[at[i]] : ws, e: same && i + 1 < at.length ? pos[at[i + 1]] : we }));
    }
    word = ""; ws = -1; pos = [];
  };
  for (let i = 0; i < text.length;) {
    const c = text.codePointAt(i)!, ch = String.fromCodePoint(c), n = ch.length;
    if (CONTROL(c, ch)) { i += n; continue; }
    if (SPACE(ch)) { flush(); i += n; continue; }
    if (CJK(c) || PUNCT(c, ch)) { flush(); const t = ch.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, ""); if (t) out.push({ id: tok.piece(t) ?? tok.unk, s: i, e: i + n }); i += n; continue; }
    if (ws < 0) ws = i;
    word += ch; pos.push(i); we = i + n; i += n;
  }
  flush();
  return out;
}

/** token ids of one text, as BertTokenizerFast gives them */
export function pieceIds(tok: WordPiece, text: string): number[] {
  return bertTokens(tok, text).map((x) => x.id);
}

/**
 * Round 5 · a whole message for the boundary head: [CLS] text [SEP], in windows of at most `maxLen` tokens
 * (a long message is read in overlapping windows). `starts[k]` is the UTF-16 offset where token k begins.
 */
export function encodeWindows(tok: WordPiece, text: string, maxLen = 128, stride = 96): { batch: PairBatch; windows: { from: number; to: number }[]; starts: number[] } {
  const tt = bertTokens(tok, text), W = maxLen - 2;
  const windows: { from: number; to: number }[] = [];
  for (let a = 0; ; a += stride) { windows.push({ from: a, to: Math.min(tt.length, a + W) }); if (a + W >= tt.length) break; }
  const len = Math.max(...windows.map((w) => w.to - w.from)) + 2, n = windows.length;
  const ids = new BigInt64Array(n * len), mask = new BigInt64Array(n * len), types = new BigInt64Array(n * len);
  windows.forEach((w, r) => {
    const row = [tok.cls, ...tt.slice(w.from, w.to).map((x) => x.id), tok.sep];
    for (let i = 0; i < len; i++) { ids[r * len + i] = BigInt(i < row.length ? row[i] : tok.pad); mask[r * len + i] = i < row.length ? 1n : 0n; }
  });
  return { batch: { ids, mask, types, n, len }, windows, starts: tt.map((x) => x.s) };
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
