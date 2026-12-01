/**
 * Lite · UIE (Universal Information Extraction, PaddleNLP, Apache-2.0) — the parts that do not
 * depend on where the network runs: an ERNIE WordPiece tokenizer that keeps character offsets, the
 * prompt/text pairing, and the span decoder. The forward pass is a `UieRunner`: ONNX Runtime Web in
 * the browser, onnxruntime-node in the bench, the native ORT plugin on Android. UIE is extractive:
 * every answer is a span of the message, so it cannot invent a time or a place.
 */
import type { Context, Understanding } from "../types";

export type UieInputs = { inputIds: number[][]; tokenTypeIds: number[][]; positionIds: number[][]; attentionMask: number[][]; seqLen: number };
export type UieRunner = (x: UieInputs) => Promise<{ start: Float32Array | number[]; end: Float32Array | number[] }>;

export class WordPiece {
  private vocab = new Map<string, number>();
  /** the id of one vocabulary entry, if it has one */
  piece(w: string): number | undefined { return this.vocab.get(w); }
  cls: number; sep: number; unk: number; pad: number;
  constructor(vocabText: string) {
    vocabText.split(/\r?\n/).forEach((w, i) => { if (w !== "" && !this.vocab.has(w)) this.vocab.set(w, i); });
    this.cls = this.vocab.get("[CLS]") ?? 1; this.sep = this.vocab.get("[SEP]") ?? 2; this.unk = this.vocab.get("[UNK]") ?? 17963; this.pad = this.vocab.get("[PAD]") ?? 0;
  }
  get size() { return this.vocab.size; }
  /** tokens with [start, end) character offsets into the original text */
  tokenize(text: string): { id: number; s: number; e: number }[] {
    const out: { id: number; s: number; e: number }[] = [];
    const lower = text.toLowerCase();
    let i = 0;
    const isCjk = (c: number) => (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0x20000 && c <= 0x2a6df);
    while (i < lower.length) {
      const ch = lower[i], code = lower.codePointAt(i)!;
      if (/\s/.test(ch)) { i++; continue; }
      if (isCjk(code) || /[\p{P}\p{S}]/u.test(ch)) {
        out.push({ id: this.vocab.get(ch) ?? this.unk, s: i, e: i + ch.length }); i += ch.length; continue;
      }
      let j = i;
      while (j < lower.length && !/\s/.test(lower[j]) && !isCjk(lower.codePointAt(j)!) && !/[\p{P}\p{S}]/u.test(lower[j])) j++;
      const word = lower.slice(i, j);
      let k = 0; let bad = false; const pieces: { id: number; s: number; e: number }[] = [];
      while (k < word.length) {
        let end = word.length, found = -1;
        while (end > k) { const sub = (k > 0 ? "##" : "") + word.slice(k, end); const id = this.vocab.get(sub); if (id !== undefined) { found = id; break; } end--; }
        if (found < 0) { bad = true; break; }
        pieces.push({ id: found, s: i + k, e: i + end }); k = end;
      }
      if (bad) out.push({ id: this.unk, s: i, e: j }); else out.push(...pieces);
      i = j;
    }
    return out;
  }
}

export type UieSpan = { prompt: string; text: string; s: number; e: number; p: number };

/** encode a batch of prompts against one text (truncated to maxLen tokens) */
export function encode(tok: WordPiece, prompts: string[], text: string, maxLen = 192) {
  const tt = tok.tokenize(text);
  const rows = prompts.map((p) => {
    const pt = tok.tokenize(p);
    const room = maxLen - pt.length - 3;
    const body = tt.slice(0, Math.max(0, room));
    const ids = [tok.cls, ...pt.map((x) => x.id), tok.sep, ...body.map((x) => x.id), tok.sep];
    const types = ids.map((_, k) => (k <= pt.length + 1 ? 0 : 1));
    return { ids, types, offset: pt.length + 2, body };
  });
  const L = Math.max(...rows.map((r) => r.ids.length));
  const x: UieInputs = { inputIds: [], tokenTypeIds: [], positionIds: [], attentionMask: [], seqLen: L };
  for (const r of rows) {
    const padN = L - r.ids.length;
    x.inputIds.push([...r.ids, ...Array(padN).fill(tok.pad)]);
    x.tokenTypeIds.push([...r.types, ...Array(padN).fill(0)]);
    x.positionIds.push([...r.ids.map((_, k) => k), ...Array(padN).fill(0)]);
    x.attentionMask.push([...r.ids.map(() => 1), ...Array(padN).fill(0)]);
  }
  return { x, rows };
}

