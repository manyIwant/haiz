/**
 * 今日 · 下文 (experimental). The page answers one question first: what is the next thing, and how
 * long until it? That answer is the only large type on the screen; it develops in order (the
 * thing, then the time, then what it is) and its digits roll to the exact remaining time.
 * Everything else steps back by size, weight and space:
 *   - the rest of the next 36 hours, as one quiet list with sources and uncertainty marked;
 *   - messages waiting for a decision, as one line;
 *   - the day's lessons, as the datum timeline (a preview of Monday at the weekend, folded);
 *   - what has passed, compressed into hairline strata, never red.
 * Removed from 005: the greeting, the "去年今日" chip, the duplicated to-do and notice lists and the
 * campus photo card (they live on their own pages).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useStore, setState, updateItem, toast, addTask } from "../app/store";
import { go } from "../app/router";
import { todayCourses, schoolDay, nowMins, mins, dateLine, teachingWeek, now as clockNow } from "../app/time";
import { Check, Icon } from "../ui/controls";
import { digest, conflicts } from "../domain/views";
import { complete } from "../domain/ops";
import { fmtTime, WEEKDAY_CN } from "../intel/time";
import { ITEM_KIND_LABEL } from "../intel/types";
import { prevSeenAt } from "../identity/session";
import { contextNow } from "../services/intel";
import type { CampusItem, Profile } from "../domain/model";
import { Roll } from "../afterword/Roll";
import { Develop } from "../afterword/Develop";
import { SealMark, sealOf, Guess, When, uncertaintyNote, timeUnsettled, Chev } from "../afterword/certainty";
import { three, beatOn } from "../afterword/beat";
import { PostLine } from "../post/PostLine";
import "./pages.css";
import "./today.css";

const open = (id: string, el: Element) => setState({ inspector: { kind: "item", id, from: el.getBoundingClientRect() } });
const pad = (n: number) => String(n).padStart(2, "0");

/** re-render on the boundary that the visible digits change at (seconds under an hour, else minutes) */
function useNow(fine: boolean) {
  const [t, setT] = useState(() => clockNow());
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const n = clockNow();
      setT(n);
      const ms = fine ? 1000 - n.getMilliseconds() : 60000 - (n.getSeconds() * 1000 + n.getMilliseconds());
      id = window.setTimeout(tick, ms + 8);
    };
    const n = clockNow();
    id = window.setTimeout(tick, (fine ? 1000 - n.getMilliseconds() : 60000 - (n.getSeconds() * 1000 + n.getMilliseconds())) + 8);
    const vis = () => { if (!document.hidden) setT(clockNow()); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearTimeout(id); document.removeEventListener("visibilitychange", vis); };
  }, [fine]);
  return t;
}

/* ---------------- what is next ---------------- */
type Next =
  | { kind: "item"; item: CampusItem; at: number; label: string; why: string }
  | { kind: "course"; at: number; end: number; live: boolean; subject: string; topic?: string; place: string; label: string; n: number }
  | { kind: "return"; at: number; label: string }
  | { kind: "none" };

function nextReturn(p: Profile, t: Date): number | null {
  if (!p.boarding || !p.returnTime) return null;
  const [h, m] = p.returnTime.time.split(":").map(Number);
  const wd = p.returnTime.weekday % 7; // 7 → Sunday (0)
  const d = new Date(t.getFullYear(), t.getMonth(), t.getDate(), h, m);
  let add = (wd - t.getDay() + 7) % 7;
  if (add === 0 && d.getTime() <= t.getTime()) add = 7;
  d.setDate(d.getDate() + add);
  return d.getTime();
}
const startOf = (i: CampusItem) => (i.when?.start ? new Date(i.when.start).getTime() : Infinity);
const dueOf = (i: CampusItem) => {
  if (!i.when?.start) return Infinity;
  const s = new Date(i.when.start);
  if (i.when.precision === "day") { s.setHours(i.when.deadline ? 23 : 8, i.when.deadline ? 59 : 0); }
  return s.getTime();
};

