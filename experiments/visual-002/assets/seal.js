// B · 石与墨 — the HAIZ seal. An original mark, not a font: H A I Z drawn on a 15-cell grid in the
// folded-line manner of 九叠 seal script (strokes doubled and turned so every cell is either line or gap).
// The same bitmap drives the carved stone face (3D), the cinnabar impression (canvas) and an SVG export.
// Meaning in the samples: a seal is a *decision*. Confirming an item = pressing the seal; the impression
// stays on the paper; a revoked decision leaves a struck-through ghost.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { canvas, tex, rng, fbm3 } from "./kit.js";

// 2×2 quadrants of 7×7, one empty cell between → 15×15. "#" = stroke.
const Q = {
  H: ["#.....#", "#.....#", "#######", "#.....#", "#######", "#.....#", "#.....#"],
  A: ["#######", "#.....#", "#.###.#", "#.#.#.#", "#######", "#.....#", "#.....#"],
  I: ["#######", "...#...", ".#####.", ".#...#.", ".#####.", "...#...", "#######"],
  Z: ["#######", "......#", "#####.#", "#.....#", "#.#####", "#......", "#######"],
};
export const GRID = 15;
export function glyphCells() {
  const cells = [], put = (q, ox, oy) => Q[q].forEach((row, y) => [...row].forEach((c, x) => c === "#" && cells.push([ox + x, oy + y])));
  put("H", 0, 0); put("A", 8, 0); put("I", 0, 8); put("Z", 8, 8);
  return cells;
}
/** horizontal runs, so a stroke is one rectangle instead of many squares */
export function glyphRuns() {
  const on = new Set(glyphCells().map(([x, y]) => x + "," + y)), runs = [];
  for (let y = 0; y < GRID; y++) { let x = 0; while (x < GRID) { if (on.has(x + "," + y)) { let e = x; while (on.has(e + 1 + "," + y)) e++; runs.push([x, y, e - x + 1]); x = e + 1; } else x++; } }
  return runs;
}

/** the mark as SVG (border + glyph). Used by the direction samples as the brand symbol. */
export function sealSVG({ color = "#b8322a", size = 120 } = {}) {
  const pad = 2, N = GRID + pad * 2, rects = glyphRuns().map(([x, y, w]) => `<rect x="${x + pad}" y="${y + pad}" width="${w}" height="1" rx="0.18"/>`).join("");
  // vertical joins: a single-cell column also needs a 1×1, already covered by runs; add vertical bridges so corners stay square
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${N} ${N}" width="${size}" height="${size}" fill="${color}" shape-rendering="geometricPrecision"><rect x="0.25" y="0.25" width="${N - 0.5}" height="${N - 0.5}" rx="0.9" fill="none" stroke="${color}" stroke-width="0.9"/>${rects}</svg>`;
}

/** cinnabar impression on paper: uneven ink, fibre breaks, slightly worn border. */
export function impressionCanvas({ size = 512, ink = 0.8, seed = 3, ghost = 0 } = {}) {
  const c = canvas(size), g = c.getContext("2d"), r = rng(seed), pad = 2, N = GRID + pad * 2, k = size / N;
  g.fillStyle = "#b8322a";
  g.lineWidth = k * 0.9; g.strokeStyle = "#b8322a";
  g.beginPath(); g.roundRect(k * 0.45, k * 0.45, size - k * 0.9, size - k * 0.9, k * 0.9); g.stroke();
  for (const [x, y, w] of glyphRuns()) { g.beginPath(); g.roundRect((x + pad) * k - 0.5, (y + pad) * k - 0.5, w * k + 1, k + 1, k * 0.16); g.fill(); }
  // ink takes unevenly: knock out pixels where paper fibre lifts, more when ink is thin
  const img = g.getImageData(0, 0, size, size), d = img.data, ox = r() * 50;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4; if (!d[i + 3]) continue;
    const n = fbm3(x / 9 + ox, y / 9, 0.5, 4) + 0.35 * fbm3(x / 1.6, y / 22, 2.5, 2), edge = Math.min(x, y, size - x, size - y) / size;
    const take = n + ink * 0.9 - 0.25 + (edge < 0.04 ? -0.25 : 0);
    if (take < 0) d[i + 3] = 0; else d[i + 3] = Math.min(255, 140 + take * 400);
    const dark = 1 - Math.min(0.25, Math.max(0, take - 0.3) * 0.4); d[i] *= dark; d[i + 1] *= dark; d[i + 2] *= dark;
  }
  g.putImageData(img, 0, 0);
  if (ghost > 0) { // revoked: two hand-ish strokes across, in ink
    g.globalAlpha = 0.85 * ghost; g.strokeStyle = "#1b1a18"; g.lineCap = "round"; g.lineWidth = size * 0.025;
    g.beginPath(); g.moveTo(size * 0.12, size * 0.2); g.bezierCurveTo(size * 0.4, size * 0.42, size * 0.62, size * 0.55, size * 0.9, size * 0.84); g.stroke();
    g.globalAlpha = 1;
  }
  return c;
}

let STONE = null;
function stoneTex() { // 寿山-like: warm translucent body, cloudy inclusions, a few red veins
  if (STONE) return STONE;
  const S = 512, c = canvas(S), g = c.getContext("2d"), img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const n = fbm3(x / 140, y / 140, 3, 5), v = Math.abs(fbm3(x / 120 + 7, y / 260, 1, 3)), vein = Math.pow(1 - Math.min(1, v * 14), 10) * 0.6;
    const i = (y * S + x) * 4, base = 0.78 + n * 0.18;
    img.data[i] = (base * 214 - vein * 30); img.data[i + 1] = (base * 172 - vein * 70); img.data[i + 2] = (base * 120 - vein * 60); img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  STONE = tex(c, { repeat: true });
  return STONE;
}

