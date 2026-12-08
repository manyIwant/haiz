// One clock for the whole lesson (inherits the rule from HAIZ Experiment 005:
// nothing requests animation frames when nothing moves).
// Tickers return true while they still need frames.
const tickers = new Set();
let raf = 0;
let last = 0;
export const motion = {
  scale: 1, // global slow-motion for the teacher (0.25 … 1)
  reduced: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  frames: 0,
};

function loop(now) {
  const dt = Math.min(0.05, (now - (last || now)) / 1000);
  last = now;
  motion.frames++;
  let alive = false;
  tickers.forEach((fn) => {
    if (fn(dt, now)) alive = true; else tickers.delete(fn);
  });
  raf = alive || tickers.size ? requestAnimationFrame(loop) : 0;
  if (!raf) last = 0;
}

export function tick(fn) {
  tickers.add(fn);
  if (!raf) raf = requestAnimationFrame(loop);
  return () => tickers.delete(fn);
}

// Critically damped spring toward a target; returns a controller.
export function spring(value, { stiffness = 170, damping = 26, onChange } = {}) {
  let x = value, v = 0, target = value, running = false;
  const step = (dt) => {
    if (motion.reduced) { x = target; v = 0; onChange && onChange(x); running = false; return false; }
    const f = -stiffness * (x - target) - damping * v;
    v += f * dt; x += v * dt;
    if (Math.abs(x - target) < 1e-4 && Math.abs(v) < 1e-3) { x = target; v = 0; onChange && onChange(x); running = false; return false; }
    onChange && onChange(x);
    return true;
  };
  return {
    get value() { return x; },
    get target() { return target; },
    to(t) { target = t; if (!running) { running = true; tick(step); } },
    set(t) { x = target = t; v = 0; onChange && onChange(x); },
  };
}

export const ease = {
  // the HAIZ discrete curve (005): cubic-bezier(.32,.72,0,1) approximated
  out: (t) => 1 - Math.pow(1 - t, 3.2),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
};

export function tween(ms, fn, curve = ease.inOut) {
  return new Promise((resolve) => {
    if (motion.reduced || ms <= 0) { fn(1); resolve(); return; }
    let t = 0;
    tick((dt) => {
      t += (dt * 1000 * motion.scale) / ms;
      if (t >= 1) { fn(1); resolve(); return false; }
      fn(curve(t));
      return true;
    });
  });
}
