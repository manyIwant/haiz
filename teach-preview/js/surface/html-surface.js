// HAIZ Teach · Round 03 · HTMLSurface — live HTML as a three.js texture, with native hit testing.
//
// What the browser does for us (HTML-in-Canvas, Chrome 157+):
//   · every `drawable` child of a <canvas content="drawable"> is laid out and painted by the browser as usual,
//     but not shown; a `paint` event lists the children whose picture changed;
//   · gl.texElementSubImage2D(target, level, x, y, element, {sx, sy, swidth, sheight, width, height}) copies
//     (part of) that picture into a texture, re-rasterised at the size asked for (vector-sharp, not upscaled);
//   · canvas.updateElementGeometry(element, {canvasTransform}) tells the browser where the element appears on the
//     canvas, so real pointer events, focus, caret placement, text selection and IME land on the real element.
//
// What we add:
//   · three.js glue: the texture is allocated once (sRGB, mipmapped) and handed to three as an already-initialised
//     texture, so three never re-uploads it;
//   · dirty rectangles: a MutationObserver and input/focus events tell us which part of the page changed, and only
//     that part is copied (measured: a full 1536² page ≈ 37 ms in software GL, a word-sized patch ≈ 0.7 ms);
//   · planar and curved geometry helpers (see `planeMatrix`, `tangentMatrix`).
import * as THREE from 'three';

const PAPER = [251, 247, 236, 255];

