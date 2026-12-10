// Round 03 · independent operating review of the living book. Acts like a student and a teacher with real input
// (mouse, keyboard, touch, IME composition through the DevTools protocol), checks the result in the page's state,
// and writes teach/docs/round3/data/review.json + screenshots in teach/docs/round3/review/.
// Software rendering (SwiftShader): timings are for comparison between paths, not real-GPU frame rates.
//   node teach/tools/review-r3.cjs
const { chromium } = require('playwright'); const { serve } = require('./serve.cjs');
const fs = require('node:fs'), path = require('node:path');
const results = []; let srv, OUT, DATA;
// node review-r3.cjs [native print flat phone projector lab]: run only those sections and merge into review.json
const ONLY = process.argv.slice(2), want = (k) => !ONLY.length || ONLY.includes(k);
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };

async function bookPage(b, { w = 1440, h = 900, q = '', hash = '#p2', mobile = false, init = '' } = {}) {
  const ctx = await b.newContext(mobile ? { viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: w, height: h } });
  await ctx.addInitScript({ content: 'try{localStorage.setItem("haiz-book-hint","1")}catch(e){}' + init });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.goto(`${srv.base}/teach/book.html?fixed=1${q}${hash}`);
  await p.waitForFunction(() => document.body.classList.contains('ready'), null, { timeout: 180000 });
  await p.waitForTimeout(1500);
  return { ctx, p, errs };
}
const settled = (p, i) => p.waitForFunction((i) => !window.__book.turning && window.__book.settled === i, i, { timeout: 90000 });
const shot = (p, n) => p.screenshot({ path: path.join(OUT, n + '.jpg'), type: 'jpeg', quality: 82 });
const at = (p, sel, side) => p.evaluate(([sel, side]) => { const L = side < 0 ? __book.cur.leafL : __book.cur.leafR; const n = L.querySelector(sel); return n ? __book.elemToScreen(n) : null; }, [sel, side]);

