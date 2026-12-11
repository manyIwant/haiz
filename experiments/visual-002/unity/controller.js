// Wires one world to one set of words. Used by web.html and app.html alike.
import { makeStage } from "../directions/stage.js";
import { createWorld } from "./world.js";
import { panel, ICONS, NAMES } from "./ui.js";

export function mount({ canvas, pane, nav, labels, density, compact }) {
  const stage = makeStage(canvas, { bg: null, orbit: density === "web", shadow: 0.2 });
  if (!stage) return null;
  const W = createWorld(stage, { density });
  let effects = [];
  const render = () => { pane.innerHTML = panel(W.station, W.S, { compact, effects }); nav.querySelectorAll("[data-go]").forEach((b) => b.setAttribute("aria-current", b.dataset.go === W.station ? "page" : "false")); };
  nav.innerHTML = Object.keys(NAMES).filter((k) => !(compact && k === "overview")).map((k) => `<button type="button" data-go="${k}" aria-current="false">${ICONS[k]}<span>${NAMES[k]}</span></button>`).join("");
  nav.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) { effects = []; W.go(b.dataset.go); } });
  pane.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const id = b.dataset.id, A = W.A;
    ({
      prev: () => A.setNow(W.S.now - 1), next: () => A.setNow(W.S.now + 1),
      start: () => A.startFocus(), stop: () => A.stopFocus(),
      notify: () => { const n = A.notify(); if (n && n.slip && !W.S.focus.on) effects = [`通知落进墨池：${n.text}`, "这件事需要你决定，已变成一张条子放到「确认」"]; },
      confirm: () => { A.confirm(id); if (id === "s1") effects = ["盖印：物理实验改到周四第 6 节", "日程：周三第 8 节那块石头被搬走，换成芝麻白的「自习」", "历史：园石上多穿了一个孔（第 3 次改动）"]; else effects = ["盖印：" + W.S.slips.find((s) => s.id === id).text]; },
      decline: () => A.decline(id), revoke: () => { A.revoke(id); effects = ["撤销：条子上划了一道墨线，印还在", "历史：园石又多一个孔，撤销也是一次改动"]; },
    })[b.dataset.act]?.();
    render();
  });
  W.on((ev) => { if (ev.type !== "tick" || W.station === "focus" || W.station === "overview") render(); });
  // pinned labels: each function names itself in the world
  const pins = [
    ["schedule", () => W.points.slab(W.S.now), "ink", () => `现在 · ${W.S.periods[W.S.now].name}`],
    ["focus", () => W.points.inkstone(), "", () => (W.S.focus.on ? `研墨中 ${Math.floor(W.S.focus.minutes)} 分` : "砚 · 专注")],
    ["notify", () => W.points.pool(), "", () => `墨池 · ${W.S.pool.length} 条${W.S.held.length ? ` · 砚边 ${W.S.held.length}` : ""}`],
    ["history", () => W.points.rock(), "", () => `园石 · 改过 ${W.S.history.length} 次`],
  ];
  if (labels) pins.forEach(([st, get, cls, txt]) => {
    const el = document.createElement("div"); el.className = "lb " + cls; el.innerHTML = "<span></span>"; labels.appendChild(el);
    const show = () => W.station === "overview" || W.station === st || (density === "web" && (st === "notify" ? W.station === "focus" : false));
    W.anchor(el, () => (show() ? get() : null));
    W.on(() => { el.firstChild.textContent = txt(); });
    el.firstChild.textContent = txt();
  });
  // slip labels in the confirm station
  if (labels) {
    const slipPins = new Map();
    W.on(() => W.S.slips.forEach((s) => {
      if (!slipPins.has(s.id)) { const el = document.createElement("div"); el.className = "lb"; el.innerHTML = "<span></span>"; labels.appendChild(el); slipPins.set(s.id, el); W.anchor(el, () => (W.station === "confirm" && !compact ? W.points.slip(s.id) : null)); }
      const el = slipPins.get(s.id); el.className = "lb " + (s.state === "sealed" ? "cin" : ""); el.firstChild.textContent = { open: "待盖印", sealing: "…", sealed: "已盖印", revoked: "已撤销", declined: "没去" }[s.state];
    }));
  }
  // direct manipulation in the world: tap the inkstone to grind, the rock to read its history
  canvas.addEventListener("click", (e) => {
    const hit = stage.pick(e, [W.pickables.inkstone, W.pickables.rock]); if (!hit) return;
    let o = hit.object; while (o && o !== W.pickables.inkstone && o !== W.pickables.rock) o = o.parent;
    if (o === W.pickables.inkstone) { if (W.station !== "focus") W.go("focus"); else (W.S.focus.on ? W.A.stopFocus() : W.A.startFocus()); }
    if (o === W.pickables.rock) W.go("history");
  });
  W.on((ev) => { if (ev.type === "station") render(); });
  W.go("overview", 0); render();
  window.__haiz = { W, stage, render, setEffects: (e) => { effects = e; render(); } };
  return { W, stage };
}
