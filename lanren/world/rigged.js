// The walker as a person: the Living Character student (experiment/living-character-r3,
// student_hero, 38-bone HAIZ_LivingRig_v3, Meshopt + WebP) posed by the same skeleton.js angles
// that posed the building-block figure (body.js). Same API as body.js, so the film, the walk and
// the eye in the head are unchanged: only what is drawn changes.
//
// The rig is driven in the character's own space: every driven bone gets its rest orientation
// turned by a model-space rotation (lean, leg swing, knee, arm swing, arm out, elbow, head turn),
// parents first, then converted to the bone's local frame. Undriven bones (twists, hands, bags,
// hair) keep their rest pose and follow their parents. In first person the head and hair are
// collapsed onto the head joint (the eye is inside it).
//
// If the model cannot load, body.js's figure stays (createWalker resolves to the fallback).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DIM, angles } from './skeleton.js';

const URL_LOD = (lod) => new URL(`../assets/walker/student_hero_${lod}.glb`, import.meta.url).href;
// the model's own leg (m, rest pose): hip joint 0.766, knee 0.451, ankle 0.082 above the soles
const G = { hip: 0.786, thigh: 0.766 - 0.451, shin: 0.451 - 0.082, foot: 0.082 };
// scale to the skeleton's person (eye 1.62 m, hips 0.82 m): the model's hips are 0.786 m
const SCALE = (DIM.foot + DIM.shin + DIM.thigh) / G.hip;
const REST_OUT = 0.42;   // the model is rigged in an A-pose: its arms hang this far out (rad)

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const qx = (a, q = new THREE.Quaternion()) => q.setFromAxisAngle(X, a);
const qy = (a, q = new THREE.Quaternion()) => q.setFromAxisAngle(Y, a);
const qz = (a, q = new THREE.Quaternion()) => q.setFromAxisAngle(Z, a);

/**
 * Wrap a loaded student into the body.js API. `fallback` is body.js's figure: its contact shade
 * is reused, and it stays hidden.
 */
function wrap(gltf, fallback) {
  const model = gltf.scene;
  model.scale.setScalar(SCALE);
  const bones = {};
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true;
      o.frustumCulled = false;   // a skinned mesh's bounds are its rest pose: never cull it mid-leap
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) { if (m.map) m.map.anisotropy = 4; m.envMapIntensity = 0.85; }
    }
  });
  const need = ['hips', 'spine', 'spine1', 'chest', 'neck', 'head', 'shoulderL', 'shoulderR', 'upperarmL', 'upperarmR', 'forearmL', 'forearmR',
    'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
  for (const n of need) if (!bones[n]) throw new Error('walker rig: missing bone ' + n);
  // rest orientation of each bone in the model's space (the model root unrotated)
  model.updateMatrixWorld(true);
  const rootInv = new THREE.Quaternion().copy(model.getWorldQuaternion(new THREE.Quaternion())).invert();
  const restModel = new Map();
  for (const [n, b] of Object.entries(bones)) {
    restModel.set(n, rootInv.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())));
  }
  const hipsRestY = bones.hips.position.y;
  const parentName = (n) => { let p = bones[n].parent; while (p && !p.isBone) p = p.parent; return p?.isBone ? p.name : null; };
  // driven bones, parents first
  const ORDER = ['hips', 'spine', 'spine1', 'chest', 'neck', 'head', 'shoulderL', 'upperarmL', 'forearmL', 'shoulderR', 'upperarmR', 'forearmR',
    'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
  const parents = Object.fromEntries(ORDER.map((n) => [n, parentName(n)]));
  const want = new Map();   // model-space orientation this frame
  const tmp = new THREE.Quaternion(), tA = new THREE.Quaternion(), tB = new THREE.Quaternion(), tC = new THREE.Quaternion();
  const modelOf = (n) => want.get(n) || null;
  function drive(n, delta) {
    const q = (want.get(n) || new THREE.Quaternion()).copy(delta).multiply(restModel.get(n));
    want.set(n, q);
    const p = parents[n];
    const pq = p ? (modelOf(p) || restModel.get(p)) : new THREE.Quaternion();
    bones[n].quaternion.copy(tmp.copy(pq).invert().multiply(q));
  }

  const root = new THREE.Group(); root.name = 'walker-rigged';
  root.add(model);
  const group = fallback.group;           // the same group (and contact shade) the world already has
  fallback.root.visible = false;
  group.add(root);
  let firstPerson = true;
  const legH = (t, k) => G.thigh * Math.cos(t) + G.shin * Math.cos(k - t);

  const api = {
    group, root, rigged: true, bones,
    setFirstPerson(on) {
      firstPerson = !!on;
      bones.head.scale.setScalar(firstPerson ? 0.001 : 1);
    },
    get firstPerson() { return firstPerson; },
    set(b, groundY = b.y) {
      const a = angles(b);
      root.position.set(b.x, b.y, b.z);
      root.rotation.y = (b.yaw * Math.PI) / 180;
      // hips as high as the longer leg reaches (the model's own leg lengths)
      const hip = G.foot + Math.max(legH(a.legL, a.kneeL), legH(a.legR, a.kneeR));
      bones.hips.position.y = hipsRestY + (hip - G.hip);
      want.clear();
      drive('hips', tA.identity());
      const lean = qx(a.lean, new THREE.Quaternion());
      drive('spine', qx(a.lean * 0.35, tA));
      drive('spine1', qx(a.lean * 0.7, tA));
      drive('chest', lean);
      drive('neck', tA.copy(lean).multiply(qy(a.look * 0.35, tB)));
      drive('head', tA.copy(qx(a.lean * 0.6, tC)).multiply(qy(a.look, tB)));
      for (const [s, arm, el, sign] of [['L', a.armL, a.elbowL, 1], ['R', a.armR, a.elbowR, -1]]) {
        drive('shoulder' + s, lean);
        // swing forward (about the body's X), then out to the side (about Z) from the A-pose
        const up = tA.copy(lean).multiply(qx(-arm, tB)).multiply(qz(sign * (a.armOut - REST_OUT), tC));
        drive('upperarm' + s, up);
        const upq = up.clone();
        drive('forearm' + s, upq.multiply(qx(-el, tB)));
      }
      for (const [s, leg, knee] of [['L', a.legL, a.kneeL], ['R', a.legR, a.kneeR]]) {
        const th = qx(-leg, new THREE.Quaternion());
        drive('thigh' + s, th);
        drive('shin' + s, th.clone().multiply(qx(knee, tB)));
        // the foot stays nearly level (flat on the ground standing; following the shin a little in the air)
        drive('foot' + s, qx((knee - leg) * 0.25 * Math.min(1, (b.tuck || 0) * 2), tB));
      }
      // the contact shade (body.js's)
      fallback.shade?.(b, groundY);
    },
    dispose() { model.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) { m.map?.dispose(); m.dispose(); } } }); }
  };
  api.setFirstPerson(true);
  return api;
}

/** load the student and give back a body with body.js's API (or the fallback if it cannot load) */
export async function loadWalker(fallback, { lod = 'lod1', timeout = 40000 } = {}) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let timer;
  try {
    const gltf = await Promise.race([loader.loadAsync(URL_LOD(lod)), new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('walker timed out')), timeout); })]);
    return wrap(gltf, fallback);
  } catch (e) {
    console.warn('HAIZ walker: keeping the block figure', e);
    return fallback;
  } finally { clearTimeout(timer); }
}
