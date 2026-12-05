// @ts-nocheck
// HAIZ POST · 纸张物理：齿孔撕裂、分离、重逢吸附
// Verlet 积分 + 距离约束（Jakobsen 2001 “Advanced Character Physics” 的方法，自行实现）。
// 每枚邮票（或半枚）是一张很硬的纸：粗网格 + 结构/剪切/弯曲约束；两张纸之间用“齿孔链”连接，链被拉长超过阈值就断。
// 断开的顺序由受力决定：从拉扯点最近的一端开始，一孔一孔地撕开。

export class Piece {
  constructor(id, x, y, w, h, nx = 5, ny = 6) {
    this.id = id; this.w = w; this.h = h; this.nx = nx; this.ny = ny; this.nodes = []; this.links = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const px = x + (i / nx) * w, py = y + (j / ny) * h; this.nodes.push({ x: px, y: py, ox: px, oy: py, pin: false, piece: this, i, j }); }
    const N = (i, j) => this.nodes[j * (nx + 1) + i];
    this.N = N;
    const link = (a, b, k = 1) => this.links.push({ a, b, rest: Math.hypot(a.x - b.x, a.y - b.y), k });
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      if (i < nx) link(N(i, j), N(i + 1, j)); if (j < ny) link(N(i, j), N(i, j + 1));
      if (i < nx && j < ny) { link(N(i, j), N(i + 1, j + 1)); link(N(i + 1, j), N(i, j + 1)); }
      if (i < nx - 1) link(N(i, j), N(i + 2, j), 0.6); if (j < ny - 1) link(N(i, j), N(i, j + 2), 0.6);
    }
    this.lift = 0; // 抬起程度（视觉）
  }
  corners() { const { nx, ny, N } = this; return [N(0, 0), N(nx, 0), N(0, ny), N(nx, ny)]; }
  // 用三个角点求仿射：纸很硬，整体当作一张平面来画
  affine() {
    const [a, b, c, d] = this.corners();
    // 用四角平均以减少单点抖动
    const ox = (a.x + b.x + c.x + d.x) / 4, oy = (a.y + b.y + c.y + d.y) / 4;
    const ux = ((b.x - a.x) + (d.x - c.x)) / 2 / this.w, uy = ((b.y - a.y) + (d.y - c.y)) / 2 / this.w;
    const vx = ((c.x - a.x) + (d.x - b.x)) / 2 / this.h, vy = ((c.y - a.y) + (d.y - b.y)) / 2 / this.h;
    return { a: ux, b: uy, c: vx, d: vy, e: ox - ux * this.w / 2 - vx * this.h / 2, f: oy - uy * this.w / 2 - vy * this.h / 2 };
  }
  center() { const c = this.corners(); return [(c[0].x + c[3].x) / 2, (c[0].y + c[3].y) / 2]; }
  angle() { const [a, b] = this.corners(); return Math.atan2(b.y - a.y, b.x - a.x); }
  contains(x, y) { const m = this.affine(); const det = m.a * m.d - m.b * m.c; const lx = (m.d * (x - m.e) - m.c * (y - m.f)) / det, ly = (-m.b * (x - m.e) + m.a * (y - m.f)) / det; return lx >= 0 && ly >= 0 && lx <= this.w && ly <= this.h ? [lx, ly] : null; }
}

export class World {
  constructor() { this.pieces = []; this.perfs = []; this.drag = null; this.onBreak = null; this.damping = 0.9; this.iter = 18; this.bounds = null; this.broken = []; }
  add(p) { this.pieces.push(p); return p; }
  // 齿孔：把 A 的一列和 B 的一列逐行连起来。strength：断裂所需伸长（像素）
  perforate(A, colA, B, colB, { strength = 9, jitter = 0.35, seed = 1 } = {}) {
    let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let j = 0; j <= A.ny; j++) { const a = A.N(colA, j), b = B.N(colB, j); this.perfs.push({ a, b, rest: Math.hypot(a.x - b.x, a.y - b.y), limit: strength * (1 - jitter / 2 + r() * jitter), broken: false, j, t: 0 }); }
  }
  grab(x, y) {
    for (let k = this.pieces.length - 1; k >= 0; k--) { const p = this.pieces[k]; if (p.locked) continue; const loc = p.contains(x, y); if (!loc) continue;
      // 抓住离手指最近的节点
      let best = null, bd = 1e9; for (const n of p.nodes) { const d = Math.hypot(n.x - x, n.y - y); if (d < bd) { bd = d; best = n; } }
      this.drag = { node: best, piece: p, dx: best.x - x, dy: best.y - y, x, y }; p.lift = 1; this.pieces.splice(k, 1); this.pieces.push(p); return p; }
    return null;
  }
  move(x, y) { if (this.drag) { this.drag.x = x; this.drag.y = y; } }
  release() { if (this.drag) { this.drag.node.held = false; this.drag.piece.lift = 0; this.drag = null; }
    // 只剩最后一孔还连着时松手：它会自己断（纸的回弹）
    const left = this.perfs.filter((q) => !q.broken); if (left.length === 1 && this.broken.length) { const q = left[0]; q.broken = true; q.when = performance.now(); this.broken.push(q); this.onBreak?.(q, 0); } }
  step(dt = 1 / 60) {
    for (const p of this.pieces) for (const n of p.nodes) { if (n.pin) { n.ox = n.x; n.oy = n.y; continue; } const vx = (n.x - n.ox) * this.damping, vy = (n.y - n.oy) * this.damping; n.ox = n.x; n.oy = n.y; n.x += vx; n.y += vy; }
    for (let it = 0; it < this.iter; it++) {
      if (this.drag) { const n = this.drag.node; const tx = this.drag.x + this.drag.dx, ty = this.drag.y + this.drag.dy; const d = Math.hypot(tx - n.x, ty - n.y), mx = 14; const k = d > mx ? mx / d : 1; n.x += (tx - n.x) * k; n.y += (ty - n.y) * k; n.held = true; }
      for (const p of this.pieces) for (const l of p.links) this.solve(l.a, l.b, l.rest, l.k);
      for (const q of this.perfs) { if (q.broken) continue; this.solve(q.a, q.b, q.rest, 0.5); }
      if (this.bounds) for (const p of this.pieces) for (const n of p.nodes) { const B = this.bounds; n.x = Math.max(B.x, Math.min(B.x + B.w, n.x)); n.y = Math.max(B.y, Math.min(B.y + B.h, n.y)); }
    }
    // 断裂判定：每帧最多断一孔，保证“一孔一孔”的手感
    let worst = null, ws = 0;
    for (const q of this.perfs) { if (q.broken) continue; const L = Math.hypot(q.a.x - q.b.x, q.a.y - q.b.y); q.t = (L - q.rest) / q.limit; if (q.t > 1 && q.t > ws) { ws = q.t; worst = q; } }
    if (worst) { worst.broken = true; worst.when = performance.now(); this.broken.push(worst); this.onBreak?.(worst, this.perfs.filter((q) => !q.broken).length); }
    // 拉得太狠（远超阈值）的，同一帧一起断：慢撕是一孔一孔，猛撕是一下子
    for (const q of this.perfs) if (!q.broken && q.t > 2.5) { q.broken = true; q.when = performance.now(); this.broken.push(q); this.onBreak?.(q, this.perfs.filter((x) => !x.broken).length); }
  }
  solve(a, b, rest, k) { const dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy) || 1e-6; const diff = ((d - rest) / d) * 0.5 * k; const ma = a.pin || a.held ? 0 : 1, mb = b.pin || b.held ? 0 : 1; const s = ma + mb; if (!s) return; const ox = dx * diff * 2 / s, oy = dy * diff * 2 / s; if (ma) { a.x += ox; a.y += oy; } if (mb) { b.x -= ox; b.y -= oy; } }
  remaining() { return this.perfs.filter((q) => !q.broken).length; }
}

