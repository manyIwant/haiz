// Score the notes pipeline on a rendered set, given an OCR run (from ocr_run.py).
// node bench/score_notes.mjs <img_dir> <ocr_run.json> [--set dev|test] [--json out.json] [--dump]
import fs from 'node:fs';
import path from 'node:path';
import { understand } from '../pipeline/index.mjs';
import { judge } from '../../../../teach-preview/js/ko/monotonic-exact.js';

const [imgDir, runPath] = process.argv.slice(2);
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const only = arg('--set');
const gold = JSON.parse(fs.readFileSync(path.join(imgDir, 'gold.json'), 'utf8'));
const run = JSON.parse(fs.readFileSync(runPath, 'utf8'));
const G = Object.fromEntries(gold.map((g) => [g.image, g]));

export const norm = (s) => String(s).normalize('NFKC').replace(/[−–—]/g, '-').replace(/[，]/g, ',').replace(/[：]/g, ':').replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/\s+/g, '').replace(/[\^_{}$]/g, '');
function lev(a, b) {
  a = [...a]; b = [...b];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
const bx = (q) => { const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const inter = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const area = (a) => Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));

const KP_KINDS = new Set(['definition', 'formula', 'equation', 'value', 'example', 'method', 'pitfall', 'question', 'relation', 'concept']);
const FORMAL = new Set(['formula', 'equation', 'value']);
const BAD = new Set(['mismatch', 'unreadable']);

const T = { pages: 0, seg: [0, 0], kind: [0, 0], heading: [0, 0], subject: [0, 0], ko: [0, 0], kpRecall: [0, 0], crit: [0, 0], extra: 0, predKp: 0,
  kpCer: [0, 0], formal: 0, formalWrong: 0, silent: 0, caught: 0, falseAlarm: 0, formalRight: 0, bad: [0, 0], badFlaggedAsBad: 0,
  edits: 0, editsFlagged: 0, levels: {}, review: 0, reviewBad: 0, supplied: 0, ms: [], confusion: {} };
const dump = [];

