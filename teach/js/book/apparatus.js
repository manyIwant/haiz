// HAIZ Teach · The Living Book · the free-fall instrument beside the book.
//
// A Newton's tube on a retort stand, built from the Gen 2 lab-book toolkit (lab/js/ink.js: ink-line white
// models, PBR metal and glass). It is not a picture of the experiment: it is driven by the same store as the
// plate on the paper. The balls inside are at x(t) from freefall-model.js for the same bodies, air and g; when
// the plate shows the strobe, the same samples appear in the tube as ghost exposures; when the plate shows the
// evacuated tube, the tube's air gauge reads the same air density. Real instrument above, scientific plate below.
import * as THREE from 'three';
import { solid, glass, flat, sheet, cyl, ball, at, group, retort, C, L } from '../../../lab/js/ink.js';
import { stateAt, BODIES } from '../ko/freefall-model.js';

const TUBE_L = 5.8;           // inner length of the tube in book units (the drop is drawn to this scale)
const R = 0.46;

function bodyMesh(id) {
  const b = BODIES[id] || BODIES.steel;
  if (b.material === 'steel') return solid(new THREE.SphereGeometry(0.17, 28, 18), '#cfd6dc', { kind: 'metal' });
  if (b.material === 'coin') return solid(new THREE.CylinderGeometry(0.17, 0.17, 0.035, 28), '#d9b36a', { kind: 'metal' });
  if (b.material === 'celluloid') return solid(new THREE.SphereGeometry(0.2, 24, 16), '#fbf8f0', { kind: 'ceramic' });
  if (b.material === 'paper') { const g = new THREE.IcosahedronGeometry(0.22, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.82 + 0.3 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } g.computeVertexNormals(); return solid(g, '#f3eee2'); }
  if (b.material === 'sheet') return solid(new THREE.BoxGeometry(0.62, 0.01, 0.44), '#f6f2e8');
  if (b.material === 'feather') {
    const s = new THREE.Shape(); s.moveTo(0, -0.34); s.quadraticCurveTo(0.16, -0.05, 0.03, 0.34); s.quadraticCurveTo(-0.14, 0, 0, -0.34);
    const m = solid(new THREE.ShapeGeometry(s, 10), '#efe9da'); m.rotation.x = -1.2; return m;
  }
  return solid(new THREE.SphereGeometry(0.2, 20, 14), C.paper);
}

