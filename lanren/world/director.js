// 05 → 06, directed: where the lens stands while the walker's film plays (pure; Node-testable).
//
// film.js says where the walker is and where its eye looks, for every q. Seen only through that
// eye, the limb, the leap and the landing were a camera staring at its own block feet and then at
// dark grass for half the film (the December 2026 review frames). Here the lens stays outside the
// body for the part of the film that is about the body, and goes into the eye for the part that is
// about looking:
//
//   0.00–0.20   05's lens tilts down: the student is already on the long limb below it, rising
//               from a crouch (they climbed out while we were looking at the view). The lens
//               settles a little behind and above their shoulder, looking where they look.
//   0.20–0.355  it follows them out along the limb, keeping that place over the shoulder
//   0.355–0.47  the leap: the lens stops where it was and only pans, so the drop reads at its
//               real height against the campus beyond
//   0.47–0.55   it comes down behind the landed student (a crane move, ending at head height)
//   0.55–0.62   it pushes into their eye as they walk away: from here on the film is first person
//               (the elided walk, the turn, and V4's 06 frame exactly as film.js has them)
//
// `third` is how much the lens is outside the body (1 outside, 0 in the eye): the body draws its
// head and pack only while the lens is outside. ?film=eye keeps the first-person-only film.
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const smoother = (x) => { x = clamp01(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const seg = (q, a, b) => clamp01((q - a) / (b - a));
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const D2R = Math.PI / 180;
const fwdOf = (yaw) => [Math.sin(yaw * D2R), 0, Math.cos(yaw * D2R)];
const rightOf = (yaw) => [-Math.cos(yaw * D2R), 0, Math.sin(yaw * D2R)];   // the walker's right (+Z front, +X left)
const add = (...v) => v.reduce((s, x) => [s[0] + x[0], s[1] + x[1], s[2] + x[2]], [0, 0, 0]);
const mul = (v, k) => [v[0] * k, v[1] * k, v[2] * k];

export const OVER = { back: 2.3, side: 0.75, up: 1.55 };   // over the shoulder on the limb (m)
export const BEHIND = { back: 2.6, side: 0.55, up: 0.75 };  // behind the landed walker (m above the eye line: head height)
export const LOOK_AHEAD = 4.5;                              // the lens looks past the walker, where they look

/** how far the lens is outside the body at q */
export function thirdAt(q) {
  // from 05's own lens (q = 0, outside any body) until the push into the eye after the landing
  return q < 0.55 ? 1 : 1 - smoother(seg(q, 0.55, 0.62));
}

/**
 * Direct a film (film.js makeFilm result). Returns pose(q) → { q, body, cam, beat, third }.
 * `facts` are the film's own (S, J, L, yLimb, yLeap, yAway).
 */
export function directFilm(film) {
  const F = film.facts;
  const chest = (b) => [b.x, b.y + 1.3, b.z];
  // the lens over the shoulder of a walker at b, heading yaw
  const over = (b, yaw, o = OVER) => add([b.x, b.y, b.z], mul(fwdOf(yaw), -o.back), mul(rightOf(yaw), o.side), [0, o.up + 1.0, 0]);
  const aheadOf = (b, yaw, k = LOOK_AHEAD) => add(chest(b), mul(fwdOf(yaw), k), [0, -0.4, 0]);
  // where the lens waits during the leap: over the shoulder at the moment of the jump
  const jumpPose = film.pose(0.355);
  const leapEye = over(jumpPose.body, F.yLeap);
  const landed = film.pose(0.55);

  function pose(qIn) {
    const q = clamp01(qIn);
    const base = film.pose(q);
    const third = thirdAt(q);
    const body = { ...base.body };
    // the student is already on the limb, crouched where they climbed out; they rise as the lens finds them
    if (q < 0.2) { body.show = q > 0.02; body.crouch = Math.max(body.crouch, 0.85 * (1 - smooth(seg(q, 0.05, 0.15)))); }
    if (third <= 0) return { ...base, body, third: 0 };
    let eye, look;
    if (q < 0.355) {
      const yaw = q < 0.2 ? F.yLimb : body.yaw;
      eye = over(body, yaw); look = aheadOf(body, yaw);
      // 05 → the shoulder: the lens leaves V4's 05 eye and settles behind the student
      if (q < 0.2) {
        const e5 = [film.pose(0).cam.ex, film.pose(0).cam.ey, film.pose(0).cam.ez];
        const l5 = [film.pose(0).cam.lx, film.pose(0).cam.ly, film.pose(0).cam.lz];
        const m = smoother(seg(q, 0.0, 0.18));
        eye = lerp3(e5, eye, m); look = lerp3(l5, look, smooth(seg(q, 0.0, 0.14)));
      }
    } else if (q < 0.47) {
      // the leap: the lens holds still and pans down with the fall
      const t = seg(q, 0.355, 0.47);
      eye = add(leapEye, [0, 0.25 * smooth(t), 0]);
      look = lerp3(aheadOf(jumpPose.body, F.yLeap), [body.x, body.y + 0.9, body.z], smooth(seg(t, 0, 0.7)));
    } else {
      // the crane down behind the landed walker, then (0.55–0.62) into the eye
      const t = seg(q, 0.47, 0.55), d = smoother(t);
      const end = over(landed.body, F.yAway, BEHIND);
      const after = q > 0.55 ? over(body, F.yAway, BEHIND) : end;
      eye = lerp3(add(leapEye, [0, 0.25, 0]), after, d);
      const lk = q > 0.55 ? aheadOf(body, F.yAway, 6) : aheadOf(landed.body, F.yAway, 6);
      look = lerp3([body.x, body.y + 0.9, body.z], lk, smooth(seg(t, 0.15, 1)));
    }
    // blend with the walker's own eye (film.js) by `third`
    const c = base.cam;
    const ex = lerp(c.ex, eye[0], third), ey = lerp(c.ey, eye[1], third), ez = lerp(c.ez, eye[2], third);
    const lx = lerp(c.lx, look[0], third), ly = lerp(c.ly, look[1], third), lz = lerp(c.lz, look[2], third);
    const dx = lx - ex, dy = ly - ey, dz = lz - ez, h = Math.hypot(dx, dz);
    const dist = Math.hypot(dx, dy, dz);
    const cam = { ...c, ex, ey, ez, lx, ly, lz, dist, yaw: Math.atan2(dx, dz) / D2R, pitch: Math.atan2(dy, h) / D2R,
      fov: lerp(c.fov, 52, third), auth: lerp(c.auth, 0, third) };
    return { ...base, body, cam, third };
  }
  return { pose, facts: F, film };
}
