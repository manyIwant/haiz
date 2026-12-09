// HAIZ Teach · Round 03 · teaching blocks written on the page.
// A node may carry `blocks`: questions and records that belong to the text, not to a separate quiz screen.
//   { type: 'fill',  id, html }        a sentence with blanks: {{name}} or {{name|wide}} becomes an input
//   { type: 'write', id, prompt, rows } a few ruled lines for the student's own words (Chinese IME welcome)
//   { type: 'check', id, q, options, answer, explain }   an application question with feedback
//   { type: 'compare', id, label, of, model, unit, digits } the student's number next to the model's
// Answers live in the chapter store under `answers` ('<node>.<field>' → value), so they persist, follow the
// student into class and lab, and survive page turns (the input is the same element on every path).

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function blocksHTML(node) {
  if (!node.blocks || !node.blocks.length) return '';
  return `<div class="blocks" data-live>${node.blocks.map((b) => block(node, b)).join('')}</div>`;
}
function block(node, b) {
  const key = (f) => `${node.id}.${f}`;
  if (b.type === 'fill') {
    const html = b.html.replace(/\{\{(\w+)(?:\|(\w+))?\}\}/g, (m, f, w) => `<input class="blank${w ? ' ' + w : ''}" data-answer="${key(f)}" autocomplete="off" spellcheck="false" aria-label="填空 ${f}">`);
    return `<p class="blk fill">${b.kicker ? `<span class="kicker">${esc(b.kicker)}</span>` : ''}${html}</p>`;
  }
  if (b.type === 'write') {
    return `<div class="blk write"><span class="kicker">${esc(b.kicker || '我的话')}</span><p class="prompt">${b.prompt}</p><textarea data-answer="${key(b.id)}" rows="${b.rows || 2}" aria-label="${esc(b.kicker || '我的话')}" spellcheck="false"></textarea></div>`;
  }
  if (b.type === 'check') {
    return `<div class="blk check" data-check="${key(b.id)}" data-answer-i="${b.answer}"><p class="q"><span class="kicker">${esc(b.kicker || '用一用')}</span>${b.q}</p>
      <div class="opts">${b.options.map((o, i) => `<button type="button" data-pick="${i}"><b>${'ABCD'[i]}</b>${o}</button>`).join('')}</div>
      <p class="fb" hidden>${b.explain}</p></div>`;
  }
  if (b.type === 'compare') {
    return `<p class="blk compare" data-compare="${key(b.id)}" data-of="${node.id}.${b.of}" data-model="${b.model}" data-unit="${esc(b.unit || '')}" data-digits="${b.digits ?? 2}"><span class="kicker">${esc(b.kicker || '对照')}</span><span class="cmp">${esc(b.label || '')}</span></p>`;
  }
  return '';
}

/** connect a page's blocks to the chapter store. `press` is the print copy (compatibility path), kept in step. */
export function bindBlocks(leaf, store, ctx, { press } = {}) {
  if (!leaf) return;
  const B = leaf.__blk || (leaf.__blk = {});
  if (B.store !== store) {
    B.unsub && B.unsub();
    B.store = store; B.ctx = ctx; B.press = press;
    B.unsub = store.subscribe((s, ch) => { if (['answers', 'h', 'g', 't', 'ended', 'lanes', 'place'].some((k) => ch.includes(k))) render(leaf); });
  }
  if (!B.wired) {
    B.wired = true;
    const get = () => B.store.get().answers || {};
    leaf.addEventListener('input', (e) => {
      const k = e.target.dataset && e.target.dataset.answer; if (!k) return;
      B.store.set({ answers: { ...get(), [k]: e.target.value } });
    });
    leaf.addEventListener('click', (e) => {
      const b = e.target.closest('.blk.check [data-pick]'); if (!b) return;
      const box = b.closest('.blk.check');
      B.store.set({ answers: { ...get(), [box.dataset.check]: +b.dataset.pick } });
    });
  }
  render(leaf);
}

function render(leaf) {
  const { store, ctx, press } = leaf.__blk; const a = store.get().answers || {};
  for (const root of [leaf, press]) {
    if (!root) continue;
    root.querySelectorAll('[data-answer]').forEach((inp) => {
      const v = a[inp.dataset.answer] ?? '';
      if (inp.value !== v && document.activeElement !== inp) inp.value = v;
      if (root === press) { inp.setAttribute('value', v); if (inp.tagName === 'TEXTAREA') inp.textContent = v; }
    });
    root.querySelectorAll('.blk.check').forEach((box) => {
      const p = a[box.dataset.check], ans = +box.dataset.answerI;
      box.querySelectorAll('[data-pick]').forEach((b) => { const i = +b.dataset.pick; b.classList.toggle('chosen', i === p); b.classList.toggle('right', p != null && i === ans); b.classList.toggle('wrong', i === p && p !== ans); });
      box.querySelector('.fb').hidden = p == null;
    });
    root.querySelectorAll('.blk.compare').forEach((box) => {
      const raw = a[box.dataset.of], mine = parseFloat(String(raw ?? '').replace(/[，,]/, '.'));
      let model = null; try { model = ctx.course?.evaluate?.[box.dataset.model]?.(store.get(), ctx.inst); } catch (e) { /* */ }
      const d = +box.dataset.digits, u = box.dataset.unit;
      const out = box.querySelector('.cmp'); let txt;
      if (model == null || !isFinite(model)) txt = '先做一次实验。';
      else if (!isFinite(mine)) txt = `模型：${model.toFixed(d)} ${u}。先在上面写下你的预测。`;
      else { const rel = (mine - model) / model; txt = `你写 ${mine.toFixed(d)} ${u}，模型 ${model.toFixed(d)} ${u}，相差 ${(rel * 100).toFixed(0)}%。${Math.abs(rel) < 0.05 ? '很接近。' : rel > 0 ? '实际比你想的快。' : '实际比你想的慢。'}`; }
      if (out.textContent !== txt) out.textContent = txt;
    });
  }
}
