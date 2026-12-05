// @ts-nocheck
/**
 * HAIZ POST · one renderer for the whole app. A stamp is (spec → five-layer plate) × (medium,
 * print record, development) → texture. The plate is drawn once per spec and cached; the media
 * shader (WebGL2, media.ts) turns it into 雕版 / 孔版 / 压印 / 蓝晒 in a few milliseconds. One GL
 * context serves every stamp on screen; textures are copied out to 2D canvases.
 *
 * Without WebGL2 (old WebViews, software rendering off) a 2D fallback prints the plate's ink and
 * spot layers flat, so a letter is never blocked by a missing GPU feature.
 */
import { createMedia, W, H } from "./engine/media";
import { drawPlate, pack } from "./engine/plate";
import { SERIES, inkOf } from "./engine/compose";
import { seamPath } from "./engine/seam";
import type { StampSpec, PrintRecord, Letter } from "./model";

export { W, H };
const SCALE = 2;
let M = null, off = null, glFailed = false, lastPlate = null;
function media() {
  if (M || glFailed) return M;
  try { off = document.createElement("canvas"); M = createMedia(off, { scale: SCALE }); }
  catch (e) { console.warn("[post] WebGL2 unavailable, using the flat printer", e); glFailed = true; M = null; }
  return M;
}
export const hasGL = () => !!media();

const plates = new Map();
const key = (s) => JSON.stringify([s.seed, s.series, s.layout, s.ground, s.motifs, s.glyph, s.ink, s.title, s.send, s.arrive, s.doodle?.length || 0, s.doodleV || 0]);
export function plateOf(spec) {
  const k = key(spec);
  let p = plates.get(k);
  if (!p) { if (plates.size > 16) plates.delete(plates.keys().next().value); p = pack(drawPlate(spec), SERIES[spec.series].medium); plates.set(k, p); }
  else { plates.delete(k); plates.set(k, p); }
  return p;
}
export const mediumOf = (spec) => SERIES[spec.series].medium;

const hex = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
function flat(spec, plate, o) {
  const ink = inkOf(spec); const c = document.createElement("canvas"); c.width = plate.width; c.height = plate.height;
  const g = c.getContext("2d"); const out = g.createImageData(plate.width, plate.height); const P = hex(ink.paper), A = hex(ink.ink1), B = hex(ink.ink2 || ink.ink1);
  const d = plate.data, q = out.data; const prog = o.progress ?? 1;
  for (let i = 0; i < d.length; i += 4) {
    const y = (i / 4 / plate.width) / plate.height; const k = (Math.max(d[i], d[i + 3]) / 255) * (y <= prog ? 1 : 0.15), s = d[i + 2] / 255 * 0.8;
    for (let j = 0; j < 3; j++) q[i + j] = P[j] * (1 - k) * (1 - s) + A[j] * k + B[j] * s * (1 - k);
    q[i + 3] = 255;
  }
  g.putImageData(out, 0, 0); return c;
}

/** the medium options for a printed state */
export function printOpts(spec: StampSpec, pr: PrintRecord | null) {
  const m = mediumOf(spec);
  if (!pr) return {};
  if (m === "riso") return { misreg: pr.mis?.[1] ?? [0, 0] };
  if (m === "emboss") return { relief: Math.max(pr.relief, 4), light: pr.light };
  if (m === "cyanotype") return { exposure: Math.max(0.4, pr.exposure), wash: Math.max(pr.wash, 0.2) };
  return {};
}
/** the future half on the road: f = 0 (sketch) → 1 (arrived) */
export function grow(spec, f) {
  const m = mediumOf(spec); const c = (v) => Math.min(1, Math.max(0, v));
  if (m === "intaglio") return { progress: f };
  if (m === "riso") return { layers: [c((f - 0.62) * 2.7), c((f - 0.28) * 2.7), c(0.35 + f * 1.8)] };
  if (m === "emboss") return { relief: 1.5 + 13.5 * f };
  return { exposure: 0.12 + 1.08 * f };
}

