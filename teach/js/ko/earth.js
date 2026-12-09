// Earth's motion · Knowledge Object (WebGL + a 2D annotation layer).
//
// One earth, one sun, one set of numbers (day of year, local solar time at Haikou):
//   orbit   the earth on its orbit; its axis keeps the same direction in space all year
//   globe   close up: day and night from the actual sun direction, the subsolar point, Haikou
//   side    the textbook "illumination diagram": the same sphere seen at right angles to the sunlight
//   ink     the same globe drawn as a line diagram (coastlines from the same land data, night hatched)
//   chart   subsolar latitude and Haikou's day length over the year, read from the same formulas
// The photographic globe and the line diagram are one mesh and one shader: a blend, not two pictures.

import * as THREE from '../../vendor/three/three.module.min.js';
import { declination, dayLength, noonAltitude, solarLongitude, SEASONS, HAIKOU, dateLabel, timeLabel, OBLIQUITY } from './earth-model.js';
import { SEM, font, line, arrow, lerp, clamp, smooth, quality } from '../core/plate.js';
import { spring, tick, motion } from '../core/clock.js';

export const meta = { id: 'earth', title: '地球的运动', representations: ['orbit', 'globe', 'side', 'ink', 'chart'] };

export const GC = { sun: '#c08a2a', subsolar: '#b8462b', haikou: '#2f7a58', tropic: '#9a7230', polar: '#2c5f8d', axis: '#1d2422', night: '#1d2422' };

export function defaultState(o = {}) {
  return { day: 79, hour: 12, speed: 'year', playing: false, lat: HAIKOU.lat, view: { cam: 0, side: 0, ink: 0, chart: 0, grid: 1 }, ...o };
}
export const liveMap = {
  day: { get: (s) => s.day, set: (v) => ({ day: v }) },
  hour: { get: (s) => s.hour, set: (v) => ({ hour: v }) },
  lat: { get: (s) => s.lat, set: (v) => ({ lat: v }) },
  season: { get: (s) => nearestSeason(s.day), set: (v) => ({ day: +v }) },
  speed: { get: (s) => s.speed, set: (v) => ({ speed: v }) },
};
function nearestSeason(day) { let b = SEASONS[0]; SEASONS.forEach((x) => { if (Math.abs(x.day - day) < Math.abs(b.day - day)) b = x; }); return b.day; }

export const recordReady = () => true;
export function recordRow(s) {
  return { date: dateLabel(s.day), lat: s.lat, dec: declination(s.day), len: dayLength(s.lat, s.day), alt: noonAltitude(s.lat, s.day) };
}
export function readouts(s) {
  return [['t', `${dateLabel(s.day)} · ${timeLabel(s.hour)}`, ''], ['v', `直射点 ${fmtLat(declination(s.day))}`, ''], ['a', `海口昼长 ${dayLength(HAIKOU.lat, s.day).toFixed(2)} h`, '']];
}
export function fmtLat(d) { return Math.abs(d) < 0.05 ? '赤道' : `${d > 0 ? '北纬' : '南纬'} ${Math.abs(d).toFixed(1)}°`; }

