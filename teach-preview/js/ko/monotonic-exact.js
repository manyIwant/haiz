// Monotonicity · strict interval judgement.
//
// judge(s) decides whether FUNCS[s.fn] is monotonic on the closed interval I = [s.lo, s.hi] by
// closed-form reasoning about each family — vertex, sign of the slope, the hole of 1/x, the kink of
// |x − 1|, the exact zeros of the derivative of x − 0.9 sin 2x. No sampling is involved: the sampled
// pair map in monotonic.js is a visualisation only, the verdict text comes from here.
//
// Returns { verdict, strict, pieces: [{ lo, hi, dir, open? }], reason }
//   verdict  '严格递增' | '严格递减' | '常函数' | '不单调' | '区间含无定义点'
//   strict   true only for 严格递增 / 严格递减 (the textbook's 单调递增 / 单调递减)
//   pieces   maximal sub-intervals of I on which f is strictly monotonic (dir 'up' | 'down'), or
//            'flat' for a constant; open: 'lo' | 'hi' marks an end that is excluded (the hole of 1/x)
//   reason   one Chinese sentence a teacher can read aloud
//
// Interval ends are compared exactly as given (an end that equals the vertex counts as the vertex).

const f2 = (v) => {
  const r = Math.round(v * 100) / 100;
  return (Object.is(r, -0) ? 0 : r).toString().replace('-', '−');
};
const iv = (lo, hi) => `[${f2(lo)}, ${f2(hi)}]`;
const DIR = { up: '递增', down: '递减', flat: '不变' };

// x − 0.9 sin 2x: f′(x) = 1 − 1.8 cos 2x. f′ < 0 ⇔ cos 2x > 1/1.8 ⇔ x ∈ (kπ − β, kπ + β), β = arccos(1/1.8)/2.
export const WAVE_BETA = Math.acos(1 / 1.8) / 2;
export function waveCriticalPoints(lo, hi) {
  const out = [];
  for (let k = Math.floor((lo - WAVE_BETA) / Math.PI) - 1; k * Math.PI - WAVE_BETA <= hi + Math.PI; k++) {
    for (const c of [k * Math.PI - WAVE_BETA, k * Math.PI + WAVE_BETA]) if (c > lo && c < hi) out.push(c);
  }
  return out.sort((a, b) => a - b);
}
const waveDeriv = (x) => 1 - 1.8 * Math.cos(2 * x);

// split [lo, hi] at the given interior turning points; dirOf(mid) gives the direction of each piece
function split(lo, hi, cuts, dirOf) {
  const pts = [lo, ...cuts.filter((c) => c > lo && c < hi), hi];
  const pieces = [];
  for (let i = 0; i < pts.length - 1; i++) pieces.push({ lo: pts[i], hi: pts[i + 1], dir: dirOf((pts[i] + pts[i + 1]) / 2) });
  return pieces;
}
function monotone(dir, pieces, reason) {
  return { verdict: dir === 'up' ? '严格递增' : '严格递减', strict: true, pieces, reason };
}
function notMonotone(pieces, reason) {
  return { verdict: '不单调', strict: false, pieces, reason };
}
const pieceText = (pieces) => pieces.map((p) => `在 ${iv(p.lo, p.hi)} 上${DIR[p.dir]}`).join('，');

