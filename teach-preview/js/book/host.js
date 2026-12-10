// HAIZ Teach · The Living Book · Book Host.
//
// Fuses the two engines HAIZ already has:
//   · the Gen 2 lab-book engine (lab/js/stage.js, book.js, print.js): the cloth-bound book, two-sided printed
//     paper that bends on a developable surface, hover-lift, drag-to-turn, cancel/spring-back, ink post-process;
//   · the Round 01 knowledge-object engine (teach/js/core, teach/js/ko): one store, one object, READ/TEACH/EXPLORE.
//
// The adapters (see teach/docs/FUSION.md):
//   BookHost            this file: spreads, the turn state machine (extracted from lab/js/app.js), camera shots
//   Knowledge plate     the object's own DOM canvas, laid on the right page in a CSS 3D layer that shares the
//                       book camera; printed into the paper texture whenever the paper moves
//   Shared course state the lesson runtime's store (teach/js/core/lesson.js), one per chapter, persisted
//   Transition coord.   lift (paper → standing plate), wide (page → across the spine), room (book → classroom)
//   Classroom host      lesson.js TEACH/EXPLORE, told by reader.leave / reader.enter when the plate travels
import * as THREE from 'three';
import { Stage, PW, PH, PXU } from '../../../lab/js/stage.js';
import { paint, syncLive } from '../../../lab/js/print.js';
import { boot } from '../core/lesson.js';
import { bindLive } from '../core/live.js';
import { COURSES } from '../ko/registry.js';
import { buildSpreads, leftHTML, rightHTML, recordHTML, PLATE, PAGE_W, PAGE_H, subjectOf } from './pages.js';
import { pageSound } from './sound.js';
import { createApparatus } from './apparatus.js';
import { chooseSurface } from '../surface/caps.js';
import { HTMLSurface, planeMatrix } from '../surface/html-surface.js';
import { flatStage } from './flat-stage.js';
import { bindBlocks } from './blocks.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
// Round 03: the three living sample chapters first, then the earlier chapters (kept as they were)
const ORDER = ['free-fall', 'contour-terrain', 'cell-organelles', 'monotonic', 'earth-motion', 'cell-membrane', 'early-china'];

