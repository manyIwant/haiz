// 05 → 06 as a film that plays in its own time (pure; Node-testable).
//
// Until December 2026 the walker's film (film.js) was scrubbed by the scroll: q = p − 4 followed
// the wheel frame by frame, so a fast flick of the wheel or a swipe ran the leap, the landing
// and the walk like a video on fast-forward. The scroll now only *starts* the film; a clock
// plays it at the director's pace, whatever the wheel does afterwards.
//
//   idle       p ≤ 4: chapter 05 (or anything above it). The scroll owns p as before.
//   armed      the scroll has gone a little past 05 (4 < p < 4 + TRIGGER): nothing moves yet,
//              a cue says that one more step starts the descent
//   playing    the clock runs t → q (TIMELINE); scrolling on neither speeds it up nor repeats it
//   paused     the visitor paused it, or the tab lost visibility / focus (resumes by itself
//              only after an automatic pause)
//   rewinding  the visitor scrolled back up (or asked to go back to 05): the film runs
//              backwards at REWIND× in time, to 05, and the page returns to 05's stop
//   done       06 holds (p = 5). `skipped` says whether it got there by skipping
//
// The film itself (pose of the walker and the eye for every q) is still film.js: this file
// only decides which q is on screen. Wall-clock steps are capped (MAX_DT), so a dropped frame
// or a stalled tab makes the film late, never fast: the walker cannot lurch forward.
//
// Elision: the walk away from the tree is 28 m. Walked in real time it would hold the picture
// for twenty seconds, so the timeline drops the middle of it behind a short blink (a match
// cut on the same heading, the same light and the same step): `veil` is that blink.

export const TRIGGER = 0.035;     // how far past 05 the scroll goes before the film starts
export const REWIND = 3;          // backwards, the film runs this much faster
export const MAX_DT = 0.1;        // longest clock step (s): a slow device plays in real time; a stall delays, never skips
export const BLINK = 0.42;        // the elision's blink (s), centred on the cut
export const BACK_FROM_06 = 0.08; // scrolling up this far from 06 rewinds to 05
/** how far below 05 the scroll must go before the film lets go of the picture */
export const LEAVE = 0.05;
export const BACK_IN_FILM = 0.04; // scrolling up this far (from the furthest point) while it plays rewinds

// [q from, q to, seconds]. A zero-length span is a cut (q jumps, the veil covers it).
export const TIMELINE = [
  [0.00, 0.20, 3.0],   // the eye leaves the crown, becomes a person, looks down at the body
  [0.20, 0.355, 2.6],  // three careful steps out along the limb, a crouch
  [0.355, 0.47, 1.15], // the leap: about 3.7 m down (a thrown arc, ~1.1 s of real flight)
  [0.47, 0.55, 1.7],   // the landing: the knees take it, a breath, the gaze comes up
  [0.55, 0.62, 2.7],   // walking away from the tree
  [0.62, 0.765, 0],    // — the cut: the middle of the walk is elided —
  [0.765, 0.82, 2.4],  // the last steps to where 06 stands
  [0.82, 1.00, 4.6]    // the turn: head, shoulders, feet; the gaze rises to the whole tree
];
export const DURATION = TIMELINE.reduce((s, x) => s + x[2], 0);
const CUTS = (() => { let t = 0; const c = []; for (const [, , d] of TIMELINE) { if (d === 0) c.push(t); t += d; } return c; })();

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** film progress q for clock time t (s) */
export function qAt(t) {
  t = clamp(t, 0, DURATION);
  let t0 = 0;
  for (const [a, b, d] of TIMELINE) {
    if (d === 0) { if (t <= t0) return a; continue; }
    if (t <= t0 + d) return a + (b - a) * ((t - t0) / d);
    t0 += d;
  }
  return 1;
}
/** clock time for a film progress q (the inverse of qAt; inside a cut, the time of the cut) */
export function tAt(q) {
  q = clamp(q, 0, 1);
  let t0 = 0;
  for (const [a, b, d] of TIMELINE) {
    if (q <= b) return d === 0 ? t0 : t0 + d * ((q - a) / (b - a));
    t0 += d;
  }
  return DURATION;
}
/** how dark the blink is at clock time t (0 open … 1 closed) */
export function veilAt(t) {
  let v = 0;
  for (const c of CUTS) v = Math.max(v, 1 - Math.abs(t - c) / (BLINK / 2));
  v = clamp(v, 0, 1);
  return v * v * (3 - 2 * v);
}

/**
 * The film's state machine.
 *   onSync(stop)  ask the page to move its scroll to chapter `stop` (4 or 5) without animating,
 *                 so that the scroll agrees with the picture again
 *   onState(s)    told whenever the state changes (for the interface)
 *   reduce        prefers-reduced-motion: no playback, a cut straight to 06 (and back)
 */
