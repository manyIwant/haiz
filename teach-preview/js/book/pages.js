// HAIZ Teach · The Living Book · page typesetting.
// Every spread of the book is written here as plain HTML from the course descriptors, then laid out
// by the browser twice: once as the live page that sits on the paper (only its moving parts are
// visible) and once as the press copy that print.js turns into the paper texture.
//
// Spread kinds
//   title    left: the book's title page · right: contents of the five chapters
//   opener   left: chapter title page (subject, textbook position, colour legend) · right: the chapter's sections
//   node     left: the section's text, live words, prediction · right: the knowledge-object plate + caption
//   coda     left: simplifications and sources · right: the student's own record (experiments return to the book)

export const PAGE_W = 540, PAGE_H = 724;
// the plate on the right page, in page pixels (top-left origin). The knowledge object lives here.
export const PLATE = { x: 34, y: 50, w: 476, h: 452 };

import { blocksHTML } from './blocks.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SUBJECT = {
  physics: ['物理', 'Physics', '#2c5f8d'], math: ['数学', 'Mathematics', '#a4583b'], geography: ['地理', 'Geography', '#2f7a58'],
  biology: ['生物', 'Biology', '#5c7a3a'], history: ['历史', 'History', '#8a6a3c'],
};
export const subjectOf = (c) => SUBJECT[c.subject] || [c.subject, '', '#1d2422'];
const CN = '一二三四五六七八九十';