export function judge(s) {
  const lo = +s.lo, hi = +s.hi;
  if (!(lo < hi)) throw new Error(`judge: need lo < hi, got [${lo}, ${hi}]`);
  const I = iv(lo, hi);
  switch (s.fn) {
    case 'quad': {
      const a = +s.a, h = +s.hh;
      if (a === 0) return { verdict: '常函数', strict: false, pieces: [{ lo, hi, dir: 'flat' }], reason: `a = 0 时 f(x) = ${f2(s.k)} 是常函数：总有 f(x₁) = f(x₂)，所以它在 ${I} 上同时是非严格递增（不减）和非严格递减（不增），但不是严格递增或严格递减（教材意义下的单调递增、递减）。` };
      const left = a > 0 ? 'down' : 'up', right = a > 0 ? 'up' : 'down';
      const shape = a > 0 ? '开口向上' : '开口向下';
      if (hi <= h) return monotone(left, [{ lo, hi, dir: left }], `抛物线${shape}，顶点横坐标 h = ${f2(h)}，区间 ${I} 整个在顶点左侧（含端点），所以严格${DIR[left]}。`);
      if (lo >= h) return monotone(right, [{ lo, hi, dir: right }], `抛物线${shape}，顶点横坐标 h = ${f2(h)}，区间 ${I} 整个在顶点右侧（含端点），所以严格${DIR[right]}。`);
      const pieces = [{ lo, hi: h, dir: left }, { lo: h, hi, dir: right }];
      return notMonotone(pieces, `顶点 h = ${f2(h)} 在区间 ${I} 内部：${pieceText(pieces)}，所以在整个区间上不单调。`);
    }
    case 'lin': {
      const k = +s.kk;
      if (k > 0) return monotone('up', [{ lo, hi, dir: 'up' }], `k = ${f2(k)} > 0：x₁ < x₂ 时 f(x₂) − f(x₁) = k(x₂ − x₁) > 0，所以在 ${I} 上严格递增。`);
      if (k < 0) return monotone('down', [{ lo, hi, dir: 'down' }], `k = ${f2(k)} < 0：x₁ < x₂ 时 f(x₂) − f(x₁) = k(x₂ − x₁) < 0，所以在 ${I} 上严格递减。`);
      return { verdict: '常函数', strict: false, pieces: [{ lo, hi, dir: 'flat' }], reason: `k = 0 时 f(x) = 1 是常函数：总有 f(x₁) = f(x₂)，所以它在 ${I} 上同时是非严格递增（不减）和非严格递减（不增），但不是严格递增或严格递减（教材意义下的单调递增、递减）。` };
    }
    case 'inv': {
      if (lo < 0 && hi > 0) {
        const pieces = [{ lo, hi: 0, dir: 'down', open: 'hi' }, { lo: 0, hi, dir: 'down', open: 'lo' }];
        return { verdict: '区间含无定义点', strict: false, pieces, reason: `0 不在 1/x 的定义域内，${I} 不是定义域的子集，不能谈它在 ${I} 上的单调性；它在 [${f2(lo)}, 0) 和 (0, ${f2(hi)}] 上各自严格递减，但合起来不递减（例如 f(−1) = −1 < f(1) = 1）。` };
      }
      if (lo === 0 || hi === 0) {
        const pieces = [lo === 0 ? { lo, hi, dir: 'down', open: 'lo' } : { lo, hi, dir: 'down', open: 'hi' }];
        const half = lo === 0 ? `(0, ${f2(hi)}]` : `[${f2(lo)}, 0)`;
        return { verdict: '区间含无定义点', strict: false, pieces, reason: `端点 0 不在 1/x 的定义域内，闭区间 ${I} 不是定义域的子集；去掉 0 后，在 ${half} 上严格递减。` };
      }
      const side = hi < 0 ? '(−∞, 0)' : '(0, +∞)';
      return monotone('down', [{ lo, hi, dir: 'down' }], `${I} ⊆ ${side}：x₁ < x₂ 同号时 f(x₁) − f(x₂) = (x₂ − x₁)/(x₁x₂) > 0，所以严格递减。`);
    }
    case 'cube':
      return monotone('up', [{ lo, hi, dir: 'up' }], `x₁ < x₂ 时 x₂³ − x₁³ = (x₂ − x₁)(x₁² + x₁x₂ + x₂²) > 0，所以 x³/4 在 ${I} 上严格递增${lo <= 0 && hi >= 0 ? '；在 x = 0 处图像变平（导数为 0），但仍是严格递增' : ''}。`);
    case 'abs': {
      if (hi <= 1) return monotone('down', [{ lo, hi, dir: 'down' }], `x ≤ 1 时 |x − 1| = 1 − x，区间 ${I} 在折点 x = 1 左侧（含端点），所以严格递减。`);
      if (lo >= 1) return monotone('up', [{ lo, hi, dir: 'up' }], `x ≥ 1 时 |x − 1| = x − 1，区间 ${I} 在折点 x = 1 右侧（含端点），所以严格递增。`);
      const pieces = [{ lo, hi: 1, dir: 'down' }, { lo: 1, hi, dir: 'up' }];
      return notMonotone(pieces, `折点 x = 1 在区间 ${I} 内部：${pieceText(pieces)}，所以不单调。`);
    }
    case 'wave': {
      const cuts = waveCriticalPoints(lo, hi);
      const pieces = split(lo, hi, cuts, (m) => (waveDeriv(m) > 0 ? 'up' : 'down'));
      const how = `（选学，用导数）f′(x) = 1 − 1.8 cos 2x，零点为 x = kπ ± ${f2(WAVE_BETA)}（即 ±½ arccos(1/1.8) + kπ）`;
      if (pieces.length === 1) return monotone(pieces[0].dir, pieces, `${how}，区间 ${I} 内部没有零点，f′ 在其中保持${pieces[0].dir === 'up' ? '正' : '负'}号，所以严格${DIR[pieces[0].dir]}。`);
      return notMonotone(pieces, `${how}，区间 ${I} 内部有 ${cuts.length} 个零点使 f′ 变号：${pieceText(pieces)}，所以不单调。`);
    }
    default:
      throw new Error(`judge: unknown function ${s.fn}`);
  }
}