// the paper's tooth for native pages (the same tile print.js draws into its canvases)
function grainURL() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  let s = 7; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '96,78,48' : '255,255,255'},${r() * 0.05})`; x.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r()); }
  for (let i = 0; i < 26; i++) { x.strokeStyle = `rgba(110,92,60,${0.04 + r() * 0.05})`; x.lineWidth = 0.5; const px = r() * 256, py = r() * 256, a = r() * 6.28, l = 4 + r() * 9; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * l * 0.5 + r() * 3, py + Math.sin(a) * l * 0.5, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
  return `url(${c.toDataURL()})`;
}

export async function startBook() {
  const qs = new URLSearchParams(location.search);
  const coarse = matchMedia('(pointer: coarse)').matches;
  const quality = qs.has('q') ? clamp(+qs.get('q'), 0, 2) : coarse && Math.min(screen.width, screen.height) < 820 ? 1 : 2;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || qs.has('still');
  // Round 03: how pages reach the paper. native = HTML-in-Canvas (the page IS the texture, hit-tested by the browser);
  // print = Round 02 (print.js + CSS 3D live layer); flat = no WebGL, the book in document flow.
  const SURF = chooseSurface(qs);
  const courses = await Promise.all(ORDER.map((id) => COURSES[id]().then((m) => m.default)));
  const spreads = buildSpreads(courses);
  const books = courses.map((course, ci) => { const first = spreads.findIndex((s) => s.kind === 'opener' && s.ci === ci); return { course, first, page: spreads[first].pageL }; });
  const N = spreads.length;

  let stage;
  // probe on a throwaway canvas first: without WebGL 2 we go flat quietly instead of letting three.js log an error
  if (SURF.mode !== 'flat') { let ok = false; try { const c = document.createElement('canvas'); const g = c.getContext('webgl2'); ok = !!g; g?.getExtension('WEBGL_lose_context')?.loseContext(); } catch (e) { /* */ } if (!ok) { SURF.mode = 'flat'; SURF.why = 'WebGL 2 不可用，自动改为平面阅读'; } }
  if (SURF.mode !== 'flat') {
    try { stage = new Stage($('#gl'), $('#css3d'), { quality }); }
    catch (e) { SURF.mode = 'flat'; SURF.why = `WebGL 2 不可用（${e.message}），自动改为平面阅读`; }
  }
  const flatMode = SURF.mode === 'flat';
  if (flatMode) { stage = flatStage($('#gl'), $('#css3d')); document.body.classList.add('flat'); }
  const surface = SURF.mode === 'native' ? new HTMLSurface(stage.r) : null;
  document.body.style.setProperty('--grain', grainURL());
  document.body.dataset.surface = SURF.mode;
  const book = stage.book;
  const press = $('#press'), flow = $('#flow');
  const PRINT_SCALE = quality >= 2 ? 3 : 2;
  const cache = new Map();
  let cur = null, T = null, peek = null, stacked = false, roomMode = false;
  const sound = pageSound();
  // the real instrument beside the book (free fall): same store as the plate on the paper
  const APP_AT = { x: PW + 1.55, z: -3.6 };
  let app = null, appDirty = false;
  const appWanted = () => !flatMode && chapter && chapter.ctx && courses[chapter.ci].object === 'freefall' && cur && cur.kind === 'node';

  // ============================================================ the knowledge plate (CSS 3D, shares the book camera)
  const ko3d = $('#ko3d'), koCam = $('.cam', ko3d);
  const card = el('div', 'ko-card'); card.setAttribute('aria-label', '知识对象图版');
  const slot = el('div', 'ko-slot');
  const lip = el('div', 'ko-lip', '<span>放平 · 立起</span>');
  card.append(slot, lip); koCam.append(card);
  const shadowProxy = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  shadowProxy.castShadow = true; shadowProxy.layers.set(1); shadowProxy.matrixAutoUpdate = false; shadowProxy.visible = false;
  stage.scene.add(shadowProxy);
  const LIFT = 0.5;                      // the plate leans back like a pop-up page: it faces the reader more squarely, still clearly on the book
  const P = {                             // transition coordinator state (springs)
    lift: { x: 0, v: 0, goal: 0 }, wide: { x: 0, v: 0, goal: 0 },
    shown: false,
  };
  const cardObj = new THREE.Object3D(); cardObj.matrixAutoUpdate = false;
  function cardGeom() {
    const w = P.wide.x;
    const W = lerp(PLATE.w, 2 * PAGE_W - 28, w), H = lerp(PLATE.h, PAGE_H - 96, w);
    const cxPage = (PLATE.x + PLATE.w / 2) / PXU;
    const cx = lerp(cxPage, 0, w);
    const zb = -PH / 2 + lerp(PLATE.y + PLATE.h, PAGE_H - 44, w) / PXU;
    const y = Math.max(book.hR, w > 0.001 ? book.hL : 0) + 0.03 + 0.06 * w;
    return { W, H, cx, zb, y };
  }
  function placeCard() {
    const g = cardGeom(), th = P.lift.x * (1 - P.wide.x) * LIFT; // laid across the spread, the plate lies flat like a fold-out
    const m = new THREE.Matrix4().makeTranslation(g.cx, g.y, g.zb)
      .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2 + th))
      .multiply(new THREE.Matrix4().makeScale(1 / PXU, 1 / PXU, 1 / PXU));
    cardObj.matrix.copy(m); cardObj.matrixWorld.copy(m);
    const e = m.elements;
    card.style.width = `${g.W}px`; card.style.height = `${g.H}px`;
    card.style.transform = `translate(-50%,-100%) matrix3d(${e[0]},${e[1]},${e[2]},${e[3]},${-e[4]},${-e[5]},${-e[6]},${-e[7]},${e[8]},${e[9]},${e[10]},${e[11]},${e[12]},${e[13]},${e[14]},${e[15]})`;
    // the plate's real shadow on the paper and the desk: an invisible stand-in that only casts
    shadowProxy.matrix.copy(new THREE.Matrix4().makeTranslation(g.cx, g.y, g.zb).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2 + th)).multiply(new THREE.Matrix4().makeScale(g.W / PXU, g.H / PXU, 1)));
    shadowProxy.matrixWorld.copy(shadowProxy.matrix);
    shadowProxy.visible = P.shown && th > 0.02;
    card.classList.toggle('standing', th > 0.05);
    card.classList.toggle('wide', P.wide.x > 0.01);
    card.style.setProperty('--lift', (th / LIFT).toFixed(3));
    stage.dirty = true;
  }
  function showCard(on) { P.shown = on; card.classList.toggle('away', !on); if (!on) shadowProxy.visible = false; }
  showCard(false);
  lip.addEventListener('click', () => setLift(P.lift.goal < 0.5));
  function setLift(on) { P.lift.goal = on ? 1 : 0; syncBar(); }
  function setWide(on) {
    P.wide.goal = on ? 1 : 0; syncBar();
    // the object re-lays itself out for the bigger sheet once it has unfolded (and again when it folds back)
    clearTimeout(setWide.t); setWide.t = setTimeout(() => { try { for (const c of $$('canvas', card)) c.dataset.zoom = on ? '1.35' : '1'; chapter?.ctx?.inst?.resize?.(); chapter?.ctx?.inst?.draw?.(); } catch (e) { /* */ } stage.dirty = true; }, 720);
  }

  // pointer mapping: a 3D-transformed canvas cannot use getBoundingClientRect for local coordinates.
  // Real events on the plate are re-issued in plate pixels (ray through the book camera → plate plane).
  const _pl = new THREE.Plane(), _hit = new THREE.Vector3(), _inv = new THREE.Matrix4();
  function plateLocal(ev) {
    const n = new THREE.Vector3(0, 0, 1).transformDirection(cardObj.matrixWorld);
    _pl.setFromNormalAndCoplanarPoint(n, new THREE.Vector3().setFromMatrixPosition(cardObj.matrixWorld));
    const r = stage.ray(ev).ray;
    if (!r.intersectPlane(_pl, _hit)) return null;
    _inv.copy(cardObj.matrixWorld).invert();
    const p = _hit.clone().applyMatrix4(_inv);
    const g = cardGeom();
    return { x: p.x + g.W / 2, y: g.H - p.y };
  }
  const patched = new WeakSet();
  function patchRect(c) {
    if (patched.has(c)) return; patched.add(c);
    const orig = c.getBoundingClientRect.bind(c);
    c.getBoundingClientRect = () => (c.closest('.ko-card') && !roomMode ? new DOMRect(0, 0, c.clientWidth, c.clientHeight) : orig());
  }
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerleave', 'click', 'wheel']) {
    card.addEventListener(type, (ev) => {
      if (!ev.isTrusted || roomMode || flatMode) return;
      const tgt = ev.target;
      if (!(tgt instanceof HTMLCanvasElement)) return;
      if (type === 'wheel') { ev.preventDefault(); return; }
      const q = plateLocal(ev); if (!q) return;
      patchRect(tgt);
      // canvases inside the plate are absolutely positioned at its origin
      ev.stopImmediatePropagation(); ev.preventDefault?.();
      const Ctor = type === 'click' ? MouseEvent : PointerEvent;
      const init = { bubbles: true, cancelable: true, clientX: q.x, clientY: q.y, button: ev.button, buttons: ev.buttons, pointerId: ev.pointerId, pointerType: ev.pointerType, isPrimary: ev.isPrimary, shiftKey: ev.shiftKey };
      tgt.dispatchEvent(new Ctor(type, init));
      if (type === 'pointerdown') { hintSeen(); }
    }, { capture: true, passive: false });
  }

  // ============================================================ chapters (one lesson runtime at a time)
  let chapter = null; // { ci, api, ctx }
  const reader = {
    slot,
    owns: (t) => !!(t.closest && (t.closest('.bk-leaf') || t.closest('.ko-card'))),
    attach(ctx) { chapter.ctx = ctx; },
    leave: (mode, ctx) => toRoom(mode),
    enter: (from, ctx) => fromRoom(from),
    key: (e) => bookKey(e),
  };
  let switching = null;
  async function switchChapter(ci) {
    if (chapter && chapter.ci === ci) return;
    if (switching) await switching;
    if (chapter && chapter.ci === ci) return;
    let done; switching = new Promise((r) => (done = r));
    if (chapter) { try { chapter.api.dispose(); } catch (e) { console.error(e); } }
    chapter = { ci, api: null, ctx: null };
    const shell = $('#shell'); shell.innerHTML = '';
    chapter.api = await boot({ course: courses[ci].id, shell, reader, history: false, mode: 'read' });
    document.body.dataset.subject = courses[ci].subject;
    $('.brand', shell).setAttribute('href', './');
    if (courses[ci].object === 'freefall' && !app && !flatMode) app = createApparatus(stage, APP_AT);
    chapter.api.store.subscribe(() => { appDirty = true; });
    chapter.api.store.subscribe((s, ch) => { if (ch.includes('log') || ch.includes('predictions') || ch.includes('annot')) refreshRecords(); if (ch.includes('mode')) syncBar(); });
    // live parts of every cached page of this chapter now talk to this store
    for (const sp of cache.values()) if (sp.course === courses[ci]) bindSpread(sp);
    done(); switching = null;
  }
  const activeFor = (sp) => chapter && chapter.ctx && sp.course && sp.course === courses[chapter.ci];

  // ============================================================ pages
  function fit(inner) {
    if (!inner) return;
    inner.style.transform = ''; inner.style.width = '';
    if (inner.closest('#flow')) return;
    let z = 1;
    while (inner.scrollHeight * z > inner.clientHeight + 0.5 && z > 0.72) {
      z -= 0.02; inner.style.transformOrigin = '0 0'; inner.style.transform = `scale(${z})`; inner.style.width = `${100 / z}%`;
    }
  }
  const makeTexture = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
  function getSpread(i) {
    let sp = cache.get(i);
    if (sp) return sp;
    const s = spreads[i];
    sp = { ...s, bound: false };
    const kindL = `bk-leaf leaf-l k-${s.kind}`, kindR = `bk-leaf leaf-r k-${s.kind}`;
    const col = s.course ? subjectOf(s.course)[2] : '#1d2422';
    sp.leafL = el('article', kindL, leftHTML(s, books)); sp.leafR = el('section', kindR, rightHTML(s, books));
    sp.pressL = el('article', kindL, leftHTML(s, books)); sp.pressR = el('section', kindR, rightHTML(s, books));
    for (const e of [sp.leafL, sp.leafR, sp.pressL, sp.pressR]) e.style.setProperty('--subj', col);
    sp.leafL.setAttribute('aria-label', `第 ${s.pageL} 页`); sp.leafR.setAttribute('aria-label', `第 ${s.pageR} 页`);
    press.append(sp.pressL, sp.pressR);
    fitPress(sp);
    sp.cvL = document.createElement('canvas'); sp.cvR = document.createElement('canvas');
    sp.texL = makeTexture(sp.cvL); sp.texR = makeTexture(sp.cvR);
    if (surface) {
      // the live page itself becomes the paper texture: no second copy, no re-drawing of CSS by hand
      sp.hL = surface.add(sp.leafL, { width: PAGE_W, height: PAGE_H, scale: PRINT_SCALE });
      sp.hR = surface.add(sp.leafR, { width: PAGE_W, height: PAGE_H, scale: PRINT_SCALE });
      surface.setLive(sp.leafL, false); surface.setLive(sp.leafR, false);
      const well = $('.plate-well', sp.leafR);
      // an <img>, not a nested <canvas>: Chrome 158 clips a canvas inside a drawable subtree at the wrong offset
      // (reproduced in isolation, see ROUND3-REPORT §4.3); an image is painted correctly
      if (well) { sp.platePrint = el('img', 'plate-print'); sp.platePrint.alt = ''; sp.platePrint.hidden = true; well.append(sp.platePrint); }
    }
    wireSpread(sp);
    if (activeFor(sp)) bindSpread(sp);
    printSpread(sp, true);
    cache.set(i, sp);
    return sp;
  }
  function fitPress(sp) { fit(sp.pressL.querySelector('.main')); fit(sp.pressL.querySelector('.coda-l')); }
  // native pages are children of the WebGL canvas: their pointer events bubble to the stage (orbit, turning).
  // Text, words and controls keep theirs (select, type, click); blank paper and the turning margin pass through.
  const OWN = 'input,textarea,select,button,a,label,[contenteditable],.live,.act,[data-opt],[data-goto],p,li,h1,h2,h3,blockquote,td,th,em,b,span,aside';
  function wireSpread(sp) {
    for (const leaf of [sp.leafL, sp.leafR]) {
      const keep = (e) => {
        if (!surface || stacked || flatMode) return;
        if (e.type === 'pointerdown' && stage.turnZone(e)) return;
        const t = e.target; if (t === leaf || !t.closest || !t.closest(OWN)) return;
        e.stopPropagation();
      };
      leaf.addEventListener('pointerdown', keep); leaf.addEventListener('dblclick', keep);
      leaf.addEventListener('click', (e) => {
        const g = e.target.closest('[data-goto]'); if (g) { open(+g.dataset.goto); }
      });
    }
  }
  // the chapter's store reaches into this spread: live words, prediction, transport, record, margin
  function bindSpread(sp) {
    const ctx = chapter.ctx; if (!ctx) return;
    if (sp.boundTo === ctx) return;
    sp.boundTo = ctx;
    for (const leaf of [sp.leafL, sp.pressL]) bindLive(leaf, ctx.store, { map: ctx.liveMap });
    for (const leaf of [sp.leafL, sp.leafR]) bindBlocks(leaf, ctx.store, ctx, { press: leaf === sp.leafL ? sp.pressL : sp.pressR });
    const tp = $('.tp-host', sp.leafR);
    if (tp && ctx.inst.play) { tp.classList.add('transport', 'ui'); tp.innerHTML = ''; ctx.transport(tp); }
    ctx.renderPredictions();
    refreshRecords(sp);
  }
  function refreshRecords(only) {
    if (!chapter || !chapter.ctx) return;
    const s = chapter.ctx.store.get(), c = courses[chapter.ci];
    for (const sp of only ? [only] : cache.values()) {
      if (sp.course !== c) continue;
      for (const leaf of [sp.leafR, sp.pressR]) { const r = $('.rec-live', leaf); if (r) r.innerHTML = recordHTML(c, s); }
      if (sp.kind === 'node') {
        const a = (s.annot || {})[sp.node.id];
        for (const leaf of [sp.leafL, sp.pressL]) { const m = $('.mine', leaf); if (m) m.innerHTML = a ? `<span class="ink-in">${a}</span>` : ''; }
      }
    }
  }
  /** live=true: the moving parts are printed too (during a turn); false: they are live DOM on the paper */
  function printSpread(sp, live) {
    if (surface && !stacked) { if (sp.kind === 'node') printPlateNative(sp, live); stage.dirty = true; return; }
    paint(sp.pressL, sp.cvL, { scale: PRINT_SCALE, live, side: -1 });
    paint(sp.pressR, sp.cvR, { scale: PRINT_SCALE, live, side: 1 });
    if (sp.kind === 'node') printPlate(sp, live);
    sp.texL.needsUpdate = sp.texR.needsUpdate = true;
    stage.dirty = true;
  }
  /** the knowledge object, as it is this instant, printed onto the right page (multiply, like ink on paper) */
  // at rest the live plate lies on (or stands up from) an empty well: printing the object under it as well would
  // show through its transparent parts as a stale double. Only a turning page carries the printed object.
  function printPlate(sp, live = true) {
    const x = sp.cvR.getContext('2d'), S = sp.cvR.width / PAGE_W;
    x.setTransform(1, 0, 0, 1, 0, 0);
    const R = { x: PLATE.x * S, y: PLATE.y * S, w: PLATE.w * S, h: PLATE.h * S };
    x.save(); x.globalCompositeOperation = 'multiply';
    if (activeFor(sp) && live) {
      const inst = chapter.ctx.inst;
      try { inst.draw && inst.draw(); } catch (e) { /* */ }
      const host = chapter.ctx.stage, hb = { w: host.clientWidth || PLATE.w, h: host.clientHeight || PLATE.h };
      for (const c of $$('canvas', host)) {
        if (!c.width) continue;
        // fit the object's aspect into the plate well
        const k = Math.min(R.w / hb.w, R.h / hb.h), ox = R.x + (R.w - hb.w * k) / 2, oy = R.y + (R.h - hb.h * k) / 2;
        try { x.drawImage(c, ox + c.offsetLeft * k, oy + c.offsetTop * k, c.clientWidth * k, c.clientHeight * k); } catch (e) { /* tainted or lost */ }
      }
    } else {
      x.fillStyle = 'rgba(232,226,210,.55)'; x.fillRect(R.x, R.y, R.w, R.h);
    }
    x.restore();
    x.strokeStyle = 'rgba(29,36,34,.28)'; x.lineWidth = S * 0.8; x.strokeRect(R.x, R.y, R.w, R.h);
  }
  /** native: the object as it is now, drawn into a canvas inside the page's plate well (part of the page's picture) */
  const plateCv = document.createElement('canvas');
  function printPlateNative(sp, live) {
    const img = sp.platePrint; if (!img) return null;
    if (!(activeFor(sp) && live)) { img.hidden = true; img.removeAttribute('src'); surface.invalidate(sp.leafR); return null; }
    const pc = plateCv, S = 2, x = pc.getContext('2d');
    if (pc.width !== PLATE.w * S) { pc.width = PLATE.w * S; pc.height = PLATE.h * S; }
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#f3f0e7'; x.fillRect(0, 0, pc.width, pc.height);
    {
      const inst = chapter.ctx.inst;
      try { inst.draw && inst.draw(); } catch (e) { /* */ }
      const host = chapter.ctx.stage, hb = { w: host.clientWidth || PLATE.w, h: host.clientHeight || PLATE.h };
      const k = Math.min(pc.width / hb.w, pc.height / hb.h), ox = (pc.width - hb.w * k) / 2, oy = (pc.height - hb.h * k) / 2;
      for (const c of $$('canvas', host)) { if (!c.width) continue; try { x.drawImage(c, ox + c.offsetLeft * k, oy + c.offsetTop * k, c.clientWidth * k, c.clientHeight * k); } catch (e) { /* */ } }
    }
    img.src = pc.toDataURL('image/jpeg', 0.9); img.hidden = false;
    surface.invalidate(sp.leafR);
    return img.decode().catch(() => {}).then(() => surface.flush());
  }
  function freeze(sp) {
    if (stacked) return;
    if (surface) { sp.printReady = sp.kind === 'node' ? printPlateNative(sp, true) : null; return; }
    syncLive(sp.leafL, sp.pressL); syncLive(sp.leafR, sp.pressR);
    printSpread(sp, true);
  }
  function dropSpread(sp) {
    if (surface) { surface.remove(sp.leafL); surface.remove(sp.leafR); }
    sp.leafL.remove(); sp.leafR.remove(); sp.pressL.remove(); sp.pressR.remove();
    sp.texL.dispose(); sp.texR.dispose(); cache.delete(sp.i);
  }
  function prune() { for (const sp of [...cache.values()]) if (sp !== cur && sp !== T?.next && sp !== peek?.next && Math.abs(sp.i - cur.i) > 1) dropSpread(sp); }
  function mount(sp) {
    if (stacked) { flow.append(sp.leafL, sp.leafR); sp.leafL.classList.remove('printed'); sp.leafR.classList.remove('printed'); }
    else if (surface) {
      for (const lf of [sp.leafL, sp.leafR]) { if (lf.parentNode !== stage.canvas) stage.canvas.append(lf); surface.setLive(lf, true); surface.invalidate(lf); }
    } else {
      stage.camEl.append(sp.leafL, sp.leafR);
      sp.leafL.classList.add('printed'); sp.leafR.classList.add('printed');
      stage.addLeaf(sp.leafL, -1, -PW / 2, 0); stage.addLeaf(sp.leafR, 1, PW / 2, 0);
    }
    sp.leafL.classList.remove('away'); sp.leafR.classList.remove('away');
    fit(sp.leafL.querySelector('.main')); fit(sp.leafL.querySelector('.coda-l'));
  }
  function unmount(sp) {
    if (surface && !stacked) { for (const lf of [sp.leafL, sp.leafR]) { surface.setGeometry(lf, null); surface.setLive(lf, lf === T?.next?.leafL || lf === T?.next?.leafR); } return; }
    stage.removeLeaf(sp.leafL); stage.removeLeaf(sp.leafR); sp.leafL.remove(); sp.leafR.remove();
  }
  // which picture of a page goes on the paper: the live page (native) or its print
  const TX = (sp, s) => (surface && !stacked ? sp['h' + s] : sp['tex' + s]);
  const restPrints = () => { book.setPrint('L', TX(cur, 'L')); book.setPrint('R', TX(cur, 'R')); };
  const progressOf = (i) => (N > 1 ? i / (N - 1) : 0);

  /** a spread has come to rest: wake its chapter, put the object into this page's state, raise the plate */
  async function settle() {
    const sp = cur;
    $('#bkTitle b').textContent = sp.course ? `${subjectOf(sp.course)[0]} ${sp.kind === 'node' ? sp.ni + 1 : ''}`.trim() : '目录';
    $('#bkTitle span').textContent = sp.kind === 'node' ? sp.node.title : sp.kind === 'opener' ? sp.course.title : sp.kind === 'coda' ? '简化与来源 · 实验记录' : '活的课本';
    document.body.classList.toggle('on-title', !sp.course);
    $('#bkPrev').disabled = sp.i === 0; $('#bkNext').disabled = sp.i === N - 1;
    $('#bkLive').textContent = `第 ${sp.pageL}–${sp.pageR} 页 · ${$('#bkTitle span').textContent}`;
    const want = `#p${sp.i}`;
    if (location.hash !== want) history.replaceState(null, '', `${location.pathname}${location.search}${want}`);
    if (sp.course && (!chapter || chapter.ci !== sp.ci)) await switchChapter(sp.ci);
    if (cur !== sp) return;
    if (sp.kind === 'node' && activeFor(sp)) {
      bindSpread(sp);
      if (flatMode) { const well = $('.plate-well', sp.leafR); if (well && slot.parentNode !== well) well.append(slot); }
      showCard(true); placeCard();
      chapter.ctx.enterNode(sp.node.id, true);
      setTimeout(() => { if (cur === sp && !T && P.lift.goal === 0 && liftPref) setLift(true); }, reduced ? 0 : 260);
      showHint(sp);
      if (app) { app.show(appWanted()); appDirty = true; }
      applyShot();
    } else {
      if (app) app.show(false); showCard(false); P.lift.x = P.lift.goal = 0; setWide(false); P.wide.x = 0; }
    syncBar();
    prune();
    syncGeometry();
    window.__book.settled = sp.i;
  }
  let liftPref = !qs.has('flat');
  function swap(j) {
    cancelPeek(true);
    const next = getSpread(j);
    if (cur && cur !== next) unmount(cur);
    cur = next;
    stage.setBookProgress(progressOf(j));
    mount(cur);
    if (!stacked) printSpread(cur, false);
    restPrints();
    return settle();
  }

  // ============================================================ turning (state machine extracted from lab/js/app.js)
  const canTurn = (dir) => !T && cur && !roomMode && cur.i + dir >= 0 && cur.i + dir < N;
  function arm(dir, next, grab) {
    if (surface && !stacked) for (const lf of [next.leafL, next.leafR]) surface.setLive(lf, true);
    if (dir > 0) { book.setPrint('F', TX(cur, 'R')); book.setPrint('B', TX(next, 'L')); book.setPrint('R', TX(next, 'R')); book.setPrint('L', TX(cur, 'L')); }
    else { book.setPrint('F', TX(cur, 'L')); book.setPrint('B', TX(next, 'R')); book.setPrint('L', TX(next, 'L')); book.setPrint('R', TX(cur, 'R')); }
    book.beginTurn(dir, grab);
  }
  /** the plate lies back down and becomes print before the paper moves */
  function plateToPaper() {
    if (!P.shown) return;
    P.lift.x = P.lift.goal = P.lift.goal; // keep preference
    showCard(false);
  }
  function startTurn(j, mode, grab, quick = 1) {
    if (T || !cur || j < 0 || j >= N || j === cur.i) return null;
    const dir = j > cur.i ? 1 : -1;
    if (peek && peek.dir !== dir) cancelPeek(true);
    const next = getSpread(j);
    // the next page's plate shows the same object, as it is now: no blank paper, no pop-in.
    if (next.kind === 'node') printSpread(next, true);
    freeze(cur);
    // native: the standing plate stays until its print is part of the page's picture (a few frames), then lies down
    const hideLater = surface && P.shown ? cur.printReady : null;
    if (!hideLater) plateToPaper();
    if (!stacked && !surface) { cur.leafL.classList.add('away'); cur.leafR.classList.add('away'); }
    if (document.activeElement && (cur.leafL.contains(document.activeElement) || cur.leafR.contains(document.activeElement))) document.activeElement.blur();
    const g = grab || { s: PW, z: PH / 2 * 0.94 };
    const from = peek ? { x: book.turn.tx, z: book.turn.tz } : null;
    arm(dir, next, peek ? { s: book.turn.gx, z: book.turn.gz } : g);
    const gx = book.turn.gx, gz = book.turn.gz;
    peek = null;
    T = { dir, next, mode, t: 0, gx, gz, x: from?.x ?? gx, z: from?.z ?? gz, sx: from?.x ?? gx, sz: from?.z ?? gz, vx: 0, vz: 0, goalX: gx, goalZ: gz, commit: mode === 'auto' ? true : null, f0: progressOf(cur.i), f1: progressOf(j), hist: [], quick };
    T.done = new Promise((res) => (T.resolve = res));
    if (hideLater) { const mine = T; hideLater.then(() => { if (T === mine) showCard(false); }); }
    if (from) book.bend(from.x, from.z);
    sound.lift();
    stage.dirty = true;
    syncGeometry();
    return T;
  }
  function finishTurn() {
    const { next, commit, resolve } = T;
    book.endTurn();
    if (commit) {
      const old = cur;
      unmount(old); cur = next;
      stage.setBookProgress(T.f1);
      mount(cur);
      if (!stacked) printSpread(cur, false);
      T = null;
      restPrints(); sound.land();
      settle();
    } else {
      stage.setBookProgress(T.f0);
      cur.leafL.classList.remove('away'); cur.leafR.classList.remove('away');
      if (!stacked) printSpread(cur, false);
      T = null;
      restPrints();
      if (cur.kind === 'node' && activeFor(cur)) { showCard(true); placeCard(); }
    }
    resolve(commit);
  }
  function updateTurn(dt) {
    if (!T) return;
    T.t += dt;
    const { gx, gz } = T;
    if (T.mode === 'auto') {
      const lead = 0.14 * T.quick, len = 0.98 * T.quick;
      const u = clamp((T.t - lead) / len), e = u * u * u * (u * (6 * u - 15) + 10);
      T.x = T.sx + (-gx - T.sx) * e;
      T.z = T.sz + (gz - T.sz) * e - Math.sign(gz || 1) * Math.min(1, Math.abs(gz) / 3) * PH * 0.2 * Math.sin(Math.PI * e);
      if (u >= 1) { finishTurn(); return; }
    } else {
      const w = T.mode === 'drag' ? 26 : 9.5;
      for (let n = Math.ceil(dt / 0.008), h = dt / n, i = 0; i < n; i++) {
        const ax = w * w * (T.goalX - T.x) - 2 * w * T.vx, az = w * w * (T.goalZ - T.z) - 2 * w * T.vz;
        T.vx += ax * h; T.vz += az * h; T.x += T.vx * h; T.z += T.vz * h;
      }
      if (T.mode === 'settle' && Math.abs(T.goalX - T.x) < 0.03 && Math.abs(T.vx) < 0.4) { T.x = T.goalX; T.z = T.goalZ; book.bend(T.x, T.z); finishTurn(); return; }
    }
    book.bend(T.x, T.z);
    stage.setBookProgress(T.f0 + (T.f1 - T.f0) * ease(book.turn.p));
    stage.dirty = true;
  }
  const _ph = new THREE.Vector3();
  function pagePoint(ev, dir, lift) {
    const ray = stage.ray(ev).ray, h = (dir > 0 ? book.hR : book.hL) + lift;
    const t = (h - ray.origin.y) / ray.direction.y;
    _ph.copy(ray.direction).multiplyScalar(t).add(ray.origin);
    return { x: dir * _ph.x, z: _ph.z };
  }
  function grabLift() {
    const t = book.turn; if (!t || t.c === undefined) return 0;
    const d = t.gx * t.nx + t.gz * t.nz - t.c;
    return d <= 0 ? 0 : d < Math.PI * t.R ? t.R * (1 - Math.cos(d / t.R)) : 2 * t.R;
  }
  // a larger, forgiving grip than the lab's: the whole outer margin and the visible corner (including the
  // page-block edge just past the paper) turn the page; the inner part of the page stays for reading and orbit.
  const labZone = stage.turnZone.bind(stage), _zp = new THREE.Plane(), _zh = new THREE.Vector3();
  stage.turnZone = (ev) => {
    if (stacked) return labZone(ev);
    const ray = stage.ray(ev).ray;
    for (const side of [1, -1]) {
      _zp.set(new THREE.Vector3(0, 1, 0), -(side > 0 ? book.hR : book.hL));
      if (!ray.intersectPlane(_zp, _zh)) continue;
      const s = side * _zh.x, z = _zh.z;
      if (s < 0 || s > PW + 0.55 || Math.abs(z) > PH / 2 + 0.45) continue;
      const sc = Math.min(s, PW), zc = Math.max(-PH / 2, Math.min(PH / 2, z));
      const edge = s > PW * 0.86, corner = s > PW * 0.7 && Math.abs(z) > PH * 0.34;
      return edge || corner ? { dir: side, side, s: sc, z: zc } : null;
    }
    return null;
  };
  stage.on('busy', () => !!T || roomMode);
  stage.on('canTurn', canTurn);
  stage.on('turnHover', (z) => setPeek(z));
  stage.on('turnStart', (z, ev) => {
    if (!canTurn(z.dir) || reduced) { if (reduced && canTurn(z.dir)) open(cur.i + z.dir); return false; }
    if (needsChapter(cur.i + z.dir)) { open(cur.i + z.dir); return false; }
    const t = startTurn(cur.i + z.dir, 'drag', { s: z.s, z: z.z });
    if (!t) return false;
    t.p0 = pagePoint(ev, z.dir, 0); t.gain = z.far || stacked ? 1.6 : 1;
    t.goalX = t.x; t.goalZ = t.z;
    return true;
  });
  stage.on('turnMove', (ev) => {
    if (!T || T.mode !== 'drag') return;
    const p = pagePoint(ev, T.dir, grabLift() * 0.9);
    T.goalX = clamp(T.gx + (p.x - T.p0.x) * T.gain, -T.gx - 1.5, T.gx + 0.5);
    T.goalZ = T.gz + (p.z - T.p0.z);
    const now = performance.now();
    T.hist.push([now, T.goalX]); while (T.hist.length > 2 && now - T.hist[0][0] > 110) T.hist.shift();
  });
  stage.on('turnEnd', (ev, turn, cancelled) => {
    if (!T || T.mode !== 'drag') return;
    if (!turn.moved && !cancelled && performance.now() - turn.t < 500) { T.mode = 'auto'; T.commit = true; T.t = 0.14; T.sx = T.x; T.sz = T.z; return; }
    const h = T.hist, v = h.length > 1 ? (h[h.length - 1][1] - h[0][1]) / Math.max(0.016, (h[h.length - 1][0] - h[0][0]) / 1000) : 0;
    const p = book.turn.p;
    T.commit = !cancelled && (v < -14 || (p > 0.42 && v < 14));
    T.mode = 'settle';
    T.goalX = T.commit ? -T.gx : T.gx; T.goalZ = T.gz;
  });
  // a page whose object belongs to a chapter that is not awake yet: wake it before the paper moves
  const needsChapter = (j) => spreads[j] && spreads[j].kind === 'node' && (!chapter || chapter.ci !== spreads[j].ci);
  function setPeek(zone) {
    if (T || reduced || stacked || roomMode) return;
    if (!zone || !canTurn(zone.dir) || needsChapter(cur.i + zone.dir)) { if (peek) peek.goal = 0; return; }
    const gz = zone.z >= 0 ? PH / 2 : -PH / 2;
    if (peek && (peek.dir !== zone.dir || peek.gz !== gz)) cancelPeek(true);
    if (!peek) {
      const next = getSpread(cur.i + zone.dir);
      if (next.kind === 'node') printSpread(next, true);
      arm(zone.dir, next, { s: PW, z: gz });
      peek = { dir: zone.dir, gz, a: 0, goal: 1, next };
    }
    peek.goal = 1;
  }
  function cancelPeek(now) {
    if (!peek) return;
    if (now) { book.endTurn(); peek = null; if (cur) restPrints(); stage.dirty = true; } else peek.goal = 0;
  }
  function updatePeek(dt) {
    if (!peek || T) return;
    peek.a += (peek.goal - peek.a) * (1 - Math.exp(-11 * dt));
    if (peek.goal === 0 && peek.a < 0.012) { cancelPeek(true); return; }
    const s = Math.sign(peek.gz);
    book.bend(PW - 1.05 * peek.a, peek.gz - s * 0.6 * peek.a);
    if (Math.abs(peek.goal - peek.a) > 0.002) stage.dirty = true;
  }

  /** open spread i. Far jumps riffle through a few leaves quickly, then turn the last one at full speed. */
  let opening = null;
  async function open(i, quick) {
    i = clamp(i, 0, N - 1);
    if (opening) await opening;
    if (T) await T.done;
    let done; opening = new Promise((r) => (done = r));
    try {
      if (spreads[i].course && needsChapter(i)) await switchChapter(spreads[i].ci);
      if (!cur || quick || reduced || flatMode) { if (!cur || i !== cur.i) await swap(i); stage.resetView(); applyShot(true); return true; }
      if (i === cur.i) return true;
      if (stage.shot === 'left' || stage.shot === 'right') applyShot();
      const dir = Math.sign(i - cur.i), far = Math.abs(i - cur.i);
      if (far > 2) {
        const hops = Math.min(4, far - 1);
        for (let k = 1; k <= hops; k++) {
          const target = clamp(cur.i + dir * Math.ceil((Math.abs(i - cur.i) - 1) / (hops - k + 1)), 0, N - 1);
          const t = startTurn(target, 'auto', null, 0.38);
          if (t) await t.done;
        }
      }
      const t = startTurn(i, 'auto');
      return t ? await t.done : false;
    } finally { done(); opening = null; }
  }

  // ============================================================ camera shots
  const shot = { name: 'spread' };
  const _v = new THREE.Vector3();
  function aimAt(v) {
    const ce = Math.cos(v.elev), c = stage.cam;
    c.position.set(v.target.x + v.dist * Math.sin(v.yaw) * ce, v.target.y + v.dist * Math.sin(v.elev), v.target.z + v.dist * Math.cos(v.yaw) * ce);
    c.lookAt(v.target); c.updateMatrixWorld(true); c.matrixWorldInverse.copy(c.matrixWorld).invert();
  }
  /** reading shot: a little steeper than the lab (less foreshortening on the type), framing the standing plate */
  function readingGoal() {
    const g = { yaw: 0, elev: stacked ? 0.98 : 0.93, dist: 30, target: new THREE.Vector3() };
    const pts = [], hb = Math.max(book.hL, book.hR);
    let xm = 0.95, y0 = -0.86, y1 = 0.93;
    if (stacked) {
      g.target.set(PW / 2 + 0.1, 1.6, -0.6); xm = 0.98; y0 = -0.97; y1 = 0.94;
      for (const x of [0.2, PW + 0.2]) pts.push([x, hb, -PH / 2], [x, hb, PH / 2], [x, 5.4, -4.2]);
    } else {
      g.target.set(0, 1.0, 0.3);
      for (const x of [-PW - 0.6, PW + 0.6]) pts.push([x, 0, -PH / 2 - 0.4], [x, 0, PH / 2 + 0.4]);
      if (appWanted()) { const [ax, ay, az] = [APP_AT.x, 8.4, APP_AT.z]; pts.push([ax + 1.5, ay, az]); }
      const cg = cardGeom(), top = cg.zb - (cg.H / PXU) * Math.cos(LIFT), yt = cg.y + (cg.H / PXU) * Math.sin(LIFT);
      pts.push([cg.cx - cg.W / PXU / 2, yt, top], [cg.cx + cg.W / PXU / 2, yt, top]);
    }
    const probe = { yaw: 0, elev: g.elev, dist: 14, target: g.target };
    for (probe.dist = 14; probe.dist < 160; probe.dist += 0.5) {
      aimAt(probe);
      if (pts.every((p) => { _v.set(p[0], p[1], p[2]).project(stage.cam); return Math.abs(_v.x) < xm && _v.y > y0 && _v.y < y1; })) break;
    }
    g.dist = probe.dist;
    aimAt(stage.view3);
    return g;
  }
  /** the classroom shot: straight down onto the plate, so close that the plate fills the room's frame */
  function roomGoal(rect) {
    const cg = cardGeom();
    const target = new THREE.Vector3(cg.cx, cg.y, cg.zb - cg.H / PXU / 2);
    const fovV = THREE.MathUtils.degToRad(stage.cam.fov), aspect = stage.cam.aspect;
    const tanH = Math.tan(fovV / 2) * aspect, tanV = Math.tan(fovV / 2);
    const W = innerWidth, H = innerHeight;
    // world half-extent that must map to the destination rectangle's half-size
    const dW = (cg.W / PXU / 2) / (tanH * (rect.width / W)), dH = (cg.H / PXU / 2) / (tanV * (rect.height / H));
    // aim so the plate's centre lands on the rectangle's centre
    const dist = Math.max(dW, dH);
    const offX = ((rect.left + rect.width / 2) / W - 0.5) * 2 * tanH * dist, offZ = ((rect.top + rect.height / 2) / H - 0.5) * 2 * tanV * dist;
    target.x -= offX; target.z -= offZ;
    return { yaw: 0, elev: Math.PI / 2 - 0.0008, dist, target };
  }
  let camTween = null;
  function camTo(goal, ms) {
    const from = { yaw: stage.view3.yaw, elev: stage.view3.elev, dist: stage.view3.dist, target: stage.view3.target.clone() };
    return new Promise((res) => {
      if (reduced || ms <= 0 || flatMode) { setView(goal); res(); return; }
      camTween = { from, goal, t: 0, ms, res };
    });
  }
  function setView(v) {
    for (const o of [stage.view3, stage.goal]) { o.yaw = v.yaw; o.elev = v.elev; o.dist = v.dist; o.target.copy(v.target); }
    stage.dirty = true;
  }
  function updateCam(dt) {
    if (!camTween) return;
    const c = camTween; c.t += dt * 1000 / c.ms;
    const u = easeIO(clamp(c.t));
    // dolly first, then tilt: the plate stays in view the whole way down
    const ue = easeIO(clamp(c.t * 1.15 - 0.1));
    setView({ yaw: lerp(c.from.yaw, c.goal.yaw, u), elev: lerp(c.from.elev, c.goal.elev, ue), dist: lerp(c.from.dist, c.goal.dist, u), target: c.from.target.clone().lerp(c.goal.target, u) });
    if (c.t >= 1) { camTween = null; c.res(); }
  }
  // the lab stage reframes itself on every resize (including its own adaptive-resolution steps):
  // route that through the book's shots, keep the lab's close-reading shots (double-click a page)
  const labFrame = stage.frame.bind(stage);
  stage.frame = (snap, shotName) => {
    if (shotName === 'left' || shotName === 'right') return labFrame(snap, shotName);
    if (roomMode || camTween) return;
    stage.shot = stacked ? 'page' : 'spread';
    applyShot(snap);
  };
  function applyShot(snap) {
    if (roomMode) return;
    const g = readingGoal();
    if (snap) setView(g); else { stage.goal.yaw = g.yaw; stage.goal.elev = g.elev; stage.goal.dist = g.dist; stage.goal.target.copy(g.target); stage.dirty = true; }
  }

  // ============================================================ book ↔ room (TEACH / EXPLORE)
  let leftLog = 0;
  async function toRoom(mode) {
    if (T) await T.done;
    leftLog = chapter?.ctx ? (chapter.ctx.store.get().log || []).length : 0;
    if (!cur || cur.kind !== 'node' || !P.shown) {
      // no plate on these pages: go to the chapter's first section quietly so the object has somewhere to come from
      const first = books[chapter.ci].first + 1;
      if (cur.i !== first) await open(first, true);
    }
    hideHint();
    document.body.classList.add('to-room');
    // the plate lies down onto its page while the camera descends onto it
    P.lift.goal = 0;
    const dest = document.querySelector(mode === 'teach' ? '#slot-teach' : '#slot-explore');
    const sec = dest && dest.closest('section');
    let rect = { left: innerWidth * 0.04, top: innerHeight * 0.1, width: innerWidth * 0.62, height: innerHeight * 0.78 };
    if (sec) { const was = sec.hidden; sec.hidden = false; const r = dest.getBoundingClientRect(); sec.hidden = was; if (r.width > 10) rect = r; }
    await camTo(roomGoal(rect), 760);
    roomMode = true;
    document.body.classList.add('in-room');
  }
  async function fromRoom(from) {
    // the plate is back on its page (lesson.js has FLIPped it there); now rise from the page to the spread
    roomMode = false;
    placeCard();
    document.body.classList.remove('in-room');
    await new Promise((r) => requestAnimationFrame(r));
    await camTo(readingGoal(), 820);
    document.body.classList.remove('to-room');
    if (liftPref && cur.kind === 'node') setLift(true);
    // experiments come back to the book: the newest record is written into this page's margin
    const ctx = chapter && chapter.ctx;
    if (ctx && from === 'explore') {
      const s = ctx.store.get(), log = s.log || [];
      if (log.length > leftLog && cur.kind === 'node') {
        const r = log[log.length - 1], cols = cur.course.explore.record ? cur.course.explore.record.columns : [];
        const txt = cols.map(([k, label, d]) => `${label.split(' / ')[0].trim()} ${typeof r[k] === 'number' ? r[k].toFixed(d) : r[k]}`).join('，');
        ctx.store.set({ annot: { ...(s.annot || {}), [cur.node.id]: `实验记录 ${log.length}：${txt}` } });
      }
    }
  }

  // ============================================================ first-time hint: the object shows how it moves
  let hinted = false;
  const hintBox = el('div', 'ko-hint'); card.append(hintBox);
  function showHint(sp) {
    if (hinted || reduced || localStorage.getItem('haiz-book-hint')) return;
    const what = { terrain: '拖动 A、B 两点，或拖动立起来的地面转一转', cell: '点一个细胞器，看它的结构和功能', freefall: '拖动小球，或拖地面改变高度', monotonic: '拖动曲线上的点', earth: '拖动地球：沿轨道改变日期', membrane: '拖动膜片转动视角', origins: '点遗址，拖动年代尺' }[sp.course.object] || '直接拖动图中的东西';
    hintBox.innerHTML = `<i class="hand-ico"></i><span>${what}</span>`;
    hintBox.classList.add('on');
    setTimeout(() => hintBox.classList.remove('on'), 5200);
  }
  function hintSeen() { if (hinted) return; hinted = true; hintBox.classList.remove('on'); try { localStorage.setItem('haiz-book-hint', '1'); } catch (e) { /* */ } }
  function hideHint() { hintBox.classList.remove('on'); }

  // ============================================================ chrome
  function syncBar() {
    $('#bkWide').setAttribute('aria-pressed', P.wide.goal > 0.5);
    $('#bkLift').setAttribute('aria-pressed', P.lift.goal > 0.5);
    const plate = cur && cur.kind === 'node';
    $('#bkWide').disabled = !plate; $('#bkLift').disabled = !plate;
    $('#bkSound').setAttribute('aria-pressed', sound.on);
  }
  $('#bkPrev').addEventListener('click', () => open(cur.i - 1));
  $('#bkNext').addEventListener('click', () => open(cur.i + 1));
  $('#bkWide').addEventListener('click', () => setWide(P.wide.goal < 0.5));
  $('#bkLift').addEventListener('click', () => { liftPref = P.lift.goal < 0.5; setLift(liftPref); });
  $('#bkSound').addEventListener('click', () => { sound.toggle(); syncBar(); });
  $('#bkToc').addEventListener('click', () => toggleToc(true));
  $('#bkFlat').setAttribute('aria-pressed', String(flatMode));
  $('#bkFlat').textContent = flatMode ? '立体' : '平面';
  $('#bkFlat').addEventListener('click', () => { const q = new URLSearchParams(location.search); if (flatMode) q.delete('surface'); else q.set('surface', 'flat'); location.search = q.toString() ? '?' + q : ''; });
  $('#bkFull').addEventListener('click', () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}); });
  function toggleToc(on) {
    const t = $('#bktoc'); t.hidden = !on;
    if (!on) return;
    t.querySelector('.list').innerHTML = books.map((b, ci) => {
      const [name, en, col] = subjectOf(b.course);
      const secs = b.course.nodes.map((n, ni) => `<button data-go="${b.first + 1 + ni}" aria-current="${cur.i === b.first + 1 + ni}"><b>${ni + 1}</b>${n.title}</button>`).join('');
      return `<section style="--subj:${col}"><h3><button data-go="${b.first}">${name}<em>${en}</em><span>${b.course.title}</span></button></h3><div>${secs}<button data-go="${b.first + b.course.nodes.length + 1}"><b>·</b>简化与来源 · 实验记录</button></div></section>`;
    }).join('');
    t.querySelector('.close').focus();
  }
  $('#bktoc').addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]'); if (g) { toggleToc(false); open(+g.dataset.go); return; }
    if (e.target.id === 'bktoc' || e.target.closest('.close')) toggleToc(false);
  });
  function bookKey(e) {
    const k = e.key;
    if (!$('#bktoc').hidden) { if (k === 'Escape') { toggleToc(false); return true; } return false; }
    if (k === 'ArrowRight' || k === 'PageDown') { open(cur.i + 1); e.preventDefault(); return true; }
    if (k === 'ArrowLeft' || k === 'PageUp') { open(cur.i - 1); e.preventDefault(); return true; }
    if (k === 'Home') { open(0); return true; }
    if (k === 'End') { open(N - 1); return true; }
    if (k.toLowerCase() === 'w' && cur.kind === 'node') { setWide(P.wide.goal < 0.5); return true; }
    if (k.toLowerCase() === 'l' && cur.kind === 'node') { liftPref = P.lift.goal < 0.5; setLift(liftPref); return true; }
    if (k.toLowerCase() === 'g' || k.toLowerCase() === 't') { toggleToc(true); return true; }
    if (k === 'Escape') { if (P.wide.goal > 0.5) setWide(false); else applyShot(); return true; }
    return false;
  }
  // keys before any chapter is awake (title page)
  addEventListener('keydown', (e) => { if (!chapter && !e.target.closest('input,textarea')) bookKey(e); });
  addEventListener('hashchange', () => { const m = location.hash.match(/^#p(\d+)/); if (m && cur && +m[1] !== cur.i) open(+m[1]); });
  let wheelAcc = 0, wheelT = 0;
  $('#gl').addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.2) return;
    e.preventDefault();
    const now = performance.now(); if (now - wheelT > 400) wheelAcc = 0; wheelT = now;
    wheelAcc += e.deltaX;
    if (Math.abs(wheelAcc) > 120 && !T) { open(cur.i + Math.sign(wheelAcc)); wheelAcc = 0; }
  }, { passive: false });

  // ============================================================ layout
  function layout() {
    const st = flatMode || innerWidth < 860 || innerWidth / innerHeight < 1.12;
    const changed = st !== stacked;
    stacked = st;
    document.body.classList.toggle('stacked', stacked);
    stage.setStacked(stacked);
    stage.resize();
    if (cur && changed) { cancelPeek(true); unmount(cur); mount(cur); printSpread(cur, stacked); restPrints(); }
    if (roomMode || flatMode) return; // the classroom keeps its camera; the book reframes when it comes back
    applyShot(true);
    placeCard();
  }
  addEventListener('resize', layout);

  // ============================================================ the one loop (render on demand)
  let last = performance.now();
  const stats = { frames: 0, long: 0, worst: 0, hist: [] };
  function spring(s, w, dt, zeta = 1) {
    if (Math.abs(s.goal - s.x) < 0.0008 && Math.abs(s.v) < 0.002) { if (s.x !== s.goal) { s.x = s.goal; s.v = 0; return true; } return false; }
    if (reduced) { s.x = s.goal; s.v = 0; return true; }
    for (let n = Math.ceil(dt / 0.008), h = dt / n, i = 0; i < n; i++) { s.v += (w * w * (s.goal - s.x) - 2 * zeta * w * s.v) * h; s.x += s.v * h; }
    return true;
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const real = (now - last) / 1000, dt = Math.min(0.05, real); last = now;
    if (document.hidden || !cur || flatMode) return;
    stage.tick(dt);
    updateCam(dt); updateTurn(dt); updatePeek(dt);
    const a = spring(P.lift, P.lift.goal > P.lift.x ? 9 : 16, dt, P.lift.goal > P.lift.x ? 0.72 : 1);
    const b = spring(P.wide, 8.5, dt, 0.92);
    if (a || b) placeCard();
    if (app) { if (app.tick(dt)) stage.dirty = true; if (appDirty && chapter && chapter.ctx && appWanted()) { appDirty = false; const s = chapter.ctx.store.get(); app.update(s, s.view); stage.dirty = true; } }
    if (stage.dirty) {
      const t0 = performance.now();
      stage.render();
      { // the plate's CSS camera (the lab skips its own CSS camera on phones; the plate needs it everywhere)
        const c = stage.cam, fov = c.projectionMatrix.elements[5] * stage.h / 2, e = c.matrixWorldInverse.elements;
        ko3d.style.perspective = `${fov}px`;
        koCam.style.transform = `translateZ(${fov}px) matrix3d(${e[0]},${-e[1]},${e[2]},${e[3]},${e[4]},${-e[5]},${e[6]},${e[7]},${e[8]},${-e[9]},${e[10]},${e[11]},${e[12]},${-e[13]},${e[14]},${e[15]}) translate(${stage.w / 2}px,${stage.h / 2}px)`;
      }
      if (!qs.has('fixed')) stage.adapt(real * 1000);
      const ms = performance.now() - t0;
      stats.frames++; if (real > 0.034) stats.long++; stats.worst = Math.max(stats.worst, real * 1000);
      stats.hist.push(Math.round(real * 1000)); if (stats.hist.length > 600) stats.hist.shift();
      stats.render = ms;
      syncGeometry();
    }
  }
  $('#gl').addEventListener('webglcontextlost', (e) => { e.preventDefault(); $('#fallback').textContent = '图形环境被系统暂时回收，恢复后会自动重新载入这一页。'; $('#fallback').hidden = false; });
  $('#gl').addEventListener('webglcontextrestored', () => location.reload());

  // ============================================================ native hit testing: where each live page is on the canvas
  // A resting page is flat, so one projective matrix per page is exact (measured in the Surface Lab: < 0.3 page px).
  // A turning sheet is curved and moving: it takes no pointer input until it lands.
  const _wfl = new THREE.Matrix4();
  function syncGeometry() {
    if (!surface) return;
    const on = !stacked && !T && !roomMode && cur;
    for (const sp of cache.values()) for (const [lf, side] of [[sp.leafL, -1], [sp.leafR, 1]]) {
      if (!on || sp !== cur) { surface.setGeometry(lf, null); continue; }
      const h = side > 0 ? book.hR : book.hL, cx = side * PW / 2;
      _wfl.set(1 / PXU, 0, 0, cx - PAGE_W / 2 / PXU, 0, 0, 0, h, 0, 1 / PXU, 0, -PAGE_H / 2 / PXU, 0, 0, 0, 1);
      surface.setGeometry(lf, planeMatrix(stage.cam, _wfl, stage.canvas.clientWidth, stage.canvas.clientHeight));
    }
  }

  // ============================================================ start
  // plate pixels → screen pixels (for tests and recordings that act on the plate like a student would)
  const plateToScreen = (px, py) => {
    const g = cardGeom(), v = new THREE.Vector3(px - g.W / 2, g.H - py, 0).applyMatrix4(cardObj.matrixWorld).project(stage.cam);
    const r = stage.canvas.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  };
  // page px → screen px on a resting page (side −1 left, +1 right): for tests that act like a student would
  const leafToScreen = (side, x, y) => {
    const h = side > 0 ? book.hR : book.hL, cx = side * PW / 2;
    const v = new THREE.Vector3(cx + (x - PAGE_W / 2) / PXU, h, (y - PAGE_H / 2) / PXU).project(stage.cam), r = stage.canvas.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  };
  const elemToScreen = (node) => {
    const leaf = node.closest('.bk-leaf'); let x = node.offsetWidth / 2, y = node.offsetHeight / 2, n = node;
    while (n && n !== leaf) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    const sc = leaf.querySelector('.main'); // fit() may scale the main column
    if (sc && sc.contains(node) && sc.style.transform) { const z = parseFloat(sc.style.transform.slice(6)) || 1; x = sc.offsetLeft + (x - sc.offsetLeft) * z; y = sc.offsetTop + (y - sc.offsetTop) * z; }
    return leafToScreen(leaf.classList.contains('leaf-l') ? -1 : 1, x, y);
  };
  window.__book = { leafToScreen, elemToScreen, surfaceMode: SURF, surface, flatMode, plateToScreen, stage, book, open, spreads, get cur() { return cur; }, get turning() { return !!T; }, get chapter() { return chapter; }, P, stats, setWide, setLift, applyShot, settled: -1 };
  await (document.fonts?.ready || Promise.resolve());
  layout();
  const m = location.hash.match(/^#p(\d+)/);
  const start = m ? clamp(+m[1], 0, N - 1) : (qs.get('c') ? books[Math.max(0, ORDER.indexOf(qs.get('c')))].first + 1 : 0);
  await switchChapter(spreads[start].course ? spreads[start].ci : 0);
  await open(start, true);
  document.body.classList.add('ready');
  syncBar();
  requestAnimationFrame(frame);
  return window.__book;
}
