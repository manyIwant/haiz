// Optional paper sounds, off by default (a classroom does not need a book that rustles unless asked).
// Synthesised: a short band-passed noise for the lift, a softer thump when the leaf lands. No audio files.
export function pageSound() {
  let ctx = null, on = false;
  try { on = localStorage.getItem('haiz-book-sound') === '1'; } catch (e) { /* */ }
  const noise = (dur, f, q, gain, t0 = 0) => {
    if (!on) return;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      const n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) { const e = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - e, 2.2) * Math.min(1, e * 30); }
      const src = ctx.createBufferSource(); src.buffer = buf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(bp).connect(g).connect(ctx.destination);
      src.start(ctx.currentTime + t0);
    } catch (e) { /* no audio */ }
  };
  return {
    get on() { return on; },
    toggle() { on = !on; try { localStorage.setItem('haiz-book-sound', on ? '1' : '0'); } catch (e) { /* */ } if (on) noise(0.12, 2600, 0.8, 0.05); },
    lift() { noise(0.34, 3200, 0.6, 0.06); },
    land() { noise(0.16, 900, 0.9, 0.08); },
  };
}
