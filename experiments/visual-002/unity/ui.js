// The words around the world. Same content for web and app; density decides how much is shown at once.
import { sealSVG } from "../assets/seal.js";

export const ICONS = { // drawn from the assets' own silhouettes, 24-unit grid, 1.6 stroke
  overview: `<svg viewBox="0 0 24 24"><rect x="3" y="14" width="8" height="4" rx="1"/><rect x="13" y="14" width="8" height="4" rx="1"/><path d="M5 10c2-3 4-4 7-4s5 1 7 4"/></svg>`,
  schedule: `<svg viewBox="0 0 24 24"><rect x="2.5" y="9" width="6" height="6" rx="1"/><rect x="9.5" y="9" width="6" height="6" rx="1" fill="currentColor"/><rect x="16.5" y="9" width="5" height="6" rx="1"/></svg>`,
  focus: `<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2.5"/><ellipse cx="12" cy="7.5" rx="4" ry="2"/><path d="M8 13h8"/></svg>`,
  notify: `<svg viewBox="0 0 24 24"><path d="M12 3c3 4.5 5 7.4 5 10a5 5 0 0 1-10 0c0-2.6 2-5.5 5-10z"/><path d="M5 21h14"/></svg>`,
  confirm: `<svg viewBox="0 0 24 24"><rect x="5" y="9" width="14" height="12" rx="1.5"/><path d="M7 9c0-3 2-5 5-5 2.5 0 4 1.5 4 3.5"/><path d="M9 13h6v4H9z"/></svg>`,
  history: `<svg viewBox="0 0 24 24"><path d="M8 21c-2-3-3-6-2-9s0-6 3-8c3-1 6 0 7 3s0 5 1 8-1 5-3 6z"/><circle cx="11.5" cy="10" r="1.8"/><circle cx="13" cy="16" r="1.2"/></svg>`,
};
export const NAMES = { overview: "总览", schedule: "日程", focus: "专注", notify: "通知", confirm: "确认", history: "历史" };
export const mark = (size = 28) => sealSVG({ size });

const mm = (m) => `${Math.floor(m)}<small>分</small>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** render the panel for a station. compact = app density */
export function panel(station, S, { compact = false, effects = [] } = {}) {
  const cur = S.periods[S.now], open = S.slips.filter((s) => s.state === "open");
  const count = { unread: S.pool.length + S.held.length, open: open.length, hist: S.history.length };
  const E = effects.length ? `<ol class="ripple" aria-label="这一下改变了什么">${effects.map((e) => `<li>${esc(e)}</li>`).join("")}</ol>` : "";
  switch (station) {
    case "overview": return `
      <h2>${esc(S.day)}</h2>
      <p class="lede">现在是 <b>${esc(cur.name)}</b>，${esc(cur.t)} 开始。</p>
      <dl class="stats">
        <div><dt>今日已过</dt><dd>${S.now}<small>/${S.periods.length}</small></dd></div>
        <div><dt>专注</dt><dd>${mm(S.focus.minutes + 25)}</dd></div>
        <div><dt>墨池里</dt><dd>${count.unread}<small>条</small></dd></div>
        <div><dt>待盖印</dt><dd>${count.open}</dd></div>
      </dl>
      ${compact ? "" : `<p class="note">桌上的五样东西是五个功能：路面是日程，砚是专注，墨池收通知，纸和印管确认，园石记历史。它们放在同一张桌子上，所以一件事会牵动另一件事。</p>`}
      ${E}`;
    case "schedule": return `
      <h2>日程 <small>${esc(S.day)}</small></h2>
      <ol class="periods${compact ? " compact" : ""}">${S.periods.map((p, i) => (compact && Math.abs(i - S.now) > 2) ? "" : `
        <li class="${i < S.now ? "done" : i === S.now ? "now" : ""} ${p.kind}${p.moved ? " moved" : ""}"><time>${p.t}</time><b>${esc(p.name)}</b><span>${i < S.now ? "已上" : i === S.now ? "正在上" : p.moved ? "原物理实验，已改到周四" : ""}</span></li>`).join("")}</ol>
      <div class="row"><button type="button" data-act="prev">上一节</button><button type="button" data-act="next">下一节</button></div>
      ${compact ? "" : `<p class="note">一节课一块石：海南黑是课，芝麻白是课间与午休，都是校园路面真实用的两种石材。走过的石面被磨亮，正在的那块是湿的。</p>`}`;
    case "focus": return `
      <h2>专注</h2>
      <p class="big">${mm(S.focus.minutes)}</p>
      <div class="row"><button type="button" class="primary" data-act="${S.focus.on ? "stop" : "start"}">${S.focus.on ? "停笔" : "研墨 · 开始专注"}</button></div>
      <p class="note">${S.focus.on ? `墨在变浓。期间来的通知会停在砚边，不落进墨池${S.held.length ? `（已停 ${S.held.length} 滴）` : ""}。` : "研墨就是专注：磨多久，墨池就有多少墨，墨不会倒掉。"}${compact ? "" : " 样张里 1 秒算 1 分钟。"}</p>`;
    case "notify": return `
      <h2>通知 <small>${count.unread} 条</small></h2>
      ${S.held.length ? `<p class="note">专注中，${S.held.length} 滴停在砚边，停笔后落下。</p>` : ""}
      <ul class="drops">${[...S.pool].reverse().map((n) => `<li><i aria-hidden="true"></i><b>${esc(n.from)}</b>${esc(n.text)}${n.slip ? `<em>要盖印</em>` : ""}<time>${esc(n.at || "")}</time></li>`).join("") || `<li class="empty">墨池是静的。</li>`}</ul>
      <div class="row"><button type="button" data-act="notify" ${S.queue.length ? "" : "disabled"}>${S.queue.length ? "落下一条通知" : "今天没有更多了"}</button></div>`;
    case "confirm": return `
      <h2>确认 <small>${count.open} 件待盖印</small></h2>
      <ul class="slips">${S.slips.map((s) => `<li class="${s.state}"><span>${esc(s.text)}</span>${s.state === "open" ? `<button type="button" class="seal" data-act="confirm" data-id="${s.id}">盖印</button>${s.id === "s3" ? `<button type="button" data-act="decline" data-id="${s.id}">不去</button>` : ""}` : s.state === "sealed" ? `<em>已盖印</em><button type="button" data-act="revoke" data-id="${s.id}">撤销</button>` : s.state === "sealing" ? `<em>盖印中…</em>` : s.state === "revoked" ? `<em>已撤销</em>` : `<em>没去</em>`}</li>`).join("") || `<li class="empty">纸上没有要盖印的条子。通知里需要确认的事会变成一张条子落在这里。</li>`}</ul>
      ${compact ? "" : `<p class="note">印就是决定。盖下去的印不会消失；撤销也只是在上面划一道墨线。</p>`}
      ${E}`;
    case "history": return `
      <h2>历史 <small>物理实验 · 改过 ${count.hist} 次</small></h2>
      <ol class="hist">${[...S.history].reverse().map((h) => `<li><time>${esc(h.when)}</time><b>${esc(h.what)}</b><span>${esc(h.how)}</span></li>`).join("")}</ol>
      ${compact ? "" : `<p class="note">每一次确认过的改动，园石上就多穿一个孔。孔不会长回去，所以石头的样子就是这条记录被改动的次数。</p>`}`;
  }
  return "";
}