export class HTMLSurface {
  /** @param {THREE.WebGLRenderer} renderer */
  constructor(renderer) {
    this.r = renderer; this.gl = renderer.getContext(); this.canvas = renderer.domElement;
    this.canvas.setAttribute('content', 'drawable');
    this.items = new Map();
    this.stats = { paints: 0, uploads: 0, full: 0, partial: 0, texels: 0, ms: 0, maxMs: 0, hist: [] };
    this.onupload = null;
    this.canvas.addEventListener('paint', (e) => this.#paint(e));
    this.mo = new MutationObserver((recs) => {
      for (const r of recs) {
        const it = this.#owner(r.target); if (!it) continue;
        const node = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        this.#dirty(it, node, r.type === 'childList' ? 2 : 1);
      }
    });
  }

  /**
   * Put an element onto the canvas as a texture.
   * @param {HTMLElement} el
   * @param {{width:number, height:number, scale?:number, mip?:boolean}} o  element size in CSS px, texels per CSS px
   */
  add(el, o) {
    const gl = this.gl, W = o.width, H = o.height, S = o.scale ?? 2;
    const tw = Math.round(W * S), th = Math.round(H * S), mip = o.mip !== false;
    el.setAttribute('drawable', '');
    el.classList.add('hic');
    el.style.width = `${W}px`; el.style.height = `${H}px`;
    this.canvas.append(el);
    const glTex = gl.createTexture();
    const levels = mip ? Math.floor(Math.log2(Math.max(tw, th))) + 1 : 1;
    this.r.state.bindTexture(gl.TEXTURE_2D, glTex);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.SRGB8_ALPHA8, tw, th);
    // paper colour until the first snapshot arrives: never a black page
    const row = new Uint8Array(tw * 4 * 64); for (let i = 0; i < row.length; i += 4) row.set(PAPER, i);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (let y = 0; y < th; y += 64) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, tw, Math.min(64, th - y), gl.RGBA, gl.UNSIGNED_BYTE, row);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext && mip) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    // hand it to three as an initialised texture (version 0: three binds __webglTexture and never uploads)
    const tex = new THREE.Texture();
    tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false;
    tex.repeat.set(1, -1); tex.offset.set(0, 1); tex.updateMatrix(); // the snapshot's first row is the element's top
    tex.image = { width: tw, height: th };
    const p = this.r.properties.get(tex); p.__webglTexture = glTex; p.__webglInit = true; p.__version = 0;
    const it = { el, tex, glTex, W, H, S, tw, th, mip, live: true, pending: true, rect: null, full: true, snap: false };
    this.items.set(el, it);
    this.mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
    const mark = (e) => this.#dirty(it, e.target, 1);
    el.addEventListener('input', mark); el.addEventListener('focusin', mark); el.addEventListener('focusout', mark);
    el.addEventListener('pointerover', (e) => this.#dirty(it, e.target.closest('button,a,.act,.live,input,label') || e.target, 1));
    el.addEventListener('pointerout', (e) => this.#dirty(it, e.target.closest('button,a,.act,.live,input,label') || e.target, 1));
    it.dispose = () => { el.removeEventListener('input', mark); };
    this.canvas.requestPaint();
    return tex;
  }

  /** stop uploading an element that is not on screen (its texture keeps its last picture) */
  setLive(el, on) { const it = this.items.get(el); if (!it) return; it.live = on; if (on && it.pending) this.canvas.requestPaint(); }
  /** force a complete re-copy at the next paint (layout of the whole page changed) */
  invalidate(el) { const it = this.items.get(el); if (!it) return; it.full = true; it.pending = true; this.canvas.requestPaint(); }
  /** resolves after the next paint event has been handled (the textures then show the current DOM) */
  flush() { return new Promise((res) => { (this.waiters ||= []).push(res); this.canvas.requestPaint(); }); }

  remove(el) {
    const it = this.items.get(el); if (!it) return;
    try { this.canvas.clearElementGeometry(el); } catch (e) { /* */ }
    it.dispose(); it.tex.dispose(); // three deletes __webglTexture (marked initialised above)
    this.items.delete(el);
    el.removeAttribute('drawable'); el.classList.remove('hic');
    if (el.parentNode === this.canvas) el.remove();
  }

  /**
   * Where the element appears on the canvas, for hit testing. `m` maps element CSS px → canvas CSS px (a DOMMatrix,
   * may be projective). null removes the element from hit testing (a turning sheet, a hidden page).
   */
  setGeometry(el, m) {
    const it = this.items.get(el); if (!it) return;
    if (!m) { if (it.geom) { try { this.canvas.clearElementGeometry(el); } catch (e) { /* */ } it.geom = null; } return; }
    const key = m.toString(); if (key === it.geom) return;
    it.geom = key;
    this.canvas.updateElementGeometry(el, { canvasTransform: m });
  }

  #owner(node) { for (let n = node; n; n = n.parentNode) { const it = this.items.get(n); if (it) return it; } return null; }
  // the changed part of the page, in element CSS px (layout box, before any transform inside the page)
  #dirty(it, node, pad = 1) {
    it.pending = true;
    if (it.full || !node || node === it.el || !node.getClientRects) { it.full = true; return; }
    let x = 0, y = 0, n = node;
    const w = n.offsetWidth, h = n.offsetHeight;
    if (!w && !h) { it.full = true; return; }
    while (n && n !== it.el) {
      x += n.offsetLeft; y += n.offsetTop;
      if (n.style && n.style.transform) { it.full = true; return; } // a scaled block (fit): no cheap rectangle
      const op = n.offsetParent;
      if (!op) { it.full = true; return; }
      if (op !== it.el && !it.el.contains(op)) { it.full = true; return; }
      n = op;
    }
    // generous margins: focus rings, underlines, ink halos, hover marks
    const m = 10 * pad;
    const r = { x0: x - m, y0: y - m, x1: x + w + m, y1: y + h + m };
    if (it.rect) { it.rect.x0 = Math.min(it.rect.x0, r.x0); it.rect.y0 = Math.min(it.rect.y0, r.y0); it.rect.x1 = Math.max(it.rect.x1, r.x1); it.rect.y1 = Math.max(it.rect.y1, r.y1); }
    else it.rect = r;
  }

  #paint(e) {
    this.stats.paints++;
    for (const el of e.changedElements || []) {
      const it = this.items.get(el); if (!it) continue;
      it.snap = true; it.pending = true;
      // a repaint nobody announced (caret blink, :hover, a transition): copy the focused control, else the page
      if (!it.rect && !it.full) {
        const a = document.activeElement;
        if (a && it.el.contains(a) && a !== it.el) this.#dirty(it, a, 1); else it.full = true;
      }
    }
    for (const it of this.items.values()) if (it.pending && it.live && it.snap) this.#upload(it);
    if (this.waiters) { const w = this.waiters; this.waiters = null; w.forEach((f) => f()); }
  }

  #upload(it) {
    const gl = this.gl, t0 = performance.now();
    let { x0, y0, x1, y1 } = it.rect && !it.full ? it.rect : { x0: 0, y0: 0, x1: it.W, y1: it.H };
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(it.W, Math.ceil(x1)); y1 = Math.min(it.H, Math.ceil(y1));
    const full = it.full || (x1 - x0) * (y1 - y0) > it.W * it.H * 0.45;
    if (full) { x0 = 0; y0 = 0; x1 = it.W; y1 = it.H; }
    if (x1 > x0 && y1 > y0) {
      const tx = Math.round(x0 * it.S), ty = Math.round(y0 * it.S), tw = Math.min(it.tw - tx, Math.round((x1 - x0) * it.S)), th = Math.min(it.th - ty, Math.round((y1 - y0) * it.S));
      this.r.state.bindTexture(gl.TEXTURE_2D, it.glTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      try {
        gl.texElementSubImage2D(gl.TEXTURE_2D, 0, tx, ty, it.el, full ? { width: it.tw, height: it.th } : { sx: x0, sy: y0, swidth: tw / it.S, sheight: th / it.S, width: tw, height: th });
        if (it.mip) gl.generateMipmap(gl.TEXTURE_2D);
      } catch (err) { console.warn('texElementSubImage2D', err); return; }
      const ms = performance.now() - t0, st = this.stats;
      st.uploads++; st[full ? 'full' : 'partial']++; st.texels += tw * th; st.ms += ms; st.maxMs = Math.max(st.maxMs, ms);
      st.hist.push([full ? 1 : 0, Math.round(ms * 10) / 10, tw * th]); if (st.hist.length > 400) st.hist.shift();
    }
    it.pending = false; it.full = false; it.rect = null;
    this.onupload?.(it);
  }
}

