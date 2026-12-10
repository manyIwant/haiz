// Checks the contour/landform model: every named landform is what the textbook says it is.
import { height, grad, hessian, landmarks, contours, profile, slopeDeg, spacingM, SIZE_KM } from '../js/ko/terrain-model.js';
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('FAIL', msg); } };
const M = landmarks();
const f = (p) => `(${p[0].toFixed(3)}, ${p[1].toFixed(3)}) z=${height(...p).toFixed(0)} m`;
for (const k of ['peakA', 'peakB']) {
  const [a, b, c] = hessian(...M[k]), g = grad(...M[k]);
  ok(Math.hypot(...g) < 1, `${k} gradient ~0`); ok(a < 0 && c < 0 && a * c - b * b > 0, `${k} is a local maximum`);
  console.log(k, f(M[k]));
}
{ const [a, b, c] = hessian(...M.saddle), g = grad(...M.saddle); ok(Math.hypot(...g) < 1, 'saddle gradient ~0'); ok(a * c - b * b < 0, 'saddle Hessian indefinite'); console.log('saddle', f(M.saddle));
  ok(height(...M.saddle) < height(...M.peakB) && height(...M.saddle) < height(...M.peakA), 'saddle lower than both peaks'); }
// ridge: higher than neighbours across it; valley: lower
const across = (p, n, s) => [height(p[0] + n[0] * s, p[1] + n[1] * s), height(p[0] - n[0] * s, p[1] - n[1] * s)];
{ const [l, r] = across(M.ridge, [0.9, 0.437], 0.03); ok(height(...M.ridge) > l && height(...M.ridge) > r, 'ridge crest higher than both sides'); console.log('ridge', f(M.ridge)); }
{ const [l, r] = across(M.valley, [1, -0.2], 0.03); ok(height(...M.valley) < l && height(...M.valley) < r, 'valley floor lower than both sides'); console.log('valley', f(M.valley)); }
// steep / gentle at the same elevation: steep has denser contours
const sS = spacingM(...M.steep), sG = spacingM(...M.gentle);
console.log(`steep ${slopeDeg(...M.steep).toFixed(1)}° spacing ${sS.toFixed(0)} m · gentle ${slopeDeg(...M.gentle).toFixed(1)}° spacing ${sG.toFixed(0)} m`);
ok(sS < sG * 0.7, 'steep side contours at least 30% denser'); ok(slopeDeg(...M.steep) < 35, 'steep side still a plausible hillside (<35°)');
// contours: each line's samples are on its level (marching squares interpolation error)
const C = contours(129);
let worst = 0; for (const { level, lines } of C) for (const l of lines) for (const p of l) worst = Math.max(worst, Math.abs(height(...p) - level));
console.log('contour levels', C.map((c) => `${c.level}:${c.lines.length}`).join(' '), `max interpolation error ${worst.toFixed(1)} m`);
ok(worst < 8, 'contour points within 8 m of their level');
// profile through A and B
const P = profile(M.peakA, M.peakB, 200);
const zmin = Math.min(...P.map((p) => p.z));
ok(zmin <= height(...M.saddle) + 1 && zmin > height(...M.saddle) - 60, 'A–B profile dips to about the saddle height');
ok(height(...M.valley) > 100 && height(...M.peakA) < 900, 'all elevations inside the 100–900 m legend');
ok(Math.abs(P.at(-1).d - Math.hypot(M.peakB[0] - M.peakA[0], M.peakB[1] - M.peakA[1]) * SIZE_KM) < 1e-9, 'profile length in km');
console.log(`profile A→B ${P.at(-1).d.toFixed(2)} km, lowest ${zmin.toFixed(0)} m`);
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