export function pickNext(items: CampusItem[], profile: Profile, t: Date): Next {
  const ms = t.getTime();
  const ret = nextReturn(profile, t);
  const sd = schoolDay();
  const live = items.filter((i) => i.status === "active" && i.appliesToMe !== false && i.when?.start && i.when.precision !== "vague" && dueOf(i) > ms).sort((a, b) => dueOf(a) - dueOf(b));
  // on a school day, a lesson within the next 90 minutes (or the one in progress) is the next thing
  if (!sd.preview) {
    const n = nowMins();
    for (const c of todayCourses()) {
      const s = mins(c.start), e = mins(c.end);
      if (n >= s && n < e) { const base = new Date(t); base.setHours(0, 0, 0, 0); return { kind: "course", at: base.getTime() + e * 6e4, end: base.getTime() + e * 6e4, live: true, subject: c.subject, topic: c.topic, place: `${c.building} ${c.room}`, label: `第 ${c.n} 节 · ${c.start}–${c.end}`, n: c.n }; }
      if (n < s && s - n <= 90) {
        const base = new Date(t); base.setHours(0, 0, 0, 0);
        const first = live[0];
        if (!first || dueOf(first) > base.getTime() + s * 6e4) return { kind: "course", at: base.getTime() + s * 6e4, end: base.getTime() + e * 6e4, live: false, subject: c.subject, topic: c.topic, place: `${c.building} ${c.room}`, label: `第 ${c.n} 节 · ${c.start}`, n: c.n };
        break;
      }
    }
  }
  const first = live[0];
  if (first && (!ret || dueOf(first) <= ret)) {
    const why = ret && dueOf(first) <= ret && sd.preview ? "返校前" : dueOf(first) - ms < 36 * 36e5 ? "接下来" : "这周";
    return { kind: "item", item: first, at: dueOf(first), label: fmtTime(first.when, t), why };
  }
  if (ret) { const d = new Date(ret); return { kind: "return", at: ret, label: `周${WEEKDAY_CN[d.getDay()]} ${pad(d.getHours())}:${pad(d.getMinutes())} 返校` }; }
  if (first) return { kind: "item", item: first, at: dueOf(first), label: fmtTime(first.when, t), why: "接下来" };
  return { kind: "none" };
}

/** remaining time as the digits and the unit line under them */
function remaining(ms: number): { v: string; unit: string; fine: boolean } {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 3600) return { v: `${pad(Math.floor(s / 60))}:${pad(s % 60)}`, unit: "分 : 秒", fine: true };
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (h < 72) return { v: `${pad(h)}:${pad(m)}`, unit: "时 : 分", fine: false };
  const d = Math.floor(h / 24);
  return { v: `${d}`, unit: `天 ${h % 24} 小时`, fine: false };
}

export function Today({ phone }: { phone: boolean }) {
  const items = useStore((s) => s.items);
  const raws = useStore((s) => s.raws);
  const profile = useStore((s) => s.profile);
  const unread = useStore((s) => s.notices.filter((n) => n.unread).length);
  const [fine, setFine] = useState(false);
  const t = useNow(fine);
  const next = useMemo(() => pickNext(items, profile, t), [items, profile, t]);
  const rem = next.kind === "none" ? null : remaining(next.at - t.getTime());
  useEffect(() => { setFine(!!rem?.fine); }, [rem?.fine]);
  const d = useMemo(() => digest(items, raws, prevSeenAt, clockNow()), [items, raws]);
  const clash = useMemo(() => conflicts(items, contextNow().schedule).slice(0, 2), [items]);
  const heroId = next.kind === "item" ? next.item.id : null;
  const list = [...d.now, ...d.week].filter((i) => i.id !== heroId);
  const dl = dateLine(t);
  const sd = schoolDay();

  return (
    <div className="td">
      <div className="td-date" data-rv>{dl.md} · {dl.wd} · 第 {teachingWeek(t)} 周</div>

      <Hero next={next} rem={rem} phone={phone} />

      {d.review.length > 0 && (
        <button type="button" className="td-review" data-rv onClick={(e) => go("inbox", e.currentTarget)}>
          <b className="t-num">{d.review.length}</b>
          <span>条新消息待确认<small>{d.review.slice(0, 2).map((r) => r.result!.items[0]?.title ?? r.text.slice(0, 10)).join("、")}{d.review.length > 2 ? "…" : ""}</small></span>
          <Chev size={16} />
        </button>
      )}

      <PostLine />

      {d.changes.length > 0 && (
        <section className="td-sec" data-rv aria-label="有变化">
          <h2 className="td-h">有变化</h2>
          <ul className="td-changes">
            {d.changes.slice(0, 3).map(({ item, entry }) => (
              <li key={entry.id}><button type="button" onClick={(e) => open(item.id, e.currentTarget)}>
                <b>{item.title}</b><span>{entry.op === "cancel" || entry.op === "retract" ? "取消了" : entry.note}</span>
              </button></li>
            ))}
          </ul>
        </section>
      )}
      {clash.length > 0 && <p className="td-clash" data-rv>{clash.map((c, i) => <span key={i}>「{c.a.title}」{c.b ? `和「${c.b.title}」` : ""}{c.why}</span>)}</p>}

      <div className="td-grid">
        <section className="td-sec" data-rv aria-label="接下来">
          <h2 className="td-h">{sd.preview && profile.boarding ? "返校前后" : "接下来"}<span className="td-h-n t-num">{list.length || ""}</span></h2>
          <UpList list={list} />
          <QuickAdd />
          {d.bring.length > 0 && (
            <p className="td-bring"><span>{sd.preview && profile.boarding ? "返校记得带" : "明天带上"}</span>{[...new Set(d.bring.flatMap((b) => b.things))].slice(0, 8).map((x) => <em key={x}>{x}</em>)}</p>
          )}
          <Strata passed={d.passed} undated={d.undated} />
        </section>

        <section className="td-sec td-lessons" data-rv aria-label="课程">
          <Lessons preview={sd.preview} />
          {unread > 0 && <button type="button" className="td-notice" onClick={(e) => go("campus/notice", e.currentTarget)}><i />{unread} 条未读通知<Chev size={14} /></button>}
        </section>
      </div>
    </div>
  );
}

