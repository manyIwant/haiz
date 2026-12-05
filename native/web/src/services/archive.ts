/**
 * ArchiveService · 年轮档案 (Native 004). Grows by itself from normal use: every 事项 that was done,
 * changed or cancelled, with its source and history, by month. No score, no streak, no ranking.
 * At graduation (or any time) the whole archive exports as one self-contained HTML yearbook plus
 * the raw JSON, saved where the student chooses. Nothing is uploaded.
 */
import { getState } from "../app/store";
import { fmtTime } from "../intel/time";
import { ITEM_KIND_LABEL } from "../intel/types";
import type { CampusItem } from "../domain/model";

export type Ring = { key: string; label: string; start: number; items: CampusItem[]; done: number; changed: number };
const tsOf = (i: CampusItem) => i.doneAt ?? (i.when?.start ? new Date(i.when.start).getTime() : i.createdAt);

/** one ring per month, oldest inside */
export function rings(items = getState().items): Ring[] {
  const by = new Map<string, Ring>();
  for (const i of items) {
    const d = new Date(tsOf(i));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const r = by.get(key) ?? { key, label: `${d.getFullYear()}年${d.getMonth() + 1}月`, start: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), items: [], done: 0, changed: 0 };
    r.items.push(i);
    if (i.status === "done" || i.status === "archived") r.done++;
    if (i.history.some((h) => h.by !== "me" && h.op !== "created" && h.op !== "migrated")) r.changed++;
    by.set(key, r);
  }
  return [...by.values()].sort((a, b) => a.start - b.start);
}

/** SVG of the rings: each month a ring, each 事项 a mark at its day of the month. Pure data, no grading. */
export function ringSvg(rs: Ring[], size = 320): string {
  // rings are hairlines, like the focus tree; a month with few rings stays a few thin lines, not a grey disc
  const c = size / 2, inner = size * 0.08, step = rs.length ? Math.min(36, (c - inner - 8) / rs.length) : 0;
  const parts: string[] = [];
  rs.forEach((r, k) => {
    const rad = inner + step * (k + 0.5);
    parts.push(`<circle cx="${c}" cy="${c}" r="${rad.toFixed(1)}" fill="none" stroke="currentColor" stroke-opacity="0.32" stroke-width="0.8"/>`);
    for (const i of r.items) {
      const d = new Date(tsOf(i));
      const days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      const a = ((d.getDate() - 1 + d.getHours() / 24) / days) * Math.PI * 2 - Math.PI / 2;
      const x = c + Math.cos(a) * rad, y = c + Math.sin(a) * rad;
      const tone = i.kind === "exam" ? "#b5523b" : i.status === "cancelled" ? "#999" : i.kind === "event" ? "#4f7fb8" : "#2f7d64";
      parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${Math.max(1.4, Math.min(3, step * 0.32)).toFixed(1)}" fill="${tone}" fill-opacity="${i.status === "done" || i.status === "archived" ? 0.95 : 0.45}"><title>${esc(i.title)}</title></circle>`);
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="年轮档案：每圈一个月，每个点一件事">${parts.join("")}</svg>`;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

export function yearbookHtml(): string {
  const s = getState();
  const rs = rings(s.items);
  const name = s.identity?.name ?? "";
  const months = rs.slice().reverse().map((r) => `
    <section><h2>${r.label}<small>${r.items.length} 件事 · 完成 ${r.done}${r.changed ? ` · ${r.changed} 件有过变化` : ""}</small></h2>
    <ul>${r.items.sort((a, b) => tsOf(a) - tsOf(b)).map((i) => `<li class="${i.status}"><b>${esc(i.title)}</b><span>${esc(ITEM_KIND_LABEL[i.kind])}${i.when ? " · " + esc(fmtTime(i.when, new Date(tsOf(i)))) : ""}${i.place ? " · " + esc(i.place) : ""}${i.status === "cancelled" ? " · 已取消" : ""}</span>${i.sources[0]?.quote ? `<q>${esc(i.sources[0].quote.slice(0, 80))}</q>` : ""}${i.history.length > 1 ? `<details><summary>变更 ${i.history.length - 1}</summary>${i.history.slice(1).map((h) => `<div>${new Date(h.at).toLocaleDateString("zh-CN")} ${esc(h.note)}</div>`).join("")}</details>` : ""}</li>`).join("")}</ul></section>`).join("");
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HAIZ 年轮 · ${esc(name)}</title>
<style>:root{color-scheme:light dark;--ink:#1f2421;--ink3:#7a807c;--paper:#f6f3ec;--line:#0001}@media(prefers-color-scheme:dark){:root{--ink:#e9ece8;--ink3:#9aa19c;--paper:#161917;--line:#fff1}}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.65 "Noto Serif SC","Songti SC",serif}main{max-width:760px;margin:0 auto;padding:40px 16px}
header{text-align:center}header svg{max-width:100%;height:auto;color:var(--ink)}h1{font-size:30px;margin:12px 0 4px}header p{color:var(--ink3);margin:0}
h2{font-size:19px;margin:36px 0 10px;border-bottom:.5px solid var(--line);padding-bottom:6px}h2 small{font-size:12px;color:var(--ink3);margin-left:10px;font-family:system-ui}
ul{list-style:none;padding:0;margin:0}li{padding:9px 0;border-bottom:.5px dashed var(--line)}li b{display:block}li span{font:12.5px system-ui;color:var(--ink3)}
li q{display:block;font-size:13px;color:var(--ink3);margin-top:3px}li.cancelled b{text-decoration:line-through;color:var(--ink3)}details{font:12px system-ui;color:var(--ink3)}
footer{margin:48px 0 0;font:12px system-ui;color:var(--ink3);text-align:center}@media print{details{display:none}}</style></head>
<body><main><header>${ringSvg(rs, 360)}<h1>${esc(name)}的年轮</h1><p>${rs.length ? `${rs[0].label} — ${rs[rs.length - 1].label} · ${s.items.length} 件事` : "还没有记录"}</p><p>每一圈是一个月，每一个点是一件做过、改过或取消的事。不是分数。</p></header>${months}
<footer>由 HAIZ 在本机生成 · ${new Date().toLocaleString("zh-CN")} · 只包含你自己的事项，不含任何他人的信息</footer></main></body></html>`;
}

export function archiveJson(): string {
  const s = getState();
  return JSON.stringify({ format: "haiz-archive", version: 1, exportedAt: new Date().toISOString(), identity: s.identity ? { name: s.identity.name } : null, items: s.items, lexicon: s.lexicon, profile: { memberships: s.profile.memberships, boarding: s.profile.boarding } }, null, 1);
}