/** render a stamp state into a fresh 600×744 canvas */
export function texture(spec, o = {}) {
  const plate = plateOf(spec);
  const R = media();
  if (!R) return flat(spec, plate, o);
  if (plate !== lastPlate) { R.setPlate(plate); lastPlate = plate; }
  const ink = inkOf(spec); const medium = mediumOf(spec);
  R.render({ medium, seed: spec.seed, ...ink, dark: ink.dark, misreg: spec.misreg || [1.1, -0.7], spacing: 2.5, angle: spec.angle || 0, relief: medium === "emboss" ? 15 : 9, exposure: 1.2, wash: 1, ...o });
  const c = document.createElement("canvas"); c.width = off.width; c.height = off.height; c.getContext("2d").drawImage(off, 0, 0);
  return c;
}

/* ---------------- the diptych: one stamp, cut along the time seam ---------------- */
export function seamOf(spec) { return seamPath({ send: spec.send }, W, H); }
export function halfPath(seam, side, x0 = 0, k = 1) {
  const pts = side === "past" ? [[-2, -2], ...seam, [-2, H + 2]] : [[W + 2, -2], ...seam, [W + 2, H + 2]];
  const p = new Path2D(); pts.forEach(([x, y], i) => (i ? p.lineTo((x - x0) * k, y * k) : p.moveTo((x - x0) * k, y * k))); p.closePath(); return p;
}
export function pastTex(spec, pr) { const m = mediumOf(spec); const base = printOpts(spec, pr); return texture(m === "riso" ? { ...spec, misreg: base.misreg } : spec, m === "riso" ? { layers: [1, 1, 1] } : m === "intaglio" ? { progress: 1 } : base); }
export function futureTex(spec, pr, f) { const m = mediumOf(spec); const base = printOpts(spec, pr); const o = grow(spec, f); if (m === "emboss") o.light = pr?.light; if (m === "cyanotype") o.wash = 1; return texture(m === "riso" ? { ...spec, misreg: base.misreg } : spec, o); }

/** the future half after arrival: the postmark and the pressed reply drawn into it */
export function decorate(futT, spec, { postmark = null, reply = null, arrivedAt = null } = {}) {
  const c = document.createElement("canvas"); c.width = W * 2; c.height = H * 2; const x = c.getContext("2d"); x.drawImage(futT, 0, 0); x.scale(2, 2);
  if (postmark) {
    const [px, py, pr] = postmark; x.save(); x.translate(px, py); x.rotate(pr); x.globalAlpha = 0.82; x.strokeStyle = x.fillStyle = "#1d1d1b"; x.lineWidth = 1.6;
    x.beginPath(); x.arc(0, 0, 42, 0, 7); x.stroke(); x.lineWidth = 0.6; x.beginPath(); x.arc(0, 0, 35, 0, 7); x.stroke();
    x.textAlign = "center"; x.font = '400 9px "Noto Sans SC", sans-serif'; x.fillText("抵 达", 0, -12);
    const d = new Date(arrivedAt ?? Date.now()); x.font = '700 12px "Noto Sans SC", sans-serif'; x.fillText(`${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`, 0, 5);
    x.font = '400 7px "Noto Sans SC", sans-serif'; x.fillText("HAIZ POST", 0, 18);
    x.lineWidth = 1; for (let k = 0; k < 4; k++) { x.beginPath(); for (let xx = 46; xx < 130; xx += 2) { const y = -12 + k * 8 + Math.sin(xx * 0.18) * 2.2; xx === 46 ? x.moveTo(xx, y) : x.lineTo(xx, y); } x.stroke(); }
    x.restore();
  }
  if (reply && reply.text) {
    // pressure as stroke: 100 (a touch) → 760 (pressed hard); works with any installed font
    const w = Math.max(100, Math.min(760, reply.weight)); x.save(); x.translate(232, 118); x.rotate(-0.08); x.textAlign = "center";
    x.font = `${w >= 600 ? 700 : 400} 30px "Noto Sans SC", sans-serif`; x.fillStyle = x.strokeStyle = "#1d1d1b"; x.globalAlpha = 0.88; x.lineJoin = "round";
    const sw = Math.max(0, (w - 400) / 360) * 1.6; if (sw > 0) { x.lineWidth = sw; x.strokeText(reply.text, 0, 0); }
    if (w < 300) x.globalAlpha = 0.45 + (w - 100) / 200 * 0.43;
    x.fillText(reply.text, 0, 0); x.restore();
  }
  return c;
}

