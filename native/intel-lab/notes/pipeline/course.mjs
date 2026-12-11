// HAIZ Notes · Level 3: a Teach course built from a NoteDoc by filling an existing, reviewed course.
//
// The model of the knowledge (motion, the function judge, the earth, the membrane) is the knowledge
// object's own code. Nothing here writes code. The note contributes:
//   - one new first node, 「你的笔记」, quoting the student's points (escaped text, never HTML) with their checks
//   - parameters (g, h for free fall; the function for monotonicity) when the program has verified them
//     and they lie inside the range the course author allowed (the course's own explore controls)
//   - the student's own questions as `ask`, and claims the judge rejected as explore tasks
// Everything else is the reviewed course, unchanged. check() validates the result before it is shown.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = { verified: '程序核对：成立', consistent: '单位一致', mismatch: '程序发现问题', unreadable: '没读清', definition: '函数表达式', unchecked: '' };

function rangeOf(course, key, fallback) {
  const c = (course.explore?.controls || []).find((x) => x.key === key && x.type === 'range');
  return c ? [c.min, c.max] : fallback;
}

export function personalize(doc, base, { judge } = {}) {
  const notes = [];
  const problems = [];
  const initial = { ...base.initial };
  const simplifications = [...base.simplifications];
  const tasks = [...(base.explore?.tasks || [])];
  const kps = doc.knowledge;
  const ok = (k) => k && !k.flags.length && !['mismatch', 'unreadable'].includes(k.check?.status);
  let figure = { ...(base.nodes[0].figure || {}) };

  if (base.object === 'freefall') {
    const gk = kps.find((k) => k.kind === 'value' && /g/.test(k.text) && k.check?.status === 'verified');
    if (gk) {
      const g = +(gk.text.match(/9\.\d+/) || [])[0];
      if (g >= 1.6 && g <= 10) { initial.g = g; initial.place = 'custom'; notes.push(`g 取你笔记里的 ${g} m/s²`); }
    }
    const ex = kps.find((k) => k.kind === 'example' && /(\d+(?:\.\d+)?)\s*m(?![/a-z])/.test(k.text) && /高|下落|释放/.test(k.text));
    if (ex) {
      const h = +ex.text.match(/(\d+(?:\.\d+)?)\s*m(?![/a-z])/)[1];
      const [lo, hi] = rangeOf(base, 'h', [0.5, 20]);
      if (ok(ex) && h >= lo && h <= hi) { initial.h = h; notes.push(`下落高度取例题里的 ${h} m`); }
      else problems.push(`例题里的 ${h} m 不在实验台范围 ${lo}–${hi} m 内，课件保留原来的 ${initial.h} m`);
    }
    figure = { view: 'strobe', state: { h: initial.h, t: 0 } };
  }

  if (base.object === 'monotonic' && doc.function) {
    const f = doc.function;
    const st = { fn: f.fn };
    if (f.fn === 'quad') {
      const A = rangeOf(base, 'a', [-2, 2]), HH = rangeOf(base, 'hh', [-3, 3]), K = [-3, 3];
      if (f.a < A[0] || f.a > A[1] || f.hh < HH[0] || f.hh > HH[1]) problems.push(`你的函数（a = ${+f.a.toFixed(2)}，顶点横坐标 ${+f.hh.toFixed(2)}）超出图的范围，图里仍用课件原来的函数`);
      else {
        st.a = f.a; st.hh = f.hh; st.k = Math.min(K[1], Math.max(K[0], f.k));
        if (st.k !== f.k) simplifications.push(`你的函数顶点纵坐标是 ${+f.k.toFixed(2)}，图上取 ${st.k}：上下平移不改变单调区间。`);
        st.lo = Math.max(-4, f.hh - 3); st.hi = Math.min(4, f.hh + 3);
      }
    } else if (f.fn === 'lin') {
      const KK = rangeOf(base, 'kk', [-2, 2]);
      if (f.kk >= KK[0] && f.kk <= KK[1]) st.kk = f.kk; else problems.push('一次函数的斜率超出图的范围');
    } else { st.lo = 0.3; st.hi = 3.8; }
    if (Object.keys(st).length > 1 || f.fn !== 'quad') { Object.assign(initial, st); figure = { view: 'trend', state: st }; notes.push('图里的函数是你笔记里的那一个'); }
    for (const k of kps) if (k.check?.status === 'mismatch' && /程序判断/.test(k.check.reason)) tasks.unshift(`核对你写的「${k.text}」：${k.check.reason}`);
  }

  const read = [];
  const items = kps.filter((k) => k.kind !== 'question');
  read.push(`这是 HAIZ 从你的照片里读出的 ${items.length} 条要点。带「没读清」或「程序发现问题」的，请先对照原图。`);
  for (const k of items) {
    const tag = STATUS[k.check?.status] || (k.flags.length ? '没读清' : '');
    read.push(`<span class="quote-src">${esc(k.text)}</span>${tag ? ` <span class="source">${esc(tag)}</span>` : ''}`);
  }
  for (const s of doc.supplied) read.push(`<span class="source">系统补充（${esc(s.source)}）</span> 常见写法：${esc(s.text)}`);
  const ask = kps.filter((k) => k.kind === 'question').map((k) => k.text);
  const mine = {
    id: 'mine', title: '你的笔记', figure,
    read, margin: notes.length ? notes : ['课件其余部分是 HAIZ Teach 原有的内容。'],
    teach: [{ say: '先看你记下的要点。', view: figure.view, state: figure.state }],
    ...(ask.length ? { ask } : {}),
  };
  const course = {
    ...base,
    id: `note-${base.id}`,
    kicker: `来自你的笔记 · ${base.kicker}`,
    initial,
    nodes: [mine, ...base.nodes],
    explore: { ...base.explore, tasks },
    simplifications: [...simplifications, '「你的笔记」一节由 HAIZ 在本机从照片整理，其中文字照原样引用；标为「没读清」或「程序发现问题」的条目没有被改写。'],
    sources: [...base.sources, '学生本人的课堂笔记照片（本机识别，未上传）'],
  };
  return { course, problems, notes, check: check(course, base) };
}