// ---------------------------------------------------------------- geometry
const _S = new THREE.Matrix4(), _M = new THREE.Matrix4();
/**
 * Canvas CSS px ← element CSS px, through a camera, for an element lying on a plane in the scene.
 * worldFromEl: THREE.Matrix4 taking (x, y, 0, 1) in element px to world space.
 * The returned DOMMatrix is projective (the browser divides by w), so a perspective view of a flat page is exact.
 */
export function planeMatrix(cam, worldFromEl, cssW, cssH) {
  _S.set(cssW / 2, 0, 0, cssW / 2, 0, -cssH / 2, 0, cssH / 2, 0, 0, 1, 0, 0, 0, 0, 1);
  _M.copy(_S).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse).multiply(worldFromEl);
  const e = Array.from(_M.elements);
  // the z row is irrelevant for a point on the element (z = 0) but must keep the matrix invertible
  e[2] = 0; e[6] = 0; e[10] = 1; e[14] = 0;
  e[8] = 0; e[9] = 0; e[11] = 0;
  return new DOMMatrix(e);
}

/**
 * For a curved surface: the tangent plane at one element point (x0, y0). `P` is the world position there,
 * `Tx`, `Ty` the world-space derivatives per element px. Exact at (x0, y0), first-order around it — the browser's
 * hit test is right where the pointer is, which is all a hit test needs.
 */
export function tangentMatrix(cam, P, Tx, Ty, x0, y0, cssW, cssH) {
  const m = new THREE.Matrix4().set(
    Tx.x, Ty.x, 0, P.x - Tx.x * x0 - Ty.x * y0,
    Tx.y, Ty.y, 0, P.y - Tx.y * x0 - Ty.y * y0,
    Tx.z, Ty.z, 0, P.z - Tx.z * x0 - Ty.z * y0,
    0, 0, 0, 1);
  return planeMatrix(cam, m, cssW, cssH);
}

/** apply a (projective) DOMMatrix to an element point → canvas CSS px */
export function project(m, x, y) { const p = m.transformPoint(new DOMPoint(x, y, 0, 1)); return { x: p.x / p.w, y: p.y / p.w }; }