/** both halves in one canvas; `stitch` 0–1 draws the lamp-coloured seam stitches of a reunion */
export function compose(spec, past, fut, { stitch = 0, lamp = "#e2862a", gap = 0 } = {}) {
  const seam = seamOf(spec); const c = document.createElement("canvas"); c.width = (W + gap) * 2; c.height = H * 2; const x = c.getContext("2d"); x.scale(2, 2);
  x.save(); x.clip(halfPath(seam, "past")); x.drawImage(past, 0, 0, W, H); x.restore();
  x.save(); x.translate(gap, 0); x.clip(halfPath(seam, "future")); x.drawImage(fut, 0, 0, W, H); x.restore();
  if (stitch > 0) {
    const pts = stitchPoints(seam); const n = Math.floor(pts.length * stitch);
    x.strokeStyle = lamp; x.lineWidth = 1.8; x.beginPath();
    for (let i = 0; i < n; i++) { const [px, py] = pts[i]; const o = i % 2 ? 5 : -5; i ? x.lineTo(px + o, py) : x.moveTo(px + o, py); } x.stroke();
    x.fillStyle = "rgba(20,15,10,.55)"; for (let i = 0; i < n; i++) { const [px, py] = pts[i]; x.beginPath(); x.arc(px + (i % 2 ? 5 : -5), py, 1.1, 0, 7); x.fill(); }
  }
  return c;
}
export function stitchPoints(seam) { const pts = []; for (let i = 0; i < seam.length - 1; i++) { const [ax, ay] = seam[i], [bx, by] = seam[i + 1]; const L = Math.hypot(bx - ax, by - ay); for (let d = 0; d < L; d += 8) pts.push([ax + (bx - ax) * d / L, ay + (by - ay) * d / L]); } return pts; }

/** what a letter looks like right now, as one canvas (lists, the album, Today) */
export function letterImage(l: Letter, f: number, lamp: string) {
  const past = pastTex(l.stamp, l.print);
  if (l.state === "reunited") return compose(l.stamp, past, decorate(futureTex(l.stamp, l.print, 1), l.stamp, { postmark: l.postmark, reply: l.reply, arrivedAt: l.arrivedAt }), { stitch: 1, lamp });
  if (l.state === "sealed" || l.state === "candidate") return halfOnly(futureTex(l.stamp, l.print, f), l.stamp, "future");
  return halfOnly(decorate(futureTex(l.stamp, l.print, 1), l.stamp, { postmark: l.postmark, reply: l.reply, arrivedAt: l.arrivedAt }), l.stamp, "future");
}
/** one half, cropped to its own width (so a half stamp sits flush in a list) */
export function halfOnly(tex, spec, side) {
  const seam = seamOf(spec); const xs = seam.map((q) => q[0]);
  const x0 = side === "future" ? Math.max(0, Math.floor(Math.min(...xs)) - 2) : 0;
  const x1 = side === "future" ? W : Math.min(W, Math.ceil(Math.max(...xs)) + 2);
  const c = document.createElement("canvas"); c.width = (x1 - x0) * 2; c.height = H * 2; const x = c.getContext("2d"); x.scale(2, 2); x.translate(-x0, 0);
  x.save(); x.clip(halfPath(seam, side)); x.drawImage(tex, 0, 0, W, H); x.restore(); return c;
}
