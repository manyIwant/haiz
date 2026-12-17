// HAIZ · Signal — the ERA5 daily archive drawn as rings (one ring per year, one arc per day).
// No three.js here, so the app can draw rings without loading the 3D layer.
/** fetch a binary file; on hosts that cannot serve .bin it was packed as <name>.json = {"b64": ...} */
export async function fetchBin(url) {
  const packed = (document.querySelector('meta[name="haiz-pack"]') || {}).content === "b64";
  if (!packed) return (await fetch(url)).arrayBuffer();
  const s = (await (await fetch(url + ".json")).json()).b64, bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
const STOPS = [[17, [214, 207, 192]], [23, [226, 190, 150]], [28, [246, 128, 74]], [32, [226, 52, 18]], [36, [92, 16, 4]]];
const lerp = (a, b, t) => a + (b - a) * t;
export function tempColour(t) {
  let i = 0; while (i < STOPS.length - 2 && t > STOPS[i + 1][0]) i++;
  const [ta, a] = STOPS[i], [tb, b] = STOPS[i + 1], k = Math.min(1, Math.max(0, (t - ta) / (tb - ta)));
  return `rgb(${lerp(a[0], b[0], k) | 0},${lerp(a[1], b[1], k) | 0},${lerp(a[2], b[2], k) | 0})`;
}
const T0 = Date.UTC(1940, 0, 1);
export function decodeClimate(buf, meta) {
  const dv = new DataView(buf); const n = meta.days; let o = 0; const out = { days: n };
  const size = { Int16: 2, Uint16: 2, Uint8: 1 }, miss = { Int16: 32767, Uint16: 65535, Uint8: 255 };
  for (const f of meta.fields) {
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = f.type === "Int16" ? dv.getInt16(o, true) : f.type === "Uint16" ? dv.getUint16(o, true) : dv.getUint8(o);
      a[i] = v === miss[f.type] ? NaN : v / f.scale; o += size[f.type];
    }
    out[f.name] = a;
  }
  out.date = (i) => new Date(T0 + i * 864e5);
  out.index = (y, m, d) => Math.round((Date.UTC(y, m, d) - T0) / 864e5);
  return out;
}
/** draws the disc into canvas (CSS size = its box); returns geometry for hit-testing */
export function drawRings(cv, c, { ink = "#0b0c0b", highlightDoy = null, labels = true } = {}) {
  const W = cv.clientWidth, dpr = Math.min(devicePixelRatio, 2);
  cv.width = W * dpr; cv.height = W * dpr;
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, W);
  const n = c.days, R = W / 2, r0 = R * 0.3, y0 = 1940, y1 = c.date(n - 1).getUTCFullYear();
  const dr = (R * 0.94 - r0) / (y1 - y0 + 1);
  for (let i = 0; i < n; i++) {
    const d = c.date(i), y = d.getUTCFullYear(), start = Date.UTC(y, 0, 1), len = (Date.UTC(y + 1, 0, 1) - start) / 864e5;
    const doy = (d - start) / 864e5, a0 = -Math.PI / 2 + (doy / len) * Math.PI * 2, a1 = a0 + (Math.PI * 2) / len + 0.002, rr = r0 + (y - y0) * dr;
    if (isFinite(c.tmax[i])) { g.beginPath(); g.strokeStyle = tempColour(c.tmax[i]); g.lineWidth = dr * 0.86; g.arc(R, R, rr + dr / 2, a0, a1); g.stroke(); }
    if (c.rain[i] >= 60) { g.fillStyle = ink; g.beginPath(); g.arc(R + Math.cos(a0) * (rr + dr / 2), R + Math.sin(a0) * (rr + dr / 2), Math.min(2.6, dr * 0.5 + c.rain[i] / 140), 0, 7); g.fill(); }
    if (c.gust[i] >= 90) { const L = rr + dr + 4 + (c.gust[i] - 90) / 5; g.strokeStyle = ink; g.lineWidth = 1; g.beginPath(); g.moveTo(R + Math.cos(a0) * (rr + dr), R + Math.sin(a0) * (rr + dr)); g.lineTo(R + Math.cos(a0) * L, R + Math.sin(a0) * L); g.stroke(); }
  }
  if (highlightDoy != null) {
    const a = -Math.PI / 2 + (highlightDoy / 365.25) * Math.PI * 2;
    g.strokeStyle = ink; g.lineWidth = 1.5; g.beginPath(); g.moveTo(R + Math.cos(a) * (r0 - 6), R + Math.sin(a) * (r0 - 6)); g.lineTo(R + Math.cos(a) * (R * 0.97), R + Math.sin(a) * (R * 0.97)); g.stroke();
  }
  if (labels) {
    g.fillStyle = ink; g.font = "10px JetBrains Mono, monospace"; g.textAlign = "center";
    for (const y of [1960, 1990, 2020]) g.fillText(String(y), R, R - (r0 + (y - y0) * dr) - 1);
  }
  return { R, r0, dr, y0, y1 };
}
/** pointer offset from the centre → day index, or -1 */
export function hitRings(geom, c, x, y) {
  const r = Math.hypot(x, y), yr = Math.floor((r - geom.r0) / geom.dr) + geom.y0;
  if (yr < geom.y0 || yr > geom.y1) return -1;
  let a = Math.atan2(y, x) + Math.PI / 2; if (a < 0) a += Math.PI * 2;
  const start = Date.UTC(yr, 0, 1), len = (Date.UTC(yr + 1, 0, 1) - start) / 864e5;
  const i = Math.round((start + Math.floor((a / (Math.PI * 2)) * len) * 864e5 - T0) / 864e5);
  return i >= 0 && i < c.days ? i : -1;
}