for (const r of run.results) {
  const g = G[r.image];
  if (!g || (only && g.set !== only)) continue;
  T.pages++;
  const t0 = performance.now();
  const doc = understand(r.lines, { size: g.size, ocr: run.config, judge });
  T.ms.push(performance.now() - t0);
  // gold rows → line
  const grow = [];
  g.lines.forEach((l, li) => l.rows.forEach((rr) => grow.push({ li, box: rr.box, vis: rr.visible })));
  const lineOf = (quad) => {
    const b = bx(quad); let best = -1, bv = 0;
    for (const gr of grow) { const v = inter(b, gr.box) / area(b); if (v > bv) { bv = v; best = gr.li; } }
    return bv >= 0.3 ? best : -1;
  };
  const blockLines = doc.blocks.map((b) => {
    const s = new Map();
    for (const row of b.rows) { const li = lineOf(row.quad); if (li >= 0) s.set(li, (s.get(li) || 0) + 1); }
    return s;
  });
  const visible = (l) => l.rows.every((rr) => rr.visible === 'full');
  // segmentation + kind
  g.lines.forEach((l, li) => {
    if (!visible(l)) return;
    const covering = doc.blocks.map((b, bi) => (blockLines[bi].has(li) ? bi : -1)).filter((x) => x >= 0);
    const ok = covering.length === 1 && blockLines[covering[0]].size === 1;
    T.seg[1]++; T.seg[0] += ok;
    if (ok) {
      const k = doc.blocks[covering[0]].kind;
      T.kind[1]++; T.kind[0] += k === l.kind;
      const key = `${l.kind}→${k}`; if (l.kind !== k) T.confusion[key] = (T.confusion[key] || 0) + 1;
    }
  });
  const gh = g.lines.find((l) => l.kind === 'heading');
  if (gh && visible(gh)) { T.heading[1]++; T.heading[0] += !!doc.chapter && lev(norm(doc.chapter.text), norm(gh.flat)) <= Math.max(1, gh.flat.length * 0.2); }
  T.subject[1]++; T.subject[0] += doc.subject.value === g.subject;
  T.ko[1]++; T.ko[0] += (doc.objects[0]?.ko ?? null) === (g.ko ?? null);
  T.levels[doc.level] = (T.levels[doc.level] || 0) + 1;
  // knowledge points
  const matched = new Set();
  T.predKp += doc.knowledge.length;
  const pageDump = { image: r.image, kps: [] };
  for (const k of doc.knowledge) {
    const b = doc.blocks.find((x) => x.id === k.block);
    const bl = blockLines[doc.blocks.indexOf(b)];
    const li = [...bl.entries()].sort((a, c) => c[1] - a[1])[0]?.[0];
    const gl = li !== undefined ? g.lines[li] : null;
    if (!gl || !KP_KINDS.has(gl.kind) || !visible(gl)) { T.extra++; pageDump.kps.push({ text: k.text, gold: gl?.flat ?? null, extra: true }); continue; }
    matched.add(li);
    const d = lev(norm(k.text), norm(gl.flat));
    T.kpCer[0] += d; T.kpCer[1] += norm(gl.flat).length;
    const flagged = BAD.has(k.check?.status) || k.flags.length > 0;
    T.edits += d; if (flagged) T.editsFlagged += d;
    if (FORMAL.has(gl.kind) || FORMAL.has(k.kind)) {
      T.formal++;
      const wrong = d > 0;
      if (wrong) { T.formalWrong++; if (flagged) T.caught++; else T.silent++; }
      else { T.formalRight++; if (flagged && !gl.bad) T.falseAlarm++; }
    }
    if (gl.bad) { T.bad[1]++; T.bad[0] += k.check?.status === 'mismatch'; T.badFlaggedAsBad += flagged; }
    pageDump.kps.push({ kind: k.kind, gold_kind: gl.kind, text: k.text, gold: gl.flat, check: k.check?.status, reason: k.check?.reason, flags: k.flags.map((f) => f.code), d });
  }
  g.lines.forEach((l, li) => {
    if (!KP_KINDS.has(l.kind) || !visible(l)) return;
    T.kpRecall[1]++; T.kpRecall[0] += matched.has(li);
    if (l.crit) { T.crit[1]++; T.crit[0] += !matched.has(li); }
  });
  T.review += doc.review.length;
  T.supplied += doc.supplied.length;
  pageDump.level = doc.level; pageDump.ko = doc.objects[0]?.ko ?? null; pageDump.subject = doc.subject.value; pageDump.review = doc.review;
  dump.push(pageDump);
}
const pc = (a, b) => (b ? +(100 * a / b).toFixed(1) : null);
T.ms.sort((a, b) => a - b);
const out = {
  config: run.config + (run.prep ? ' +prep' : ''), pages: T.pages,
  segmentation: pc(...T.seg), kind_accuracy: pc(...T.kind), heading: pc(...T.heading), subject: pc(...T.subject), ko_match: pc(...T.ko),
  kp_recall: pc(...T.kpRecall), kp_precision: pc(T.predKp - T.extra, T.predKp), critical_missed: `${T.crit[0]}/${T.crit[1]}`,
  kp_cer: pc(...T.kpCer),
  formal_items: T.formal, formal_wrong: T.formalWrong, formal_wrong_caught: T.caught, formal_wrong_silent: T.silent, formal_false_alarm: `${T.falseAlarm}/${T.formalRight}`,
  student_slips_caught: `${T.bad[0]}/${T.bad[1]}`,
  edit_chars_per_page: +(T.edits / T.pages).toFixed(1), edits_in_flagged_kps: pc(T.editsFlagged, T.edits),
  review_items: T.review, supplied_labelled: T.supplied, levels: T.levels,
  pipeline_ms_p50: +T.ms[T.ms.length >> 1].toFixed(2), pipeline_ms_max: +T.ms.at(-1).toFixed(2),
  kind_confusions: Object.fromEntries(Object.entries(T.confusion).sort((a, b) => b[1] - a[1])),
};
console.log(JSON.stringify(out, null, 1));
if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify({ summary: out, pages: dump }, null, 1));
if (process.argv.includes('--dump')) for (const p of dump) { console.log('\n#', p.image, 'L' + p.level, p.subject, p.ko); for (const k of p.kps) console.log(' ', k.extra ? 'EXTRA' : `${k.gold_kind}/${k.kind}`, JSON.stringify(k.text), k.extra ? '' : `gold=${JSON.stringify(k.gold)} ${k.check ?? ''} ${k.flags?.join(',') ?? ''} ${k.reason ?? ''}`); }
