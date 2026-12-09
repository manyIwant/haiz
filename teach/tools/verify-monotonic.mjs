// Checks judge() (js/ko/monotonic-exact.js) on fixed edge cases and on many random intervals,
// and cross-checks every strict verdict against dense sampling of f on I.
// usage: node tools/verify-monotonic.mjs   (exit 1 on any failure)
//
// The sampling here is only a consistency check of the closed-form reasoning: sampling can
// refute a "严格递增" verdict (one decreasing pair is a counter-example), it can never prove one.
import { judge, WAVE_BETA, waveCriticalPoints } from '../js/ko/monotonic-exact.js';
import { FUNCS } from '../js/ko/monotonic.js';

let bad = 0, n = 0;
const fail = (m) => { bad++; console.log('✗ ' + m); };
const S = (o) => ({ fn: 'quad', a: 1, hh: 1, k: -1, kk: 0.5, ...o });

// ---------------------------------------------------------------- fixed cases
const cases = [
  // quadratic: vertex vs interval, sign of a, endpoint exactly at the vertex
  [S({ lo: 1, hi: 3.5 }), '严格递增'],
  [S({ lo: -3, hi: 1 }), '严格递减'],          // right end = vertex
  [S({ lo: 1, hi: 2 }), '严格递增'],           // left end = vertex
  [S({ lo: -3, hi: 3.5 }), '不单调'],
  [S({ lo: 0.9, hi: 1.1 }), '不单调'],
  [S({ a: -0.8, lo: -3, hi: 1 }), '严格递增'],
  [S({ a: -0.8, lo: 1, hi: 3 }), '严格递减'],
  [S({ a: -0.8, lo: 0, hi: 3 }), '不单调'],
  [S({ a: 0, lo: -1, hi: 1 }), '常函数'],
  [S({ a: 1, hh: 0, k: 0, lo: 0, hi: 3.5 }), '严格递增'],   // the proof node: x² on [0, 3.5]
  [S({ a: 1, hh: 0, k: 0, lo: -1, hi: 3.5 }), '不单调'],
  // linear incl. k = 0
  [S({ fn: 'lin', kk: 0.5, lo: -4, hi: 4 }), '严格递增'],
  [S({ fn: 'lin', kk: -0.05, lo: -4, hi: 4 }), '严格递减'],
  [S({ fn: 'lin', kk: 0, lo: -4, hi: 4 }), '常函数'],
  // 1/x: the hole at 0
  [S({ fn: 'inv', lo: 0.3, hi: 3.8 }), '严格递减'],
  [S({ fn: 'inv', lo: -3.8, hi: -0.3 }), '严格递减'],
  [S({ fn: 'inv', lo: -3.8, hi: 3.8 }), '区间含无定义点'],
  [S({ fn: 'inv', lo: 0, hi: 3 }), '区间含无定义点'],
  [S({ fn: 'inv', lo: -3, hi: 0 }), '区间含无定义点'],
  [S({ fn: 'inv', lo: -0.1, hi: 0.1 }), '区间含无定义点'],
  // x³/4: strict through the flat point
  [S({ fn: 'cube', lo: -1, hi: 1 }), '严格递增'],
  [S({ fn: 'cube', lo: 0, hi: 0.2 }), '严格递增'],
  // |x − 1|: interval touching the kink
  [S({ fn: 'abs', lo: -2, hi: 1 }), '严格递减'],
  [S({ fn: 'abs', lo: 1, hi: 3 }), '严格递增'],
  [S({ fn: 'abs', lo: -2, hi: 3 }), '不单调'],
  [S({ fn: 'abs', lo: 0.99, hi: 1.01 }), '不单调'],
  // x − 0.9 sin 2x: exact critical points ±β + kπ
  [S({ fn: 'wave', lo: -4, hi: 4 }), '不单调'],
  [S({ fn: 'wave', lo: WAVE_BETA, hi: Math.PI - WAVE_BETA }), '严格递增'],   // both ends critical
  [S({ fn: 'wave', lo: -WAVE_BETA, hi: WAVE_BETA }), '严格递减'],
  [S({ fn: 'wave', lo: 0.5, hi: 2.6 }), '严格递增'],
  [S({ fn: 'wave', lo: 0.4, hi: 2.6 }), '不单调'],
  [S({ fn: 'wave', lo: -0.3, hi: 0.3 }), '严格递减'],
];
for (const [s, want] of cases) {
  n++;
  const r = judge(s);
  if (r.verdict !== want) fail(`${s.fn} [${s.lo}, ${s.hi}] a=${s.a} k=${s.kk}: got ${r.verdict}, want ${want} — ${r.reason}`);
  if (r.strict !== (want === '严格递增' || want === '严格递减')) fail(`${s.fn} [${s.lo}, ${s.hi}]: strict flag ${r.strict}`);
  if (!r.reason || /[a-z]{6,}/.test(r.reason.replace(/arccos/g, ''))) fail(`${s.fn}: reason missing or not Chinese: ${r.reason}`);
}
console.log(`fixed cases: ${cases.length}`);

// critical points of the wave really are zeros of f′ and f′ changes sign there
for (const c of waveCriticalPoints(-10, 10)) {
  n++;
  const d = (x) => 1 - 1.8 * Math.cos(2 * x);
  if (Math.abs(d(c)) > 1e-12) fail(`wave: f′(${c}) = ${d(c)}`);
  if (Math.sign(d(c - 1e-6)) === Math.sign(d(c + 1e-6))) fail(`wave: no sign change at ${c}`);
}
console.log(`wave critical points in [−10, 10]: ${waveCriticalPoints(-10, 10).length}, β = ${WAVE_BETA.toFixed(12)}`);