/* ---------------- the hero ---------------- */
function Hero({ next, rem, phone }: { next: Next; rem: ReturnType<typeof remaining> | null; phone: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = next.kind === "item" ? next.item.id : next.kind;
  // the hero sinks slower than the page when scrolled: the one big number stays a moment longer
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const f = () => { raf = 0; const y = Math.min(260, window.scrollY); el.style.transform = y > 0 ? `translate3d(0, ${(y * 0.32).toFixed(1)}px, 0)` : ""; el.style.opacity = y > 0 ? String(Math.max(0.25, 1 - y / 420)) : ""; };
    const on = () => { if (!raf) raf = requestAnimationFrame(f); };
    window.addEventListener("scroll", on, { passive: true });
    return () => { window.removeEventListener("scroll", on); cancelAnimationFrame(raf); };
  }, []);
  if (next.kind === "none") {
    return (
      <Develop as="header" className="hero2 hero2--calm" play={key}>
        <h1 className="hero2-t" data-dev="0">接下来没有安排</h1>
        <p className="hero2-m" data-dev="1">收到通知时，粘贴或分享给 HAIZ，确认后会出现在这里</p>
        <button type="button" className="hero2-act" data-dev="2" onClick={(e) => go("inbox", e.currentTarget)}>去收件</button>
      </Develop>
    );
  }
  const it = next.kind === "item" ? next.item : null;
  const note = it ? uncertaintyNote(it) : null;
  const kicker = next.kind === "item" ? next.why : next.kind === "course" ? (next.live ? "正在上课" : "下一节") : "返校";
  const title = next.kind === "item" ? next.item.title : next.kind === "course" ? next.subject : "回到学校";
  const sub = next.kind === "item"
    ? <>{<When w={it!.when} text={next.label} />}{[ITEM_KIND_LABEL[it!.kind], it!.place, it!.recipient && `交给${it!.recipient}`].filter(Boolean).map((x) => <span key={x as string}>&nbsp;·&nbsp;{x}</span>)}<SealMark seal={sealOf(it!)} /></>
    : next.kind === "course" ? <>{next.label} · {next.place}{next.topic ? ` · ${next.topic}` : ""}</> : <>{next.label}</>;
  const unitLead = next.kind === "item" ? (it!.when?.deadline ? "距截止" : "距开始") : next.kind === "course" ? (next.live ? "距下课" : "距上课") : "距返校";
  const onOpen = (e: React.MouseEvent<HTMLElement>) => {
    if (it) open(it.id, e.currentTarget);
    else if (next.kind === "course") setState({ inspector: { kind: "course", id: String(next.n), from: e.currentTarget.getBoundingClientRect() } });
  };
  return (
    <div ref={ref} className="hero2-wrap">
      <Develop as="header" className={"hero2" + (next.kind === "course" && next.live ? " is-live" : "")} play={key}>
        <div className="hero2-k" data-dev="0"><i />{kicker}</div>
        <button type="button" className="hero2-t" data-dev="0" onClick={onOpen}>{title}</button>
        <div className="hero2-num" data-dev="1" onClick={onOpen}>
          <Roll value={rem!.v} className="hero2-roll" delay={160} label={`${unitLead} ${rem!.v.replace(":", " ")} ${rem!.unit}`} />
          <span className="hero2-unit"><span>{unitLead}</span><span className="t-num">{rem!.unit}</span></span>
        </div>
        <p className="hero2-m" data-dev="2">{sub}</p>
        {note && <p className="unsure-note" data-dev="3">{note}</p>}
        {it && !phone && <div className="hero2-acts" data-dev="3"><button type="button" className="hero2-act" onClick={(e) => { beatOn(e.currentTarget.closest(".hero2")); three(); updateItem(it.id, (x) => complete(x, true)); toast("完成了一项", { tone: "lit" }); }}>完成</button><button type="button" className="hero2-act hero2-act--sec" onClick={onOpen}>详情</button></div>}
      </Develop>
    </div>
  );
}

