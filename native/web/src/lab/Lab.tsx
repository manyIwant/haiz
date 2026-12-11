/**
 * Substance · 设计实验室 (Design Lab). Four working reconstructions, each in its own box, none of them
 * wired into a production page. Every one follows the same path:
 *
 *   参考 → 复现 → 强化 → HAIZ
 *
 * and is driven by the one motion clock (kernel/motion), so the acceptance bench can slow, pause or
 * step any of them. Nothing here re-renders React per frame: geometry is written to the DOM directly.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clock, spring, stepS, settle, clamp, lerp, smoothstep, type Spring } from "../kernel/motion";
import { useConst, useTick, velocityTracker } from "../kernel/react";
import { todayCourses, mins, now as clockNow } from "../app/time";
import { useStore } from "../app/store";
import { currentTier, setTier, chosenTier, type Tier } from "../ui/tier";
import { springOf, pickStop, band, releaseDamping, DECEL_NORMAL } from "./gesture";
import "./lab.css";

const IMG = (n: string) => `./img/campus/${n}.jpg`;

export function Lab() {
  return (
    <div className="lab">
      <header className="lab-head" data-rv>
        <h1>设计实验室</h1>
        <p>每个实验都可以直接操作。参考 → 复现 → 强化 → 用在 HAIZ。这里的东西不会自动进入正式页面。</p>
      </header>
      <Material />
      <DayZoom />
      <Sheet />
      <Expand />
    </div>
  );
}

function Box({ n, title, refs, children, foot }: { n: string; title: string; refs: ReactNode; children: ReactNode; foot?: ReactNode }) {
  return (
    <section className="lab-box" data-rv>
      <div className="lab-k"><span className="t-num">{n}</span>{title}</div>
      <p className="lab-ref">{refs}</p>
      {children}
      {foot && <div className="lab-foot">{foot}</div>}
    </section>
  );
}

/* =====================================================================================
   01 材质 · three implementations of the same glass, over the same moving content
   ===================================================================================== */

/** A displacement map for a rounded rectangle: pixels inside the bezel are pulled along the inward
 *  normal, more strongly near the rim (a convex lens edge). R/G = 128 ± normal × strength. */
function lensMap(w: number, h: number, r: number, bezel: number): string {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const g = cv.getContext("2d")!;
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // signed distance to the rounded rect (negative inside)
    const qx = Math.abs(x + 0.5 - w / 2) - (w / 2 - r), qy = Math.abs(y + 0.5 - h / 2) - (h / 2 - r);
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
    const d = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
    const inside = -d;
    let nx = 0, ny = 0, a = 0;
    if (inside >= 0 && inside < bezel) {
      // outward normal from the gradient of the distance field
      const gx = qx > 0 && qy > 0 ? ox / (Math.hypot(ox, oy) || 1) : qx > qy ? 1 : 0;
      const gy = qx > 0 && qy > 0 ? oy / (Math.hypot(ox, oy) || 1) : qy >= qx ? 1 : 0;
      nx = gx * Math.sign(x + 0.5 - w / 2); ny = gy * Math.sign(y + 0.5 - h / 2);
      const u = 1 - inside / bezel; a = u * u * (3 - 2 * u); // smooth at the inner edge, strongest at the rim
    }
    const i = (y * w + x) * 4;
    img.data[i] = 128 - nx * a * 127; img.data[i + 1] = 128 - ny * a * 127; img.data[i + 2] = 128; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return cv.toDataURL();
}

/** backdrop-filter: url(#svg) renders only in Chromium-based engines (Chrome, Edge, Android WebView) */
const isChromium = typeof navigator !== "undefined" && /Chrome\//.test(navigator.userAgent);
type Bench = { p50: number; p95: number; drop: number; n: number };

