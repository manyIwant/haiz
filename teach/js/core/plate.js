// Drawing helpers shared by every 2D knowledge object.
// A "plate" is a canvas that knows its CSS size, device pixel ratio and quality tier.

export const SEM = {
  // Semantic colours. A variable keeps its colour in every view, every mode, every course.
  // Physics
  x: '#2c5f8d',      // displacement / position · 墨蓝
  v: '#b8462b',      // velocity · 朱
  a: '#2f7a58',      // acceleration, g · 琉璃绿 (HAIZ glaze)
  t: '#9a7230',      // time · 黄铜
  air: '#7d8b93',    // air resistance · 石灰青
  // Shared neutrals
  ink: '#1d2422',
  graphite: '#59625d',
  faint: 'rgba(29,36,34,.16)',
  paper: '#f3f0e7',
};

let _soft = null;
export function softwareGL() {
  if (_soft !== null) return _soft;
  try {
    const g = document.createElement('canvas').getContext('webgl');
    const ext = g && g.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? String(g.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    _soft = /swiftshader|llvmpipe|software|basic render/i.test(r);
    g && g.getExtension('WEBGL_lose_context') && g.getExtension('WEBGL_lose_context').loseContext();
  } catch (e) { _soft = false; }
  return _soft;
}
export function quality() {
  const q = new URLSearchParams(location.search).get('q');
  if (q !== null) return Math.max(0, Math.min(2, +q));
  // a software rasteriser (no GPU, remote desktop, locked-down classroom PC) gets the light tier
  if (softwareGL()) return 0;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  if (cores <= 2 || mem <= 2) return 0;
  if (cores <= 4 || matchMedia('(max-width: 720px)').matches) return 1;
  return 2;
}

export function makePlate(canvas, onResize) {
  const ctx = canvas.getContext('2d');
  const plate = { canvas, ctx, w: 1, h: 1, dpr: 1 };
  const fit = () => {
    // layout size, not the visual rect: a FLIP transform must not change the backing store
    const r = { width: canvas.clientWidth, height: canvas.clientHeight };
    const dpr = Math.min(window.devicePixelRatio || 1, quality() === 0 ? 1 : 2);
    // zoom > 1 draws everything (type, lines, marks) larger: used on the classroom projector
    const zoom = Math.max(0.5, +(canvas.dataset.zoom || 1));
    const w = Math.max(1, Math.round(r.width / zoom)), h = Math.max(1, Math.round(r.height / zoom));
    if (w === plate.w && h === plate.h && dpr === plate.dpr && zoom === plate.zoom) return false;
    plate.w = w; plate.h = h; plate.dpr = dpr; plate.zoom = zoom;
    canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, 0, 0);
    onResize && onResize(plate);
    return true;
  };
  const ro = new ResizeObserver(() => { if (fit()) plate.redraw && plate.redraw(); });
  ro.observe(canvas);
  fit();
  plate.fit = fit;
  plate.dispose = () => ro.disconnect();
  return plate;
}

// Paper: low-contrast long fibres and a faint tooth, generated once per size.
// No tiled noise image; every fibre is a stroke so it scales cleanly on a projector.
const paperCache = new Map();
export function paperTexture(w, h, tone = '#f3f0e7', seed = 7) {
  const key = `${w}x${h}${tone}${seed}`;
  if (paperCache.has(key)) return paperCache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = tone; g.fillRect(0, 0, w, h);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // broad, very soft cloudiness (paper formation)
  for (let i = 0; i < 26; i++) {
    const x = rnd() * w, y = rnd() * h, r = (0.12 + rnd() * 0.3) * Math.max(w, h);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = rnd() < 0.5;
    gr.addColorStop(0, dark ? 'rgba(120,108,84,.014)' : 'rgba(255,255,250,.035)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
  // fibres
  const n = Math.round((w * h) / 2600);
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, L = 4 + rnd() * 16, a = rnd() * Math.PI;
    g.strokeStyle = rnd() < 0.55 ? `rgba(110,98,76,${0.035 + rnd() * 0.05})` : `rgba(255,255,248,${0.08 + rnd() * 0.1})`;
    g.lineWidth = 0.4 + rnd() * 0.5;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * L * 0.5 + (rnd() - 0.5) * 3, y + Math.sin(a) * L * 0.5 + (rnd() - 0.5) * 3, x + Math.cos(a) * L, y + Math.sin(a) * L);
    g.stroke();
  }
  paperCache.set(key, c);
  if (paperCache.size > 8) paperCache.delete(paperCache.keys().next().value);
  return c;
}

export function font(px, { family = 'serif', weight = 400, italic = false } = {}) {
  const fam = {
    serif: '"HAIZ Serif","Noto Serif SC","Source Han Serif SC","Songti SC",serif',
    sans: '"PingFang SC","Noto Sans SC","Microsoft YaHei",system-ui,sans-serif',
    hand: '"HAIZ Hand","LXGW WenKai","Kaiti SC",KaiTi,serif',
    math: '"Cormorant Garamond","Times New Roman",serif',
    mono: 'ui-monospace,"SF Mono",Consolas,monospace',
  }[family] || family;
  return `${italic ? 'italic ' : ''}${weight} ${px}px ${fam}`;
}

export function line(ctx, x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }

export function arrow(ctx, x1, y1, x2, y2, head = 7) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  line(ctx, x1, y1, x2, y2);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(a - 0.38), y2 - head * Math.sin(a - 0.38));
  ctx.lineTo(x2 - head * Math.cos(a + 0.38), y2 - head * Math.sin(a + 0.38));
  ctx.closePath(); ctx.fill();
}

// Variable label like "v = 4.21 m/s": italic Latin symbol, upright number, small unit.
export function varLabel(ctx, x, y, sym, value, unit, color, size = 14, align = 'left') {
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  const parts = [
    [sym, font(size * 1.18, { family: 'math', italic: true, weight: 500 }), color],
    [value == null ? '' : ' = ' + value, font(size, { family: 'sans', weight: 500 }), color],
    [unit ? ' ' + unit : '', font(size * 0.86, { family: 'sans' }), 'rgba(29,36,34,.62)'],
  ];
  let total = 0;
  parts.forEach((p) => { ctx.font = p[1]; total += ctx.measureText(p[0]).width; });
  let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
  parts.forEach((p) => { ctx.font = p[1]; ctx.fillStyle = p[2]; ctx.textAlign = 'left'; ctx.fillText(p[0], cx, y); cx += ctx.measureText(p[0]).width; });
  ctx.restore();
  return total;
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const smooth = (t) => t * t * (3 - 2 * t);
export const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
