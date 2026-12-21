// HAIZ Notes · organize: lines with kinds → knowledge points with provenance and checks, the page's
// subject and chapter, matched Teach knowledge objects, and review questions.
//
// Origins (shown to the student, never mixed):
//   recognized  the words are on the photo; the KP quotes them and points at their rows
//   organized   HAIZ arranged recognised words (subject, chapter, which formula an example uses)
//   supplied    knowledge HAIZ brings (a standard formula form) — always labelled with its source
// A KP that needs a look carries check.status mismatch | unreadable, or low reading confidence.
import { checkFormula, checkEquation, checkValue, checkExample, parse, tokenize, prepFormula, evaluate } from './verify.mjs';

export const SUBJECTS = {
  physics: ['速度', '加速度', '重力', '自由落体', '落体', '下落', '牛顿', '合外力', '电阻', '电压', '电流', '欧姆', '运动', '位移', '频闪', '匀变速', '质量'],
  math: ['函数', '区间', '单调', '数列', '递增', '递减', '定义域', '顶点', '对称轴', '公差', '三角', 'sin', 'cos', 'f(x)', '象限'],
  chemistry: ['反应', '化合价', '氧化', '还原', '摩尔', '物质的量', '离子', '方程式', '燃烧', '元素', '电子', '守恒', 'mol'],
  biology: ['细胞', '膜', '磷脂', '蛋白质', '叶绿体', '光合', '载体', '扩散', '运输', '类囊体', 'ATP'],
  geography: ['地球', '自转', '公转', '太阳', '昼夜', '回归线', '黄赤交角', '地方时', '经度', '纬度'],
  history: ['变法', '公元前', '朝', '秦', '汉', '改革', '统一', '战国', '县制'],
  chinese: ['荀子', '劝学', '君子', '之', '而', '乎', '介词', '读'],
  english: ['clause', 'Clause', 'which', 'that', 'who', 'whose', 'The'],
};

// Teach knowledge objects (teach-preview/js/ko/registry.js) and what counts as evidence for each
export const KO_RULES = {
  freefall: { subject: 'physics', course: 'free-fall', strong: ['自由落体', '落体'], weak: ['重力', '静止', '下落', '频闪', 'v=gt', 'gt²', 'gt2', 'g取', '羽毛'] },
  monotonic: { subject: 'math', course: 'monotonic', strong: ['单调'], weak: ['递增', '递减', '增函数', '减函数', '区间', '作差'] },
  earth: { subject: 'geography', course: 'earth-motion', strong: ['自转', '公转', '黄赤交角'], weak: ['昼夜', '太阳直射', '回归线', '地方时', '恒星'] },
  membrane: { subject: 'biology', course: 'cell-membrane', strong: ['细胞膜', '磷脂双分子层', '流动镶嵌', '跨膜'], weak: ['磷脂', '扩散', '主动运输', '载体', '转运蛋白', '胞吞'] },
  cell: { subject: 'biology', course: 'cell-organelles', strong: ['细胞器'], weak: ['线粒体', '内质网', '高尔基体', '核糖体', '溶酶体'] },
  terrain: { subject: 'geography', course: 'contour-terrain', strong: ['等高线'], weak: ['海拔', '地形', '山脊', '山谷'] },
  origins: { subject: 'history', course: 'early-china', strong: ['新石器', '遗址'], weak: ['仰韶', '良渚', '二里头', '青铜'] },
};

// Multilingual OCR models sometimes return a traditional form for a simplified character the student wrote
// (體 for 体, 時 for 时). Matching uses this small map; the text shown to the student is never changed.
const T2S = Object.fromEntries([...'體体時时恆恒運运動动這这們们與与為为發发變变區区間间數数學学號号點点線线質质實实應应對对無无氣气電电陽阳極极轉转圖图傳传單单驗验積积關关係系層层從从兩两來来進进過过還还邊边題题現现錯错樣样種种會会個个說说讀读寫写聽听開开長长東东車车門门見见貝贝風风雲云'].reduce((a, c, i, arr) => (i % 2 ? a : [...a, [c, arr[i + 1]]]), []));
export const simp = (t) => t.replace(/[^\x00-\x7f]/g, (c) => T2S[c] || c);

