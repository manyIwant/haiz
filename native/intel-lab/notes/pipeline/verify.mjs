// HAIZ Notes · verify: formulas, chemical equations, values and worked examples are checked by
// programs, never by a model. Every check returns a status the student can see:
//   verified    the program confirmed it (identity holds, matches a standard form, atoms balance, numbers agree)
//   consistent  units agree, but there is no standard form to compare with
//   mismatch    the program found a contradiction — the line is shown with the reason, never auto-corrected
//   unreadable  the recognised text could not be parsed; the student is asked to look at the photo
//   unchecked   nothing to check against
// When a mismatch has an obvious standard form, that form is offered as `supplied` (labelled 系统补充).

// ---------------------------------------------------------------- tokens and parsing
const FUN = new Set(['sin', 'cos', 'tan', 'ln', 'lg', 'log', 'sqrt']);
const GREEK = 'αβγδθλμπρσφωΔΩ';

export function prepFormula(s) {
  return String(s)
    .replace(/\$/g, '').replace(/\s+/g, '')
    .replace(/⁻¹/g, '^-1')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => '^' + '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c))
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (c) => '_' + '₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).replace(/[ₙ]/g, '_n')
    .replace(/[×·∙]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/（/g, '(').replace(/）/g, ')').replace(/＝/g, '=')
    .replace(/½/g, '(1/2)');
}

// returns a list of alternative token streams: a letter followed by a bare digit is either a subscript
// (v0, x1) or a power (t2 = t²). Both readings are kept and the checks decide.
export function tokenize(s) {
  const base = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\d/.test(c)) { const m = s.slice(i).match(/^\d+(\.\d+)?/); base.push({ t: 'num', v: +m[0] }); i += m[0].length; continue; }
    const fn = [...FUN].find((f) => s.startsWith(f, i));
    if (fn) { base.push({ t: 'fn', v: fn }); i += fn.length; continue; }
    if (/[A-Za-z]/.test(c) || GREEK.includes(c)) {
      let name = c; i++;
      if ((c === 'a' || c === 'S') && s[i] === 'n' && s[i + 1] !== '(' && /a_?1/.test(s)) { base.push({ t: 'id', v: c + 'n' }); i++; continue; }
      if (c === 'Δ' && /[A-Za-z]/.test(s[i] || '')) { name += s[i]; i++; }
      if (s[i] === '_') { const m = s.slice(i + 1).match(/^(\{[^}]*\}|[0-9a-z])/); if (m) { name += m[0].replace(/[{}]/g, ''); i += 1 + m[0].length; } base.push({ t: 'id', v: name }); continue; }
      const d = s.slice(i).match(/^\d/);
      if (d && s[i + 1] !== '.') { base.push({ t: 'amb', id: name, d: d[0] }); i += 1; continue; }
      base.push({ t: 'id', v: name }); continue;
    }
    if ('+-*/^=(),|√'.includes(c)) { base.push({ t: 'op', v: c }); i++; continue; }
    return null; // a character we do not understand
  }
  const ambs = base.filter((x) => x.t === 'amb').length;
  if (ambs > 5) return null;
  const alts = [];
  for (let m = 0; m < 1 << ambs; m++) {
    const out = []; let k = 0;
    for (const x of base) {
      if (x.t !== 'amb') { out.push(x); continue; }
      if (m >> k++ & 1) out.push({ t: 'id', v: x.id }, { t: 'op', v: '^' }, { t: 'num', v: +x.d });
      else out.push({ t: 'id', v: x.id + x.d });
    }
    alts.push(out);
  }
  return alts;
}

