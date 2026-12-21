// HAIZ Notes · structure: OCR lines (quads in photo pixels) → visual rows → logical lines with a kind.
// Pure functions, no dependencies: runs in Node (bench) and in the browser (lab) unchanged.
//
// What it can and cannot do (measured in REPORT.md):
// - reading order: one main column plus an optional margin column on the right
// - wrapped lines are rejoined when the previous row reached the right edge of its column
// - small leftovers next to a formula (a stacked fraction read as separate pieces) are attached to that
//   formula as fragments and the formula is marked for checking — they are never silently merged

export function normText(s) {
  return String(s)
    .replace(/\$/g, '')
    .replace(/[　\s]+/g, ' ')
    .replace(/[，]/g, ',').replace(/[：]/g, ':').replace(/[；]/g, ';').replace(/[（]/g, '(').replace(/[）]/g, ')')
    .replace(/[＝]/g, '=').replace(/[−–—]/g, '-')
    .trim();
}

const boxOf = (q) => {
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

export function rows(ocrLines) {
  const segs = ocrLines
    .map((o, i) => ({ i, text: normText(o.text), raw: o.text, conf: o.conf ?? 1, quad: o.quad, ...boxOf(o.quad) }))
    .filter((s) => s.text.length);
  for (const s of segs) { s.h = s.y1 - s.y0; s.cy = (s.y0 + s.y1) / 2; }
  const H = median(segs.map((s) => s.h)) || 20;
  const left = Math.min(...segs.map((s) => s.x0)), right = Math.max(...segs.map((s) => s.x1));
  const span = Math.max(1, right - left);
  for (const s of segs) s.aside = s.x0 - left > 0.68 * span;
  // fragments: tiny pieces (≤ 3 chars, short) are kept aside for the formula pass
  for (const s of segs) s.small = s.text.replace(/\s/g, '').length <= 3 && s.h < 0.8 * H && !/[一-鿿]{2}/.test(s.text);
  // pieces of a stacked fraction read as their own short lines ("sina" over "cosa"): short Latin-only, no '=',
  // right above or below a line that has '=' — kept as fragments of that formula, never as knowledge points
  for (const s of segs) {
    if (s.small || /=/.test(s.text) || /[一-鿿]/.test(s.text) || s.text.replace(/\s/g, '').length > 6) continue;
    const near = segs.find((o) => o !== s && /=/.test(o.text) && Math.abs(o.cy - s.cy) < 1.3 * H && Math.abs(o.cy - s.cy) > 0.3 * H && s.x0 < o.x1 + H && s.x1 > o.x0 - H);
    if (near) s.small = true;
  }
  const out = [];
  for (const col of [false, true]) {
    const cs = segs.filter((s) => s.aside === col && !s.small).sort((a, b) => a.cy - b.cy);
    const band = [];
    for (const s of cs) {
      const r = band.find((r) => overlapY(r, s) > 0.5 * Math.min(r.y1 - r.y0, s.h));
      if (r) { r.segs.push(s); r.y0 = Math.min(r.y0, s.y0); r.y1 = Math.max(r.y1, s.y1); }
      else band.push({ aside: col, segs: [s], y0: s.y0, y1: s.y1 });
    }
    for (const r of band) {
      r.segs.sort((a, b) => a.x0 - b.x0);
      r.x0 = r.segs[0].x0; r.x1 = Math.max(...r.segs.map((s) => s.x1));
      r.text = r.segs.map((s) => s.text).join(' ');
      r.conf = Math.min(...r.segs.map((s) => s.conf));
      out.push(r);
    }
  }
  const frags = segs.filter((s) => s.small);
  return { rows: out.sort((a, b) => a.aside - b.aside || a.y0 - b.y0), frags, H, left, right };
}

function overlapY(a, b) { return Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)); }

const looksFormula = (t) => /^[A-Za-zΔ][A-Za-z0-9₀-₉_]{0,3}(\([a-z]\))?\s*=/.test(t.replace(/\s/g, '')) || /^\d+[A-Za-z]/.test(t);
const cjkShare = (t) => (t.match(/[\u4e00-\u9fff]/g) || []).length / Math.max(1, t.replace(/\s/g, '').length);
// a wrapped row continues the sentence: same script, not a formula on its own, previous row not finished
function continues(prev, next) {
  if (looksFormula(next)) return false;
  if (/[。.!?！？]$/.test(prev)) return false;
  const a = cjkShare(prev), b = cjkShare(next);
  if ((a > 0.5) !== (b > 0.5) && Math.abs(a - b) > 0.35) return false;
  return true;
}
const MARK = /^(例|注意|注|易错|①|②|③|④|\d+[.、]|[一二三四五六七八九十]+、|·|•|-)/;