/* ---------------- the quiet list ---------------- */
function UpList({ list }: { list: CampusItem[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 6);
  const t = clockNow();
  if (!list.length) return <p className="td-empty">36 小时内没有别的安排</p>;
  return (
    <>
      <ol className="up">
        {shown.map((it) => {
          const done = it.status === "done";
          const unsure = timeUnsettled(it.when) || it.origin.when === "inferred";
          const s = it.when?.start ? new Date(it.when.start) : null;
          const far = s && s.getTime() - t.getTime() > 36 * 36e5;
          return (
            <li key={it.id} className={"up-row" + (done ? " is-done" : "")}>
              <Check checked={done} onChange={() => { const el = document.querySelector(`[data-up="${it.id}"]`); if (!done) { beatOn(el); three(); } updateItem(it.id, (x) => complete(x, !done)); }} label={it.title} />
              <button type="button" className="up-b" data-up={it.id} onClick={(e) => open(it.id, e.currentTarget)}>
                <WhenCell it={it} t={t} far={!!far} />
                <span className="up-main"><b>{it.title}</b><small>{[ITEM_KIND_LABEL[it.kind], it.place, it.recipient && `交给${it.recipient}`].filter(Boolean).join(" · ")}{unsure ? " · 时间待核对" : ""}</small></span>
                <SealMark seal={sealOf(it)} />
              </button>
            </li>
          );
        })}
      </ol>
      {list.length > 6 && <button type="button" className="td-more" onClick={() => setAll((v) => !v)}>{all ? "收起" : `另外 ${list.length - 6} 项`}</button>}
    </>
  );
}

/** the time column: the day on top (omitted for today), the clock time below; a deadline says 前 */
function WhenCell({ it, t, far }: { it: CampusItem; t: Date; far: boolean }) {
  const w = it.when;
  if (!w?.start || w.precision === "vague") return <span className="up-when"><When w={w} text={w?.label || "未定"} /></span>;
  const full = fmtTime(w, t);
  const m = full.match(/^(\S+)(?: (\d{2}:\d{2}(?:–\d{2}:\d{2})?))?( 前)?/);
  const day = m?.[1] ?? full, tm = m?.[2] ?? "", dl = m?.[3] ? "前" : "";
  const s = new Date(w.start);
  const top = far ? `周${WEEKDAY_CN[s.getDay()]}` : day === "今天" ? "" : day;
  return (
    <span className="up-when t-num">
      {top && <small>{top}</small>}
      <Guess guessed={it.origin.when === "inferred"}>{tm || (top ? "" : day)}{tm && dl}{!tm && dl ? "截止" : ""}</Guess>
    </span>
  );
}

function QuickAdd() {
  const [v, setV] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const f = () => { input.current?.focus(); input.current?.scrollIntoView({ block: "center", behavior: "smooth" }); };
    window.addEventListener("haiz:quickadd", f);
    return () => window.removeEventListener("haiz:quickadd", f);
  }, []);
  return (
    <label className="td-add">
      <Icon kind="plus" size={16} />
      <input ref={input} value={v} placeholder="记一件事" aria-label="添加待办" onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && v.trim()) { addTask(v.trim()); setV(""); toast("已加入"); } }} />
    </label>
  );
}