// Pratt parser with implicit multiplication. AST: ['n',v] ['s',name] ['+',a,b] ['-',a,b] ['*',a,b] ['/',a,b] ['^',a,b] ['neg',a] ['fn',name,a] ['call',name,a] ['abs',a]
export function parse(tokens) {
  let p = 0;
  const peek = () => tokens[p], next = () => tokens[p++];
  const isStart = (t) => t && (t.t === 'num' || t.t === 'id' || t.t === 'fn' || (t.t === 'op' && (t.v === '(' || t.v === '√' || t.v === '|')));
  function primary() {
    const t = next();
    if (!t) throw new Error('end');
    if (t.t === 'num') return ['n', t.v];
    if (t.t === 'id') {
      if (/^[fgF]$/.test(t.v) && peek()?.v === '(' && tokens[p + 1]?.v === 'x' && tokens[p + 2]?.v === ')') { next(); const a = expr(); if (next()?.v !== ')') throw new Error(')'); return ['call', t.v, a]; }
      return ['s', t.v];
    }
    if (t.t === 'fn') {
      let pw = null;
      if (peek()?.v === '^') { next(); pw = unary(); }
      const a = peek()?.v === '(' ? (next(), (() => { const e = expr(); if (next()?.v !== ')') throw new Error(')'); return e; })()) : power();
      const f = ['fn', t.v, a];
      return pw ? ['^', f, pw] : f;
    }
    if (t.v === '(') { const e = expr(); if (next()?.v !== ')') throw new Error(')'); return e; }
    if (t.v === '|') { const e = expr(); if (next()?.v !== '|') throw new Error('|'); return ['abs', e]; }
    if (t.v === '√') return ['fn', 'sqrt', power()];
    throw new Error('unexpected ' + t.v);
  }
  function power() { let a = primary(); while (peek()?.v === '^') { next(); a = ['^', a, unary()]; } return a; }
  function unary() { if (peek()?.v === '-') { next(); return ['neg', unary()]; } if (peek()?.v === '+') { next(); return unary(); } return power(); }
  function term() {
    let a = unary();
    for (;;) {
      const t = peek();
      if (t?.v === '*' || t?.v === '/') { next(); a = [t.v, a, unary()]; }
      else if (isStart(t) && !(t.t === 'op' && t.v === '|' && false)) {
        if (t.t === 'op' && t.v === '|') break; // a closing bar, not a new factor
        a = ['*', a, power()];
      } else return a;
    }
  }
  function expr() { let a = term(); while (peek()?.v === '+' || peek()?.v === '-') { const o = next().v; a = [o, a, term()]; } return a; }
  const sides = [expr()];
  while (peek()?.v === '=') { next(); sides.push(expr()); }
  if (p !== tokens.length) throw new Error('trailing');
  return sides;
}

export function symbols(ast, acc = new Set()) {
  if (!Array.isArray(ast)) return acc;
  if (ast[0] === 's') acc.add(ast[1]);
  else if (ast[0] === 'call') { acc.add(ast[1] + '()'); symbols(ast[2], acc); }
  else for (const x of ast.slice(1)) if (Array.isArray(x)) symbols(x, acc);
  return acc;
}

export function evaluate(ast, env) {
  const E = (a) => evaluate(a, env);
  switch (ast[0]) {
    case 'n': return ast[1];
    case 's': if (!(ast[1] in env)) throw new Error('unbound ' + ast[1]); return env[ast[1]];
    case '+': return E(ast[1]) + E(ast[2]);
    case '-': return E(ast[1]) - E(ast[2]);
    case '*': return E(ast[1]) * E(ast[2]);
    case '/': return E(ast[1]) / E(ast[2]);
    case '^': return Math.pow(E(ast[1]), E(ast[2]));
    case 'neg': return -E(ast[1]);
    case 'abs': return Math.abs(E(ast[1]));
    case 'call': return env[ast[1] + '()'](E(ast[2]));
    case 'fn': { const v = E(ast[2]); return { sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, lg: Math.log10, log: Math.log10, sqrt: Math.sqrt }[ast[1]](v); }
  }
  throw new Error('op ' + ast[0]);
}