export function guessSubject(text) {
  text = simp(text);
  const score = {};
  for (const [s, words] of Object.entries(SUBJECTS)) score[s] = words.reduce((n, w) => n + (text.includes(w) ? 1 : 0), 0);
  const latin = (text.match(/[A-Za-z]{3,}/g) || []).join('').length / Math.max(1, text.length);
  if (latin > 0.4) score.english += 3;
  const best = Object.entries(score).sort((a, b) => b[1] - a[1]);
  return best[0][1] > 0 ? { value: best[0][0], score: best[0][1], margin: best[0][1] - best[1][1] } : { value: 'other', score: 0, margin: 0 };
}

export function matchKO(text, subject) {
  const flat = simp(text).replace(/\s/g, '');
  const out = [];
  for (const [ko, r] of Object.entries(KO_RULES)) {
    const strong = r.strong.filter((w) => flat.includes(w)), weak = r.weak.filter((w) => flat.includes(w));
    const score = 2 * strong.length + weak.length + (subject === r.subject ? 1 : 0);
    if (strong.length && score >= 3) out.push({ ko, course: r.course, score, evidence: [...strong, ...weak] });
  }
  return out.sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------- monotonic: the student's function and claims
export function fitFamily(sides) {
  // sides from checkFormula's reading: f(x) = expr
  const rhs = sides[1];
  const f = (x) => evaluate(rhs, { x });
  try {
    const c = f(0), p1 = f(1), m1 = f(-1);
    const a = (p1 + m1 - 2 * c) / 2, b = (p1 - m1) / 2;
    const ok = [2, -3, 0.5].every((x) => Math.abs(f(x) - (a * x * x + b * x + c)) < 1e-9);
    if (ok && Math.abs(a) > 1e-9) return { fn: 'quad', a, hh: -b / (2 * a), k: c - (b * b) / (4 * a), show: 'quad' };
    if (ok && Math.abs(b - 0) > 1e-9 && Math.abs(c - 1) < 1e-9) return { fn: 'lin', kk: b, show: 'lin' };
  } catch { /* f(0) undefined: try 1/x */ }
  try { if ([1, 2, -0.5, 3].every((x) => Math.abs(f(x) - 1 / x) < 1e-9)) return { fn: 'inv' }; } catch { /* no */ }
  try { if ([1, 2, -0.5, 3, 0].every((x) => Math.abs(f(x) - Math.abs(x - 1)) < 1e-9)) return { fn: 'abs' }; } catch { /* no */ }
  try { if ([1, 2, -0.5, 3, 0].every((x) => Math.abs(f(x) - x ** 3 / 4) < 1e-9)) return { fn: 'cube' }; } catch { /* no */ }
  return null;
}

const INF = 1e6;
export function parseClaims(text) {
  // 「在(-∞,1)上单调递减」「递增区间(-∞,2)」「在(0,+∞)上单调递减」
  const t = text.replace(/\s/g, '').replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[，]/g, ',').replace(/[−–]/g, '-');
  const out = [];
  const iv = /([(\[])(-?∞|-?\+?\d+(?:\.\d+)?)?,(\+?∞|-?\d+(?:\.\d+)?)([)\]])/g;
  let m;
  while ((m = iv.exec(t))) {
    if (m[2] === undefined) continue;
    const num = (s) => (/∞/.test(s) ? (s.startsWith('-') ? -INF : INF) : +s);
    const after = t.slice(m.index - 8, m.index + m[0].length + 8);
    const dir = /递增|增函数|单调增/.test(after) ? 'up' : /递减|减函数|单调减/.test(after) ? 'down' : null;
    if (dir) out.push({ lo: num(m[2]), hi: num(m[3]), dir, raw: m[0] });
  }
  return out;
}