export function sealStone() {
  const grp = new THREE.Group(), S = 0.24, Hb = 0.34;
  const mat = new THREE.MeshPhysicalMaterial({ map: stoneTex(), roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.25, sheen: 0.3, sheenColor: new THREE.Color("#ffe2b8") });
  const body = new THREE.Mesh(new RoundedBoxGeometry(S, Hb, S, 4, 0.014), mat); body.position.y = Hb / 2 + 0.012; grp.add(body);
  // knob: a breaking wave (海), extruded from a drawn profile
  const w = new THREE.Shape();
  w.moveTo(-0.11, 0); w.lineTo(0.11, 0);
  w.bezierCurveTo(0.115, 0.06, 0.07, 0.118, 0.01, 0.118);   // back of the wave rising to the crest
  w.bezierCurveTo(-0.05, 0.118, -0.088, 0.082, -0.062, 0.056); // crest curling forward
  w.bezierCurveTo(-0.046, 0.04, -0.02, 0.05, -0.026, 0.067);  // the lip turns in
  w.bezierCurveTo(-0.04, 0.03, -0.09, 0.028, -0.11, 0);       // hollow under the curl, back to the base
  const knob = new THREE.Mesh(new THREE.ExtrudeGeometry(w, { depth: S - 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 4, curveSegments: 32 }), mat);
  knob.position.set(0, Hb + 0.012, -(S - 0.05) / 2); grp.add(knob);
  // carved face: raised strokes (朱文) on the underside
  const pad = 2, N = GRID + pad * 2, k = (S - 0.012) / N, parts = [];
  for (const [x, y, wd] of glyphRuns()) { const b = new THREE.BoxGeometry(wd * k, 0.012, k); b.translate((x + pad + wd / 2) * k - (S - 0.012) / 2, 0.006, (y + pad + 0.5) * k - (S - 0.012) / 2); parts.push(b); }
  const fr = (S - 0.012) - k * 0.9, t = k * 0.9;
  [[0, -fr / 2, fr + t, t], [0, fr / 2, fr + t, t], [-fr / 2, 0, t, fr], [fr / 2, 0, t, fr]].forEach(([x, z, sx, sz]) => { const b = new THREE.BoxGeometry(sx, 0.012, sz); b.translate(x, 0.006, z); parts.push(b); });
  const faceMat = new THREE.MeshStandardMaterial({ color: "#9c2a22", roughness: 0.75 });
  const face = new THREE.Mesh(mergeGeometries(parts), faceMat); face.rotation.x = Math.PI; face.scale.x = -1; face.position.y = 0.012; // carved mirrored, prints the right way round grp.add(face);
  return { grp, body, mat, faceMat };
}

export default {
  id: "seal", dir: "B", name: "印", en: "HAIZ seal",
  note: "原创印记：H A I Z 按九叠篆的折线方式排进 15 格，每一格要么是笔画、要么是留白。印钮是一道正在翻卷的海浪。同一份格点数据生成石面雕刻、朱砂印痕和 SVG 标志。在样本里，印就是「决定」：确认一件事 = 盖下去，撤销的决定留一道墨线。",
  params: [
    { key: "press", label: "盖印", min: 0, max: 1, step: 0.01, value: 0 },
    { key: "ink", label: "印泥", min: 0.2, max: 1, step: 0.01, value: 0.75 },
    { key: "revoke", label: "撤销", min: 0, max: 1, step: 1, value: 0 },
    { key: "view", label: "看印面", options: ["正立", "翻转看印面"], value: "正立" },
  ],
  frame: { target: [0.08, 0.17, 0], dist: 2.3 },
  build() {
    const grp = new THREE.Group(), st = sealStone();
    const paperMat = new THREE.MeshStandardMaterial({ color: "#f1ebdd", roughness: 0.95 });
    const paper = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.003, 0.44), paperMat); paper.position.set(0.12, 0.0015, 0); grp.add(paper);
    let imp = null, impKey = "";
    const impMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), impMat); mark.rotation.x = -Math.PI / 2; mark.position.set(0.24, 0.0032, 0); grp.add(mark);
    grp.add(st.grp);
    const setImp = (ink, ghost) => { const key = ink.toFixed(2) + ghost; if (key === impKey) return; impKey = key; imp?.dispose(); imp = tex(impressionCanvas({ ink, ghost })); impMat.map = imp; impMat.needsUpdate = true; };
    return {
      object: grp,
      update: (p) => {
        setImp(p.ink, p.revoke);
        const flip = p.view !== "正立";
        // press: lift → over the paper → down → lift away, leaving the mark
        const t = p.press, x = -0.12 + Math.min(1, t * 2.2) * 0.36, down = t < 0.45 ? 0 : t < 0.6 ? (t - 0.45) / 0.15 : t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
        st.grp.position.set(flip ? 0.08 : x, flip ? 0.17 : 0.003 + (1 - down) * 0.12 * Math.min(1, t * 6), flip ? -0.2 : 0);
        st.grp.rotation.set(flip ? -Math.PI / 2 : 0, 0, 0);
        mark.visible = !flip && t > 0.55; impMat.opacity = Math.min(1, (t - 0.55) / 0.1);
        paper.visible = !flip;
      },
    };
  },
};