/** start/end probabilities → spans (PaddleNLP get_span: each start pairs with the nearest end after it) */
export function decode(prompts: string[], text: string, rows: ReturnType<typeof encode>["rows"], start: ArrayLike<number>, end: ArrayLike<number>, L: number, th = 0.5): UieSpan[] {
  const out: UieSpan[] = [];
  rows.forEach((r, b) => {
    const st: { k: number; p: number }[] = [], en: { k: number; p: number }[] = [];
    for (let k = 0; k < r.body.length; k++) {
      const ps = start[b * L + r.offset + k], pe = end[b * L + r.offset + k];
      if (ps > th) st.push({ k, p: ps });
      if (pe > th) en.push({ k, p: pe });
    }
    for (const s of st) {
      const e = en.find((x) => x.k >= s.k);
      if (!e) continue;
      const cs = r.body[s.k].s, ce = r.body[e.k].e;
      out.push({ prompt: prompts[b], text: text.slice(cs, ce), s: cs, e: ce, p: +(Math.sqrt(s.p * e.p)).toFixed(3) });
    }
  });
  return out;
}

export const UIE_PROMPTS = ["时间", "截止时间", "地点", "科目", "提交对象", "适用对象", "作业", "活动", "考试", "携带物品"];

/**
 * Lite result in the validator's format: the Core draft's items, filled where Core left a field
 * empty, plus items for task spans that sit in clauses Core found nothing in. Quotes are UIE spans.
 */
export function liteRaw(spans: UieSpan[], draft: Understanding, text: string): unknown {
  const by = (p: string) => spans.filter((s) => s.prompt === p).sort((a, b) => b.p - a.p);
  const inside = (s: UieSpan, a: { s: number; e: number }) => s.s >= a.s && s.e <= a.e;
  const items: any[] = [];
  const taskSpans = [...by("作业"), ...by("活动"), ...by("考试")];
  const clauses = text.split(/(?<=[，。；;！!\n])/);
  let off = 0;
  const ranges = clauses.map((c) => { const r = { s: off, e: off + c.length }; off += c.length; return r; });
  const field = (p: string, a: { s: number; e: number }) => { const s = by(p).find((x) => inside(x, a)); return s ? { value: s.text, quote: s.text } : null; };
  for (const it of draft.items) {
    const a = it.span;
    const time = field("截止时间", a) ?? field("时间", a);
    items.push({ title: it.title, kind: it.kind, quote: it.span.text, time: time?.quote ?? null, place: field("地点", a), to: field("提交对象", a), audience: field("适用对象", a), subject: field("科目", a), materials: by("携带物品").filter((x) => inside(x, a)).map((x) => ({ value: x.text, quote: x.text })) });
  }
  for (const t of taskSpans) {
    if (draft.items.some((i) => t.s < i.span.e && i.span.s < t.e)) continue;
    const r = ranges.find((x) => t.s >= x.s && t.s < x.e) ?? { s: t.s, e: t.e };
    if (items.some((i) => text.indexOf(i.quote) <= t.s && text.indexOf(i.quote) + i.quote.length >= t.e)) continue;
    const time = field("截止时间", r) ?? field("时间", r);
    items.push({ title: t.text, kind: t.prompt === "考试" ? "exam" : t.prompt === "活动" ? "event" : "homework", quote: text.slice(r.s, r.e).replace(/[，。；;！!\n]$/, ""), time: time?.quote ?? null, place: field("地点", r), to: field("提交对象", r), audience: field("适用对象", r), subject: field("科目", r) });
  }
  return { items, changes: [] };
}

/** one Lite pass: tokenizer + runner → validator-format JSON */
export async function runUie(tok: WordPiece, run: UieRunner, text: string, draft: Understanding, _ctx: Context, maxLen = 192) {
  const t0 = performance.now();
  const { x, rows } = encode(tok, UIE_PROMPTS, text, maxLen);
  const { start, end } = await run(x);
  const spans = decode(UIE_PROMPTS, text, rows, start, end, x.seqLen);
  return { raw: liteRaw(spans, draft, text), spans, ms: performance.now() - t0 };
}