function Material() {
  const [tier, setT] = useState<Tier>(() => currentTier() === "low" ? "low" : "standard");
  const [res, setRes] = useState<Partial<Record<Tier, Bench>>>({});
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState("");
  const W = 300, H = 64;
  useEffect(() => { setMap(lensMap(W, H, H / 2, 16)); }, []);
  const refraction = isChromium;

  async function run() {
    const el = scroller.current; if (!el || busy) return;
    setBusy(true);
    const iv: number[] = [];
    let last = performance.now(); const t0 = last; const max = el.scrollHeight - el.clientHeight;
    await new Promise<void>((done) => {
      const f = (t: number) => {
        iv.push(t - last); last = t;
        const u = (t - t0) / 3000;
        el.scrollTop = max * (0.5 - 0.5 * Math.cos(u * Math.PI * 4));
        if (u < 1) requestAnimationFrame(f); else done();
      };
      requestAnimationFrame(f);
    });
    const s = iv.slice(2).sort((a, b) => a - b);
    const q = (p: number) => +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1);
    const hz = 1000 / q(0.5);
    const drop = +(100 * s.filter((x) => x > 1.5 * (1000 / hz)).length / s.length).toFixed(1);
    setRes((r) => ({ ...r, [tier]: { p50: q(0.5), p95: q(0.95), drop, n: s.length } }));
    setBusy(false);
  }

  return (
    <Box n="01" title="玻璃 · 同一块玻璃的三种做法"
      refs={<>参考：Apple「Meet Liquid Glass」（WWDC25）讲玻璃靠<b>折射</b>而不是模糊，边缘集中光线；HIG Materials：玻璃只属于导航层，不进内容层，少用。本仓库参考视频 Code XR（磨砂玻璃仪表盘）。</>}
      foot={<>
        <table className="lab-tab"><thead><tr><th /><th>p50 帧</th><th>p95 帧</th><th>掉帧</th></tr></thead><tbody>
          {(["high", "standard", "low"] as Tier[]).map((k) => <tr key={k} className={k === tier ? "is-on" : ""}><td>{TIER_CN[k]}</td>{res[k] ? <><td className="t-num">{res[k]!.p50} ms</td><td className="t-num">{res[k]!.p95} ms</td><td className="t-num">{res[k]!.drop}%</td></> : <td colSpan={3} className="lab-dim">还没测</td>}</tr>)}
        </tbody></table>
        <p className="lab-dim">在你的手机上分别切换三档，各按一次「滚动 3 秒并测量」。这里测的是页面拿到的帧间隔，不是 GPU 时间；真机的渲染线程时间请用性能面板。</p>
      </>}>
      <div className="seg" role="tablist">
        {(["high", "standard", "low"] as Tier[]).map((k) => <button key={k} type="button" role="tab" aria-selected={tier === k} className={tier === k ? "is-on" : ""} onClick={() => setT(k)}>{TIER_CN[k]}</button>)}
      </div>
      <div className="mat-stage">
        <div className="mat-scroll" ref={scroller}>
          {["campus_library", "campus_fengqitang", "campus_playground", "campus_yihao", "campus_taihushi"].map((n, i) => (
            <figure key={n}><img src={IMG(n)} alt="" loading="lazy" decoding="async" /><figcaption>{["图书馆期中周延长开放至 21:30", "凤岐堂 · 周五下午艺术节彩排", "校运会检录处设在田径场东侧", "一号教学楼 302 · 第 4 节物理", "太湖石旁的读书角"][i]}</figcaption></figure>
          ))}
        </div>
        <div ref={pill} className={"mat-pill mat-pill--" + tier + (tier === "high" && !refraction ? " is-fallback" : "")} style={{ width: W, height: H }}>
          <span>今日</span><span>学习</span><span className="is-on">校园</span><span>我</span>
        </div>
        {map && (
          <svg className="mat-defs" width="0" height="0" aria-hidden="true">
            <filter id="haiz-lens" x="0" y="0" width={W} height={H} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
              <feImage href={map} x="0" y="0" width={W} height={H} result="map" preserveAspectRatio="none" />
              <feGaussianBlur in="SourceGraphic" stdDeviation="1.2" result="soft" />
              <feDisplacementMap in="soft" in2="map" scale="38" xChannelSelector="R" yChannelSelector="G" />
            </filter>
          </svg>
        )}
      </div>
      <div className="lab-row">
        <button type="button" className="btn" disabled={busy} onClick={run}>{busy ? "测量中…" : "滚动 3 秒并测量"}</button>
        <span className="lab-dim">{TIER_NOTE[tier]}{tier === "high" && !refraction ? " 这个浏览器不支持背景折射，已退回标准做法。" : ""}</span>
      </div>
      <div className="lab-row">
        <span className="lab-dim">整个 App 当前：{TIER_CN[currentTier()]}{chosenTier() ? "（你选的）" : "（按设备）"}</span>
        <button type="button" className="link" onClick={() => { setTier(tier); setRes((r) => ({ ...r })); }}>把 App 设为「{TIER_CN[tier]}」</button>
        {chosenTier() && <button type="button" className="link" onClick={() => { setTier(null); setRes((r) => ({ ...r })); }}>恢复按设备</button>}
      </div>
    </Box>
  );
}
const TIER_CN: Record<Tier, string> = { high: "光学", standard: "标准", low: "低配" };
const TIER_NOTE: Record<Tier, string> = {
  high: "边缘 16 px 是透镜：背后的图像沿边缘法线被拉开，中间几乎不动，再叠一层很轻的模糊。",
  standard: "现在 App 底栏的做法：22 px 模糊 + 饱和度。",
  low: "不读背后的像素：同样的颜色、边线和阴影，只是不透明。",
};

