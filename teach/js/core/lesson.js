// HAIZ Teach · lesson runtime.
// One course descriptor, one knowledge object, one store — three ways of being in the room:
//   READ     a continuous text with the object pinned beside it
//   TEACH    the object becomes the room's focus on a 16:9 frame; steps, ink, polls
//   EXPLORE  the object moves onto a bench with controls, a record book and tasks
// Switching mode moves the *same* DOM element (and so the same canvas, same state) between
// slots with a FLIP transition. Nothing is reloaded or re-derived.

import { createStore } from './store.js';
import { bindLive } from './live.js';
import { createInk, PENS } from './ink.js';
import { motion } from './clock.js';
import { KO, COURSES } from '../ko/registry.js';
import { watchOffline } from './offline.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const h = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); Object.entries(attrs).forEach(([k, v]) => (k === 'class' ? (e.className = v) : e.setAttribute(k, v))); if (html) e.innerHTML = html; return e; };

// opts.course   course id (default: ?c=)
// opts.shell    element to build the lesson chrome in (default #shell)
// opts.reader   a READ host that replaces the scrolling text (the Living Book passes its book here):
//               { slot: Element, attach(ctx), owns?(el), leave?(toMode, ctx) → Promise, enter?(fromMode, ctx) → Promise }
// opts.history  false: do not rewrite the URL (the book owns it)
export async function boot(opts = {}) {
  const params = new URLSearchParams(location.search);
  const cid = opts.course || params.get('c') || 'free-fall';
  const ac = new AbortController(); const sig = { signal: ac.signal };
  const reader = opts.reader || null;
  const course = (await COURSES[cid]()).default;
  const mod = await KO[course.object]();
  document.title = `${course.title} · HAIZ Teach`;
  document.body.dataset.subject = course.subject;

  const initial = {
    v: 3,
    ...mod.defaultState(course.initial),
    mode: 'read', node: course.nodes[0].id, step: 0, ink: {}, notes: {}, predictions: {}, log: [], polls: {}, done: {},
  };
  const store0 = createStore(initial, { persistKey: `haiz-teach:${course.id}`, transient: ['playing', 't', 'ended'] });
  const unsub = [];
  const store = { ...store0, subscribe: (fn) => { const u = store0.subscribe(fn); unsub.push(u); return u; } };
  window.__teach = { store, course };

  // ---------------------------------------------------------------- the one stage
  const stage = h('div', { class: 'stage', id: 'stage' });
  const koHost = h('div', { class: 'ko-host' });
  stage.appendChild(koHost);
  const inst = mod.mount(koHost, store, { skin: 'plate', onEvent: (ev) => { if (ev === 'landed') document.body.dispatchEvent(new CustomEvent('landed')); } });
  window.__teach.inst = inst;
  // canvas text is drawn once; redraw when the HAIZ type families arrive
  if (document.fonts) { document.fonts.ready.then(() => inst.draw && inst.draw()); document.fonts.addEventListener('loadingdone', () => inst.draw && inst.draw(), sig); }
  const liveMap = mod.liveMap || {};

  const applyView = (name) => {
    const v = course.views && course.views[name];
    if (!v) return;
    store.set({ view: { ...store.get().view, ...v }, viewName: name });
  };
  const applySet = (patch) => {
    if (!patch) return;
    const out = {};
    for (const k in patch) {
      if (liveMap[k] && !(k in initial)) Object.assign(out, liveMap[k].set(patch[k], { ...store.get(), ...out }));
      else if (k === 'place' && liveMap.place) Object.assign(out, liveMap.place.set(patch[k], store.get()));
      else out[k] = patch[k] === 'tick' ? Date.now() + Math.random() : patch[k]; // 'tick' = a fresh value, re-triggers a reset
    }
    store.set(out);
  };
  const playSoon = () => setTimeout(() => inst.play && inst.play(), motion.reduced ? 0 : 380);

  // ---------------------------------------------------------------- shell
  const shell = opts.shell || $('#shell');
  shell.innerHTML = `
  <header class="bar">
    <a class="brand" href="./" aria-label="返回课程目录">HAIZ<span>.</span> TEACH</a>
    <span class="crumb">${course.kicker}</span>
    <nav class="modes" role="tablist" aria-label="使用方式">
      <button role="tab" data-mode="read"><b>阅读</b><i>1</i></button>
      <button role="tab" data-mode="teach"><b>授课</b><i>2</i></button>
      <button role="tab" data-mode="explore"><b>实验</b><i>3</i></button>
    </nav>
    <span class="net" id="net" title="离线状态"></span>
  </header>
  <main id="read" class="read"></main>
  <section id="teach" class="teach" aria-label="授课" hidden></section>
  <section id="explore" class="explore" aria-label="实验" hidden></section>`;

  // ================================================================ READ
  const read = $('#read');
  const legend = (course.legend || []).map(([k, name, note]) => `<li><i class="sw ${k}"></i><span class="${k}">${name}</span><em>${note}</em></li>`).join('');
  read.innerHTML = `
    <div class="read-grid">
      <article class="text">
        <header class="opener">
          <div class="kicker">${course.kicker}</div>
          <h1>${course.title}</h1>
          <p class="meta ui">${course.textbook.location} · 约 ${course.minutes} 分钟</p>
          <ul class="legend ui" aria-label="颜色的含义">${legend}</ul>
        </header>
        ${course.nodes.map((n, i) => `
          <section class="node" id="n-${n.id}" data-node="${n.id}">
            <h2><span class="no">${i + 1}</span>${n.title}</h2>
            ${(n.margin || []).map((m) => `<aside class="note hand">${m}</aside>`).join('')}
            ${n.read.map((p) => (p.startsWith('<span class="quote-src">') ? `<blockquote>${p}</blockquote>` : `<p>${p}</p>`)).join('')}
            ${n.predict ? predictHTML(n) : ''}
            <div class="mine"><button class="ui link" data-note="${n.id}">写笔记</button><textarea class="ui" data-notes="${n.id}" placeholder="这一节我想记下……" hidden></textarea></div>
          </section>`).join('')}
        <section class="node coda" data-node="coda">
          <h2><span class="no">·</span>简化与来源</h2>
          <p class="ui small">本课所有图像都由同一个计算模型实时生成。模型做了这些简化：</p>
          <ul class="ui small">${course.simplifications.map((s) => `<li>${s}</li>`).join('')}</ul>
          <p class="ui small">参考资料</p>
          <ol class="ui small">${course.sources.map((s) => `<li>${s}</li>`).join('')}</ol>
          <p class="ui small">${course.textbook.edition}。${course.textbook.checked}</p>
          <p class="ui small">课程标准：${course.standard}</p>
          ${course.related ? `<p class="ui small">相关课程：${course.related.map(([id, t, why]) => `<a href="lesson.html?c=${id}">${t}</a>（${why}）`).join('；')}</p>` : ''}
        </section>
      </article>
      <div class="figcol"><div class="slot" id="slot-read"></div>
        <div class="transport ui" id="tp-read"></div>
      </div>
    </div>`;
  function predictHTML(n) {
    const p = n.predict;
    return `<div class="predict" data-predict="${n.id}">
      <div class="q"><span class="kicker">先猜一猜</span>${p.q}</div>
      <div class="opts">${p.options.map((o, i) => `<button data-opt="${i}">${o}</button>`).join('')}</div>
      <div class="ans" hidden><span class="kicker">模型给出的结果</span><p>${p.explain}</p></div>
    </div>`;
  }
  if (reader) { read.innerHTML = ''; read.classList.add('book-read'); }
  const readSlot = () => (reader ? reader.slot : $('#slot-read'));
  readSlot().appendChild(stage);
  bindLive(read, store, { map: liveMap });

  // transport (shared look; one per mode)
  function transport(el) {
    el.innerHTML = `<button data-tp="play" aria-label="播放或暂停（空格）">播放</button><button data-tp="step" aria-label="前进一帧">单帧</button><button data-tp="back" aria-label="后退一帧">退帧</button>
      <label class="scrub"><span class="t" data-tp="time">0.00 s</span><input type="range" min="0" max="1000" value="0" data-tp="scrub" aria-label="时间"></label>
      <button data-tp="slow" aria-pressed="false" aria-label="慢放">慢放</button>`;
    if (inst.scrub) $('[data-tp=slow]', el).remove();
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tp]'); if (!b) return;
      const k = b.dataset.tp;
      if (k === 'play') inst.toggle();
      if (k === 'step') inst.stepFrame(1);
      if (k === 'back') inst.stepFrame(-1);
      if (k === 'slow') { const r = store.get().rate === 1 ? 0.25 : 1; store.set({ rate: r }); }
    });
    $('[data-tp=scrub]', el).addEventListener('input', (e) => {
      const f = e.target.value / 1000;
      if (inst.scrub) store.set({ playing: false, ...inst.scrub.set(f, store.get()) });
      else store.set({ playing: false, t: f * inst.landing() });
    });
  }
  if (inst.play) $$('.transport').forEach(transport);
  else $$('.transport').forEach((el) => { el.hidden = true; });
  store.subscribe((s) => {
    if (!inst.play) return;
    if (inst.scrub) {
      $$('[data-tp=scrub]').forEach((r) => { r.value = Math.round(inst.scrub.get(s) * 1000); });
      $$('[data-tp=time]').forEach((e) => { e.textContent = inst.scrub.label(s); });
    } else {
      const T = inst.landing ? inst.landing() : 1;
      $$('[data-tp=scrub]').forEach((r) => { r.value = Math.round((s.t / T) * 1000); });
      $$('[data-tp=time]').forEach((e) => { e.textContent = `${s.t.toFixed(2)} s`; });
    }
    $$('[data-tp=play]').forEach((b) => { b.textContent = s.playing ? '暂停' : s.ended ? '重放' : '播放'; });
    $$('[data-tp=slow]').forEach((b) => b.setAttribute('aria-pressed', s.rate !== 1));
  });

  // actions written in prose
  document.addEventListener('click', (e) => {
    if (!shell.contains(e.target) && !(reader && reader.owns && reader.owns(e.target))) return;
    const a = e.target.closest('.act');
    if (a) {
      if (a.dataset.set) applySet(JSON.parse(a.dataset.set));
      if (a.dataset.view) applyView(a.dataset.view);
      if ('play' in a.dataset) playSoon();
      $$('.act').forEach((x) => x.removeAttribute('aria-current')); a.setAttribute('aria-current', 'true');
    }
    const opt = e.target.closest('.predict [data-opt]');
    if (opt) {
      const box = opt.closest('.predict'); const id = box.dataset.predict;
      store.set({ predictions: { ...store.get().predictions, [id]: +opt.dataset.opt } });
      renderPredictions();
      const n = course.nodes.find((x) => x.id === id);
      applySet(n.figure.state); applyView(n.figure.view); if (inst.landing || n.figure.play) playSoon();
    }
    const nb = e.target.closest('[data-note]');
    if (nb) { const ta = $(`[data-notes="${nb.dataset.note}"]`); ta.hidden = !ta.hidden; if (!ta.hidden) ta.focus(); }
  }, sig);
  read.addEventListener('input', (e) => {
    const ta = e.target.closest('[data-notes]'); if (!ta) return;
    store.set({ notes: { ...store.get().notes, [ta.dataset.notes]: ta.value } });
  });
  function renderPredictions() {
    const s = store.get();
    $$('.predict').forEach((box) => {
      const id = box.dataset.predict; const n = course.nodes.find((x) => x.id === id);
      const pick = s.predictions[id];
      $$('[data-opt]', box).forEach((b) => {
        const i = +b.dataset.opt;
        b.classList.toggle('picked', pick === i);
        b.classList.toggle('right', pick != null && i === n.predict.answer);
        b.disabled = pick != null;
      });
      $('.ans', box).hidden = pick == null;
    });
    $$('[data-notes]').forEach((ta) => { const v = s.notes[ta.dataset.notes]; if (v) { ta.value = v; ta.hidden = false; } });
  }
  renderPredictions();

  // scrolling into a node puts the object into that node's state
  let currentNode = null;
  const enterNode = (id, force) => {
    if (id === currentNode && !force) return;
    currentNode = id;
    const n = course.nodes.find((x) => x.id === id);
    if (!n) return;
    store.set({ node: id });
    if (store.get().mode === 'read') {
      store.set({ playing: false });
      applySet(n.figure.state); applyView(n.figure.view);
      if (n.figure.view !== 'space' && n.figure.view !== 'tube' && store.get().t < 1e-6) playSoon();
    }
    $$('.node').forEach((s) => s.classList.toggle('here', s.dataset.node === id));
  };
  const io = reader ? null : new IntersectionObserver((ents) => {
    if (store.get().mode !== 'read') return;
    const vis = ents.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    if (vis[0]) enterNode(vis[0].target.dataset.node);
  }, { rootMargin: '-38% 0px -52% 0px' });
  ac.signal.addEventListener('abort', () => io && io.disconnect());
  if (io) $$('.node[data-node]', read).forEach((s) => io.observe(s));

  // ================================================================ TEACH
  const steps = [];
  course.nodes.forEach((n, ni) => (n.teach || []).forEach((st, si) => steps.push({ ...st, node: n.id, ni, si, key: `${n.id}:${si}` })));
  const teach = $('#teach');
  teach.innerHTML = `
    <div class="frame" id="frame">
      <div class="t-slot" id="slot-teach"></div>
      <aside class="rail">
        <div class="r-node"><span class="no" id="t-no"></span><span id="t-title"></span></div>
        <p class="live-note ui" id="t-live" hidden>画面保留了刚才的操作 · <button data-k="reset">回到本步预设（R）</button></p>
        <p class="say" id="t-say"></p>
        <div class="read-out" id="t-read"></div>
        <div class="poll" id="t-poll" hidden></div>
        <details class="asks" id="t-asks"><summary class="ui">可以问学生</summary><ul></ul></details>
      </aside>
      <div class="track" id="t-track" aria-label="讲解步骤"></div>
      <div class="blackout" id="t-black" hidden><span>屏幕已遮挡 · 按 B 恢复</span></div>
    </div>
    <div class="tools ui" role="toolbar" aria-label="授课工具">
      <button data-k="prev" title="上一步（←）">← 上一步</button>
      <button data-k="next" class="primary" title="下一步（→ 或翻页笔）">下一步 →</button>
      <span class="sep"></span>
      <button data-k="play" title="播放 / 暂停（空格）">播放</button>
      <button data-k="slow" title="慢放（S）">慢放</button>
      <button data-k="reset" title="本步复位（R）">复位</button>
      <span class="sep"></span>
      ${Object.entries(PENS).map(([k, p]) => `<button data-pen="${k}" title="${p.label}（${{ pen: 'P', dark: 'D', mark: 'H', erase: 'E' }[k]}）"><i class="pen ${k}"></i>${p.label}</button>`).join('')}
      <button data-k="undo" title="撤销一笔（Z）">撤销</button>
      <button data-k="clear" title="清除本步书写（C）">清除</button>
      <span class="sep"></span>
      <button data-k="black" title="遮挡屏幕（B）">黑屏</button>
      <button data-k="mark" title="把此刻存为书签（M）">书签</button>
      <button data-k="list" title="步骤与书签（G）">目录</button>
      <button data-k="explore" title="插入实验（X）">插入实验</button>
    </div>
    <div class="drawer ui" id="t-drawer" hidden></div>`;
  const frame = $('#frame');
  if (!inst.play) $$('[data-k=play],[data-k=slow]', teach).forEach((b) => (b.hidden = true));
  const ink = createInk(frame, store, { keyOf: () => `teach:${store.get().step}` });
  const benchInk = createInk($('#explore'), store, { keyOf: () => 'explore' });

  function stepState(i) {
    // replay from the node's figure to step i: reversible, deterministic
    const st = steps[i];
    const n = course.nodes[st.ni];
    let state = { ...n.figure.state }; let view = n.figure.view;
    for (let k = i - st.si; k <= i; k++) { if (steps[k].state) Object.assign(state, steps[k].state); if (steps[k].view) view = steps[k].view; }
    return { state, view };
  }
  // Three different intents, never mixed (R02 review):
  //   continue  — switching READ → TEACH keeps exactly what the class has on screen (goStep(i, { apply: false }))
  //   preset    — the teacher steps forward/back/jumps: the step's own state is replayed (goStep(i))
  //   initial   — "恢复初始条件" in EXPLORE resets to course.initial
  let live = false; // true while the screen shows the students' own state rather than a preset step
  function goStep(i, { auto = true, apply = true } = {}) {
    i = Math.max(0, Math.min(steps.length - 1, i));
    const st = steps[i];
    if (!apply) {
      // only say "your own state was kept" when it really differs from this step's preset (time alone does not count)
      const pre = stepState(i).state || {}, now = store.get(), skip = new Set(['t', 'playing', 'ended', 'rate']);
      live = Object.keys(pre).some((k) => !skip.has(k) && JSON.stringify(now[k]) !== JSON.stringify(pre[k]));
      store.set({ step: i, node: st.node }); renderTeach(); return; }
    live = false;
    const { state, view } = stepState(i);
    store.set({ step: i, node: st.node, playing: false });
    applySet({ ...state });
    applyView(view);
    if (auto && st.play) playSoon();
    else {
      // a step that follows a played motion shows its completed result, not an empty frame
      const played = steps.slice(i - st.si, i + 1).some((x) => x.play) || !['space', 'tube'].includes(view);
      if (played && inst.landing) store.set({ t: inst.landing(), ended: true });
    }
    renderTeach();
  }
  function renderTeach() {
    const s = store.get(); const st = steps[s.step]; if (!st) return;
    const n = course.nodes[st.ni];
    $('#t-no').textContent = `${st.ni + 1}`;
    $('#t-title').textContent = n.title;
    $('#t-say').textContent = st.say;
    $('#t-live').hidden = !live;
    $('#t-asks ul').innerHTML = (n.ask || []).map((q) => `<li>${q}</li>`).join('');
    const poll = $('#t-poll');
    if (st.poll && n.predict) {
      const counts = (s.polls[n.id] || n.predict.options.map(() => 0));
      const revealed = s.polls[n.id + ':shown'];
      poll.hidden = false;
      poll.innerHTML = `<div class="q">${n.predict.q}</div>${n.predict.options.map((o, i) => `<button data-poll="${i}" class="${revealed && i === n.predict.answer ? 'right' : ''}"><b>${'ABC'[i]}</b>${o}<em>${counts[i] || ''}</em></button>`).join('')}
        <div class="poll-foot"><span class="ui">点选项记举手人数</span><button data-poll="reveal">${revealed ? '已揭晓' : '揭晓'}</button></div>${revealed ? `<p class="explain">${n.predict.explain}</p>` : ''}`;
    } else poll.hidden = true;
    $('#t-track').innerHTML = course.nodes.map((nd, ni) => {
      const own = steps.filter((x) => x.ni === ni);
      return `<div class="tn ${ni === st.ni ? 'here' : ''}"><span>${ni + 1} ${nd.title}</span><div>${own.map((x) => `<button data-go="${steps.indexOf(x)}" class="${steps.indexOf(x) === s.step ? 'on' : steps.indexOf(x) < s.step ? 'past' : ''}" aria-label="第 ${steps.indexOf(x) + 1} 步：${x.say}"></button>`).join('')}</div></div>`;
    }).join('');
    ink.redraw();
  }
  function renderReadout() {
    if (!mod.readouts) { $('#t-read').hidden = true; return; }
    $('#t-read').innerHTML = mod.readouts(store.get(), inst).map(([k, v, u]) => `<span class="ro ${k}">${String(v).includes('=') ? '' : `<i class="m">${k}</i>`}${v}<small>${u}</small></span>`).join('');
  }
  store.subscribe((s, ch) => { if (s.mode === 'teach' && !ch.includes('ink')) renderReadout(); });
  teach.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]'); if (go) goStep(+go.dataset.go);
    const p = e.target.closest('[data-poll]');
    if (p) {
      const s = store.get(); const n = course.nodes[steps[s.step].ni];
      if (p.dataset.poll === 'reveal') { store.set({ polls: { ...s.polls, [n.id + ':shown']: true } }); }
      else { const c = (s.polls[n.id] || n.predict.options.map(() => 0)).slice(); c[+p.dataset.poll]++; store.set({ polls: { ...s.polls, [n.id]: c } }); }
      renderTeach();
    }
    const pen = e.target.closest('[data-pen]');
    if (pen) setPen(ink.tool === pen.dataset.pen ? null : pen.dataset.pen);
    const k = e.target.closest('[data-k]'); if (k) teachKey(k.dataset.k);
    const mk = e.target.closest('[data-mark]'); if (mk) { store.restore(+mk.dataset.mark); $('#t-drawer').hidden = true; renderTeach(); }
  });
  function setPen(t) {
    ink.use(t); benchInk.use(store.get().mode === 'explore' ? t : null);
    $$('[data-pen]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.pen === t));
  }
  function teachKey(k) {
    const s = store.get();
    if (k === 'next') goStep(s.step + 1);
    if (k === 'prev') goStep(s.step - 1, { auto: false });
    if (k === 'play') inst.toggle();
    if (k === 'slow') store.set({ rate: s.rate === 1 ? 0.25 : 1 });
    if (k === 'reset') goStep(s.step, { auto: false });
    if (k === 'undo') (s.mode === 'explore' ? benchInk : ink).undo();
    if (k === 'clear') (s.mode === 'explore' ? benchInk : ink).clear();
    if (k === 'black') $('#t-black').hidden = !$('#t-black').hidden;
    if (k === 'mark') { const i = store.bookmark(`${course.nodes[steps[s.step].ni].title} · ${steps[s.step].say}`); flash(`已存书签 ${i + 1}`); }
    if (k === 'list') {
      const d = $('#t-drawer');
      d.hidden = !d.hidden;
      d.innerHTML = `<h3>书签</h3>${store.marks().length ? store.marks().map((m, i) => `<button data-mark="${i}">${i + 1}. ${m.label}<em>${new Date(m.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</em></button>`).join('') : '<p>按 M 把此刻（参数、时间、书写）存为书签，随时回来。</p>'}
        <h3>全部步骤</h3>${steps.map((x, i) => `<button data-go="${i}">${x.ni + 1}.${x.si + 1} ${x.say}</button>`).join('')}`;
    }
    if (k === 'explore') setMode('explore', { from: 'teach' });
  }
  function flash(msg) { const f = h('div', { class: 'flash ui' }, msg); document.body.appendChild(f); setTimeout(() => f.remove(), 1600); }

  // ================================================================ EXPLORE
  const ex = course.explore;
  const explore = $('#explore');
  explore.innerHTML = `
    <div class="bench">
      <div class="b-stage"><div class="b-views ui" role="group" aria-label="表示方式">${ex.views.map(([v, l]) => `<button data-view="${v}">${l}</button>`).join('')}</div><div class="slot" id="slot-explore"></div><div class="transport ui" id="tp-ex"></div></div>
      <aside class="panel ui">
        <h2>${ex.title}</h2>
        <div class="controls">${ex.controls.map(ctrlHTML).join('')}${(ex.actions || []).map((a, i) => `<button class="ex-act" data-act="${i}">${a.label}</button>`).join('')}</div>
        <div class="rec" ${ex.record ? '' : 'hidden'}>
          <div class="rec-head"><h3>记录册</h3><button data-rec="add" disabled>记录这一次</button></div>
          <p class="small">${ex.record ? ex.record.note : ''}</p>
          <table><thead><tr><th>#</th>${(ex.record ? ex.record.columns : []).map((c) => `<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody id="rec-body"></tbody></table>
          <canvas id="rec-plot" height="150" aria-label="记录的数据图"></canvas>
          <p class="fit" id="rec-fit"></p>
        </div>
        <div class="tasks"><h3>可以试试</h3><ol>${ex.tasks.map((t, i) => `<li><label><input type="checkbox" data-task="${i}"> ${t}</label></li>`).join('')}</ol></div>
        <div class="b-foot"><button data-b="reset">恢复初始条件</button><button data-b="back" id="b-back">回到阅读</button></div>
      </aside>
    </div>`;
  if (inst.play) transport($('#tp-ex')); else $('#tp-ex').hidden = true;
  function ctrlHTML(c) {
    if (c.type === 'range') return `<label class="ctl"><span>${c.label} <b data-cv="${c.key}"></b> ${c.unit || ''}</span><input type="range" data-ctl="${c.key}" min="${c.min}" max="${c.max}" step="${c.step}" class="${c.color || ''}"></label>`;
    return `<div class="ctl"><span>${c.label}</span><div class="seg" data-ctl="${c.key}">${c.options.map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</div></div>`;
  }
  const getK = (k) => (liveMap[k] ? liveMap[k].get(store.get()) : store.get()[k]);
  const setK = (k, v) => store.set(liveMap[k] ? liveMap[k].set(v, store.get()) : { [k]: v });
  explore.addEventListener('input', (e) => { const r = e.target.closest('input[type=range][data-ctl]'); if (r) setK(r.dataset.ctl, +r.value); });
  explore.addEventListener('click', (e) => {
    const sb = e.target.closest('.seg[data-ctl] button');
    if (sb) { const k = sb.parentElement.dataset.ctl; const raw = sb.dataset.v; setK(k, raw !== '' && !isNaN(+raw) ? +raw : raw); }
    const vb = e.target.closest('.b-views [data-view]'); if (vb) { applyView(vb.dataset.view); if (inst.landing && store.get().t < 1e-6 && vb.dataset.view !== 'space' && vb.dataset.view !== 'tube') playSoon(); }
    const ab = e.target.closest('[data-act]');
    if (ab) { const a = ex.actions[+ab.dataset.act]; const set = {}; for (const [k, v] of Object.entries(a.set || {})) set[k] = v === 'tick' ? Date.now() : v; if (a.view) applyView(a.view); store.set(set); }
    const rb = e.target.closest('[data-rec]');
    if (rb && rb.dataset.rec === 'add' && mod.recordRow) { store.set({ log: [...store.get().log, mod.recordRow(store.get(), inst)] }); }
    const del = e.target.closest('[data-del]'); if (del) { const l = store.get().log.slice(); l.splice(+del.dataset.del, 1); store.set({ log: l }); }
    const b = e.target.closest('[data-b]');
    if (b && b.dataset.b === 'reset') { applySet(course.initial); applyView(ex.resetView || (course.views.space ? 'space' : Object.keys(course.views)[0])); store.set({ t: 0, playing: false }); flash('已恢复初始条件'); }
    if (b && b.dataset.b === 'back') setMode(backTo);
    const tk = e.target.closest('[data-task]'); if (tk) store.set({ done: { ...store.get().done, [tk.dataset.task]: tk.checked } });
  });
  function renderExplore() {
    const s = store.get();
    $$('input[type=range][data-ctl]', explore).forEach((r) => { r.value = getK(r.dataset.ctl); const b = $(`[data-cv="${r.dataset.ctl}"]`); if (b) { const lm = liveMap[r.dataset.ctl]; b.textContent = lm && lm.fmt ? lm.fmt(+getK(r.dataset.ctl)) : (+getK(r.dataset.ctl)).toFixed(r.step < 0.1 ? 2 : r.step >= 1 ? 0 : 1); } });
    $$('.seg[data-ctl]', explore).forEach((seg) => $$('button', seg).forEach((b) => b.setAttribute('aria-pressed', String(getK(seg.dataset.ctl)) === b.dataset.v)));
    $$('.b-views [data-view]', explore).forEach((b) => b.setAttribute('aria-pressed', s.viewName === b.dataset.view));
    $('[data-rec=add]').disabled = mod.recordReady ? !mod.recordReady(s) : !s.ended;
    if (!ex.record) return;
    $('#rec-body').innerHTML = s.log.map((r, i) => `<tr><td>${i + 1}</td>${ex.record.columns.map(([k, , d]) => `<td>${typeof r[k] === 'number' ? r[k].toFixed(d) : r[k]}</td>`).join('')}<td><button data-del="${i}" aria-label="删除第 ${i + 1} 行">×</button></td></tr>`).join('');
    $$('[data-task]').forEach((c) => (c.checked = !!s.done[c.dataset.task]));
    $('#b-back').textContent = backTo === 'teach' ? '回到授课' : '回到阅读';
    plotLog(s.log);
  }
  function plotLog(log) {
    const c = $('#rec-plot');
    if (!mod.plotRecord) { c.hidden = true; return; }
    $('#rec-fit').innerHTML = mod.plotRecord(c, log) || '';
  }
  store.subscribe((s) => { if (s.mode === 'explore') renderExplore(); });
  document.body.addEventListener('landed', () => { if (store.get().mode === 'explore') renderExplore(); });

  // ================================================================ MODES
  let backTo = 'read';
  let switching = null;
  async function setMode(mode, { from } = {}) {
    if (switching) await switching;
    const prev = store.get().mode;
    if (mode === 'explore') backTo = from || (prev === 'explore' ? backTo : prev);
    setPen(null);
    let done; switching = new Promise((r) => (done = r));
    // the book first brings the page to the room (camera descends, the plate lies down) …
    if (reader && prev === 'read' && mode !== 'read' && reader.leave) await reader.leave(mode, ctx);
    const slotEl = mode === 'read' ? readSlot() : $({ teach: '#slot-teach', explore: '#slot-explore' }[mode]);
    const first = stage.getBoundingClientRect();
    read.hidden = mode !== 'read'; teach.hidden = mode !== 'teach'; explore.hidden = mode !== 'explore';
    document.body.dataset.mode = mode;
    slotEl.appendChild(stage);
    // projector: draw type and lines larger when the frame is big
    inst.canvas.dataset.zoom = mode === 'teach' ? Math.max(1, Math.min(1.9, slotEl.getBoundingClientRect().width / 820)).toFixed(2) : '1';
    store.set({ mode });
    $$('[data-mode]').forEach((b) => b.setAttribute('aria-selected', b.dataset.mode === mode));
    if (mode === 'teach') {
      // continuous switch: the object keeps its parameters, time, view and pause state
      if (prev === 'read') { const i = steps.findIndex((x) => x.node === store.get().node); goStep(i < 0 ? 0 : i, { apply: false }); } else renderTeach();
      renderReadout();
    }
    if (mode === 'explore') renderExplore();
    if (mode === 'read' && !reader) { const el = $(`#n-${store.get().node}`); if (el && prev !== 'read') el.scrollIntoView({ block: 'start' }); }
    if (mode === 'read') currentNode = store.get().node;
    // FLIP: the object travels from where it was to where it now lives
    const last = stage.getBoundingClientRect();
    inst.resize();
    if (!motion.reduced && first.width && last.width && prev !== mode) {
      const sx = first.width / last.width, sy = first.height / last.height;
      stage.animate([
        { transform: `translate(${first.left - last.left}px, ${first.top - last.top}px) scale(${sx}, ${sy})`, transformOrigin: '0 0' },
        { transform: 'none', transformOrigin: '0 0' },
      ], { duration: 620, easing: 'cubic-bezier(.32,.72,0,1)' });
      const shellIn = { teach: teach, explore: explore, read: read }[mode];
      shellIn.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' });
    }
    if (opts.history !== false) history.replaceState(null, '', `?c=${course.id}#${mode}`);
    // … and takes it back: the plate returns to its page, the camera rises to the spread
    if (reader && mode === 'read' && prev !== 'read' && reader.enter) await reader.enter(prev, ctx);
    done(); switching = null;
  }
  $$('[data-mode]', shell).forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

  // ================================================================ KEYS
  document.addEventListener('keydown', (e) => {
    // a focused slider keeps its arrow keys, but the mode digits still work from it
    const typing = e.target.closest('textarea,[contenteditable],input:not([type=range]):not([type=checkbox]):not([type=radio])');
    if (e.target.closest('input') && !typing && ['1', '2', '3'].includes(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); return setMode({ 1: 'read', 2: 'teach', 3: 'explore' }[e.key]); }
    if (e.target.closest('input,textarea,[contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
    const mode = store.get().mode;
    if (reader && mode === 'read' && reader.key && reader.key(e)) return; // the book handles its own page keys
    const k = e.key;
    if (k === '1') return setMode('read');
    if (k === '2') return setMode('teach');
    if (k === '3') return setMode('explore');
    if (k === ' ' && !e.target.closest('button,.live')) { e.preventDefault(); inst.toggle && inst.toggle(); return; }
    if (mode === 'teach' || mode === 'explore') {
      const map = { p: 'pen', d: 'dark', h: 'mark', e: 'erase' };
      if (map[k.toLowerCase()]) { setPen(ink.tool === map[k.toLowerCase()] ? null : map[k.toLowerCase()]); return; }
      if (k === 'Escape') { setPen(null); $('#t-drawer').hidden = true; return; }
      if (k.toLowerCase() === 'z') return teachKey('undo');
      if (k.toLowerCase() === 'c') return teachKey('clear');
    }
    if (mode === 'teach') {
      if (['ArrowRight', 'PageDown', 'ArrowDown', 'Enter'].includes(k) && !e.target.closest('.live')) { e.preventDefault(); return teachKey('next'); }
      if (['ArrowLeft', 'PageUp', 'ArrowUp'].includes(k) && !e.target.closest('.live')) { e.preventDefault(); return teachKey('prev'); }
      const m = { b: 'black', '.': 'black', s: 'slow', r: 'reset', m: 'mark', g: 'list', x: 'explore' }[k.toLowerCase()];
      if (m) return teachKey(m);
    }
    if (mode !== 'teach') {
      if (k === 'ArrowRight' && !e.target.closest('.live,input')) { inst.stepFrame && inst.stepFrame(1); }
      if (k === 'ArrowLeft' && !e.target.closest('.live,input')) { inst.stepFrame && inst.stepFrame(-1); }
    }
  }, sig);

  // ================================================================ OFFLINE
  // the flag reads Cache Storage itself: 已可离线 only when every precache entry is really there
  const offline = watchOffline($('#net', shell), { course: course.id, also: reader ? ['book'] : [] });

  // ================================================================ START
  const startMode = opts.mode || (location.hash || '').slice(1);
  const s0 = store.get();
  const ctx = {
    store, inst, mod, course, steps, stage, liveMap, applySet, applyView, playSoon, renderPredictions, transport,
    enterNode: (id, force) => enterNode(id, force), setMode: (m, o) => setMode(m, o), goStep: (i, o) => goStep(i, o),
    mode: () => store.get().mode, signal: ac.signal,
  };
  if (reader) reader.attach(ctx);
  if (!reader) enterNode(s0.node, true);
  await setMode(['read', 'teach', 'explore'].includes(startMode) ? startMode : 'read');
  if (!reader && s0.node && s0.mode === 'read') { const el = $(`#n-${s0.node}`); if (el && el !== $('.node')) el.scrollIntoView({ block: 'start' }); }
  const dispose = () => {
    ac.abort(); unsub.forEach((u) => u());
    try { offline && offline.dispose && offline.dispose(); } catch (e) { /* */ }
    try { inst.dispose && inst.dispose(); } catch (e) { /* */ }
    stage.remove();
  };
  return { store, inst, setMode, goStep, steps, course, ctx, dispose };
}