// ---------------------------------------------------------------- dimensions [L, M, T, I, N]
const D = (L = 0, M = 0, T = 0, I = 0, N = 0) => [L, M, T, I, N];
const DIMS = {
  physics: { v: D(1, 0, -1), v0: D(1, 0, -1), vt: D(1, 0, -1), u: D(1, 0, -1), a: D(1, 0, -2), g: D(1, 0, -2), t: D(0, 0, 1), T: D(0, 0, 1),
    h: D(1), x: D(1), s: D(1), Δx: D(1), l: D(1), d: D(1), F: D(1, 1, -2), G: D(1, 1, -2), m: D(0, 1), I: D(0, 0, 0, 1),
    U: D(2, 1, -3, -1), R: D(2, 1, -3, -2), W: D(2, 1, -2), E: D(2, 1, -2), P: D(2, 1, -3), ρ: D(-3, 1), p: D(-1, 1, -2) },
  chemistry: { n: D(0, 0, 0, 0, 1), m: D(0, 1), M: D(0, 1, 0, 0, -1), N: D(), NA: D(0, 0, 0, 0, -1), c: D(-3, 0, 0, 0, 1), V: D(3) },
};
const same = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
function dim(ast, table) {
  const R = (a) => dim(a, table);
  switch (ast[0]) {
    case 'n': return D();
    case 's': if (!(ast[1] in table)) throw new Error('nodim'); return table[ast[1]];
    case '+': case '-': { const a = R(ast[1]), b = R(ast[2]); if (!same(a, b)) throw new Error('mixed'); return a; }
    case '*': { const a = R(ast[1]), b = R(ast[2]); return a.map((x, i) => x + b[i]); }
    case '/': { const a = R(ast[1]), b = R(ast[2]); return a.map((x, i) => x - b[i]); }
    case '^': { if (ast[2][0] !== 'n') throw new Error('nodim'); const a = R(ast[1]); return a.map((x) => x * ast[2][1]); }
    case 'neg': case 'abs': return R(ast[1]);
    case 'fn': if (ast[1] === 'sqrt') return R(ast[2]).map((x) => x / 2); return D();
  }
  throw new Error('nodim');
}

// ---------------------------------------------------------------- standard forms (the only "knowledge" the checker brings)
// target = expr: the program solves the standard form for one symbol, then tests the student's equation at random points.
export const KB = [
  { id: 'ff-v', subject: 'physics', show: 'v = gt', target: 'v', expr: 'g*t', ko: 'freefall' },
  { id: 'ff-h', subject: 'physics', show: 'h = ½gt²', target: 'h', expr: '(1/2)*g*t^2', ko: 'freefall' },
  { id: 'ff-v2', subject: 'physics', show: 'v² = 2gh', target: 'h', expr: 'v^2/(2*g)', ko: 'freefall' },
  { id: 'ff-dx', subject: 'physics', show: 'Δx = gT²', target: 'Δx', expr: 'g*T^2', ko: 'freefall' },
  { id: 'ua-v', subject: 'physics', show: 'v = v₀ + at', target: 'v', expr: 'v0+a*t' },
  { id: 'ua-x', subject: 'physics', show: 'x = v₀t + ½at²', target: 'x', expr: 'v0*t+(1/2)*a*t^2' },
  { id: 'ua-v2', subject: 'physics', show: 'v² − v₀² = 2ax', target: 'x', expr: '(v^2-v0^2)/(2*a)' },
  { id: 'n2', subject: 'physics', show: 'F = ma', target: 'F', expr: 'm*a' },
  { id: 'ohm', subject: 'physics', show: 'I = U/R', target: 'I', expr: 'U/R' },
  { id: 'mol', subject: 'chemistry', show: 'n = m/M', target: 'n', expr: 'm/M' },
  { id: 'ap-n', subject: 'math', show: 'aₙ = a₁ + (n − 1)d', target: 'an', expr: 'a1+(n-1)*d' },
  { id: 'ap-s', subject: 'math', show: 'Sₙ = n(a₁ + aₙ)/2', target: 'Sn', expr: 'n*(a1+an)/2' },
].map((k) => ({ ...k, ast: parse(tokenize(prepFormula(k.expr))[0])[0], vars: null }));
for (const k of KB) k.vars = new Set([k.target, ...symbols(k.ast)]);

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

