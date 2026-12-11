// Node checks for 05 → 06 as a timed film (lanren/world/cinema.js): the scroll triggers, a clock plays.
//   - a slow scroll, a fast flick and a 2000 px fling give the same film in time (same q at the same second)
//   - the film never runs faster than real time: dropped frames and stalls make it late, never fast
//   - continuing to scroll during playback neither speeds it up nor starts it again
//   - scrolling back up rewinds to 05 (and the page is asked to go back to 05's stop); down again resumes
//   - from 06, scrolling up rewinds; skip, pause, resume, replay, blur / hidden tab, jumps, reloads
//   - the elided walk is covered by the blink; reduced motion cuts instead of playing
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const mod = (p) => import(pathToFileURL(path.join(root, p)).href);

(async () => {
  const K = await mod('lanren/world/cinema.js');
  const checks = [];
  const ok = (m) => { checks.push(m); console.log('  ✓ ' + m); };
  const near = (a, b, eps, m) => assert(Math.abs(a - b) <= eps, `${m}: ${a} vs ${b}`);

  // the timeline: monotonic, starts at 0, ends at 1, inverse consistent, one cut covered by the blink
  let prev = -1;
  for (let t = 0; t <= K.DURATION + 0.5; t += 0.01) { const q = K.qAt(t); assert(q >= prev - 1e-9, 'q never goes back in time at ' + t); prev = q; }
  near(K.qAt(0), 0, 1e-9, 'starts at 05'); near(K.qAt(K.DURATION), 1, 1e-9, 'ends at 06');
  for (const q of [0.1, 0.3, 0.4, 0.5, 0.6, 0.8, 0.9]) near(K.qAt(K.tAt(q)), q, 1e-9, 'tAt inverts qAt at ' + q);
  const cutT = K.tAt(0.62);
  assert(K.veilAt(cutT) > 0.99 && K.veilAt(cutT - K.BLINK) === 0 && K.veilAt(cutT + K.BLINK) === 0, 'the blink closes exactly over the cut');
  assert(K.DURATION > 14 && K.DURATION < 24, 'the film lasts ' + K.DURATION + ' s');
  ok(`timeline: ${K.DURATION.toFixed(2)} s, monotonic, invertible; the elided walk is under a ${K.BLINK} s blink`);

  // the leap takes about as long as a real 3.7 m drop from a crouch (an arc of ~0.5 m up): 1.0–1.4 s
  const leap = K.tAt(0.47) - K.tAt(0.355);
  assert(leap > 1.0 && leap < 1.4, 'leap ' + leap);
  ok(`the leap plays in ${leap.toFixed(2)} s, the time a real 3.7 m drop takes; the landing holds ${(K.tAt(0.55) - K.tAt(0.47)).toFixed(1)} s`);

  // a harness: drive the cinema with a scroll profile ps(t), at a frame rate, with optional stalls
  function run({ profile, seconds = K.DURATION + 3, fps = 60, stalls = [], reduce = false, start = 3.9 }) {
    const syncs = [];
    let ps = start;
    const C = K.createCinema({ reduce, onSync: (s) => { syncs.push(s); ps = s; } });
    const trace = [];
    let t = 0, trig = null;
    C.update(ps, 1 / fps, 0);
    while (t < seconds) {
      let dt = 1 / fps;
      for (const [at, len] of stalls) if (t >= at && t < at + dt) dt += len;
      t += dt;
      ps = profile(t, ps, C);
      const p = C.update(ps, dt, t);
      if (trig === null && C.state === 'playing') trig = t;
      trace.push({ t, ps, p, st: C.state, q: C.q });
    }
    return { C, trace, trig, syncs };
  }
  const ramp = (from, to, t0, dur) => (t) => (t < t0 ? from : t > t0 + dur ? to : from + (to - from) * (t - t0) / dur);
  const qAfter = (r, s) => { const i = r.trace.findIndex((x) => x.t >= r.trig + s); return r.trace[i].q; };

  const slow = run({ profile: ramp(3.9, 5, 0.5, 6) });
  const fast = run({ profile: ramp(3.9, 5, 0.5, 0.25) });
  const fling = run({ profile: (t) => (t < 0.5 ? 3.9 : 5) });
  for (const r of [slow, fast, fling]) assert(r.trig !== null, 'the film starts');
  for (const s of [1, 3, 5.5, 7, 9, 12, 15, 17.5]) {
    near(qAfter(fast, s), qAfter(slow, s), 0.004, `fast flick vs slow scroll at +${s}s`);
    near(qAfter(fling, s), qAfter(slow, s), 0.004, `fling vs slow scroll at +${s}s`);
  }
  for (const r of [slow, fast, fling]) assert.strictEqual(r.C.state, 'done', 'all three end at 06');
  ok('a 6 s scroll, a 0.25 s flick and an instant fling play the same film: equal q at the same second after the trigger (±0.004)');

  // keep scrolling down during playback, in bursts and pauses, and jitter of a few hundredths: no effect, no restart
  const fidget = run({ profile: (t) => (t < 0.5 ? 3.9 : Math.min(5, 4.2 + 0.1 * Math.floor(t)) - 0.02 * Math.abs(Math.sin(t * 9))) });
  for (const s of [2, 6, 10, 14]) near(qAfter(fidget, s), qAfter(slow, s), 0.004, 'fidgeting scroll at +' + s);
  assert.strictEqual(fidget.C.plays, 1, 'the film started once');
  ok('scrolling on during playback (bursts, pauses, small jitter) neither changes its speed nor starts it again');
  // a deliberate scroll back up from wherever the scroll had got to rewinds at once (no need to reach 05's stop first)
  const upMid = run({ profile: (t) => (t < 0.5 ? 3.9 : t < 4 ? 4.8 : 4.8 - (t - 4) * 0.5), seconds: 6 });
  const iUp = upMid.trace.findIndex((x) => x.st === 'rewinding');
  assert(iUp > 0 && upMid.trace[iUp].t < 4.15, 'rewinds within 0.15 s of the scroll turning up: ' + upMid.trace[iUp]?.t);
  ok('a scroll back up while it plays rewinds at once, from wherever the scroll had got to');

  // frame drops: at 20 fps, and with 0.5 s and 3 s stalls, q never advances more than MAX_DT worth in one frame
  const maxRate = Math.max(...K.TIMELINE.filter((x) => x[2] > 0).map(([a, b, d]) => (b - a) / d));
  for (const r of [run({ profile: ramp(3.9, 5, 0.5, 0.3), fps: 20 }), run({ profile: ramp(3.9, 5, 0.5, 0.3), stalls: [[3, 0.5], [7, 3]] })]) {
    for (let i = 1; i < r.trace.length; i++) {
      const a = r.trace[i - 1], b = r.trace[i];
      if (a.st !== 'playing' || b.st !== 'playing') continue;
      const dq = b.q - a.q;
      const cut = a.q <= 0.62 && b.q >= 0.765;
      assert(cut || dq <= maxRate * K.MAX_DT + 1e-9, `frame ${i}: q jumped ${dq.toFixed(4)} in one frame`);
    }
  }
  const stalled = run({ profile: ramp(3.9, 5, 0.5, 0.3), stalls: [[7, 3]] });
  assert(qAfter(stalled, 9) < qAfter(slow, 9) - 0.02, 'a stalled tab makes the film late');
  ok(`dropped frames (20 fps) and stalls (0.5 s, 3 s) never move the film more than ${(K.MAX_DT * 1000).toFixed(0)} ms of film in a frame: late, never fast`);

  // scroll back up during playback: rewinds at REWIND×, ends at 05 and asks the page back to 05
  const back = run({ profile: (t) => (t < 0.5 ? 3.9 : t < 6 ? 5 : t < 6.3 ? 5 - (t - 6) * 3.4 : 4), seconds: 12 });
  const rw = back.trace.find((x) => x.st === 'rewinding');
  assert(rw, 'it rewinds');
  const ended = back.trace.find((x) => x.t > rw.t && x.st === 'idle');
  assert(ended && ended.p <= 4 + 1e-9, 'rewound to 05');
  const rewindSecs = ended.t - rw.t, playedSecs = rw.t - back.trig;
  assert(rewindSecs < playedSecs / K.REWIND + 0.4, `rewinding took ${rewindSecs.toFixed(2)} s for ${playedSecs.toFixed(2)} s of film`);
  ok(`scrolling back up while it plays rewinds it (${rewindSecs.toFixed(2)} s for ${playedSecs.toFixed(2)} s of film) to 05`);

  // changed its mind: up, then down again while rewinding → forwards again from where it was
  const mind = run({ profile: (t) => (t < 0.5 ? 3.9 : t < 6 ? 4.6 : t < 6.6 ? 4.01 : 4.5), seconds: 10 });
  const st = mind.trace.map((x) => x.st);
  const iR = st.indexOf('rewinding'), iP = st.indexOf('playing', iR);
  assert(iR > 0 && iP > iR, 'rewinding, then playing again');
  assert(mind.trace[iP].q > 0.05, 'resumes from where the rewind had got to, not from the start');
  ok('up then down again: the rewind turns round and plays on from where it was');

  // from 06: scrolling up rewinds; the page is synced to 05 at the end
  const from6 = run({ profile: (t, ps) => (t < 0.5 ? 3.9 : t < 20 ? 5 : t < 20.2 ? 4.85 : ps), seconds: 30 });
  const t20 = from6.trace.find((x) => x.t > 20.05);
  assert.strictEqual(t20.st, 'rewinding', 'scrolling up from 06 rewinds');
  assert.strictEqual(from6.trace.at(-1).st, 'idle', 'and ends at 05');
  assert.deepStrictEqual(from6.syncs.slice(-1), [4], 'the page is asked to go back to 05');
  ok('from 06, scrolling up plays the film backwards to 05, and the page returns to 05');

  // controls: pause holds, resume continues, skip goes to 06 and syncs, replay restarts once
  {
    const syncs = [];
    const C = K.createCinema({ onSync: (s) => syncs.push(s) });
    C.update(3.9, 1 / 60, 0); C.update(4.2, 1 / 60, 0.02);
    assert.strictEqual(C.state, 'playing');
    for (let i = 0; i < 60; i++) C.update(4.2, 1 / 60, 0.02 + i / 60);
    const q0 = C.q; C.pause();
    for (let i = 0; i < 300; i++) C.update(4.2 + i * 0.0025, 1 / 60, 1 + i / 60);
    assert.strictEqual(C.q, q0, 'paused: nothing moves while the scroll goes on down');
    C.resume(); C.update(4.95, 1 / 60, 7); assert(C.q > q0, 'resumes');
    C.visibility(false); assert.strictEqual(C.state, 'paused', 'a hidden tab pauses');
    C.visibility(true); assert.strictEqual(C.state, 'playing', '…and its return resumes');
    C.pause(); C.visibility(false); C.visibility(true); assert.strictEqual(C.state, 'paused', 'a pause by the visitor survives a blur');
    C.skip(8); assert.strictEqual(C.state, 'done'); assert(C.skipped); assert.deepStrictEqual(syncs, [5]);
    assert.strictEqual(C.update(5, 1 / 60, 8.1), 5);
    C.replay(9); assert.strictEqual(C.state, 'playing'); assert.strictEqual(C.plays, 2); near(C.q, 0, 1e-9, 'replay from the start');
    C.back(10); assert.strictEqual(C.state, 'rewinding'); assert.strictEqual(syncs.at(-1), 4);
    ok('pause holds while the scroll goes on; blur / hidden tab pause and resume; skip lands on 06; replay; back to 05');
  }

  // reloads and links that land inside the film: no film starts by itself
  {
    const s1 = []; const A = K.createCinema({ onSync: (s) => s1.push(s) });
    assert.strictEqual(A.update(4.7, 1 / 60, 0), 5); assert.strictEqual(A.state, 'done'); assert.deepStrictEqual(s1, [5]);
    const s2 = []; const B = K.createCinema({ onSync: (s) => s2.push(s) });
    assert.strictEqual(B.update(4.3, 1 / 60, 0), 4); assert.strictEqual(B.state, 'idle'); assert.deepStrictEqual(s2, [4]);
    const D = K.createCinema();
    assert.strictEqual(D.update(5, 1 / 60, 0), 5); assert.strictEqual(D.state, 'done');
    // a chosen chapter (index, chapter nav) from 01 to 06 passes through 05 → 06 without playing it
    const E = K.createCinema(); E.update(0.5, 1 / 60, 0); E.jump(5, 0.1);
    for (let i = 0; i < 60; i++) E.update(0.5 + i * 0.075, 1 / 60, 0.1 + i / 60);
    assert.strictEqual(E.state, 'done'); assert.strictEqual(E.plays, 0);
    // the End key at 05 on a slow renderer: 3 s frames outlive the 2.5 s guard while the scrubbed scroll creeps to 06
    const F = K.createCinema(); F.update(4, 1 / 60, 0); F.jump(5, 1);
    for (let i = 0; i < 12; i++) assert.strictEqual(F.update(Math.min(5, 4 + i * 0.1), 3, 1 + i * 3), 5, 'End holds 06 at frame ' + i);
    assert.strictEqual(F.plays, 0);
    // from 06 the scroll is moved to 03 (a link, scrollTo): the film may start to rewind, but once the
    // scroll is below 05 it lets go, and never pulls the page back to 05
    const s3 = []; const G = K.createCinema({ onSync: (s) => s3.push(s) }); G.update(5, 1 / 60, 0);
    let shown3;
    for (let i = 0; i <= 30; i++) shown3 = G.update(Math.max(2, 5 - i * 0.12), 1, 1 + i);
    assert.strictEqual(G.state, 'idle'); assert.strictEqual(shown3, 2); assert.deepStrictEqual(s3, []);
    const world = fs.readFileSync(path.join(root, 'lanren/world/world.js'), 'utf8');
    assert.match(world, /e\.key === 'End' && cinema\.state !== 'done'\) cinema\.jump\(5/, 'End outside the film is a jump');
    ok('a reload at 06 or past half-way holds 06; earlier returns to 05; a jump to 06 never plays the film');
  }

  // reduced motion: the trigger cuts to 06, and up cuts back to 05
  {
    const r = run({ profile: (t) => (t < 0.5 ? 3.9 : t < 3 ? 4.2 : t < 3.3 ? 4.0 : 4.0), reduce: true, seconds: 5 });
    const first = r.trace.find((x) => x.t > 0.5);
    assert.strictEqual(first.st, 'done', 'reduced motion: no playback, straight to 06');
    ok('prefers-reduced-motion: the descent is a cut to 06 (and back), never an animation');
  }

  // armed: between 05 and the trigger nothing moves and a cue shows
  {
    const C = K.createCinema(); C.update(3.9, 1 / 60, 0);
    assert.strictEqual(C.update(4 + K.TRIGGER / 2, 1 / 60, 0.1), 4); assert.strictEqual(C.state, 'armed');
    assert.strictEqual(C.update(3.98, 1 / 60, 0.2), 3.98); assert.strictEqual(C.state, 'idle');
    ok(`armed: the first ${K.TRIGGER} of scroll past 05 only shows the cue; nothing moves until the trigger`);
  }

  // the homepage drives the film through the cinema, not the scroll (and keeps ?film=scrub for review)
  const home = fs.readFileSync(path.join(root, 'lanren/js/home.js'), 'utf8');
  assert(/cine\.update\(state\.ps/.test(home), 'home steps the cinema with the scroll position');
  assert(/if \(filmScrub\) for \(const q of FILM_BEATS\)/.test(home), 'no snap stops inside the timed film');
  ok('home.js: the scroll position (ps) and the shown p are separate; no snap stops inside the film');

  fs.writeFileSync(path.join(__dirname, 'world-cinema-results.json'), JSON.stringify({ date: new Date().toISOString(), duration: K.DURATION, checks }, null, 2));
  console.log(`world-cinema: ${checks.length} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