/** Mark the interactive parts of a prose paragraph: they stay live DOM on the page; the rest is printed. */
function liveProse(html) {
  return html
    .replace(/<span class="live/g, '<span data-live class="live')
    .replace(/<(span|button) class="act/g, '<$1 data-live class="act');
}

/** Build the list of spreads for the whole book. */
export function buildSpreads(courses) {
  const spreads = [{ kind: 'title' }];
  courses.forEach((course, ci) => {
    spreads.push({ kind: 'opener', course, ci });
    course.nodes.forEach((node, ni) => spreads.push({ kind: 'node', course, ci, node, ni }));
    spreads.push({ kind: 'coda', course, ci });
  });
  let page = 0;
  spreads.forEach((sp, i) => { sp.i = i; sp.pageL = page + 1; sp.pageR = page + 2; page += 2; });
  return spreads;
}

const folio = (n, label, side) => `<div class="folio ${side < 0 ? 'l' : 'r'}"><span>${n}</span><span>${esc(label)}</span></div>`;

export function leftHTML(sp, books) {
  const c = sp.course;
  if (sp.kind === 'title') {
    return `<div class="tp">
      <div class="tp-mark">HAIZ<span>.</span></div>
      <h1>活的课本</h1>
      <p class="tp-en">The Living Book</p>
      <p class="tp-lede">一部可以翻阅的书，一块可以讲解的画布，一座可以动手的实验室。<br>五节高中课：书中的每一幅图，都是同一个会动、会变、可以亲手操作的知识对象。</p>
      <div class="tp-how">
        <p><b>翻页</b>点页边，或抓住页角拖过书脊；方向键、翻页笔也可以。</p>
        <p><b>动手</b>书页上的图会立起来。直接拖图里的东西：小球、观察点、地球、年代尺。</p>
        <p><b>上课</b>按 2 进入课堂，按 3 进入实验；回到书页时，一切停在你离开的地方。</p>
      </div>
      <p class="tp-col">HAIZ Teach · Round 02 · 实验版，不是正式版</p>
    </div>${folio(sp.pageL, 'HAIZ 活的课本', -1)}`;
  }
  if (sp.kind === 'opener') {
    const [name, en, col] = subjectOf(c);
    return `<div class="op" style="--subj:${col}">
      <div class="op-no">第${CN[sp.ci] || sp.ci + 1}章</div>
      <div class="op-subj">${name}<em>${en}</em></div>
      <h1>${esc(c.title)}</h1>
      <p class="op-where">${esc(c.textbook.location)}</p>
      <p class="op-ed">${esc(c.textbook.edition)} · 约 ${c.minutes} 分钟</p>
      <ul class="op-legend">${(c.legend || []).map(([k, n, note]) => `<li><i class="sw ${k}"></i><b class="${k}">${n}</b><em>${note}</em></li>`).join('')}</ul>
      <p class="op-std">${esc(c.standard)}</p>
    </div>${folio(sp.pageL, `${name} · ${c.title}`, -1)}`;
  }
  if (sp.kind === 'node') {
    const n = sp.node;
    const [name] = subjectOf(c);
    const paras = n.read.map((p) => (p.startsWith('<span class="quote-src">') ? `<blockquote>${liveProse(p)}</blockquote>` : `<p>${liveProse(p)}</p>`)).join('');
    const pr = n.predict ? `<div class="predict" data-predict="${n.id}">
        <div class="q"><span class="kicker">先猜一猜</span>${n.predict.q}</div>
        <div class="opts" data-live>${n.predict.options.map((o, i) => `<button data-opt="${i}"><b>${'ABC'[i]}</b>${o}</button>`).join('')}</div>
        <div class="ans" data-live hidden><span class="kicker">掀开看看 · 模型给出的结果</span><p>${n.predict.explain}</p></div>
      </div>` : '';
    return `<div class="side">${(n.margin || []).map((m) => `<aside class="note hand">${m}</aside>`).join('')}<div class="mine hand" data-live></div></div>
      <div class="main">
        <div class="kicker">${name} · ${esc(c.title)}</div>
        <h2><span class="no">${sp.ni + 1}</span>${esc(n.title)}</h2>
        <div class="prose">${paras}</div>
        ${pr}
        ${blocksHTML(n)}
      </div>${folio(sp.pageL, `${name} · ${c.title}`, -1)}`;
  }
  // coda
  return `<div class="coda-l">
      <div class="kicker">${subjectOf(c)[0]} · ${esc(c.title)}</div>
      <h2>这节课做了哪些简化</h2>
      <p class="small">本章所有图像都由同一个计算模型实时生成。模型做了这些简化：</p>
      <ul>${c.simplifications.map((s) => `<li>${s}</li>`).join('')}</ul>
      <h3>依据</h3>
      <ol>${c.sources.map((s) => `<li>${s}</li>`).join('')}</ol>
      <p class="small">${esc(c.textbook.checked)}</p>
    </div>${folio(sp.pageL, '简化与来源', -1)}`;
}

export function rightHTML(sp, books) {
  const c = sp.course;
  if (sp.kind === 'title') {
    return `<div class="toc-page"><div class="kicker">目录 · Contents</div>
      <ol class="toc-ch">${books.map((b, i) => {
        const [name, , col] = subjectOf(b.course);
        return `<li style="--subj:${col}"><button data-live data-goto="${b.first}"><span class="n">${CN[i]}</span><span class="t"><b>${esc(b.course.title)}</b><em>${name} · ${esc(b.course.textbook.location.split('·')[0].trim())}</em></span><span class="p">${b.page}</span></button></li>`;
      }).join('')}</ol>
      <p class="toc-note">每章：章首 → 逐节阅读（左页是文字，右页是会动的图）→ 简化与来源、你的实验记录。</p>
    </div>${folio(sp.pageR, '目录', 1)}`;
  }
  if (sp.kind === 'opener') {
    const [name, , col] = subjectOf(c);
    return `<div class="op-r" style="--subj:${col}"><div class="kicker">本章 · ${c.nodes.length} 节</div>
      <ol class="op-secs">${c.nodes.map((n, i) => `<li><button data-live data-goto="${sp.i + 1 + i}"><span class="n">${i + 1}</span><span class="t">${esc(n.title)}</span>${n.predict ? '<em>先猜</em>' : ''}</button></li>`).join('')}</ol>
      <p class="op-start">从第 1 节开始：先看现象，再猜，再动手。</p>
    </div>${folio(sp.pageR, `${name} · ${c.title}`, 1)}`;
  }
  if (sp.kind === 'node') {
    const n = sp.node;
    const ask = (n.ask || [])[0];
    return `<div class="runhead"><span>${esc(subjectOf(c)[1])} · Plate ${sp.ni + 1}</span></div>
      <div class="plate-well" style="left:${PLATE.x}px;top:${PLATE.y}px;width:${PLATE.w}px;height:${PLATE.h}px"></div>
      <div class="cap" style="top:${PLATE.y + PLATE.h + 12}px">
        <div class="fig"><b>图 ${sp.ci + 1}.${sp.ni + 1}</b><span>${esc(n.title)}</span></div>
        <div class="tp-host" data-live></div>
        ${ask ? `<p class="ask"><span class="kicker">想一想</span>${ask}</p>` : ''}
      </div>${folio(sp.pageR, `${subjectOf(c)[0]} · ${c.title}`, 1)}`;
  }
  return `<div class="rec-page"><div class="kicker">我的实验记录</div>
      <h2>${esc(c.explore.title)}</h2>
      <div class="rec-live" data-live></div>
      <p class="small">在实验里按“记录这一次”，回到书页后，记录会写在这里；你在书中的猜想也一并留下。</p>
    </div>${folio(sp.pageR, '实验记录', 1)}`;
}

/** The record page and margin notes: what the student did in the lab, written back into the book. */
export function recordHTML(course, s) {
  const cols = course.explore.record ? course.explore.record.columns : [];
  const log = s.log || [];
  const rows = log.slice(-8).map((r, i) => `<tr><td>${log.length - Math.min(8, log.length) + i + 1}</td>${cols.map(([k, , d]) => `<td>${typeof r[k] === 'number' ? r[k].toFixed(d) : esc(r[k])}</td>`).join('')}</tr>`).join('');
  const preds = course.nodes.filter((n) => n.predict && s.predictions && s.predictions[n.id] != null)
    .map((n) => { const p = s.predictions[n.id]; return `<li>${esc(n.title)}：我猜 <b>${'ABC'[p]}</b>${p === n.predict.answer ? ' ✓' : ' · 答案 ' + 'ABC'[n.predict.answer]}</li>`; }).join('');
  return `${log.length ? `<table><thead><tr><th>#</th>${cols.map((c) => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>` : '<p class="empty hand">还没有记录。进入实验（按 3），做一次再回来。</p>'}
    ${preds ? `<h3>我的猜想</h3><ul class="preds">${preds}</ul>` : ''}`;
}