/* =====================================================================================
   02 日程 · pinch the hours: density that follows the fingers
   ===================================================================================== */
function DayZoom() {
  const items = useStore((s) => s.items);
  const box = useRef<HTMLDivElement>(null);
  const col = useRef<HTMLDivElement>(null);
  const st = useConst(() => ({ hp: spring(64, springOf(1, 0.32)), anchorMin: 0, anchorY: 0, pinch: null as null | { d0: number; hp0: number }, pts: new Map<number, { x: number; y: number }>() }));
  const [level, setLevel] = useState(1);
  const t = clockNow();
  const start = 7 * 60, end = 22 * 60;
  const courses = todayCourses();
  const day0 = new Date(t); day0.setHours(0, 0, 0, 0);
  const tasks = useMemo(() => items.filter((i) => (i.status === "active" || i.status === "done") && i.when?.start && i.when.precision === "minute" && new Date(i.when.start).toDateString() === t.toDateString()), [items]);
  const nowMin = t.getHours() * 60 + t.getMinutes();

  const write = () => {
    const c = col.current, b = box.current; if (!c || !b) return;
    const hp = st.hp.x;
    c.style.setProperty("--hp", hp.toFixed(2) + "px");
    // keep the minute under the fingers where it was
    if (st.pinch || st.hp.x !== st.hp.t) b.scrollTop = ((st.anchorMin - start) * hp) / 60 - st.anchorY;
    const lv = hp < 44 ? 0 : hp < 96 ? 1 : 2;
    if (c.dataset.lv !== String(lv)) { c.dataset.lv = String(lv); setLevel(lv); }
  };
  useTick((dt) => { const m = stepS(st.hp, dt); write(); return m; });
  useEffect(() => { write(); const b = box.current; if (b) b.scrollTop = Math.max(0, ((nowMin - start) * st.hp.x) / 60 - 80); }, []);

  const zoomTo = (hp: number, yInBox?: number) => {
    const b = box.current!; const y = yInBox ?? b.clientHeight / 2;
    st.anchorY = y; st.anchorMin = start + ((b.scrollTop + y) * 60) / st.hp.x;
    st.hp.t = clamp(hp, 28, 180); clock.wake();
  };
  const onDown = (e: React.PointerEvent) => {
    st.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (st.pts.size === 2) {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      const [a, c] = [...st.pts.values()];
      const r = box.current!.getBoundingClientRect();
      const my = (a.y + c.y) / 2 - r.top;
      st.anchorY = my; st.anchorMin = start + ((box.current!.scrollTop + my) * 60) / st.hp.x;
      st.pinch = { d0: Math.abs(a.y - c.y) || 1, hp0: st.hp.x };
    }
  };
  const onMove = (e: React.PointerEvent) => {
    if (!st.pts.has(e.pointerId)) return;
    st.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (st.pinch && st.pts.size === 2) {
      const [a, c] = [...st.pts.values()];
      // 1:1 while the fingers are down: no spring between the fingers and the hours
      settle(st.hp, clamp(st.pinch.hp0 * (Math.abs(a.y - c.y) || 1) / st.pinch.d0, 24, 200));
      write();
    }
  };
  const onUp = (e: React.PointerEvent) => {
    st.pts.delete(e.pointerId);
    if (st.pinch && st.pts.size < 2) { st.pinch = null; st.hp.t = clamp(st.hp.x, 28, 180); clock.wake(); }
  };
  const onWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const r = box.current!.getBoundingClientRect();
    zoomTo(st.hp.t * Math.exp(-e.deltaY / 240), e.clientY - r.top);
  };
  useEffect(() => {
    // React's wheel listener is passive; a pinch on a trackpad arrives as ctrl+wheel and must be cancelable
    const b = box.current; if (!b) return;
    const f = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) e.preventDefault(); };
    b.addEventListener("wheel", f, { passive: false });
    return () => b.removeEventListener("wheel", f);
  }, []);

  const top = (m: number) => `calc(${(m - start) / 60} * var(--hp))`;
  return (
    <Box n="02" title="日程 · 两指捏合，一天的密度跟着手指走"
      refs={<>参考：Apple 日历的日视图——时间是真实比例，当前时间是一条贯穿的红线、时间写在左侧刻度里；捏合时手指下的那一刻保持不动，放大后才显示更多字段。HAIZ：课是背景，要交的东西钉在时间轴上，现在用灯色。</>}
      foot={<p className="lab-dim">两指在时间轴上捏合（电脑上按住 Ctrl 滚动）。三档细节：缩小只剩科目，正常显示地点，放大显示课题和老师。</p>}>
      <div className="seg" role="tablist">
        {[[36, "一天"], [64, "标准"], [130, "细看"]].map(([hp, l], i) => <button key={i} type="button" className={level === i ? "is-on" : ""} onClick={() => zoomTo(hp as number)}>{l}</button>)}
      </div>
      <div className="dz" ref={box} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel}>
        <div className="dz-col" ref={col} data-lv="1" style={{ height: `calc(${(end - start) / 60} * var(--hp, 64px))` }}>
          {Array.from({ length: (end - start) / 60 + 1 }, (_, i) => <div key={i} className="dz-hr" style={{ top: top(start + i * 60) }}><span className="t-num">{String(7 + i).padStart(2, "0")}:00</span></div>)}
          {courses.map((c) => {
            const s = mins(c.start), e = mins(c.end);
            const st2 = e <= nowMin ? " is-past" : s <= nowMin ? " is-now" : "";
            return (
              <div key={c.n} className={"dz-ev" + st2} style={{ top: top(s), height: `calc(${(e - s) / 60} * var(--hp) - 2px)` }}>
                <b>{c.subject}</b><span className="dz-l1">{c.building === "一号教学楼" && c.room === "302" ? "本班" : c.room}</span><span className="dz-l2">{c.topic ?? ""}{c.teacher ? ` · ${c.teacher}` : ""}</span>
              </div>
            );
          })}
          {tasks.map((it) => { const d = new Date(it.when!.start!); const m = d.getHours() * 60 + d.getMinutes(); return (
            <div key={it.id} className={"dz-pin" + (it.status === "done" ? " is-done" : "")} style={{ top: top(m) }}><i /><span className="t-num">{d.toTimeString().slice(0, 5)}</span><b>{it.title}</b></div>
          ); })}
          {nowMin >= start && nowMin <= end && <div className="dz-now" style={{ top: top(nowMin) }}><span className="t-num">{t.toTimeString().slice(0, 5)}</span><i /></div>}
        </div>
      </div>
    </Box>
  );
}