// residual test: does lhs=rhs hold whenever the KB form holds?
function agreesWith(sides, k) {
  const r = rng(7);
  let ok = 0;
  for (let n = 0; n < 12; n++) {
    const env = {};
    for (const v of k.vars) if (v !== k.target) env[v] = 0.5 + 3 * r();
    env[k.target] = evaluate(k.ast, env);
    let L, Rr;
    try { L = evaluate(sides[0], env); Rr = evaluate(sides[1], env); } catch { return false; }
    if (!isFinite(L) || !isFinite(Rr)) continue;
    if (Math.abs(L - Rr) > 1e-6 * (1 + Math.abs(L) + Math.abs(Rr))) return false;
    ok++;
  }
  return ok >= 8;
}

function identityHolds(sides, vars) {
  const r = rng(11);
  let ok = 0;
  for (let n = 0; n < 12; n++) {
    const env = {};
    for (const v of vars) env[v] = 0.3 + 1.1 * r();
    let L, Rr;
    try { L = evaluate(sides[0], env); Rr = evaluate(sides[1], env); } catch { return false; }
    if (!isFinite(L) || !isFinite(Rr)) continue;
    if (Math.abs(L - Rr) > 1e-9 * (1 + Math.abs(L))) return false;
    ok++;
  }
  return ok >= 8;
}

/** check one formula line. text: as recognised. subject: guess for the page. */
export function checkFormula(text, subject) {
  let s = prepFormula(text);
  const label = s.match(/^[一-鿿]+[:：]?/);
  if (label) s = s.slice(label[0].length);
  s = s.replace(/[一-鿿].*$/, ''); // trailing words ("则…") are not part of the formula
  if (!s.includes('=')) return { status: 'unchecked', reason: '没有等号' };
  if (/[{}$]/.test(s) || (s.match(/\(/g) || []).length !== (s.match(/\)/g) || []).length) return { status: 'unreadable', reason: '括号或分式没有读完整' };
  const alts = tokenize(s);
  if (!alts) return { status: 'unreadable', reason: '有无法识别的符号' };
  const parsed = [];
  for (const toks of alts) { try { const sides = parse(toks); if (sides.length === 2) parsed.push(sides); } catch { /* try the next reading */ } }
  if (!parsed.length) return { status: 'unreadable', reason: '式子不完整' };
  // 1) a standard form with exactly the same symbols
  let near = null;
  for (const sides of parsed) {
    const vars = new Set([...symbols(sides[0]), ...symbols(sides[1])]);
    for (const k of KB) {
      if (k.vars.size !== vars.size || ![...vars].every((v) => k.vars.has(v))) continue;
      if (agreesWith(sides, k)) return { status: 'verified', reason: `与标准形式 ${k.show} 一致`, kb: k.id, reading: sides };
      near = near || { k, sides };
    }
  }
  // 2) a function definition: f(x)=… / y=…
  const onlyX = (sides) => [...symbols(sides[1])].every((v) => v === 'x');
  for (const sides of [...parsed.filter(onlyX), ...parsed]) {
    if (sides[0][0] === 'call' || (sides[0][0] === 's' && sides[0][1] === 'y')) return { status: 'definition', reason: '函数表达式', reading: sides };
  }
  // 3) identity (math): holds for random values of every symbol
  for (const sides of parsed) {
    const vars = new Set([...symbols(sides[0]), ...symbols(sides[1])]);
    if (subject === 'math' && [...vars].every((v) => !v.endsWith('()')) && identityHolds(sides, vars)) return { status: 'verified', reason: '恒等式：随机取值验算成立', reading: sides };
  }
  if (!near) {
    // same symbols once subscripts are ignored (v vs v₀): compare with the standard form, never accept it
    const strip = (v) => v.replace(/\d+$/, '');
    for (const sides of parsed) {
      const orig = new Set([...symbols(sides[0]), ...symbols(sides[1])]);
      const vars = new Set([...orig].map(strip));
      const k = KB.find((k) => { const kv = new Set([...k.vars].map(strip)); return kv.size === vars.size && [...vars].every((v) => kv.has(v)) && ![...k.vars].every((v) => orig.has(v)); });
      if (k) return { status: 'mismatch', reason: `和常见形式 ${k.show} 比，少了下标或系数`, supplied: { text: k.show, source: `HAIZ 公式表 ${k.id}` }, kb: k.id, reading: sides };
    }
  }
  if (near) return { status: 'mismatch', reason: `与常见形式 ${near.k.show} 不一致`, supplied: { text: near.k.show, source: `HAIZ 公式表 ${near.k.id}` }, kb: near.k.id, reading: near.sides };
  // 4) dimensions
  const table = DIMS[subject];
  if (table) {
    const vars = new Set(parsed.flatMap((sd) => [...symbols(sd[0]), ...symbols(sd[1])]));
    const odd = [...vars].filter((v) => !(v in table) && !v.endsWith('()'));
    if (odd.length && parsed.every((sd) => [...symbols(sd[0]), ...symbols(sd[1])].some((v) => !(v in table)))) return { status: 'unreadable', reason: `符号「${odd.join('、')}」在${subject === 'physics' ? '物理' : '化学'}公式里不常见，可能没读对` };
    let any = false;
    for (const sides of parsed) {
      try { if (same(dim(sides[0], table), dim(sides[1], table))) return { status: 'consistent', reason: '两边单位一致', reading: sides }; any = true; }
      catch (e) { if (e.message === 'mixed') any = true; }
    }
    if (any) return { status: 'mismatch', reason: '两边单位不一致' };
  }
  return { status: 'unchecked', reason: '没有可对照的标准形式', reading: parsed[0] };
}

