// Teacher's ink: write on top of anything, in any mode.
// Strokes are stored in normalised coordinates of the surface (0…1), keyed by the current
// step, inside the shared store — so they survive resizing, mode changes and refreshes,
// and returning to a step brings its writing back.
import { tick } from './clock.js';

export const PENS = {
  pen: { color: '#b8462b', width: 3.2, alpha: 1, label: '笔' },
  dark: { color: '#1d2422', width: 3.2, alpha: 1, label: '墨' },
  mark: { color: '#e8c547', width: 22, alpha: 0.38, label: '荧光' },
  erase: { color: '#000', width: 26, alpha: 1, label: '橡皮' },
};

export function createInk(surface, store, { keyOf }) {
  const c = document.createElement('canvas');
  c.className = 'ink-layer';
  c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:30;touch-action:none';
  surface.appendChild(c);
  const g = c.getContext('2d');
  let tool = null; // null = not writing
  let cur = null;
  let W = 1, H = 1, dpr = 1;

  const strokes = () => (store.get().ink || {})[keyOf()] || [];
  const fit = () => {
    const r = surface.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  };
  const ro = new ResizeObserver(fit); ro.observe(surface);

  function path(st) {
    const p = PENS[st.tool];
    g.globalCompositeOperation = st.tool === 'erase' ? 'destination-out' : 'source-over';
    g.globalAlpha = p.alpha;
    g.strokeStyle = p.color; g.lineWidth = p.width * (W / 1280 + 0.5) / 1.5;
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    st.pts.forEach(([x, y], i) => {
      const X = x * W, Y = y * H;
      if (i === 0) g.moveTo(X, Y);
      else {
        // midpoint smoothing
        const [px, py] = st.pts[i - 1];
        g.quadraticCurveTo(px * W, py * H, (px * W + X) / 2, (py * H + Y) / 2);
      }
    });
    if (st.pts.length === 1) g.lineTo(st.pts[0][0] * W + 0.1, st.pts[0][1] * H);
    g.stroke();
  }
  function draw() {
    g.clearRect(0, 0, W, H);
    strokes().forEach(path);
    if (cur) path(cur);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  const commit = (list) => {
    const ink = { ...(store.get().ink || {}) };
    ink[keyOf()] = list;
    store.set({ ink });
  };
  const pos = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  // palm rejection: once a stylus has touched the board, finger and palm contacts are ignored for a while;
  // a second finger never starts a second stroke
  let penSeen = 0, curId = null;
  c.addEventListener('pointerdown', (e) => {
    if (!tool) return;
    if (e.pointerType === 'pen') penSeen = Date.now();
    if (e.pointerType === 'touch' && Date.now() - penSeen < 8000) return;
    if (cur && curId !== e.pointerId) return;
    e.preventDefault(); c.setPointerCapture(e.pointerId); curId = e.pointerId;
    cur = { tool, pts: [pos(e)] };
    draw();
  });
  c.addEventListener('pointermove', (e) => {
    if (!cur || e.pointerId !== curId) return;
    const p = pos(e); const q = cur.pts[cur.pts.length - 1];
    if (Math.hypot((p[0] - q[0]) * W, (p[1] - q[1]) * H) > 1.5) { cur.pts.push(p); draw(); }
  });
  const end = (e) => { if (!cur || (e && e.pointerId !== curId)) return; const st = cur; cur = null; commit([...strokes(), st]); };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  const unsub = store.subscribe((s, ch) => { if (ch.includes('ink') || ch.includes('step') || ch.includes('__restore')) draw(); });

  return {
    canvas: c,
    get tool() { return tool; },
    use(t) {
      tool = t;
      c.style.pointerEvents = t ? 'auto' : 'none';
      c.style.cursor = t === 'erase' ? 'cell' : t ? 'crosshair' : 'default';
      surface.classList.toggle('inking', !!t);
    },
    undo() { const l = strokes().slice(0, -1); commit(l); },
    clear() { commit([]); },
    redraw: draw, fit,
    dispose() { ro.disconnect(); unsub(); c.remove(); },
  };
}