/* =====================================================================================
   03 面板 · a sheet you can throw, catch mid-flight and pull past its end
   ===================================================================================== */
const PLACES = [
  ["图书馆", "期中周开放至 21:30", "campus_library"], ["一号教学楼", "高二（3）班 302", "campus_yihao"], ["科技楼", "机房 3 · 天台", "campus_keji"],
  ["凤岐堂", "艺术节彩排 周五 16:10", "campus_fengqitang"], ["田径场", "校运会检录处", "campus_playground"], ["第一食堂", "午餐 11:50–12:40", "campus_canteen1"],
  ["太湖石", "读书角", "campus_taihushi"], ["砚池", "", "campus_yanchi"],
] as const;

function Sheet() {
  const stage = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const read = useRef<HTMLSpanElement>(null);
  const st = useConst(() => ({ y: spring(0, springOf(1, 0.42)) as Spring, h: 520, stops: [0, 0, 0] as number[], drag: null as null | { y0: number; s0: number; id: number }, vt: velocityTracker(), last: "" }));
  const layout = () => {
    const h = stage.current?.clientHeight ?? 520; st.h = h;
    st.stops = [16, Math.round(h * 0.5), h - 92]; // full, half, peek (y of the sheet's top edge)
  };
  const paint = () => {
    const el = sheet.current; if (!el) return;
    const y = st.y.x;
    el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
    const u = 1 - clamp((y - st.stops[0]) / (st.stops[2] - st.stops[0]), 0, 1);
    stage.current!.style.setProperty("--open", u.toFixed(3));
  };
  useEffect(() => { layout(); settle(st.y, st.stops[1]); paint(); }, []);
  useTick((dt) => { if (st.drag) return false; const m = stepS(st.y, dt); paint(); return m; });

  const down = (e: React.PointerEvent) => {
    const tgt = e.target as HTMLElement;
    const list = sheet.current!.querySelector(".sh-list") as HTMLElement;
    // the list scrolls on its own once the sheet is fully open and the list is not at its top
    if (list.contains(tgt) && Math.abs(st.y.x - st.stops[0]) < 1 && list.scrollTop > 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    // catch it where it is, with no jump: the spring stops at its current position
    st.drag = { y0: e.clientY, s0: st.y.x, id: e.pointerId };
    st.vt.reset(); st.vt.sample(0, e.clientY);
    st.y.v = 0;
  };
  const move = (e: React.PointerEvent) => {
    if (!st.drag || e.pointerId !== st.drag.id) return;
    st.vt.sample(0, e.clientY);
    const raw = st.drag.s0 + (e.clientY - st.drag.y0);
    st.y.x = band(raw, st.stops[0], st.stops[2], st.h);
    paint();
  };
  const up = (e: React.PointerEvent) => {
    if (!st.drag || e.pointerId !== st.drag.id) return;
    st.drag = null;
    const v = st.vt.vy * 1000; // px/s
    const target = pickStop(st.stops, st.y.x, v, DECEL_NORMAL);
    const toward = Math.sign(target - st.y.x) === Math.sign(v);
    Object.assign(st.y, springOf(releaseDamping(v, toward), 0.42));
    st.y.t = target; st.y.v = v; // hand the finger's velocity to the spring
    st.last = `松手 ${Math.round(v)} px/s → ${["全开", "一半", "收起"][st.stops.indexOf(target)]}`;
    if (read.current) read.current.textContent = st.last;
    clock.wake();
  };

  return (
    <Box n="03" title="面板 · 能扔、能半路接住、能拉过头"
      refs={<>参考：Apple 地图的可拖动面板（三个停靠位）；WWDC18「Designing Fluid Interfaces」：按投影位置选停靠点（速度 × 减速率 0.998），弹簧用阻尼和响应描述，任何时候都能抓住并改方向，越界用橡皮筋。</>}
      foot={<p className="lab-dim"><span ref={read}>拖动面板上沿或列表。快速一甩会越过最近的停靠位；动画途中按住会停在手指下。</span></p>}>
      <div className="sh-stage" ref={stage}>
        <img className="sh-map" src={IMG("campus_sanhao_sihao")} alt="" loading="lazy" decoding="async" />
        <div className="sh-scrim" />
        <div className="sh" ref={sheet} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div className="sh-grab" aria-hidden="true" />
          <div className="sh-search">搜索校园地点</div>
          <ul className="sh-list">
            {PLACES.map(([n, d, img]) => <li key={n}><img src={IMG(img)} alt="" loading="lazy" decoding="async" /><span><b>{n}</b>{d && <small>{d}</small>}</span></li>)}
          </ul>
        </div>
      </div>
    </Box>
  );
}

/* =====================================================================================
   04 展开 · one object travels from the grid to its page, and can be sent back mid-way
   ===================================================================================== */
const TILES = [
  ["campus_library", "图书馆期中周延长开放", "图书馆二楼阅览室开放时间延长至 21:30。请保持安静，离开时带走个人物品。"],
  ["campus_playground", "校运会项目报名", "每人限报两项个人项目和一项集体项目，检录处设在田径场东侧。"],
  ["campus_fengqitang", "艺术节节目征集", "声乐、器乐、舞蹈、戏剧与原创作品均可报名，初审在艺术教育活动中心。"],
  ["campus_keji", "双子座流星雨观测", "天文社周四 20:00 在科技楼天台观测，需要望远镜请在申请表中注明。"],
  ["campus_yanchi", "砚池石刻拓印", "周六上午美术组带队，名额 20 人。"],
  ["campus_taihushi", "读书角换书", "带一本，换一本。"],
] as const;

function Expand() {
  const grid = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<number | null>(null);
  const st = useConst(() => ({ p: spring(0, springOf(1, 0.38)), from: null as DOMRect | null, drag: null as null | { y0: number; x0: number; id: number }, dy: spring(0, springOf(1, 0.3)), dx: spring(0, springOf(1, 0.3)), vt: velocityTracker(), idx: -1 }));

  const frame = () => {
    const h = hero.current, pg = page.current, g = grid.current;
    if (!h || !pg || !g || !st.from) return;
    const stageR = g.parentElement!.getBoundingClientRect();
    const F = { x: 0, y: 0, w: stageR.width, h: Math.round(stageR.width * 0.62) };
    const T = { x: st.from.left - stageR.left, y: st.from.top - stageR.top, w: st.from.width, h: st.from.height };
    const p = st.p.x;
    // while dragged, the page shrinks with the finger and follows it
    const pull = clamp(st.dy.x / 600, 0, 1);
    const k = 1 - pull * 0.45;
    const r = { x: lerp(T.x, F.x, p), y: lerp(T.y, F.y, p), w: lerp(T.w, F.w, p) * (p > 0.999 || st.drag ? k : 1), h: lerp(T.h, F.h, p) * (p > 0.999 || st.drag ? k : 1) };
    if (st.drag || st.dy.x || st.dx.x) { r.x += st.dx.x + (F.w - r.w) / 2 * (1 - (1 - p)); r.y += st.dy.x * 0.9; }
    // aspect-fill: scale the full-size hero uniformly, then crop it to the travelling rectangle
    const s = Math.max(r.w / F.w, r.h / F.h);
    const sw = F.w * s, sh = F.h * s;
    const ix = (sw - r.w) / 2 / s, iy = (sh - r.h) / 2 / s;
    const rad = lerp(10, 0, p) + pull * 18;
    h.style.width = F.w + "px"; h.style.height = F.h + "px";
    h.style.transform = `translate3d(${(r.x + r.w / 2 - sw / 2).toFixed(2)}px, ${(r.y + r.h / 2 - sh / 2).toFixed(2)}px, 0) scale(${s.toFixed(4)})`;
    h.style.clipPath = `inset(${iy.toFixed(2)}px ${ix.toFixed(2)}px round ${(rad / s).toFixed(2)}px)`;
    const vis = smoothstep(0.55, 1, p) * (1 - pull * 1.6);
    pg.style.opacity = clamp(vis, 0, 1).toFixed(3);
    pg.style.transform = `translate3d(${st.dx.x.toFixed(1)}px, ${(F.h + st.dy.x * 0.9 + (1 - p) * 24).toFixed(1)}px, 0)`;
    g.style.setProperty("--dim", clamp(p * (1 - pull), 0, 1).toFixed(3));
    const tile = g.children[st.idx] as HTMLElement | undefined;
    if (tile) tile.style.visibility = p > 0.001 || st.drag ? "hidden" : "";
  };
  useTick((dt) => {
    if (st.drag) { frame(); return false; }
    const a = stepS(st.p, dt), b = stepS(st.dy, dt), c = stepS(st.dx, dt);
    frame();
    if (!a && st.p.t === 0 && st.p.x === 0 && sel !== null) { setSel(null); const tile = grid.current?.children[st.idx] as HTMLElement | undefined; if (tile) tile.style.visibility = ""; }
    return a || b || c;
  });

  const openAt = (i: number, el: HTMLElement) => {
    if (sel !== null && st.idx === i) {
      // a second tap while it travels sends it back from wherever it is, keeping its speed
      st.p.t = st.p.t === 1 ? 0 : 1; clock.wake(); return;
    }
    st.idx = i; st.from = el.getBoundingClientRect();
    settle(st.p, 0); settle(st.dy, 0); settle(st.dx, 0);
    setSel(i);
    st.p.t = 1; clock.wake();
  };
  const close = () => { st.from = (grid.current!.children[st.idx] as HTMLElement).getBoundingClientRect(); st.p.t = 0; settle(st.dy, st.dy.x); st.dy.t = 0; st.dx.t = 0; clock.wake(); };

  const down = (e: React.PointerEvent) => {
    if (sel === null) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    st.drag = { y0: e.clientY - st.dy.x, x0: e.clientX - st.dx.x, id: e.pointerId };
    st.vt.reset(); st.vt.sample(e.clientX, e.clientY);
    st.from = (grid.current!.children[st.idx] as HTMLElement).getBoundingClientRect();
    // catch it mid-flight: the page holds where it is
    st.p.v = 0;
  };
  const move = (e: React.PointerEvent) => {
    if (!st.drag || e.pointerId !== st.drag.id) return;
    st.vt.sample(e.clientX, e.clientY);
    const dy = e.clientY - st.drag.y0;
    st.dy.x = dy > 0 ? dy : -Math.sqrt(-dy) * 3; // up is resisted
    st.dx.x = (e.clientX - st.drag.x0) * 0.6;
    frame();
  };
  const up = (e: React.PointerEvent) => {
    if (!st.drag || e.pointerId !== st.drag.id) return;
    const moved = Math.abs(st.dy.x) + Math.abs(st.dx.x);
    st.drag = null;
    const v = st.vt.vy * 1000;
    if (moved < 6) { if (st.p.x > 0.98) close(); else { st.p.t = st.p.t ? 0 : 1; clock.wake(); } return; }
    const end = st.dy.x + v * 0.18;
    if (end > 110) { st.p.v = -Math.max(0, v) / 600; st.dy.v = v; close(); }
    else { st.dy.t = 0; st.dx.t = 0; st.dy.v = v; st.p.t = 1; clock.wake(); }
  };

  const cur = sel !== null ? TILES[sel] : null;
  return (
    <Box n="04" title="展开 · 同一个东西从格子走到它自己的页面"
      refs={<>参考：Apple 照片的网格 ⇄ 详情：图片在两处是同一个对象，裁切比例随路程变化；向下拖动时图片跟手缩小，松手按速度决定回去还是留下。HAIZ：校园通知的图片从格子展开成正文页。</>}
      foot={<p className="lab-dim">点一张图展开；途中再点一次会从当前位置原路返回。展开后向下拖，跟手缩小，甩一下就回到格子。</p>}>
      <div className="ex-stage">
        <div className="ex-grid" ref={grid}>
          {TILES.map(([img, title], i) => (
            <button key={img} type="button" className="ex-tile" onClick={(e) => openAt(i, e.currentTarget)} aria-label={title}>
              <img src={IMG(img)} alt="" loading="lazy" decoding="async" />
              <span>{title}</span>
            </button>
          ))}
        </div>
        {cur && (
          <div className="ex-layer" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            <div className="ex-hero" ref={hero}><img src={IMG(cur[0])} alt="" decoding="async" /></div>
            <div className="ex-page" ref={page}><h3>{cur[1]}</h3><p>{cur[2]}</p><button type="button" className="link" onClick={(e) => { e.stopPropagation(); close(); }}>收起</button></div>
          </div>
        )}
      </div>
    </Box>
  );
}