// 画一块纸：贴图 tex，可选裁剪路径（在纸的局部坐标里），投影随 lift 变化
export function drawPiece(g, p, tex, { clip = null, shadow = 0.25, tilt = 0, sx = 0, sy = 0, sw = null, sh = null, dpr = 1, alpha = 1 } = {}) {
  const m = p.affine(); const L = p.lift || 0;
  g.save(); g.globalAlpha = alpha;
  g.setTransform(dpr * m.a, dpr * m.b, dpr * m.c, dpr * m.d, dpr * m.e, dpr * m.f);
  if (L || shadow) { // 投影：在局部坐标中画一个偏移的模糊形状
    g.save(); g.shadowColor = `rgba(0,0,0,${0.18 + 0.22 * L})`; g.shadowBlur = 8 + 26 * L; g.shadowOffsetX = 2 + 8 * L; g.shadowOffsetY = 5 + 22 * L;
    if (clip) g.clip(clip); g.globalAlpha = 0.999; g.drawImage(tex, sx, sy, sw ?? tex.width, sh ?? tex.height, 0, 0, p.w, p.h); g.restore();
  }
  if (L) { const k = 1 + 0.03 * L; g.translate(p.w / 2, p.h / 2); g.scale(k, k); g.translate(-p.w / 2, -p.h / 2 - 3 * L); }
  if (clip) g.clip(clip);
  g.drawImage(tex, sx, sy, sw ?? tex.width, sh ?? tex.height, 0, 0, p.w, p.h);
  if (L) { const lg = g.createLinearGradient(0, 0, p.w, p.h); lg.addColorStop(0, `rgba(255,255,255,${0.10 * L})`); lg.addColorStop(1, `rgba(0,0,0,${0.06 * L})`); g.fillStyle = lg; g.fillRect(0, 0, p.w, p.h); }
  g.restore();
}

// 撕口的纸纤维：在断开的齿孔处，两边各拉出几缕
export function drawFibers(g, world, color = "#efe9dc", { scale = 1 } = {}) {
  g.save(); g.strokeStyle = color; g.lineCap = "round";
  for (const q of world.perfs) {
    if (!q.broken) { // 尚未断开但被拉紧：纤维被拉长、发白
      if (q.t > 0.35) { g.globalAlpha = Math.min(1, (q.t - 0.35) * 1.6); g.lineWidth = 0.6 * scale; const n = 5; for (let k = 0; k < n; k++) { const f = (k + 0.5) / n; g.beginPath(); g.moveTo(q.a.x, q.a.y - 8 + f * 16); g.lineTo(q.b.x, q.b.y - 8 + f * 16); g.stroke(); } }
      continue;
    }
    const age = Math.min(1, (performance.now() - (q.when || 0)) / 400);
    let s = q.j * 7919 + 13; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (const [n, dir] of [[q.a, 1], [q.b, -1]]) for (let k = 0; k < 6; k++) { g.globalAlpha = 0.85; g.lineWidth = (0.3 + r() * 0.6) * scale; const yy = n.y - 9 + r() * 18; g.beginPath(); g.moveTo(n.x, yy); g.lineTo(n.x + dir * (1 + r() * 5) * (0.4 + 0.6 * age) * scale, yy + (r() - 0.5) * 3 * scale); g.stroke(); }
  }
  g.restore();
}
