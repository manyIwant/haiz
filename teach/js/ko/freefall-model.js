// Free fall · the physical model. No DOM: shared by READ, TEACH, EXPLORE and the tests.
// Downward is positive. Quadratic air drag F = ½ρC_dAv² has a closed-form solution, so
// any instant can be evaluated exactly: scrubbing time backwards is the same maths as playing.

export const RHO_AIR = 1.205; // kg/m³ at 20 °C, 101 kPa

// International gravity formula (1980), sea level. Used for the place table.
export function gAtLatitude(deg) {
  const s = Math.sin((deg * Math.PI) / 180), s2 = Math.sin((2 * deg * Math.PI) / 180);
  return 9.780327 * (1 + 0.0053024 * s * s - 0.0000058 * s2 * s2);
}

export const PLACES = {
  haikou: { name: '海口', note: '北纬 20.0°', g: +gAtLatitude(20.03).toFixed(3) },
  beijing: { name: '北京', note: '北纬 39.9°', g: +gAtLatitude(39.9).toFixed(3) },
  equator: { name: '赤道', note: '海平面', g: +gAtLatitude(0).toFixed(3) },
  pole: { name: '北极', note: '海平面', g: +gAtLatitude(90).toFixed(3) },
  moon: { name: '月球表面', note: '无大气', g: 1.62, vacuum: true },
};

// Bodies. d: diameter (m), m: mass (kg), cd: drag coefficient, area overrides πd²/4 when given.
export const BODIES = {
  steel: { name: '钢球', d: 0.0254, m: 0.0667, cd: 0.47, material: 'steel', note: '直径 2.54 cm，约 67 g' },
  pingpong: { name: '乒乓球', d: 0.040, m: 0.0027, cd: 0.47, material: 'celluloid', note: '直径 40 mm，2.7 g' },
  paperball: { name: '纸团', d: 0.05, m: 0.005, cd: 0.8, material: 'paper', note: '一张 A4 纸揉成团，约 5 g' },
  sheet: { name: '平放的纸片', d: 0.21, m: 0.005, cd: 1.17, area: 0.0624, material: 'sheet', note: '同一张 A4 纸。真实纸片会翻转飘动，这里只计竖直方向的平均阻力' },
  feather: { name: '羽毛', d: 0.06, m: 0.00008, cd: 1.0, area: 0.0036, material: 'feather', note: '约 0.08 g；按实测下落末速度约 0.6 m/s 估算阻力' },
  coin: { name: '硬币', d: 0.025, m: 0.0061, cd: 1.1, material: 'coin', note: '一元硬币，直径 25 mm，6.1 g；按平放下落估算阻力' },
  coconut: { name: '椰子', d: 0.2, m: 1.4, cd: 0.5, material: 'coconut', note: '带壳青椰约 1.4 kg' },
};

export function dragK(body, rhoScale = 1) {
  const A = body.area || (Math.PI * body.d * body.d) / 4;
  return (RHO_AIR * rhoScale * body.cd * A) / (2 * body.m); // 1/m
}

export function terminalV(body, g, rhoScale = 1) {
  const k = dragK(body, rhoScale);
  return k > 0 ? Math.sqrt(g / k) : Infinity;
}

const lncosh = (z) => z + Math.log1p(Math.exp(-2 * z)) - Math.LN2;

// State at time t after release from rest.
export function stateAt(t, { g, body, air = 1 }) {
  t = Math.max(0, t);
  const vt = terminalV(body, g, air);
  if (!isFinite(vt) || air <= 0) return { x: 0.5 * g * t * t, v: g * t, a: g };
  const z = (g * t) / vt;
  const th = Math.tanh(z);
  return { x: ((vt * vt) / g) * lncosh(z), v: vt * th, a: g * (1 - th * th) };
}

// Time to fall height h.
export function landingTime(h, { g, body, air = 1 }) {
  const vt = terminalV(body, g, air);
  if (!isFinite(vt) || air <= 0) return Math.sqrt((2 * h) / g);
  const y = (g * h) / (vt * vt);
  const z = y > 18 ? y + Math.LN2 : Math.acosh(Math.exp(y));
  return (z * vt) / g;
}

// Strobe photograph: positions at k·dt until landing (inclusive of t=0).
export function strobe(h, dt, opts) {
  const T = landingTime(h, opts);
  const pts = [];
  for (let k = 0; k * dt <= T + 1e-9; k++) {
    const s = stateAt(k * dt, opts);
    pts.push({ k, t: k * dt, x: s.x, v: s.v });
  }
  return { T, pts };
}

// Successive differences Δx and the second difference Δ(Δx) = gT² (ideal case).
export function differences(pts) {
  const dx = [];
  for (let i = 1; i < pts.length; i++) dx.push(pts[i].x - pts[i - 1].x);
  const ddx = [];
  for (let i = 1; i < dx.length; i++) ddx.push(dx[i] - dx[i - 1]);
  return { dx, ddx };
}

// Least-squares slope through the origin-free line v = a + b t (for the bench's measured g).
export function fitLine(xs, ys) {
  const n = xs.length;
  if (n < 2) return { a: 0, b: 0, r2: 0 };
  let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i]; syy += ys[i] * ys[i]; }
  const b = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  const a = (sy - b * sx) / n;
  const r = (n * sxy - sx * sy) / Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy));
  return { a, b, r2: r * r };
}
