// HAIZ Teach · Round 03 · Surface capabilities.
// Which way can this browser put a page of HTML onto paper?
//   native  HTML-in-Canvas (WICG, shipped in Chrome 157): <canvas content="drawable"> + drawable children,
//           WebGL texElementSubImage2D, canvas.updateElementGeometry for hit testing.
//   print   the Round 02 path: the page is laid out as DOM, lab/js/print.js re-draws it into a 2D canvas,
//           moving parts float above the paper in a CSS 3D layer.
//   flat    no 3D at all: the same pages in document flow (phones, reduced motion by choice, screen readers, ?surface=flat).
// Detection reads the real prototypes; nothing here is assumed from documentation alone.

export function htmlInCanvas() {
  const c = document.createElement('canvas');
  try { c.setAttribute('content', 'drawable'); } catch (e) { /* */ }
  const C2D = window.CanvasRenderingContext2D?.prototype, GL2 = window.WebGL2RenderingContext?.prototype, HC = HTMLCanvasElement.prototype;
  const r = {
    contentAttr: c.content === 'drawable',
    drawElementImage: typeof C2D?.drawElementImage === 'function',
    texElementSubImage2D: typeof GL2?.texElementSubImage2D === 'function',
    updateElementGeometry: typeof HC.updateElementGeometry === 'function',
    requestPaint: typeof HC.requestPaint === 'function',
    paintEvent: 'onpaint' in c,
    // an earlier shape of the proposal (Chrome 138–149 dev trial): layoutsubtree + texElementImage2D. three.js r187's
    // HTMLTexture still targets it, which is why this project carries its own small adapter (html-surface.js).
    legacyShape: 'layoutSubtree' in c || typeof GL2?.texElementImage2D === 'function',
  };
  r.native = r.contentAttr && r.texElementSubImage2D && r.updateElementGeometry && r.requestPaint && r.paintEvent;
  return r;
}

/** Choose the surface path. ?surface=native|print|flat forces one (tests, comparisons, teacher's choice). */
export function chooseSurface(qs = new URLSearchParams(location.search)) {
  const caps = htmlInCanvas();
  const want = qs.get('surface');
  if (want === 'flat') return { mode: 'flat', caps, why: '按地址参数选择平面阅读' };
  if (want === 'print') return { mode: 'print', caps, why: '按地址参数选择兼容渲染' };
  if (want === 'native' && !caps.native) return { mode: 'print', caps, why: '要求原生渲染，但浏览器不支持 HTML-in-Canvas，已改用兼容渲染' };
  if (caps.native) return { mode: 'native', caps, why: '浏览器支持 HTML-in-Canvas' };
  return { mode: 'print', caps, why: '浏览器不支持 HTML-in-Canvas，使用兼容渲染' };
}