// ---------------------------------------------------------------- random cross-check
// Dense sampling (2000 points, consecutive differences). For a strict verdict every consecutive
// difference must have the claimed sign; for 不单调 both signs must appear in a dense enough grid
// unless a piece is shorter than the grid can resolve; for pieces, each piece is checked the same way.
function sampleSigns(F, lo, hi, N = 2000) {
  let up = 0, down = 0, flat = 0, undef = 0;
  let prev = F(lo);
  for (let i = 1; i <= N; i++) {
    const y = F(lo + ((hi - lo) * i) / N);
    const d = y - prev;
    if (!isFinite(d)) undef++; else if (d > 0) up++; else if (d < 0) down++; else flat++;
    prev = y;
  }
  return { up, down, flat, undef };
}
let rnd = 12345;
const rand = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a, b, step) => Math.round((a + rand() * (b - a)) / step) * step;
let checked = 0, skippedTiny = 0;
const tally = {};
for (let t = 0; t < 6000; t++) {
  const fn = ['quad', 'inv', 'cube', 'abs', 'lin', 'wave'][t % 6];
  let lo = pick(-4, 3.8, 0.1), hi = pick(-3.8, 4, 0.1);
  if (hi <= lo + 0.15) continue;
  lo = +lo.toFixed(1); hi = +hi.toFixed(1);
  const s = S({ fn, lo, hi, a: +pick(-2, 2, 0.05).toFixed(2), hh: +pick(-3, 3, 0.1).toFixed(1), k: 0, kk: +pick(-2, 2, 0.05).toFixed(2) });
  const F = (x) => FUNCS[fn].f(x, s);
  const r = judge(s);
  n++; checked++;
  tally[r.verdict] = (tally[r.verdict] || 0) + 1;
  // pieces tile I exactly
  if (r.pieces[0].lo !== lo || r.pieces[r.pieces.length - 1].hi !== hi) fail(`${fn} [${lo}, ${hi}]: pieces do not cover I`);
  for (let i = 1; i < r.pieces.length; i++) if (r.pieces[i].lo !== r.pieces[i - 1].hi) fail(`${fn} [${lo}, ${hi}]: pieces not contiguous`);
  if (r.verdict === '区间含无定义点') {
    if (fn !== 'inv' || lo > 0 || hi < 0) fail(`${fn} [${lo}, ${hi}]: 区间含无定义点 without 0 inside`);
    continue;
  }
  if (fn === 'inv' && lo <= 0 && hi >= 0) fail(`inv [${lo}, ${hi}]: 0 in I but verdict ${r.verdict}`);
  // each piece is strictly monotonic in its direction (sampled check: refutation only)
  for (const p of r.pieces) {
    const g = sampleSigns(F, p.lo, p.hi);
    if (p.dir === 'up' && (g.down || g.flat || g.undef)) fail(`${fn} [${lo}, ${hi}] piece [${p.lo}, ${p.hi}] up but sampled ${JSON.stringify(g)}`);
    if (p.dir === 'down' && (g.up || g.flat || g.undef)) fail(`${fn} [${lo}, ${hi}] piece [${p.lo}, ${p.hi}] down but sampled ${JSON.stringify(g)}`);
    if (p.dir === 'flat' && (g.up || g.down)) fail(`${fn} [${lo}, ${hi}] flat but sampled ${JSON.stringify(g)}`);
  }
  if (r.verdict === '不单调') {
    // a counter-example pair from the pieces: the turning point against the two ends
    const tp = r.pieces[0].hi, y0 = F(lo), y1 = F(tp), y2 = F(r.pieces[1].hi);
    const first = r.pieces[0].dir, second = r.pieces[1].dir;
    if (first === second) fail(`${fn} [${lo}, ${hi}]: adjacent pieces with the same direction`);
    const ok = first === 'down' ? y1 < y0 && y2 > y1 : y1 > y0 && y2 < y1;
    if (!ok) fail(`${fn} [${lo}, ${hi}]: no counter-example at the turning point ${tp}`);
  }
}
console.log(`random intervals: ${checked} (${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join('，')})`);

// the old 90-point grid (analyse() before this fix) can be fooled: intervals where every grid pair
// rises, so the grid would have said "单调递增", while judge() finds the short decreasing piece
function grid90(s) {
  const F = (x) => FUNCS[s.fn].f(x, s);
  let up = 0, down = 0; const N = 90;
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
    const d = F(s.lo + ((s.hi - s.lo) * j) / (N - 1)) - F(s.lo + ((s.hi - s.lo) * i) / (N - 1));
    if (d > 1e-9) up++; else if (d < -1e-9) down++;
  }
  return down === 0 && up > 0 ? '单调递增' : up === 0 && down > 0 ? '单调递减' : '不单调';
}
for (const s of [S({ lo: 0.995, hi: 3 }), S({ fn: 'wave', lo: +(WAVE_BETA - 0.002).toFixed(4), hi: 2.6 })]) {
  const r = judge(s);
  n++;
  console.log(`grid vs exact on ${s.fn} [${s.lo}, ${s.hi}]: 90-point grid says ${grid90(s)}; judge() says ${r.verdict}（${r.pieces.map((p) => `[${p.lo.toFixed(4)}, ${p.hi.toFixed(4)}] ${p.dir}`).join(' · ')}）`);
  if (r.verdict !== '不单调') fail(`${s.fn} [${s.lo}, ${s.hi}] should be 不单调`);
}

console.log(bad ? `${bad} failures in ${n} checks` : `all ${n} checks passed`);
process.exit(bad ? 1 : 0);