// ---------------------------------------------------------------- chemistry
const ELEMENTS = new Set('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Ag Sn I Ba Pt Au Hg Pb'.split(' '));

function atoms(formula) {
  const out = {};
  const re = /([A-Z][a-z]?|\(|\))(\d*)/g;
  const stack = [out];
  let m, last = null;
  let pos = 0;
  while ((m = re.exec(formula))) {
    if (m.index !== pos) throw new Error('bad');
    pos = re.lastIndex;
    const n = m[2] ? +m[2] : 1;
    if (m[1] === '(') { stack.push({}); continue; }
    if (m[1] === ')') { const g = stack.pop(); for (const [k, v] of Object.entries(g)) stack.at(-1)[k] = (stack.at(-1)[k] || 0) + v * n; continue; }
    if (!ELEMENTS.has(m[1])) throw new Error('elem:' + m[1]);
    stack.at(-1)[m[1]] = (stack.at(-1)[m[1]] || 0) + n;
    last = m[1];
  }
  if (pos !== formula.length || stack.length !== 1 || !last) throw new Error('bad');
  return out;
}

export function checkEquation(text) {
  const s = prepFormula(text).replace(/_/g, '').replace(/[↑↓]/g, '').replace(/[一-鿿]+/g, '').replace(/\^?[+-]?\d*[+-]$/, '');
  const parts = s.split(/=+|→|->|==/).filter(Boolean);
  if (parts.length !== 2) return { status: 'unreadable', reason: '没有找到反应物和生成物' };
  const count = [{}, {}];
  try {
    parts.forEach((side, k) => side.split('+').forEach((term) => {
      const m = term.match(/^(\d*)(.+)$/);
      const c = m[1] ? +m[1] : 1;
      for (const [e, n] of Object.entries(atoms(m[2]))) count[k][e] = (count[k][e] || 0) + c * n;
    }));
  } catch (e) {
    const el = String(e.message).startsWith('elem:') ? String(e.message).slice(5) : null;
    return { status: 'unreadable', reason: el ? `「${el}」不是元素符号，可能没读对` : '化学式没有读完整' };
  }
  const els = new Set([...Object.keys(count[0]), ...Object.keys(count[1])]);
  const off = [...els].filter((e) => (count[0][e] || 0) !== (count[1][e] || 0));
  if (off.length) return { status: 'mismatch', reason: '原子不守恒：' + off.map((e) => `${e} 左 ${count[0][e] || 0} 右 ${count[1][e] || 0}`).join('，') };
  return { status: 'verified', reason: '原子守恒' };
}