const VS = `
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = `
precision highp float;
uniform sampler2D map; uniform sampler2D land; uniform vec3 sunDir; uniform float ink; uniform float grid; uniform float dec; uniform float px;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
float lineAt(float v, float c, float w){ float f = fwidth(v); return 1. - smoothstep(w * f, (w + 1.2) * f, abs(v - c)); }
void main(){
  vec3 n = normalize(vN);
  float d = dot(n, normalize(sunDir));
  float lat = (vUv.y - .5) * 180.;
  // photographic: shaded relief texture, Lambert day side, soft civil-twilight band, a dim night
  vec3 tex = texture2D(map, vUv).rgb;
  float dayK = smoothstep(-.10, .12, d);
  vec3 dayC = tex * (.30 + .85 * max(d, 0.));
  vec3 nightC = tex * .10 + vec3(.012, .02, .035);
  vec3 photo = mix(nightC, dayC, dayK);
  // ink: paper, land tint from the same land data, coastline as the land edge, night hatched in screen space
  float L = texture2D(land, vUv).r;
  vec3 paper = vec3(.953, .941, .906);
  vec3 inkC = vec3(.114, .141, .133);
  vec3 drawn = mix(paper, vec3(.89, .86, .79), smoothstep(.35, .65, L));
  float coast = 1. - smoothstep(.0, 1.2, abs(L - .5) / max(fwidth(L), 1e-4));
  drawn = mix(drawn, inkC, coast * .85);
  float hatch = step(mod(gl_FragCoord.x + gl_FragCoord.y, 7. * px), 1.3 * px);
  drawn = mix(drawn, inkC, (1. - dayK) * (.10 + .45 * hatch));
  vec3 col = mix(photo, drawn, ink);
  // terminator: where the sunlight is tangent
  col = mix(col, mix(vec3(1., .86, .55), inkC, ink), lineAt(d, 0., .6) * (.55 + .45 * ink));
  // latitude lines: equator, tropics, polar circles, and the parallel the sun stands over today
  float g = grid;
  col = mix(col, mix(vec3(.95), inkC, ink), lineAt(lat, 0., .5) * .7 * g);
  float trop = max(lineAt(lat, 23.44, .5), lineAt(lat, -23.44, .5));
  float dash = step(.5, fract(vUv.x * 72.));
  col = mix(col, vec3(.604, .447, .188), trop * dash * g);
  float pol = max(lineAt(lat, 66.56, .5), lineAt(lat, -66.56, .5));
  col = mix(col, vec3(.173, .373, .553), pol * dash * g);
  col = mix(col, vec3(.722, .275, .169), lineAt(lat, dec, .8) * g);
  gl_FragColor = vec4(col, 1.);
}`;

export function mount(host, store, { interactive = true } = {}) {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:absolute;inset:0';
  host.appendChild(wrap);
  const canvas = document.createElement('canvas');
  canvas.className = 'ko-canvas';
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  const over = document.createElement('canvas');
  over.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  wrap.append(canvas, over);
  const g = over.getContext('2d');
  canvas.setAttribute('role', 'img');

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: quality() > 0, alpha: true, powerPreference: 'low-power' });
  } catch (e) {
    wrap.innerHTML = '<p class="ui" style="padding:24px">这台设备无法启用三维图形。课程的文字、图表与数据仍可使用。</p>';
    return { canvas, resize() {}, dispose() {}, draw() {} };
  }
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
  const ORBIT_R = 10, EARTH_R = 1;

  // sun: a warm disc, no bloom (DESIGN: no glow for its own sake)
  const sun = new THREE.Mesh(new THREE.SphereGeometry(1.5, 48, 24), new THREE.MeshBasicMaterial({ color: 0xf0c56a }));
  scene.add(sun);
  const sunRim = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.62, 64), new THREE.MeshBasicMaterial({ color: 0xc08a2a, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
  scene.add(sunRim);

  const loader = new THREE.TextureLoader();
  const base = new URL('../../assets/geo/', import.meta.url).href;
  const mapTex = loader.load(base + (quality() >= 2 ? 'earth-2048.jpg' : 'earth-1024.jpg'), () => draw());
  mapTex.colorSpace = THREE.SRGBColorSpace;
  mapTex.anisotropy = 4;
  const landTex = loader.load(base + 'land-1024.png', () => draw());
  const uni = { map: { value: mapTex }, land: { value: landTex }, sunDir: { value: new THREE.Vector3(1, 0, 0) }, ink: { value: 0 }, grid: { value: 1 }, dec: { value: 0 }, px: { value: 1 } };
  const earthMat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: VS, fragmentShader: FS, extensions: { derivatives: true } });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 96, 64), earthMat);
  scene.add(earth);

  const V = {};
  ['cam', 'side', 'ink', 'chart', 'grid'].forEach((k) => (V[k] = spring(store.get().view[k] ?? 0, { stiffness: 70, damping: 17, onChange: () => draw() })));

  // ---------------- geometry of the day
  const eps = OBLIQUITY * Math.PI / 180;
  const AXIS = new THREE.Vector3(0, Math.cos(eps), -Math.sin(eps)).normalize(); // fixed in space
  function frame(s) {
    const L = solarLongitude(s.day) * Math.PI / 180;
    const S = new THREE.Vector3(Math.cos(L), 0, -Math.sin(L)); // direction earth → sun
    const P = S.clone().multiplyScalar(-ORBIT_R);              // earth position (sun at origin)
    // orientation: north pole on AXIS, subsolar meridian toward the sun
    const lonS = (HAIKOU.lon + (12 - s.hour) * 15) * Math.PI / 180;
    const u = (lonS + Math.PI) / (2 * Math.PI) * 2 * Math.PI; // SphereGeometry phi for that longitude
    const E1l = new THREE.Vector3(-Math.cos(u), 0, Math.sin(u));
    const Nl = new THREE.Vector3(0, 1, 0);
    const E2l = new THREE.Vector3().crossVectors(Nl, E1l);
    const Sp = S.clone().sub(AXIS.clone().multiplyScalar(S.dot(AXIS))).normalize();
    const E2w = new THREE.Vector3().crossVectors(AXIS, Sp);
    const Lm = new THREE.Matrix4().makeBasis(E1l, Nl, E2l);
    const Wm = new THREE.Matrix4().makeBasis(Sp, AXIS, E2w);
    const R = Wm.multiply(Lm.transpose());
    return { S, P, R, L };
  }
  const local = (lat, lon) => { const u = (lon * Math.PI / 180 + Math.PI); const t = (90 - lat) * Math.PI / 180; return new THREE.Vector3(-Math.cos(u) * Math.sin(t), Math.cos(t), Math.sin(u) * Math.sin(t)); };

  let W = 1, H = 1, dpr = 1;
  function fit() {
    W = Math.max(1, wrap.clientWidth); H = Math.max(1, wrap.clientHeight);
    dpr = Math.min(window.devicePixelRatio || 1, quality() === 0 ? 1 : 2);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    over.width = W * dpr; over.height = H * dpr;
    camera.aspect = W / H; camera.updateProjectionMatrix();
    uni.px.value = dpr;
  }
  const ro = new ResizeObserver(() => { fit(); draw(); }); ro.observe(wrap);

  // ---------------- camera rig: orbit → globe → side view, all one continuous path
  const yaw = { v: 0 }; let pitch = 0.5;
  function rig(s, F) {
    const cam = smooth(V.cam.value), side = smooth(V.side.value);
    const chartK = smooth(V.chart.value);
    // fit a radius r (world units) into the smaller field of view, leaving room for the chart strip
    const usable = 1 - 0.36 * chartK;
    const fovFor = (deg) => {
      const v = deg * Math.PI / 180;
      const h = 2 * Math.atan(Math.tan(v / 2) * camera.aspect);
      return Math.min(v * usable, h);
    };
    const distFor = (r, deg) => r / Math.tan(fovFor(deg) / 2);
    const sideDir = new THREE.Vector3().crossVectors(F.S, AXIS).normalize(); // ⊥ sunlight and axis
    // orbit view: oblique, from above
    const oDist = distFor(ORBIT_R + 2.4, 32) * 1.02;
    const oDir = new THREE.Vector3(Math.sin(yaw.v) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw.v) * Math.cos(pitch));
    const oPos = oDir.multiplyScalar(oDist);
    // globe view: from the evening side, slightly above
    const gDir = F.S.clone().multiplyScalar(0.62).add(sideDir.clone().multiplyScalar(-0.78)).add(new THREE.Vector3(0, 0.38, 0)).normalize();
    const gPos = F.P.clone().add(gDir.multiplyScalar(distFor(1.75, 30)));
    // side view: nearly parallel projection (long lens), exactly perpendicular to sunlight and axis,
    // so parallels of latitude are straight lines as in the textbook diagram
    const sFov = 7;
    const sPos = F.P.clone().add(sideDir.clone().multiplyScalar(-distFor(2.15, sFov)));
    const pos = oPos.clone().lerp(gPos, cam).lerp(sPos, side * cam);
    const tgt = new THREE.Vector3(0, 0, 0).lerp(F.P, cam);
    camera.position.copy(pos);
    camera.up.copy(new THREE.Vector3(0, 1, 0));
    camera.lookAt(tgt);
    camera.fov = lerp(lerp(32, 30, cam), sFov, side * cam);
    if (chartK > 0.001) camera.setViewOffset(W, H, 0, H * 0.18 * chartK, W, H); else camera.clearViewOffset();
    camera.near = Math.max(0.05, pos.distanceTo(tgt) - 14); camera.far = pos.distanceTo(tgt) + 30;
    camera.updateProjectionMatrix();
    return { cam, side, sideDir };
  }

  // ---------------- draw
  function draw() {
    const s = store.get();
    const F = frame(s);
    earth.position.copy(F.P);
    earth.quaternion.setFromRotationMatrix(F.R);
    uni.sunDir.value.copy(F.S);
    uni.ink.value = smooth(V.ink.value);
    uni.grid.value = V.grid.value;
    uni.dec.value = declination(s.day);
    // earth size: exaggerated in the orbit view so it can be seen, true size relative to camera in close-up
    const cam = smooth(V.cam.value);
    earth.scale.setScalar(lerp(1.15, 1, cam));
    sunRim.lookAt(camera.position);
    const R = rig(s, F);
    renderer.render(scene, camera);
    annotate(s, F, R);
    canvas.setAttribute('aria-label', `${dateLabel(s.day)}，太阳直射${fmtLat(declination(s.day))}，海口昼长 ${dayLength(HAIKOU.lat, s.day).toFixed(1)} 小时`);
  }

  const proj = (v) => { const p = v.clone().project(camera); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H, p.z]; };
  function annotate(s, F, R) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const cam = R.cam, side = R.side;
    const fs = clamp(W * 0.012, 11, 16);
    // orbit and season positions (fade out in close-up)
    if (cam < 0.98) {
      g.save(); g.globalAlpha = 1 - cam;
      g.strokeStyle = 'rgba(29,36,34,.35)'; g.lineWidth = 1; g.setLineDash([3, 4]);
      g.beginPath();
      for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2; const [x, y] = proj(new THREE.Vector3(-Math.cos(a) * ORBIT_R, 0, Math.sin(a) * ORBIT_R)); i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke(); g.setLineDash([]);
      SEASONS.forEach((q) => {
        const L = solarLongitude(q.day) * Math.PI / 180;
        const [x, y] = proj(new THREE.Vector3(-Math.cos(L) * ORBIT_R, 0, Math.sin(L) * ORBIT_R));
        g.fillStyle = SEM.ink; g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill();
        g.font = font(fs, { family: 'serif', weight: 600 }); g.textAlign = 'center';
        g.fillText(q.name, x, y + fs * 1.6);
        g.font = font(fs * 0.78, { family: 'sans' }); g.fillStyle = SEM.graphite; g.fillText(q.note, x, y + fs * 2.8);
      });
      // direction of motion
      const L0 = F.L + 0.25;
      const [ax, ay] = proj(new THREE.Vector3(-Math.cos(L0) * ORBIT_R, 0, Math.sin(L0) * ORBIT_R));
      const [bx, by] = proj(new THREE.Vector3(-Math.cos(L0 + 0.12) * ORBIT_R, 0, Math.sin(L0 + 0.12) * ORBIT_R));
      g.strokeStyle = SEM.ink; g.fillStyle = SEM.ink; g.lineWidth = 1.4; arrow(g, ax, ay, bx, by, 7);
      const [sx, sy] = proj(new THREE.Vector3(0, 0, 0));
      g.font = font(fs, { family: 'serif', weight: 600 }); g.fillStyle = GC.sun; g.textAlign = 'center'; const [, sb] = proj(new THREE.Vector3(0, -1.6, 0)); g.fillText('太阳', sx, Math.max(sy, sb) + fs * 2.4);
      g.restore();
    }
    // axis through the poles (same direction all year)
    const n0 = F.P.clone().add(AXIS.clone().multiplyScalar(-1.55 * earth.scale.x)), n1 = F.P.clone().add(AXIS.clone().multiplyScalar(1.55 * earth.scale.x));
    const [x0, y0] = proj(n0), [x1, y1] = proj(n1);
    g.strokeStyle = GC.axis; g.lineWidth = 1.6; g.fillStyle = GC.axis; arrow(g, x0, y0, x1, y1, 7);
    g.font = font(fs * 0.9, { family: 'sans' }); g.textAlign = 'left'; g.fillText('N', x1 + 6, y1);
    // sun rays in the side view
    if (side > 0.02) {
      g.save(); g.globalAlpha = side;
      const c = proj(F.P), top = proj(F.P.clone().add(new THREE.Vector3(0, 1, 0)));
      const r = Math.abs(top[1] - c[1]);
      const dirScreen = proj(F.P.clone().add(F.S));
      const dx = dirScreen[0] - c[0], dy = dirScreen[1] - c[1]; const dl = Math.hypot(dx, dy) || 1;
      const ux = dx / dl, uy = dy / dl;
      g.strokeStyle = GC.sun; g.fillStyle = GC.sun; g.lineWidth = 1.4;
      for (let k = -4; k <= 4; k++) {
        const ox = c[0] + (-uy) * k * r * 0.42, oy = c[1] + ux * k * r * 0.42;
        const far = r * 3.2;
        const chord = Math.sqrt(Math.max(0, 1 - Math.pow(k * 0.42, 2))) * r;
        const end = Math.abs(k * 0.42) < 1 ? chord + 2 : -r * 0.4;
        arrow(g, ox + ux * far, oy + uy * far, ox + ux * end, oy + uy * end, 6);
      }
      g.font = font(fs, { family: 'serif', weight: 600 }); g.textAlign = 'center';
      // under the lowest ray, kept inside the plate (on a small plate the rays run off the top-left corner)
      const sl = '太阳光（平行光）', sw = g.measureText(sl).width;
      const lx = clamp(c[0] + ux * r * 2.2, sw / 2 + 8, W - sw / 2 - 8), ly = clamp(c[1] + r * 4 * 0.42 + fs * 1.5, fs * 4, H - fs);
      g.save(); g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = 'rgba(243,240,231,.92)'; g.strokeText(sl, lx, ly); g.restore();
      g.fillText(sl, lx, ly);
      g.restore();
    }
    // markers on the globe: subsolar point and Haikou (only when on the visible hemisphere)
    const camDir = camera.position.clone().sub(F.P).normalize();
    const mark = (lat, lon, color, label, big) => {
      const lw = local(lat, lon).applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(earth.quaternion));
      if (lw.dot(camDir) < 0.05) return;
      const wpos = F.P.clone().add(lw.multiplyScalar(earth.scale.x * 1.002));
      const [x, y] = proj(wpos);
      g.fillStyle = color; g.strokeStyle = SEM.paper; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, big ? 5.5 : 4.5, 0, 7); g.fill(); g.stroke();
      g.font = font(fs * 0.92, { family: 'sans', weight: 600 }); g.textAlign = 'left';
      g.strokeStyle = 'rgba(243,240,231,.85)'; g.lineWidth = 3; g.strokeText(label, x + 9, y + 4);
      g.fillStyle = color; g.fillText(label, x + 9, y + 4);
    };
    if (cam > 0.3) {
      g.save(); g.globalAlpha = clamp((cam - 0.3) / 0.4, 0, 1);
      const dec = declination(s.day);
      mark(dec, HAIKOU.lon + (12 - s.hour) * 15, GC.subsolar, `直射点 ${fmtLat(dec)}`, true);
      mark(HAIKOU.lat, HAIKOU.lon, GC.haikou, `海口 ${timeLabel(s.hour)}`);
      g.restore();
    }
    // date stamp
    g.font = font(fs * 1.05, { family: 'serif', weight: 600 }); g.fillStyle = SEM.ink; g.textAlign = 'left';
    g.fillText(`${dateLabel(s.day)}　${timeLabel(s.hour)}（海口地方时）`, 16, 24 + fs * 0.4);
    g.font = font(fs * 0.82, { family: 'sans' }); g.fillStyle = SEM.graphite;
    g.fillText(cam < 0.5 ? '太阳、地球的大小与距离不按比例' : `太阳直射${fmtLat(declination(s.day))}　·　海口昼长 ${dayLength(HAIKOU.lat, s.day).toFixed(2)} 小时`, 16, 24 + fs * 1.9);
    if (V.chart.value > 0.02) chart(s, fs);
  }

  function chart(s, fs) {
    const k = smooth(V.chart.value);
    const h = Math.min(H * 0.34, 230), x0 = 54, x1 = W - 54, y0 = H - h - 14, y1 = H - 30;
    g.save(); g.globalAlpha = k;
    g.fillStyle = 'rgba(243,240,231,.92)'; g.fillRect(0, y0 - 18, W, H - y0 + 18);
    g.strokeStyle = SEM.faint; g.beginPath(); g.moveTo(0, y0 - 18); g.lineTo(W, y0 - 18); g.stroke();
    const X = (d) => x0 + (d / 365) * (x1 - x0);
    const Yd = (dec) => (y0 + y1) / 2 - (dec / 26) * (y1 - y0) / 2;
    const Yl = (hrs) => y1 - ((hrs - 10) / 4) * (y1 - y0);
    g.strokeStyle = SEM.ink; g.lineWidth = 1;
    line(g, x0, y1, x1, y1); line(g, x0, y0, x0, y1); line(g, x1, y0, x1, y1);
    g.font = font(fs * 0.78, { family: 'sans' }); g.fillStyle = SEM.graphite; g.textAlign = 'center';
    const mStart = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    mStart.forEach((d, i) => { line(g, X(d), y1, X(d), y1 + 4); g.fillText(`${i + 1}月`, X(d + 15), y1 + 14); });
    // equator / tropics guides
    [[23.44, '北回归线'], [0, '赤道'], [-23.44, '南回归线']].forEach(([lat, nm]) => {
      g.strokeStyle = lat ? 'rgba(154,114,48,.4)' : 'rgba(29,36,34,.25)'; g.setLineDash([3, 3]); line(g, x0, Yd(lat), x1, Yd(lat)); g.setLineDash([]);
      g.fillStyle = GC.tropic; g.textAlign = 'right'; g.fillText(nm, x0 - 4, Yd(lat) + 3);
    });
    // subsolar latitude
    g.strokeStyle = GC.subsolar; g.lineWidth = 2; g.beginPath();
    for (let d = 0; d <= 365; d += 2) { const y = Yd(declination(d)); d ? g.lineTo(X(d), y) : g.moveTo(X(d), y); }
    g.stroke();
    // Haikou day length (right axis)
    g.strokeStyle = GC.haikou; g.lineWidth = 2; g.setLineDash([6, 3]); g.beginPath();
    for (let d = 0; d <= 365; d += 2) { const y = Yl(dayLength(HAIKOU.lat, d)); d ? g.lineTo(X(d), y) : g.moveTo(X(d), y); }
    g.stroke(); g.setLineDash([]);
    g.fillStyle = GC.haikou; g.textAlign = 'left';
    [11, 12, 13].forEach((hh) => { line(g, x1, Yl(hh), x1 + 4, Yl(hh)); g.fillText(`${hh} h`, x1 + 6, Yl(hh) + 3); });
    // now
    g.strokeStyle = SEM.t; g.lineWidth = 1.5; line(g, X(s.day % 365), y0, X(s.day % 365), y1);
    g.fillStyle = GC.subsolar; g.beginPath(); g.arc(X(s.day % 365), Yd(declination(s.day)), 4, 0, 7); g.fill();
    g.fillStyle = GC.haikou; g.beginPath(); g.arc(X(s.day % 365), Yl(dayLength(HAIKOU.lat, s.day)), 4, 0, 7); g.fill();
    g.font = font(fs * 0.86, { family: 'sans', weight: 600 }); g.textAlign = 'left';
    g.fillStyle = GC.subsolar; g.fillText('— 太阳直射点的纬度', x0 + 8, y0 + 4);
    g.fillStyle = GC.haikou; g.fillText('- - 海口的昼长（右轴）', x0 + 150, y0 + 4);
    g.restore();
  }

  // ---------------- time
  let stopT = null;
  function play() {
    store.set({ playing: true });
    if (stopT) return;
    stopT = tick((dt) => {
      const s = store.get();
      if (!s.playing) { stopT = null; return false; }
      if (s.speed === 'day') store.set({ hour: (s.hour + dt * 3 * motion.scale) % 24 }, 'clock');
      else store.set({ day: (s.day + dt * 18 * motion.scale) % 365 }, 'clock');
      return true;
    });
  }
  function pause() { store.set({ playing: false }); }

  // ---------------- pointer: drag along the orbit = change the date; drag the globe = turn it
  if (interactive) {
    let drag = null;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, s: store.get(), yaw: yaw.v, pitch }; pause(); });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (V.cam.value < 0.5) {
        if (e.shiftKey || Math.abs(dy) > Math.abs(dx) * 1.5) { pitch = clamp(drag.pitch + dy * 0.004, 0.08, 1.2); draw(); }
        else store.set({ day: ((drag.s.day + dx * 0.6) % 365 + 365) % 365 });
      } else store.set({ hour: ((drag.s.hour + dx * 0.05) % 24 + 24) % 24 });
    });
    const end = () => (drag = null);
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    canvas.style.cursor = 'grab';
  }

  const unsub = store.subscribe((s, ch) => { if (ch.includes('view')) Object.keys(V).forEach((k) => V[k].to(s.view[k] ?? 0)); draw(); });
  fit(); Object.keys(V).forEach((k) => V[k].set(store.get().view[k] ?? 0)); draw();
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); });
  canvas.addEventListener('webglcontextrestored', () => draw());

  return {
    canvas, draw, play, pause,
    toggle() { store.get().playing ? pause() : play(); },
    stepFrame(dir = 1) { const s = store.get(); if (s.speed === 'day') store.set({ hour: ((s.hour + dir) % 24 + 24) % 24, playing: false }); else store.set({ day: ((s.day + dir * 5) % 365 + 365) % 365, playing: false }); },
    scrub: {
      get: (s) => (s.speed === 'day' ? s.hour / 24 : s.day / 365),
      set: (f, s) => (s.speed === 'day' ? { hour: f * 24 } : { day: f * 365 }),
      label: (s) => (s.speed === 'day' ? timeLabel(s.hour) : dateLabel(s.day)),
    },
    resize() { fit(); draw(); },
    dispose() { unsub(); ro.disconnect(); renderer.dispose(); wrap.remove(); stopT && stopT(); },
  };
}