export function logical(R) {
  const { rows: rs, frags, H } = R;
  const lines = [];
  for (const col of [false, true]) {
    const cr = rs.filter((r) => r.aside === col);
    if (!cr.length) continue;
    const colRight = Math.max(...cr.map((r) => r.x1));
    const colLeft = Math.min(...cr.map((r) => r.x0));
    const full = (r) => r.x1 >= colRight - 1.2 * H && r.x1 - r.x0 >= Math.max(0.85 * (colRight - colLeft), 15 * H);
    let cur = null;
    for (const r of cr) {
      const wrapped = cur && full(cur.rows.at(-1)) && Math.abs(r.x0 - cur.rows.at(-1).x0) < 2.5 * H
        && r.y0 - cur.rows.at(-1).y1 < 1.6 * H && !MARK.test(r.text) && continues(cur.rows.at(-1).text, r.text);
      if (wrapped) cur.rows.push(r);
      else { cur = { aside: col, rows: [r] }; lines.push(cur); }
    }
  }
  for (const l of lines) {
    l.text = l.rows.map((r) => r.text).join('');
    l.conf = Math.min(...l.rows.map((r) => r.conf));
    l.y0 = l.rows[0].y0; l.h = median(l.rows.map((r) => r.y1 - r.y0));
    l.frags = [];
  }
  // attach fragments to the nearest line that has an '=' (a split fraction), else to the nearest line
  for (const f of frags) {
    let best = null, bd = Infinity;
    for (const l of lines) for (const r of l.rows) {
      const dx = f.x0 > r.x1 ? f.x0 - r.x1 : r.x0 > f.x1 ? r.x0 - f.x1 : 0;
      const dy = f.cy < r.y0 ? r.y0 - f.cy : f.cy > r.y1 ? f.cy - r.y1 : 0;
      const d = dx + 2 * dy - (/=/.test(l.text) ? H : 0);
      if (d < bd) { bd = d; best = l; }
    }
    if (best && bd < 3 * H) best.frags.push(f);
  }
  const main = lines.filter((l) => !l.aside).sort((a, b) => a.y0 - b.y0);
  const side = lines.filter((l) => l.aside).sort((a, b) => a.y0 - b.y0);
  const ordered = [...main, ...side];
  ordered.forEach((l, i) => (l.n = i));
  return ordered;
}

// ---------------------------------------------------------------- kinds
const CJK = /[一-鿿]/g;
const cjkRatio = (s) => (s.match(CJK) || []).length / Math.max(1, s.replace(/\s/g, '').length);
const ELEM = /(?:\d*(?:[A-Z][a-z]?\d*|\([A-Za-z0-9]+\)\d*))+/;

export function kindOf(l, i, lines, H) {
  const t = l.text.replace(/\s+/g, ' ').trim();
  const bare = t.replace(/\s/g, '');
  const latinOnly = cjkRatio(bare) === 0 && /[A-Za-z]{4}/.test(bare);
  if (i === 0 && !l.aside && !/[=:;]/.test(bare) && (l.h > 1.08 * H || bare.length <= (latinOnly ? 24 : 14))) return 'heading';
  if (/^例/.test(bare)) return 'example';
  if (/[吗？?]$|^为什么|^如何|^怎样/.test(bare)) return 'question';
  if (/→|⇒|导致|因此|所以|为.+提供/.test(bare) && cjkRatio(bare) > 0.3) return 'relation';
  if (/^(注意|易错|注:|别|不能|切记)|不能|不是|不属于|无关|只能|只适用|别把|要验|注意|检查|一定是|写反|一样快/.test(bare)) return 'pitfall';
  if (/叫做|叫|称为|称作|是指|定义|指的是|^设.*称|模型$|所具有的/.test(bare) && cjkRatio(bare) > 0.3) return 'definition';
  const chem = bare.replace(/[↑↓]/g, '');
  if (/[=→]/.test(chem) && /\+/.test(chem) && cjkRatio(chem) < 0.1 && chem.split(/[=→]/).every((side) => side.split('+').every((p) => ELEM.test(p)))
      && /[A-Z][a-z]?\d|[A-Z]{2}|Cl|Na|Ca|O2|H2/.test(chem)) return 'equation';
  if (/^(取值|写|步骤|方法|作差|用)|作差|写 ?拆 ?删 ?查|取值.*作差|测/.test(bare)) return 'method';
  if (/^\d+(\.\d+)?[A-Za-zΩ°]+=/.test(bare)) return 'value';
  if (/\d/.test(bare) && /(周期|取|约|≈|单位|年|°|′|=1|N[A ]|恒星年|时\d|开始)/.test(bare) && !/=.*[a-z].*[+\-*/]/.test(bare)) return 'value';
  if (/=/.test(bare) && cjkRatio(bare) < 0.25) return 'formula';
  if (cjkRatio(bare) < 0.2 && /[a-zA-Z]{3}/.test(bare)) return 'concept';
  if (/^(背|复习|作业|预习)/.test(bare)) return 'text';
  return 'concept';
}

export function structure(ocrLines) {
  const R = rows(ocrLines);
  if (!R.rows.length) return { lines: [], H: 0 };
  const lines = logical(R);
  lines.forEach((l, i) => (l.kind = kindOf(l, i, lines, R.H)));
  return { lines, H: R.H, left: R.left, right: R.right };
}