export function createApparatus(stage, { x, z }) {
  const root = new THREE.Group();
  root.position.set(x, -0.17, z);
  const stand = retort(TUBE_L + 2.4, { w: 2.2, d: 1.6 });
  root.add(stand);
  const tx = stand.postX + 1.0, y0 = 0.9; // tube axis x, bottom of the tube
  // glass tube with metal end caps and a valve on the lower cap (the pump connects here)
  const tube = at(glass(new THREE.CylinderGeometry(R, R, TUBE_L + 0.5, 40, 1, true).translate(0, (TUBE_L + 0.5) / 2, 0)), tx, y0 - 0.25, 0);
  const capB = at(solid(new THREE.CylinderGeometry(R + 0.07, R + 0.07, 0.34, 32).translate(0, 0.17, 0), '#c9ced3', { kind: 'metal' }), tx, y0 - 0.5, 0);
  const capT = at(solid(new THREE.CylinderGeometry(R + 0.07, R + 0.07, 0.34, 32).translate(0, 0.17, 0), '#c9ced3', { kind: 'metal' }), tx, y0 + TUBE_L + 0.25, 0);
  const valve = at(solid(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 14).rotateZ(Math.PI / 2), '#c8895a', { kind: 'metal' }), tx + R + 0.25, y0 - 0.34, 0);
  const knob = at(solid(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 18), '#b4653a', { kind: 'metal' }), tx + R + 0.42, y0 - 0.2, 0);
  // two clamps from the post to the tube
  const clamp = (y) => group(
    at(solid(new THREE.BoxGeometry(tx - stand.postX, 0.1, 0.12).translate((tx - stand.postX) / 2, 0, 0), '#cfd6dc', { kind: 'metal' }), stand.postX, y, 0),
    at(solid(new THREE.TorusGeometry(R + 0.05, 0.05, 10, 32).rotateX(Math.PI / 2), '#cfd6dc', { kind: 'metal' }), tx, y, 0));
  stand.boss(y0 + 1.2); stand.boss(y0 + TUBE_L - 0.8);
  root.add(tube, capB, capT, valve, knob, clamp(y0 + 1.2), clamp(y0 + TUBE_L - 0.8));
  // the measuring strip taped beside the tube: a ruler object (cm), never the graph's metre axis
  let rulerKey = '';
  const strip = sheet(0.5, TUBE_L, () => {}, { opaque: true });
  strip.position.set(tx - R - 0.34, y0 + TUBE_L / 2, 0.02);
  root.add(strip);
  function drawRuler(h) {
    const key = h.toFixed(2); if (key === rulerKey) return; rulerKey = key;
    strip.redraw((g, k, w, H) => {
      g.fillStyle = '#fbf8ef'; g.fillRect(0, 0, w * k, H * k);
      g.strokeStyle = '#2a302d'; g.fillStyle = '#2a302d'; g.lineWidth = 1.2;
      g.strokeRect(1, 1, w * k - 2, H * k - 2);
      const cm = h * 100, step = cm > 600 ? 100 : cm > 250 ? 50 : 10;
      g.font = `${Math.round(k * 0.13)}px Georgia, serif`; g.textAlign = 'right';
      for (let c = 0; c <= cm + 1e-6; c += step / 2) {
        const yy = (c / cm) * (H * k - 12) + 6, major = Math.round(c) % step === 0;
        g.beginPath(); g.moveTo(w * k - 2, yy); g.lineTo(w * k - (major ? k * 0.18 : k * 0.1), yy); g.stroke();
        if (major) g.fillText(String(Math.round(c)), w * k - k * 0.21, yy + k * 0.045);
      }
      g.save(); g.translate(k * 0.1, k * 0.25); g.font = `${Math.round(k * 0.11)}px sans-serif`; g.textAlign = 'left'; g.fillText('cm', 0, 0); g.restore();
    });
  }
  // the falling bodies and the strobe exposures (same samples as the plate's column)
  const lanes = [];
  const ghostMat = new THREE.MeshBasicMaterial({ color: '#2c5f8d', transparent: true, opacity: 0.28, depthWrite: false });
  const ghosts = [];
  for (let i = 0; i < 60; i++) { const g = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), ghostMat); g.layers.set(L.COLOR); g.visible = false; root.add(g); ghosts.push(g); }
  // air gauge on the lower cap: the same air density the plate uses
  const gauge = sheet(0.9, 0.9, () => {}, {});
  gauge.position.set(tx + R + 0.95, y0 + 0.35, 0.05);
  root.add(gauge);
  let gaugeKey = '';
  function drawGauge(air) {
    const key = air.toFixed(2); if (key === gaugeKey) return; gaugeKey = key;
    gauge.redraw((g, k, w) => {
      const c = (w * k) / 2, r = c - 4;
      g.fillStyle = '#fbf8ef'; g.beginPath(); g.arc(c, c, r, 0, 7); g.fill();
      g.strokeStyle = '#2a302d'; g.lineWidth = 2; g.stroke();
      for (let i = 0; i <= 10; i++) { const a = Math.PI * (0.8 + 1.4 * i / 10); g.beginPath(); g.moveTo(c + Math.cos(a) * r * 0.78, c + Math.sin(a) * r * 0.78); g.lineTo(c + Math.cos(a) * r * 0.92, c + Math.sin(a) * r * 0.92); g.lineWidth = 1.2; g.stroke(); }
      const a = Math.PI * (0.8 + 1.4 * air); g.strokeStyle = '#b8462b'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a) * r * 0.74, c + Math.sin(a) * r * 0.74); g.stroke();
      g.fillStyle = '#2a302d'; g.font = `${Math.round(k * 0.11)}px sans-serif`; g.textAlign = 'center'; g.fillText('空气 ×常压', c, c + r * 0.5); g.fillText(air.toFixed(2), c, c + r * 0.25);
    });
  }
  let laneKey = '';
  function setLanes(ids) {
    const key = ids.join(); if (key === laneKey) return; laneKey = key;
    lanes.forEach((m) => { root.remove(m); m.geometry.dispose(); });
    lanes.length = 0;
    ids.forEach((id, i) => { const m = bodyMesh(id); m.userData.dx = ids.length > 1 ? (i ? 0.2 : -0.2) : 0; root.add(m); lanes.push(m); });
  }
  // rise: the instrument is stood up from lying on the desk (hinge at the base's front edge)
  const rise = { x: 0, v: 0, goal: 0 };
  root.visible = false;
  stage.scene.add(root);

  function update(s, view) {
    drawRuler(s.h); drawGauge(s.air); setLanes(s.lanes);
    const top = y0 + TUBE_L - 0.25;
    lanes.forEach((m, i) => {
      const body = BODIES[s.lanes[i]];
      const T = landingFor(s, body);
      const t = Math.min(s.t, T), p = stateAt(t, { g: s.g, body, air: s.air });
      m.position.set(tx + m.userData.dx, top - Math.min(1, p.x / s.h) * (TUBE_L - 0.45), 0);
      if (body.material === 'feather') m.rotation.z = Math.sin(s.t * 9) * 0.3 * s.air;
    });
    // strobe exposures for the measured body, at the plate's Δt
    const k = (view && view.strobe) || 0, body = BODIES[s.lanes[0]], T = landingFor(s, body);
    let n = 0;
    if (k > 0.02) for (let t = 0; t <= Math.min(s.t, T) + 1e-9 && n < ghosts.length; t += s.dt, n++) {
      const p = stateAt(t, { g: s.g, body, air: s.air });
      ghosts[n].position.set(tx + (lanes[0] ? lanes[0].userData.dx : 0), top - Math.min(1, p.x / s.h) * (TUBE_L - 0.45), 0);
      ghosts[n].visible = true;
    }
    ghostMat.opacity = 0.3 * k;
    for (let i = n; i < ghosts.length; i++) ghosts[i].visible = false;
  }
  const _T = new Map();
  function landingFor(s, body) {
    const key = `${s.h}|${s.g}|${s.air}|${body.name}`;
    if (_T.has(key)) return _T.get(key);
    let t = 0; const dt = 0.002;
    while (t < 60 && stateAt(t, { g: s.g, body, air: s.air }).x < s.h) t += dt;
    _T.set(key, t); return t;
  }
  return {
    root, update,
    show(on) { rise.goal = on ? 1 : 0; if (on) root.visible = true; },
    tick(dt) {
      if (Math.abs(rise.goal - rise.x) < 0.001 && Math.abs(rise.v) < 0.002) { if (rise.x !== rise.goal) { rise.x = rise.goal; apply(); return true; } return false; }
      const w = 7.5, z = rise.goal > rise.x ? 0.62 : 1;
      for (let n = Math.ceil(dt / 0.008), h = dt / n, i = 0; i < n; i++) { rise.v += (w * w * (rise.goal - rise.x) - 2 * z * w * rise.v) * h; rise.x += rise.v * h; }
      apply(); return true;
    },
    top: () => [x, TUBE_L + 2.6, z],
  };
  function apply() {
    root.rotation.x = (1 - Math.min(1.05, rise.x)) * -Math.PI / 2 * 0.98;
    root.visible = rise.x > 0.01 || rise.goal > 0;
    stage.dirty = true;
  }
}