(async () => {
  srv = await serve(); OUT = path.join(srv.ROOT, 'teach/docs/round3/review'); DATA = path.join(srv.ROOT, 'teach/docs/round3/data');
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(DATA, { recursive: true });
  const b = await chromium.launch();
  const meta = { when: new Date().toISOString(), browser: b.version(), renderer: 'SwiftShader (software GL, no GPU)' };

  // ---------------------------------------------------------------- 1 desktop, native path
  if (want('native')) {
    const { ctx, p, errs } = await bookPage(b, { hash: '#p0' });
    check('原生路径自动启用', await p.evaluate(() => __book.surfaceMode.mode === 'native'), await p.evaluate(() => __book.surfaceMode.why));
    await shot(p, '01-title');
    // contents: open, choose the geography chapter
    await p.keyboard.press('g'); await p.waitForTimeout(400);
    check('目录可打开', await p.evaluate(() => !document.getElementById('bktoc').hidden));
    await p.click('#bktoc [data-go="13"]'); await settled(p, 13);
    check('从目录跳到第二章（多页快速连翻）', await p.evaluate(() => __book.cur.course.id === 'contour-terrain'));
    // several consecutive turns by keyboard, pressed faster than a turn lasts
    for (let i = 0; i < 4; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(120); }
    await p.waitForFunction(() => !__book.turning, null, { timeout: 60000 }); await p.waitForTimeout(1500);
    const at4 = await p.evaluate(() => __book.settled);
    check('连续四次快速翻页后停在正确的页', at4 >= 14 && at4 <= 17, `停在第 ${at4} 跨页`);
    await p.evaluate(() => __book.open(14)); await settled(p, 14);
    // terrain: play the timeline, interrupt half-way with pause, then scrub back
    const tp = await at(p, '[data-tp=play]', 1); await p.mouse.click(tp.x, tp.y); await p.waitForTimeout(1200);
    await p.mouse.click(tp.x, tp.y); const f1 = await p.evaluate(() => __book.chapter.ctx.store.get().f);
    await p.waitForTimeout(600); const f2 = await p.evaluate(() => __book.chapter.ctx.store.get().f);
    check('地形动画中途暂停：停在原处', f1 > 0.02 && f1 < 0.98 && Math.abs(f2 - f1) < 1e-6, `f = ${f1.toFixed(3)}`);
    await shot(p, '02-terrain-paused');
    await p.evaluate(() => __book.chapter.ctx.applyView('section')); await p.waitForTimeout(2500);
    // drag the section's end A on the plate (the plate is a 3D-placed canvas; the host maps the ray)
    const A0 = await p.evaluate(() => __book.chapter.ctx.store.get().A.slice());
    await p.evaluate(() => __book.setLift(false)); await p.waitForTimeout(4000); // let the camera come to rest
    // press the handle of end A where it is drawn, then drag it like a student would
    const hA = await p.evaluate(() => __book.chapter.ctx.inst.handle('A'));
    const g1 = await p.evaluate(([x, y]) => __book.plateToScreen(x, y), hA);
    await p.mouse.move(g1.x, g1.y); await p.mouse.down(); await p.mouse.move(g1.x + 40, g1.y + 12, { steps: 6 }); await p.mouse.up();
    const A1 = await p.evaluate(() => __book.chapter.ctx.store.get().A.slice());
    check('在书页的图版上拖动剖面端点', Math.hypot(A1[0] - A0[0], A1[1] - A0[1]) > 0.01, `A ${A0.map((v) => v.toFixed(2))} → ${A1.map((v) => v.toFixed(2))}`);
    await shot(p, '03-terrain-section');

    // free-fall closed loop: type on the page, Chinese IME, choose, compare
    await p.evaluate(() => __book.open(10)); await settled(p, 10);
    const inp = await at(p, 'input.blank', -1); await p.mouse.click(inp.x, inp.y); await p.keyboard.type('0.81');
    const v1 = await p.evaluate(() => document.activeElement.value);
    check('书页上的填空：点中并输入数字', v1 === '0.81');
    const cmp = await p.evaluate(() => __book.cur.leafL.querySelector('.blk.compare .cmp').textContent);
    check('预测与模型自动对照', /模型 0\.81/.test(cmp), cmp);
    const opt = await at(p, '.blk.check [data-pick="1"]', -1); await p.mouse.click(opt.x, opt.y); await p.waitForTimeout(300);
    check('书页上的选择题：点选后显示解析', await p.evaluate(() => !__book.cur.leafL.querySelector('.blk.check .fb').hidden));
    await p.evaluate(() => __book.open(11)); await settled(p, 11);
    const ta = await at(p, 'textarea', -1); await p.mouse.click(ta.x, ta.y);
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Input.imeSetComposition', { text: 'zi', selectionStart: 2, selectionEnd: 2 });
    await cdp.send('Input.imeSetComposition', { text: '自由', selectionStart: 2, selectionEnd: 2 });
    await cdp.send('Input.insertText', { text: '自由落体：只受重力，从静止开始。' });
    await p.waitForTimeout(400);
    const tv = await p.evaluate(() => document.activeElement.tagName + ':' + document.activeElement.value);
    check('中文输入法（组合输入 → 上屏）写进书页上的文本框', tv === 'TEXTAREA:自由落体：只受重力，从静止开始。', tv);
    await shot(p, '04-freefall-written');
    // text selection on the paper
    // a point on the paragraph's first line (its centre can fall between two lines, where a double click selects only the line break)
    const para = await p.evaluate(() => {
      const L = __book.cur.leafL, n0 = L.querySelector('.prose p'); let x = 48, y = 12, n = n0;
      while (n && n !== L) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
      const sc = L.querySelector('.main'); if (sc && sc.style.transform) { const z = parseFloat(sc.style.transform.slice(6)) || 1; x = sc.offsetLeft + (x - sc.offsetLeft) * z; y = sc.offsetTop + (y - sc.offsetTop) * z; }
      return __book.leafToScreen(-1, x, y);
    });
    await p.mouse.dblclick(para.x, para.y); await p.waitForTimeout(200);
    const sel = await p.evaluate(() => String(getSelection()));
    check('书页正文可以选择（双击选词）', sel.trim().length > 0, JSON.stringify(sel));
    // interrupt a turn: start one, then press the opposite direction during it
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(250); await p.keyboard.press('ArrowLeft');
    await p.waitForFunction(() => !__book.turning, null, { timeout: 60000 }); await p.waitForTimeout(2500);
    check('翻页途中反向按键：没有卡住，最终落在一页上', await p.evaluate(() => !__book.turning && __book.settled >= 10), `第 ${await p.evaluate(() => __book.settled)} 跨页`);
    // back to the earlier page: the answers are still there
    await p.evaluate(() => __book.open(10)); await settled(p, 10);
    check('返回之前的书页：填写的答案还在', await p.evaluate(() => __book.cur.leafL.querySelector('input.blank').value === '0.81'));
    // classroom and back, interrupted
    await p.keyboard.press('2'); await p.waitForTimeout(300); await p.keyboard.press('1');
    await p.waitForTimeout(4000);
    check('进入授课途中立刻返回：回到书页、状态正确', await p.evaluate(() => __book.chapter.ctx.store.get().mode === 'read' && !document.body.classList.contains('in-room')));
    await shot(p, '05-after-room-interrupt');
    // persistence across reload
    await p.reload(); await p.waitForFunction(() => document.body.classList.contains('ready'), null, { timeout: 180000 }); await p.waitForTimeout(1500);
    check('刷新页面后答案仍在（本地保存）', await p.evaluate(() => (__book.chapter.ctx.store.get().answers || {})['measure.t'] === '0.81'));
    // cell: tap an organelle on the plate
    await p.evaluate(() => __book.open(21)); await settled(p, 21); await p.waitForTimeout(1500);
    await p.evaluate(() => __book.setLift(false)); await p.waitForTimeout(1200);
    const nuc = await p.evaluate(() => { const c = __book.chapter.ctx.inst.canvas; return __book.plateToScreen(c.clientWidth * 0.5 - 0.15 * c.clientWidth * 0.33, c.clientHeight * 0.45); });
    await p.mouse.click(nuc.x, nuc.y); await p.waitForTimeout(500);
    const selOrg = await p.evaluate(() => __book.chapter.ctx.store.get().sel);
    check('在书页上的细胞图中点选细胞器', !!selOrg, `选中 ${selOrg}`);
    await shot(p, '06-cell-picked');
    // memory: 30 turns back and forth, count live textures and JS heap
    const m0 = await cdp.send('Performance.enable').then(() => cdp.send('Performance.getMetrics'));
    const heap = (m) => m.metrics.find((x) => x.name === 'JSHeapUsedSize').value / 1048576;
    const tex0 = await p.evaluate(() => __book.surface.items.size);
    const turnMs = [];
    for (const d of [1, 1, 1, 1, -1, -1, -1, -1]) { const t0 = Date.now(); await p.evaluate((d) => __book.open(__book.cur.i + d), d); await p.waitForFunction(() => !__book.turning, null, { timeout: 90000 }); turnMs.push(Date.now() - t0); console.log('  turn', d, turnMs.at(-1), 'ms'); }
    meta.turnMs = turnMs;
    await p.waitForTimeout(1500); await cdp.send('HeapProfiler.collectGarbage');
    const m1 = await cdp.send('Performance.getMetrics'); const tex1 = await p.evaluate(() => __book.surface.items.size);
    check('反复翻页 8 次：页面纹理数量不增长', tex1 <= Math.max(tex0, 6), `纹理 ${tex0} → ${tex1}；JS 堆 ${heap(m0).toFixed(1)} → ${heap(m1).toFixed(1)} MB`);
    const st = await p.evaluate(() => { const s = __book.surface.stats, f = __book.stats; return { uploads: s.uploads, full: s.full, partial: s.partial, avgMs: s.ms / s.uploads, maxMs: s.maxMs, frames: f.frames, long: f.long, worst: f.worst, hist: f.hist.slice(-200) }; });
    meta.native = st;
    check('没有页面错误（原生路径）', errs.length === 0, errs.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 2 compatibility path (forced, and automatic when the API is missing)
  if (want('print')) for (const [label, q, init] of [['兼容路径（地址参数）', '&surface=print', ''], ['兼容路径（浏览器没有 HTML-in-Canvas 时自动）', '', 'delete WebGL2RenderingContext.prototype.texElementSubImage2D;']]) {
    const { ctx, p, errs } = await bookPage(b, { q, hash: '#p10', init });
    check(`${label}：启用`, await p.evaluate(() => __book.surfaceMode.mode === 'print'), await p.evaluate(() => __book.surfaceMode.why));
    const inp = await at(p, 'input.blank', -1); await p.mouse.click(inp.x, inp.y); await p.keyboard.type('0.8');
    check(`${label}：书页上的填空可用`, await p.evaluate(() => document.activeElement.value === '0.8'));
    await p.evaluate(() => { window.__o = __book.open(11); }); await p.waitForTimeout(450); await shot(p, label.includes('自动') ? '07-print-auto-midturn' : '07-print-midturn');
    await p.waitForFunction(() => !__book.turning, null, { timeout: 60000 });
    check(`${label}：没有页面错误`, errs.length === 0, errs.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 3 flat path (chosen, and automatic without WebGL 2)
  if (want('flat')) for (const [label, q, init] of [['平面阅读（地址参数）', '&surface=flat', ''], ['平面阅读（没有 WebGL 2 时自动）', '', 'const _g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { if (t === "webgl2" || t === "webgl") return null; return _g.call(this, t, o); };']]) {
    const { ctx, p, errs } = await bookPage(b, { q, hash: '#p14', init });
    check(`${label}：启用`, await p.evaluate(() => __book.surfaceMode.mode === 'flat'), await p.evaluate(() => __book.surfaceMode.why));
    check(`${label}：图版在书页里`, await p.evaluate(() => !!__book.cur.leafR.querySelector('.plate-well .ko-slot canvas')));
    const b1 = await p.$('.leaf-l .predict [data-opt="1"]'); await b1.click(); await p.waitForTimeout(300);
    check(`${label}：答题可用`, await p.evaluate(() => (__book.chapter.ctx.store.get().predictions || {}).slices === 1));
    await p.click('#bkNext'); await settled(p, 15);
    check(`${label}：下一页`, await p.evaluate(() => __book.settled === 15));
    await shot(p, label.includes('自动') ? '08-flat-auto' : '08-flat');
    check(`${label}：没有页面错误`, errs.length === 0, errs.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 4 phone (touch, stacked)
  if (want('phone')) {
    const { ctx, p, errs } = await bookPage(b, { w: 390, h: 844, mobile: true, hash: '#p10' });
    check('手机尺寸：堆叠布局', await p.evaluate(() => document.body.classList.contains('stacked')));
    const blank = await p.$('#flow input.blank'); await blank.tap(); await p.keyboard.type('0.8');
    check('手机：触摸填空并输入', await p.evaluate(() => document.activeElement.classList.contains('blank') && document.activeElement.value === '0.8'));
    const o = await p.$('#flow .blk.check [data-pick="1"]'); await o.scrollIntoViewIfNeeded(); await o.tap(); await p.waitForTimeout(300);
    check('手机：触摸选择题', await p.evaluate(() => !document.querySelector('#flow .blk.check .fb').hidden));
    await p.click('#bkNext'); await settled(p, 11);
    await shot(p, '09-phone');
    check('手机：没有页面错误', errs.length === 0, errs.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 5 projector size (teacher)
  if (want('projector')) {
    const { ctx, p, errs } = await bookPage(b, { w: 1920, h: 1080, hash: '#p14' });
    // software rendering stretches the camera's descent into the room (frames are slow, the time step is capped): wait for it
    const t0 = Date.now(); await p.keyboard.press('2');
    const inRoom = await p.waitForFunction(() => __book.chapter.ctx.store.get().mode === 'teach' && document.body.classList.contains('in-room'), null, { timeout: 120000 }).then(() => true, () => false);
    await p.waitForTimeout(2000);
    check('投影尺寸：进入授课模式', inRoom, `相机进入课堂用了 ${((Date.now() - t0) / 1000).toFixed(1)} s（软件渲染）`);
    await shot(p, '10-teach-1080p');
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(1500); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(2500);
    await shot(p, '11-teach-step');
    await p.keyboard.press('1');
    check('投影：授课 → 书页', await p.waitForFunction(() => __book.chapter.ctx.store.get().mode === 'read' && !document.body.classList.contains('in-room'), null, { timeout: 120000 }).then(() => true, () => false));
    check('投影：没有页面错误', errs.length === 0, errs.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 6 Surface Lab: IME and selection on a CURVED page
  if (want('lab')) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
    await p.goto(`${srv.base}/teach/surface-lab.html`); await p.waitForFunction(() => window.__lab && window.__lab.native, null, { timeout: 60000 }); await p.waitForTimeout(1200);
    await p.evaluate(() => __lab.setCurl(0.3)); await p.waitForTimeout(500);
    const pos = (id) => p.evaluate((id) => { const n = document.getElementById(id); let x = n.offsetWidth / 2, y = n.offsetHeight / 2, e = n; while (e && e.id !== 'page') { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return { pt: __lab.toScreen(x, y), x, y }; }, id);
    const ta = await pos('obs');
    const vis = await p.evaluate(([sx, sy]) => !!__lab.pagePointAt(sx, sy), [ta.pt.x, ta.pt.y]);
    await p.mouse.move(ta.pt.x + 2, ta.pt.y); await p.mouse.move(ta.pt.x, ta.pt.y); await p.mouse.click(ta.pt.x, ta.pt.y);
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Input.imeSetComposition', { text: '观察', selectionStart: 2, selectionEnd: 2 }); await cdp.send('Input.insertText', { text: '钢球越落越快' });
    check('试验场：弯曲纸页上的文本框，中文输入', await p.evaluate(() => document.activeElement.id === 'obs' && document.activeElement.value === '钢球越落越快'), `纸页翻起 0.3，文本框${vis ? '可见' : '不可见'}`);
    const h = await pos('h'); await p.mouse.move(h.pt.x + 2, h.pt.y); await p.mouse.move(h.pt.x, h.pt.y); await p.mouse.down(); await p.mouse.move(h.pt.x + 60, h.pt.y, { steps: 6 }); await p.mouse.up();
    check('试验场：弯曲纸页上的滑块可以拖动', await p.evaluate(() => __lab.st.h !== 1.8), `h = ${await p.evaluate(() => __lab.st.h)}`);
    await p.click('#turn'); await p.waitForTimeout(3500);
    check('试验场：完整翻过去再翻回来，输入内容与实验参数保留', await p.evaluate(() => document.getElementById('obs').value === '钢球越落越快' && __lab.st.h !== 1.8));
    await p.evaluate(() => __lab.setRise(1.6)); await p.waitForTimeout(600);
    const nan = await p.evaluate(() => { let bad = 0; __lab.terrain.children.forEach((m) => { for (const v of m.geometry.attributes.position.array) if (!Number.isFinite(v)) bad++; }); return bad; });
    check('试验场：等高线从纸面升起，几何没有无效坐标', nan === 0, `无效坐标 ${nan} 个`);
    await p.screenshot({ path: path.join(OUT, '12-lab-curl-rise.jpg'), type: 'jpeg', quality: 85 });
    check('试验场：没有页面错误', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }

  let all = results, M = meta;
  if (ONLY.length) { // merge: a re-run of some sections replaces their checks, the rest stays as last measured
    try { const prev = JSON.parse(fs.readFileSync(path.join(DATA, 'review.json'), 'utf8')); const names = new Set(results.map((r) => r.name)); all = [...prev.results.filter((r) => !names.has(r.name)), ...results]; const { results: _r, passed: _p, failed: _f, ...pm } = prev; M = { ...pm, ...meta, rerun: [...(pm.rerun || []), { when: meta.when, sections: ONLY }] }; } catch (e) { /* first run */ }
  }
  fs.writeFileSync(path.join(DATA, 'review.json'), JSON.stringify({ ...M, passed: all.filter((r) => r.ok).length, failed: all.filter((r) => !r.ok).length, results: all }, null, 2));
  console.log(`${all.filter((r) => r.ok).length} passed, ${all.filter((r) => !r.ok).length} failed (this run: ${results.filter((r) => r.ok).length}/${results.length})`);
  await b.close(); srv.close();
})();