export function createCinema({ onSync = () => {}, onState = () => {}, reduce = false } = {}) {
  const C = {
    state: 'idle', t: 0, skipped: false, autoPaused: false, plays: 0,
    lastPs: null, guard: null, peak: 0,
    get q() { return qAt(C.t); },
    get p() { return C.state === 'idle' ? null : C.state === 'armed' ? 4 : C.state === 'done' ? 5 : 4 + qAt(C.t); },
    get veil() { return C.state === 'playing' || C.state === 'rewinding' || C.state === 'paused' ? veilAt(C.t) : 0; },
    get active() { return C.state === 'playing' || C.state === 'paused' || C.state === 'rewinding'; }
  };
  const set = (s) => { if (C.state === s) return; const prev = C.state; C.state = s; onState(s, prev); };
  // after asking the page to move, ignore the scroll until it has arrived (GSAP's scrub eases)
  const sync = (stop, now) => { C.guard = { stop, until: now + 2.5 }; onSync(stop); };
  const guarded = (ps, now) => {
    if (!C.guard) return false;
    if (Math.abs(ps - C.guard.stop) < 0.01 || now > C.guard.until) { C.guard = null; return false; }
    return true;
  };

  function play(now) { C.peak = C.lastPs ?? 4; C.skipped = false; C.autoPaused = false; C.plays++; set('playing'); if (reduce) finish(now, true); }
  function finish(now, skipped) { C.t = DURATION; C.skipped = skipped; set('done'); sync(5, now); }
  function rewind() { C.autoPaused = false; if (reduce) C.t = 0; set('rewinding'); }

  /**
   * One frame. `ps` is the scroll's own p (already scrubbed), `dt` the wall step (s), `now` a
   * clock in seconds. Returns the p to show.
   */
  C.update = (ps, dt, now = 0) => {
    const first = C.lastPs === null;
    const up = !first && ps < C.lastPs - 1e-4, down = !first && ps > C.lastPs + 1e-4;
    C.lastPs = ps;
    const step = Math.min(Math.max(dt, 0), MAX_DT);
    const held = guarded(ps, now);
    // the scroll has left the film below 05 (a fling up past 05, a jump to an earlier act): the
    // film lets go at once; the page is never pulled back to 05
    if (!held && ps < 4 - LEAVE && C.state !== 'idle' && C.state !== 'armed') { C.t = 0; C.autoPaused = false; set('idle'); return ps; }
    switch (C.state) {
      case 'idle': case 'armed':
        if (ps <= 4) { set('idle'); return ps; }
        if (ps < 4 + TRIGGER) { set('armed'); return 4; }
        if (first || held) {
          // a reload or a link that lands inside the film: no film starts by itself
          if (ps >= 4.5) { C.t = DURATION; C.skipped = true; set('done'); if (ps < 4.995) sync(5, now); return 5; }
          set('idle'); sync(4, now); return 4;
        }
        C.t = 0; play(now);
        return C.p;
      case 'playing':
        C.peak = Math.max(C.peak, ps);
        if (!held && up && (ps < 4 + TRIGGER * 0.5 || C.peak - ps > BACK_IN_FILM)) { rewind(); return C.p; }
        C.t += step;
        if (C.t >= DURATION) { finish(now, false); return 5; }
        return C.p;
      case 'paused':
        C.peak = Math.max(C.peak, ps);
        if (!held && up && (ps < 4 + TRIGGER * 0.5 || C.peak - ps > BACK_IN_FILM)) { rewind(); return C.p; }
        return C.p;
      case 'rewinding':
        if (!held && down && ps >= 4 + TRIGGER) { C.peak = ps; set('playing'); return C.p; }   // changed its mind: forwards again
        C.t -= step * REWIND;
        if (reduce) C.t = 0;
        if (C.t <= 0) { C.t = 0; set('idle'); if (ps > 4) sync(4, now); return Math.min(ps, 4); }
        return C.p;
      case 'done':
        if (!held && ps < 5 - BACK_FROM_06 && up) { rewind(); return C.p; }
        return 5;
    }
    return ps;
  };
  // ---- the visitor's controls
  C.pause = () => { if (C.state === 'playing') { C.autoPaused = false; set('paused'); } };
  C.resume = () => { if (C.state === 'paused') { C.autoPaused = false; set('playing'); } };
  C.toggle = () => (C.state === 'playing' ? C.pause() : C.resume());
  C.skip = (now = 0) => { if (C.state !== 'done') finish(now, true); };
  C.replay = (now = 0) => { C.t = 0; C.guard = null; play(now); C.peak = Infinity; };   // replayed from 06: only a real scroll back up (below the trigger) rewinds
  C.back = (now = 0) => { if (C.state === 'idle') return; if (C.state === 'done') C.t = DURATION; rewind(); sync(4, now); };
  /** the page lost (or regained) visibility or focus */
  C.visibility = (visible) => {
    if (!visible && C.state === 'playing') { set('paused'); C.autoPaused = true; }
    else if (visible && C.state === 'paused' && C.autoPaused) { C.autoPaused = false; set('playing'); }
  };
  /** a deliberate jump (chapter links, the index): no film, straight to where it was asked */
  C.jump = (stop, now = 0) => {
    C.guard = { stop, until: now + 2.5 };
    if (stop >= 5) { C.t = DURATION; C.skipped = true; set('done'); }
    else { C.t = 0; set('idle'); }
  };
  /** review and tests: put the film at q (paused there) */
  C.seek = (q) => { C.t = tAt(q); set(q >= 1 ? 'done' : 'paused'); };
  return C;
}