// ---------------------------------------------------------------- the whole page
export function organize(lines, { judge } = {}) {
  const all = lines.map((l) => l.text).join('\n');
  const subject = guessSubject(all);
  const heading = lines.find((l) => l.kind === 'heading');
  const kps = [];
  const formulas = [];
  lines.forEach((l, i) => {
    if (l.kind === 'heading') return;
    const kp = { id: `k${i + 1}`, line: l.n, kind: l.kind, text: l.text, origin: 'recognized', conf: +l.conf.toFixed(3), check: null, flags: [] };
    if (l.kind === 'formula' || (l.kind === 'value' && /=/.test(l.text) && /[a-zA-Z]=/.test(l.text) && !/[一-鿿]/.test(l.text))) {
      kp.check = checkFormula(l.text, subject.value);
      if (kp.check.reading) formulas.push({ text: l.text, reading: kp.check.reading, kp });
    } else if (l.kind === 'equation') kp.check = checkEquation(l.text);
    else if (l.kind === 'value') kp.check = checkValue(l.text);
    if (l.frags?.length) kp.flags.push({ code: 'fragments', msg: `旁边还有 ${l.frags.length} 处零散字符（${l.frags.map((f) => f.text).join(' ')}），可能是分式或上下标没读全` });
    const formal = ['formula', 'equation', 'value', 'example'].includes(l.kind);
    if (l.conf < (formal ? 0.92 : 0.85)) kp.flags.push({ code: 'low_conf', msg: '这一行字迹不太清楚，请对照原图' });
    kps.push(kp);
  });
  for (const kp of kps) if (kp.kind === 'example') kp.check = checkExample(kp.text, formulas.filter((f) => f.kp.check?.status !== 'mismatch'));
  // monotonic claims are checked against the student's own f(x)
  const def = formulas.find((f) => f.kp.check.status === 'definition' && f.reading[0][0] === 'call');
  const fam = def ? fitFamily(def.reading) : null;
  if (fam && judge) {
    for (const kp of kps) {
      const claims = parseClaims(kp.text);
      if (!claims.length) continue;
      const res = claims.map((c) => {
        const lo = c.lo === -INF ? -50 : c.lo, hi = c.hi === INF ? 50 : c.hi;
        const j = judge({ ...defaults(fam), lo: fam.fn === 'inv' && lo === 0 ? 1e-6 : lo, hi: fam.fn === 'inv' && hi === 0 ? -1e-6 : hi });
        const want = c.dir === 'up' ? '严格递增' : '严格递减';
        return { ...c, verdict: j.verdict, ok: j.verdict === want };
      });
      kp.check = res.every((r) => r.ok)
        ? { status: 'verified', reason: `按你笔记里的 ${def.text} 推理，${res.map((r) => r.raw + (r.dir === 'up' ? '上递增' : '上递减')).join('、')}成立` }
        : { status: 'mismatch', reason: res.filter((r) => !r.ok).map((r) => `${r.raw}：程序判断为「${r.verdict}」`).join('；') };
    }
  }
  const ko = matchKO(all, subject.value);
  const needsLook = kps.filter((k) => ['mismatch', 'unreadable'].includes(k.check?.status) || k.flags.length);
  return {
    subject: { value: subject.value, origin: 'organized', margin: subject.margin },
    chapter: heading ? { text: heading.text, origin: 'recognized', line: heading.n } : null,
    knowledge: kps,
    supplied: kps.filter((k) => k.check?.supplied).map((k) => ({ for: k.id, text: k.check.supplied.text, source: k.check.supplied.source, origin: 'supplied' })),
    objects: ko,
    function: fam ? { from: def.kp.id, ...fam } : null,
    review: review(kps),
    toCheck: needsLook.map((k) => k.id),
  };
}

export function defaults(fam) {
  return { fn: fam.fn, a: fam.a ?? 1, hh: fam.hh ?? 0, k: fam.k ?? 0, kk: fam.kk ?? 0.5 };
}

// ---------------------------------------------------------------- review (Level 2): only from KPs the program did not reject
export function review(kps) {
  const ok = (k) => !k.flags.length && !['mismatch', 'unreadable'].includes(k.check?.status);
  const qs = [];
  for (const k of kps.filter(ok)) {
    const t = k.text.replace(/\s+/g, ' ').trim();
    if (k.kind === 'definition') {
      const m = t.match(/^(.*?)(叫做?|称为|称作)(.+?)$/);
      if (m && m[3].length <= 12) qs.push({ type: 'cloze', q: `${m[1]}${m[2]}＿＿＿`, a: m[3], from: [k.id] });
      else qs.push({ type: 'recall', q: `用自己的话复述：${t.slice(0, 8)}……`, a: t, from: [k.id] });
    } else if (k.kind === 'formula' && k.check?.status === 'verified') {
      const lhs = t.split('=')[0];
      qs.push({ type: 'formula', q: `写出 ${lhs} 的表达式`, a: t, from: [k.id] });
    } else if (k.kind === 'pitfall') {
      qs.push({ type: 'judge', q: `易错点：${t}`, a: '回想课上的例子，说出为什么', from: [k.id] });
    } else if (k.kind === 'question') {
      qs.push({ type: 'open', q: t, a: null, from: [k.id] });
    } else if (k.kind === 'example' && k.check?.status === 'verified') {
      qs.push({ type: 'redo', q: `不看笔记重做：${t.replace(/^例\s*/, '')}`, a: k.check.reason, from: [k.id] });
    }
  }
  return qs;
}
