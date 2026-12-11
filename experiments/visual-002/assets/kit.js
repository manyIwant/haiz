// HAIZ visual-002 · shared kit: seeded randomness, noise, canvas textures, height→normal maps.
// Every asset in this folder is generated from code; this file holds the common tools.
import * as THREE from "three";

export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---- value/gradient noise (3D), fbm ----
const P = new Uint8Array(512);
{ const r = rng(1923), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const grad = (h, x, y, z) => { const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); };
export function noise3(x, y, z) {
  const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
  x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
  const u = fade(x), v = fade(y), w = fade(z);
  const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
  const L = (a, b, t) => a + t * (b - a);
  return L(L(L(grad(P[AA] & 15, x, y, z), grad(P[BA] & 15, x - 1, y, z), u), L(grad(P[AB] & 15, x, y - 1, z), grad(P[BB] & 15, x - 1, y - 1, z), u), v),
    L(L(grad(P[AA + 1] & 15, x, y, z - 1), grad(P[BA + 1] & 15, x - 1, y, z - 1), u), L(grad(P[AB + 1] & 15, x, y - 1, z - 1), grad(P[BB + 1] & 15, x - 1, y - 1, z - 1), u), v), w);
}
export function fbm3(x, y, z, oct = 5, lac = 2, gain = 0.5) {
  let a = 0.5, f = 1, s = 0;
  for (let i = 0; i < oct; i++) { s += a * noise3(x * f, y * f, z * f); f *= lac; a *= gain; }
  return s;
}

// ---- canvas helpers ----
export function canvas(w, h = w) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
export function tex(c, { srgb = true, repeat = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
/** greyscale height (Float32Array w*h, 0..1) → tangent-space normal map canvas */
export function heightToNormal(h, w, H, strength = 2, wrap = true) {
  const c = canvas(w, H), g = c.getContext("2d"), img = g.createImageData(w, H), d = img.data;
  const at = (x, y) => { if (wrap) { x = (x + w) % w; y = (y + H) % H; } else { x = Math.min(w - 1, Math.max(0, x)); y = Math.min(H - 1, Math.max(0, y)); } return h[y * w + x]; };
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    let nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4; d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
/** greyscale Float32Array → canvas (for roughness/ao maps) */
export function greyCanvas(h, w, H, map = (v) => v) {
  const c = canvas(w, H), g = c.getContext("2d"), img = g.createImageData(w, H), d = img.data;
  for (let i = 0; i < w * H; i++) { const v = Math.max(0, Math.min(255, map(h[i]) * 255)); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  return c;
}
/** tileable Worley (cellular) distance field: returns [F1, F2, cellId] arrays */
export function worley(w, H, cells, seed = 3) {
  const r = rng(seed), pts = [];
  for (let i = 0; i < cells; i++) pts.push([r() * w, r() * H, r()]);
  const F1 = new Float32Array(w * H), F2 = new Float32Array(w * H), ID = new Float32Array(w * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
    let a = 1e9, b = 1e9, id = 0;
    for (const p of pts) {
      let dx = Math.abs(x - p[0]), dy = Math.abs(y - p[1]); dx = Math.min(dx, w - dx); dy = Math.min(dy, H - dy);
      const d = dx * dx + dy * dy;
      if (d < a) { b = a; a = d; id = p[2]; } else if (d < b) b = d;
    }
    const i = y * w + x; F1[i] = Math.sqrt(a); F2[i] = Math.sqrt(b); ID[i] = id;
  }
  return { F1, F2, ID };
}
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function mixHex(a, b, t) { const A = new THREE.Color(a), B = new THREE.Color(b); return A.lerp(B, clamp01(t)); }