/** the past is compressed: one hairline per item, denser as there are more; tap to unfold */
function Strata({ passed, undated }: { passed: CampusItem[]; undated: CampusItem[] }) {
  const [openP, setOpenP] = useState(false);
  if (!passed.length && !undated.length) return null;
  return (
    <div className="strata">
      {undated.length > 0 && <button type="button" className="strata-row" onClick={(e) => open(undated[0].id, e.currentTarget)}><span className="fog">{undated.length} 项没有写时间</span><small>点开补上</small></button>}
      {passed.length > 0 && (
        <button type="button" className="strata-row" aria-expanded={openP} onClick={() => setOpenP((v) => !v)}>
          <span className="strata-lines" aria-hidden="true">{passed.slice(0, 12).map((_, i) => <i key={i} style={{ opacity: 1 - i * 0.07 }} />)}</span>
          <span>{passed.length} 项已过时间</span><small>{openP ? "收起" : "完成或改期"}</small>
        </button>
      )}
      {openP && <ul className="strata-list">{passed.map((it) => <li key={it.id}><button type="button" onClick={(e) => open(it.id, e.currentTarget)}><span className="t-num">{it.when ? fmtTime(it.when) : ""}</span>{it.title}</button></li>)}</ul>}
    </div>
  );
}

/* ---------------- lessons: the datum timeline (kept from 005), folded at the weekend ---------------- */
function Lessons({ preview }: { preview: boolean }) {
  const [unfold, setUnfold] = useState(!preview);
  const list = todayCourses();
  if (!unfold) {
    return (
      <>
        <h2 className="td-h">周一的课</h2>
        <button type="button" className="td-fold" onClick={() => setUnfold(true)}>
          <span className="t-num">{list.length} 节</span><span>{list[0].start} {list[0].subject} 起 · {list.map((c) => c.subject).slice(0, 4).join(" ")}…</span><Chev size={14} />
        </button>
      </>
    );
  }
  return (
    <>
      <h2 className="td-h">{preview ? "周一的课" : "今天的课"}<button type="button" className="link td-h-a" onClick={(e) => go("schedule", e.currentTarget)}>本周</button></h2>
      <Timeline preview={preview} />
    </>
  );
}

function Timeline({ preview }: { preview: boolean }) {
  const list = todayCourses();
  const box = useRef<HTMLOListElement>(null);
  const [now, setNow] = useState(nowMins());
  const [nowY, setNowY] = useState<number | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(nowMins()), 20000); return () => clearInterval(t); }, []);
  const measure = () => {
    const ol = box.current;
    if (preview || !ol) { setNowY(null); return; }
    const top0 = ol.getBoundingClientRect().top;
    const rows = [...ol.querySelectorAll<HTMLElement>(".tl-row")].map((r) => { const b = r.getBoundingClientRect(); return { top: b.top - top0, bottom: b.bottom - top0 }; });
    let y: number | null = null;
    for (let i = 0; i < list.length; i++) {
      const s = mins(list[i].start), e = mins(list[i].end), r = rows[i];
      if (!r) continue;
      if (now >= s && now < e) { y = r.top + ((now - s) / (e - s)) * (r.bottom - r.top); break; }
      if (now < s) { const prev = rows[i - 1]; y = prev ? (prev.bottom + r.top) / 2 : r.top - 6; break; }
    }
    if (y === null && rows.length) y = rows[rows.length - 1].bottom + 8;
    setNowY(y);
  };
  useLayoutEffect(measure, [now, preview]);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(box.current);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, preview]);
  const t = clockNow();
  return (
    <ol ref={box} className="tl">
      {list.map((c, i) => {
        const s = mins(c.start), e = mins(c.end);
        const state = preview ? "" : now >= e ? "is-past" : now >= s ? "is-now" : "";
        const brk = i === 2 ? "大课间" : i === 5 ? "午休" : null;
        return (
          <li key={i} className={"tl-li" + (brk ? " has-break" : "")}>
            {brk && <span className="tl-break">{brk}</span>}
            <button type="button" className={"tl-row " + state} onClick={(ev) => setState({ inspector: { kind: "course", id: String(c.n), from: ev.currentTarget.getBoundingClientRect() } })}>
              <span className="tl-time t-num">{c.start}<small>{c.end}</small></span>
              <span className="tl-tick" />
              <span className="tl-main"><b>{c.subject}</b><span>{c.topic}</span></span>
              <span className="tl-room">{c.building} · {c.room}</span>
            </button>
          </li>
        );
      })}
      {nowY !== null && (
        <li className="tl-now" style={{ transform: `translateY(${nowY}px)` }} aria-label="现在">
          <span className="t-num">{pad(t.getHours())}:{pad(t.getMinutes())}</span><i />
        </li>
      )}
    </ol>
  );
}