// structural checks mirroring course.schema.json and COURSE-PROTOCOL.md rules that can be checked by a program
export function check(course, base) {
  const errs = [];
  for (const k of ['schema', 'id', 'subject', 'title', 'kicker', 'textbook', 'object', 'initial', 'views', 'nodes', 'explore', 'simplifications', 'sources']) if (course[k] === undefined) errs.push(`缺少 ${k}`);
  if (course.schema !== 'haiz-teach-course/1') errs.push('schema 不对');
  if (!/^[a-z0-9-]+$/.test(course.id)) errs.push('id 格式');
  if (course.object !== base.object) errs.push('换了知识对象');
  for (const n of course.nodes || []) {
    for (const k of ['id', 'title', 'figure', 'read', 'teach']) if (n[k] === undefined) errs.push(`${n.id} 缺少 ${k}`);
    if (n.figure?.view && !course.views[n.figure.view]) errs.push(`${n.id} 用了不存在的视图 ${n.figure.view}`);
    for (const s of n.teach || []) {
      if (n.id === 'mine' && [...s.say].length > 20) errs.push(`${n.id} 一步超过 20 字`);
      if (s.view && !course.views[s.view]) errs.push(`${n.id} 用了不存在的视图 ${s.view}`);
    }
    if (n.id === 'mine') for (const r of n.read) if (/<(?!\/?span[ >])/i.test(r)) errs.push('笔记文字里出现了未转义的标签');
  }
  for (const [k, v] of Object.entries(course.initial)) if (typeof v === 'number' && !isFinite(v)) errs.push(`参数 ${k} 不是有限数`);
  if (!course.simplifications?.length) errs.push('没有写简化');
  return { ok: !errs.length, errors: errs };
}
