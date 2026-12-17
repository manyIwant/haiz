// Shared stage for the direction samples and the unity experiment: one renderer, one light rig.
// Every sample in visual-002 is lit by the same world (soft room light + one warm key from upper right),
// so assets from one direction can sit next to each other without looking pasted in.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export function makeStage(cv, { bg = "#e6e3dc", fov = 32, shadow = 0.22, orbit = true, exposure = 1.05, env = 0.55, pixelRatio = 2 } = {}) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true, alpha: !bg }); }
  catch (e) { cv.replaceWith(Object.assign(document.createElement("p"), { className: "nogl", textContent: "此处需要 WebGL 才能显示 3D 样张。" })); return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, pixelRatio));
  renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); if (bg) scene.background = new THREE.Color(bg);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = env;
  const cam = new THREE.PerspectiveCamera(fov, 1, 0.01, 200);
  const ctl = orbit ? new OrbitControls(cam, cv) : null; if (ctl) { ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI * 0.47; }
  const key = new THREE.DirectionalLight("#fff4e6", 2.4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  scene.add(key, key.target, new THREE.HemisphereLight("#f4f1ea", "#8b8577", 0.5));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: shadow })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const ticks = new Set(), target = new THREE.Vector3();
  const light = (s = 2, at = target) => { key.position.set(at.x + s * 1.4, s * 2.6, at.z + s * 1.8); key.target.position.copy(at); const sc = key.shadow.camera; sc.left = sc.bottom = -s * 1.2; sc.right = sc.top = s * 1.2; sc.near = 0.01; sc.far = s * 10; sc.updateProjectionMatrix(); };
  // camera glide: every change of function is a move through the same space, never a cut
  let glide = null;
  function frame(t, dist, az = Math.PI / 4, el = 0.5, ms = 0) {
    const to = new THREE.Vector3(...t), pos = new THREE.Vector3(to.x + Math.sin(az) * Math.cos(el) * dist, to.y + Math.sin(el) * dist, to.z + Math.cos(az) * Math.cos(el) * dist);
    if (!ms) { cam.position.copy(pos); target.copy(to); if (ctl) ctl.target.copy(to); cam.lookAt(to); light(dist * 0.8, to); return Promise.resolve(); }
    return new Promise((res) => { glide = { p0: cam.position.clone(), t0: target.clone(), p1: pos, t1: to, s: performance.now(), ms, res, dist }; });
  }
  function resize() { const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  new ResizeObserver(resize).observe(cv); resize();
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(ev, objects) { const r = cv.getBoundingClientRect(); ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, cam); return ray.intersectObjects(objects, true)[0] || null; }
  const perf = { frames: 0, acc: 0, ms: 0 };
  let last = performance.now();
  const start = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = now - last; last = now; perf.frames++; perf.acc += dt; if (perf.acc > 1000) { perf.ms = perf.acc / perf.frames; perf.frames = perf.acc = 0; }
    if (glide) {
      const k = Math.min(1, (now - glide.s) / glide.ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      // arc: rise a little in the middle of a long move so the path reads as travel
      cam.position.lerpVectors(glide.p0, glide.p1, e); cam.position.y += Math.sin(Math.PI * e) * glide.p0.distanceTo(glide.p1) * 0.12;
      target.lerpVectors(glide.t0, glide.t1, e); if (ctl) ctl.target.copy(target); cam.lookAt(target); light(glide.dist * 0.8, target);
      if (k >= 1) { const r = glide.res; glide = null; r(); }
    } else if (ctl) ctl.update();
    const t = (now - start) / 1000;
    ticks.forEach((f) => f(t, dt));
    renderer.render(scene, cam);
  });
  const shadows = (o) => o.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return { THREE, renderer, scene, cam, ctl, key, frame, pick, perf, shadows, onTick: (f) => (ticks.add(f), () => ticks.delete(f)), resize };
}