// ---------------------------------------------------------------- values and units
const UNITS = ['m/s^2', 'm/s2', 'm/s', 'kg·m/s^2', 'kg.m/s2', 'g/mol', 'mol^-1', 'mol-1', 'mol', 'kg', 'km', 'cm', 'mm', 'm', 's', 'N', 'J', 'W', 'V', 'A', 'Ω', 'V/A', 'g', 'h', 'min', '°', '′', '℃'];
export function checkValue(text) {
  const s = prepFormula(text);
  const nums = s.match(/\d+(\.\d+)?/g) || [];
  if (!nums.length) return { status: 'unchecked', reason: '没有数值' };
  if (/g(取|≈|约|=)?.*?\d/.test(s) && /m\/s/.test(s)) {
    const g = +(s.match(/(\d+\.\d+)/) || [])[1];
    if (g && (g < 9.7 || g > 9.9)) return { status: 'mismatch', reason: `g = ${g} 不在地表常见范围 9.78–9.83 m/s²` };
    if (g) return { status: 'verified', reason: '地表重力加速度在常见范围内' };
  }
  if (/N_?A|NA/.test(s) && /6\.02/.test(s)) return { status: 'verified', reason: '阿伏加德罗常数约 6.02×10²³ mol⁻¹' };
  if (/23°26/.test(s)) return { status: 'verified', reason: '黄赤交角约 23°26′' };
  return { status: 'unchecked', reason: '数值没有可对照的常量' };
}

// ---------------------------------------------------------------- worked examples: numbers against the page's formulas
export function checkExample(text, formulas) {
  const s = prepFormula(text).replace(/\^/g, '');
  const env = {};
  const units = [...UNITS].map((u) => u.replace(/\^/g, '')).sort((a, b) => b.length - a.length);
  for (let i = 0; i < s.length;) {
    const m = s.slice(i).match(/^([A-Za-zΔ]\d?)=(\d+(?:\.\d+)?)/);
    if (!m) { i++; continue; }
    env[m[1]] = +m[2]; i += m[0].length;
    const u = units.find((u) => s.startsWith(u, i));
    if (u) i += u.length;
  }
  const keys = Object.keys(env);
  if (keys.length < 2) return { status: 'unchecked', reason: '例题里没有足够的已知量' };
  for (const f of formulas) {
    if (!f.reading) continue;
    const vars = new Set([...symbols(f.reading[0]), ...symbols(f.reading[1])]);
    if (vars.size < 2 || ![...vars].every((v) => v in env)) continue;
    const L = evaluate(f.reading[0], env), R = evaluate(f.reading[1], env);
    if (Math.abs(L - R) <= 0.02 * Math.max(Math.abs(L), Math.abs(R), 1e-9)) return { status: 'verified', reason: `代入 ${f.text} 验算成立` };
    return { status: 'mismatch', reason: `代入 ${f.text}：左边 ${+L.toFixed(3)}，右边 ${+R.toFixed(3)}` };
  }
  return { status: 'unchecked', reason: '没有可代入的公式' };
}
