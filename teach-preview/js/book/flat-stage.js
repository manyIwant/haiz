// HAIZ Teach · Round 03 · the flat reading path (C).
// No WebGL at all: the same spreads, the same lesson runtime, the same store, laid out as a printed book in document
// flow. The book host talks to a "stage"; this is a stand-in with the same surface so host.js keeps one code path.
// Used when the reader asks for it (?surface=flat, the 平面 button) and automatically when WebGL 2 is unavailable.
import * as THREE from 'three';

export function flatStage(canvas, view) {
  const noop = () => {};
  const handlers = {};
  const book = {
    hL: 0, hR: 0, turn: null,
    setPrint: noop, setPlateK: noop, beginTurn: noop, endTurn: noop, bend: noop,
    pageHit: () => null,
  };
  return {
    flat: true, canvas, view, camEl: view.querySelector('.cam'), book,
    scene: { add: noop, remove: noop },
    cam: new THREE.PerspectiveCamera(24, 1, 8, 170),
    view3: { yaw: 0, elev: 0.9, dist: 40, target: new THREE.Vector3() },
    goal: { yaw: 0, elev: 0.9, dist: 40, target: new THREE.Vector3() },
    shot: 'page', stacked: true, dirty: false, w: 1, h: 1, quality: 0,
    on(name, fn) { handlers[name] = fn; },
    ray: () => new THREE.Raycaster(), turnZone: () => null,
    addLeaf: noop, removeLeaf: noop, setBookProgress: noop, setStacked: noop, resize: noop,
    frame: noop, resetView: noop, tick: () => false, render: noop, adapt: noop,
    drag: noop, disposeRoot: noop,
  };
}
