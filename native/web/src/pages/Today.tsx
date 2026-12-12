import {GlassDialog,GlassDialogTrigger,GlassDialogContent,GlassDialogTitle,GlassDialogClose,GlassDialogFooter} from '@/components/liquid-glass/glass-dialog'
import {GlassDateReel} from '@/components/liquid-glass/glass-date-reel'
import {Plan} from '../refraction/Plan'
/**
 * 今日 · 下文 II. One line of time.
 *
 * The day is one column ordered by time. Lessons and the things a student has to do sit on the same
 * line, because that is how a school day is lived: the bell sets the rhythm, the tasks fall between
 * the bells. What decides how loud something is, is how near it is and what happens if it is missed:
 *
 *   - lessons are the background (light, one line each); the one in progress carries the lamp;
 *   - things to do are the foreground (heavier, with a check); one about to run out turns 榄仁;
 *   - what has passed fades, then folds into hairline strata.
 *
 * Above the line, "现在" says the state in words and clock times. A big number appears only when a
 * number is what the student needs to act on: a lesson starting within 15 minutes, one ending in
 * the last 5, a deadline within the hour — and only when the time is known to the minute. Something
 * known only to the day is never counted down.
 *
 * Exceptions (messages to confirm, changes, clashes, unread notices) are listed only when there are
 * any. A letter that has arrived is the one object on the page: it has an edge and a stamp.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
import { urgency, type Urgent } from "../afterword/motionmath";
import { Develop } from "../afterword/Develop";
import { SealMark, sealOf, Guess, When, uncertaintyNote, guessedWhen, Chev } from "../afterword/certainty";
import { three, beatOn } from "../afterword/beat";
import { daysOnRoad, dueAt, DAY } from "../post/model";
import "./pages.css";
import "./today.css";

const LetterStamp = lazy(() => import("../post/StampView").then((m) => ({ default: m.LetterStamp })));
const Arrival = lazy(() => import("../post/Ritual").then((m) => ({ default: m.Arrival })));

const open = (id: string, el: Element) => setState({ inspector: { kind: "item", id, from: el.getBoundingClientRect() } });
const openCourse = (n: number, el: Element) => setState({ inspector: { kind: "course", id: String(n), from: el.getBoundingClientRect() } });
const pad = (n: number) => String(n).padStart(2, "0");
const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const day0 = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

/** re-render each minute on the minute (each second only while a counted-down number is showing) */
function useNow(fine: boolean) {
  const [t, setT] = useState(() => clockNow());
  useEffect(() => {
    let id = 0;
    const wait = (n: Date) => (fine ? 1000 - n.getMilliseconds() : 60000 - (n.getSeconds() * 1000 + n.getMilliseconds())) + 8;
    const tick = () => { const n = clockNow(); setT(n); id = window.setTimeout(tick, wait(n)); };
    id = window.setTimeout(tick, wait(clockNow()));
    const vis = () => { if (!document.hidden) setT(clockNow()); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearTimeout(id); document.removeEventListener("visibilitychange", vis); };
  }, [fine]);
  return t;
}

/* ---------------- what "now" is ---------------- */
type Now =
  | { kind: "lesson"; live: boolean; n: number; subject: string; topic?: string; place: string; start: number; end: number }
  | { kind: "item"; item: CampusItem; at: number; exact: boolean }
  | { kind: "return"; at: number }
  | { kind: "none" };

const dueOf = (i: CampusItem) => {
  if (!i.when?.start) return Infinity;
  const s = new Date(i.when.start);
  if (i.when.precision === "day") s.setHours(i.when.deadline ? 23 : 8, i.when.deadline ? 59 : 0);
  return s.getTime();
};
const exactTime = (i: CampusItem) => !!i.when?.start && i.when.precision === "minute";

function nextReturn(p: Profile, t: Date): number | null {
  if (!p.boarding || !p.returnTime) return null;
  const [h, m] = p.returnTime.time.split(":").map(Number);
  const wd = p.returnTime.weekday % 7;
  const d = new Date(t.getFullYear(), t.getMonth(), t.getDate(), h, m);
  let add = (wd - t.getDay() + 7) % 7;
  if (add === 0 && d.getTime() <= t.getTime()) add = 7;
  d.setDate(d.getDate() + add);
  return d.getTime();
}

export function pickNow(items: CampusItem[], profile: Profile, t: Date): Now {
  const ms = t.getTime();
  const sd = schoolDay();
  const base = day0(t).getTime();
  const live = items.filter((i) => i.status === "active" && i.appliesToMe !== false && i.when?.start && i.when.precision !== "vague" && dueOf(i) > ms).sort((a, b) => dueOf(a) - dueOf(b));
  const first = live[0];
  if (!sd.preview) {
    const n = nowMins();
    for (const c of todayCourses()) {
      const s = mins(c.start), e = mins(c.end);
      const L = { kind: "lesson" as const, n: c.n, subject: c.subject, topic: c.topic, place: `${c.building} ${c.room}`, start: base + s * 6e4, end: base + e * 6e4 };
      if (n >= s && n < e) {
        // an exact deadline inside this lesson outranks the lesson itself
        if (first && exactTime(first) && dueOf(first) < L.end) break;
        return { ...L, live: true };
      }
      if (n < s && s - n <= 15 && (!first || dueOf(first) > L.start)) return { ...L, live: false };
      if (n < s) break;
    }
  }
  const ret = nextReturn(profile, t);
  if (first && (!ret || dueOf(first) <= ret)) return { kind: "item", item: first, at: dueOf(first), exact: exactTime(first) };
  if (ret) return { kind: "return", at: ret };
  return { kind: "none" };
}

/** the number to show, if a number is what helps now (see urgency: minutes, never a fake precision) */
function countdown(nw: Now, t: Date): Urgent | null {
  const ms = t.getTime();
  if (nw.kind === "lesson") return nw.live ? urgency("lessonEnd", nw.end - ms, true) : urgency("lessonStart", nw.start - ms, true);
  if (nw.kind === "item") return urgency(nw.item.when?.deadline ? "deadline" : "start", nw.at - ms, nw.exact);
  return null;
}

export function Today({ phone }: { phone: boolean }) {
  const items = useStore((s) => s.items);
  const raws = useStore((s) => s.raws);
  const profile = useStore((s) => s.profile);
  const unread = useStore((s) => s.notices.filter((n) => n.unread).length);
  const t = useNow(false);
  const nw = useMemo(() => pickNow(items, profile, t), [items, profile, t]);
  const d = useMemo(() => digest(items, raws, prevSeenAt, clockNow()), [items, raws, t]);
  // only clashes still ahead, within the week; each says its own day so it is not read as today
  const clash = useMemo(() => { const n = clockNow().getTime(); return conflicts(items, contextNow().schedule).filter((c) => { const a = new Date(c.a.when!.start!).getTime(); return a > n && a - n < 7 * DAY; }).slice(0, 2); }, [items, t]);
  const dl = dateLine(t);
  const [chosen,choose]=useState<string|null>(null)
  const iso=(v:Date)=>[v.getFullYear(),pad(v.getMonth()+1),pad(v.getDate())].join("-")
  const selected=chosen||iso(t)
  const sd = schoolDay();
  const mine = useMemo(() => items.filter((i) => (i.status === "active" || i.status === "done") && i.appliesToMe !== false && i.when?.start && i.when.precision !== "vague"), [items]);
  const today0 = day0(t).getTime();
  // Substance · homework due tomorrow morning is tonight's work: it belongs to today's list, with its day said
  const tonightEdge = today0 + DAY + 12 * 36e5;
  const isTonight = (i: CampusItem) => { const s = dueOf(i); return s >= today0 + DAY && s < tonightEdge && doable(i) && i.status === "active"; };
  const todays = mine.filter((i) => { const s = dueOf(i); return (s >= today0 && s < today0 + DAY) || isTonight(i); });
  const later = mine.filter((i) => { const s = dueOf(i); return s >= today0 + DAY && s < today0 + 8 * DAY && i.status === "active" && !isTonight(i); }).sort((a, b) => dueOf(a) - dueOf(b));

  return (
    <div className="td">
      <div className="td-date" data-rv><GlassDialog><GlassDialogTrigger size="sm">{dl.md} {dl.wd}</GlassDialogTrigger>
<GlassDialogContent tint={0.86}><GlassDialogTitle>按日期查看待办</GlassDialogTitle>
<GlassDateReel mode="date" locale="zh-CN" value={selected} onValueChange={choose} aria-label="查看日期"/>
<div className="min-h-0 overflow-y-auto">{mine.filter(i=>iso(new Date(dueOf(i)))===selected).sort((a,b)=>dueOf(a)-dueOf(b)).map(i=><div className="rf-day" key={i.id}><GlassDialogClose onClick={e=>open(i.id,e.currentTarget)}>{i.status==="done"?"✓ ":""}{i.title}</GlassDialogClose></div>)}{!mine.some(i=>iso(new Date(dueOf(i)))===selected)&&<p>这一天没有待办</p>}</div>
<GlassDialogFooter><GlassDialogClose>回到今日</GlassDialogClose><GlassDialogClose variant="solid" onClick={()=>go('schedule')}>本周课表</GlassDialogClose></GlassDialogFooter></GlassDialogContent></GlassDialog><small>第 {teachingWeek(t)} 周</small><time className="td-clock t-num">{hm(t)}</time></div>

      <div className="td-grid">
        <div className="td-main">
        <NowBlock nw={nw} t={t} />
        <Plan/><Exceptions review={d.review} changes={d.changes} clash={clash} unread={unread} t={t} />
        <Letter />
        <section className="td-sec" data-rv aria-label={sd.preview ? "周一" : "今天"}>
          <h2 className="td-h">{sd.preview ? "周一的课" : "今天"}{!sd.preview && <button type="button" className="link td-h-a" onClick={(e) => go("schedule", e.currentTarget)}>本周课表</button>}</h2>
          {sd.preview ? <Folded /> : <><Bells t={t} /><Line items={todays} t={t} /></>}

          {d.bring.length > 0 && (
            <p className="td-bring"><span>{sd.preview && profile.boarding ? "返校记得带" : "明天带上"}</span>{[...new Set(d.bring.flatMap((b) => b.things))].slice(0, 8).map((x) => <em key={x}>{x}</em>)}</p>
          )}
          <Strata passed={d.passed} undated={d.undated} />
        </section>
        </div>
        <section className="td-sec td-later" data-rv aria-label="之后">
          <Later list={later} t={t} />
        </section>
      </div>
    </div>
  );
}

/* ---------------- now ---------------- */
function NowBlock({ nw, t }: { nw: Now; t: Date }) {
  const cd = countdown(nw, t);
  const [, setFine] = useState(false);
  useEffect(() => setFine(!!cd), [!!cd]);
  const key = nw.kind === "item" ? nw.item.id : nw.kind === "lesson" ? `L${nw.n}${nw.live}` : nw.kind;
  if (nw.kind === "none") {
    return (
      <Develop as="header" className="now now--calm" play={key}>
        <h1 className="now-t" data-dev="0">接下来没有安排</h1>
        <button type="button" className="link now-act" data-dev="1" onClick={(e) => go("inbox", e.currentTarget)}>粘贴一条通知</button>
      </Develop>
    );
  }
  if (nw.kind === "return") {
    const r = new Date(nw.at);
    return (
      <Develop as="header" className="now" play={key}>
        <div className="now-k" data-dev="0">返校</div>
        <h1 className="now-t" data-dev="0">周{WEEKDAY_CN[r.getDay()]} {hm(r)} 回到学校</h1>
      </Develop>
    );
  }
  if (nw.kind === "lesson") {
    const p = nw.live ? Math.min(1, Math.max(0, (t.getTime() - nw.start) / (nw.end - nw.start))) : 0;
    return (
      <Develop as="header" className={"now" + (nw.live ? " is-live" : "")} play={key}>
        <div className="now-head">
          <div className="now-name">
            <div className="now-k" data-dev="0">{nw.live ? `第 ${nw.n} 节` : `下一节 · 第 ${nw.n} 节`}</div>
            <button type="button" className="now-t" data-dev="0" onClick={(e) => openCourse(nw.n, e.currentTarget)}>{nw.subject}</button>
          </div>
          {cd && <Count cd={cd} />}
        </div>
        <p className="now-m" data-dev="1"><span className="t-num">{hm(new Date(nw.live ? nw.end : nw.start))}</span> {nw.live ? "下课" : "上课"}<span>{nw.place}</span>{nw.topic && <span>{nw.topic}</span>}</p>
        {nw.live && <div className="now-bar" data-dev="1" role="progressbar" aria-label="这节课已过" aria-valuenow={Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ transform: `scaleX(${p.toFixed(4)})` }} /></div>}
      </Develop>
    );
  }
  const it = nw.item;
  const note = uncertaintyNote(it);
  const dlv = !!it.when?.deadline;
  const near = dlv && nw.exact && nw.at - t.getTime() <= 3 * 36e5;
  return (
    <Develop as="header" className={"now" + (near ? " is-due" : "")} play={key}>
      <button type="button" className="now-t now-t--item" data-dev="0" onClick={(e) => open(it.id, e.currentTarget)}>{it.title}</button>
      <p className="now-m" data-dev="1">
        <When w={it.when} text={fmtTime(it.when, t)} />
        {/* a deadline that is close says so in the line, at reading size: it is a fact, not an alarm */}
        {cd && <span className={"now-left is-" + cd.tone}>还有 <Roll value={String(Math.max(0, cd.v))} className="now-left-n" label={`${cd.v} ${cd.unit}`} /> {cd.unit.replace(/后.*$/, "")}</span>}
        {[ITEM_KIND_LABEL[it.kind], it.place, it.recipient && `交给${it.recipient}`].filter(Boolean).map((x) => <span key={x as string}>{x}</span>)}
        {sealOf(it) !== "我" && <SealMark seal={sealOf(it)} />}
      </p>
      {note && <p className="unsure-note" data-dev="2">{note}</p>}
    </Develop>
  );
}

function Count({ cd }: { cd: NonNullable<ReturnType<typeof countdown>> }) {
  return (
    <div className={"now-count is-" + cd.tone} data-dev="1">
      <Roll value={String(Math.max(0, cd.v))} className="now-roll" arrive label={`${cd.v} ${cd.unit}`} />
      <span>{cd.unit}</span>
    </div>
  );
}

/* ---------------- exceptions: only when there are any ----------------
   The middle rank under the lesson: each is a small label over one fact, side by side, so the eye
   takes them in one pass instead of reading a stack of sentences. Tap opens the thing itself. */
function Exceptions({ review, changes, clash, unread, t }: { review: ReturnType<typeof digest>["review"]; changes: ReturnType<typeof digest>["changes"]; clash: ReturnType<typeof conflicts>; unread: number; t: Date }) {
  if (!review.length && !changes.length && !clash.length && !unread) return null;
  const facts: { k: string; l: ReactNode; v: ReactNode; due?: boolean; go: (el: HTMLElement) => void; title?: string }[] = [];
  if (review.length) facts.push({ k: "r", l: "等你确认", v: <><b className="t-num">{review.length}</b> 条新消息</>, go: (el) => go("inbox", el), title: review.slice(0, 3).map((r) => r.result!.items[0]?.title ?? r.text.slice(0, 10)).join("、") });
  for (const { item, entry } of changes.slice(0, 2)) {
    const off = entry.op === "cancel" || entry.op === "retract";
    facts.push({ k: entry.id, l: off ? "取消了" : entry.note.length <= 12 ? entry.note : "有变化", v: item.title, go: (el) => open(item.id, el), title: entry.note });
  }
  for (const [i, c] of clash.entries()) {
    const at = new Date(c.a.when!.start!);
    facts.push({ k: "c" + i, l: `${dayWord(at, t)} ${c.a.when!.start!.slice(11, 16)} ${c.lesson ? `撞第 ${c.lesson.n} 节` : "挨得太近"}`, v: c.a.title, go: (el) => open(c.a.id, el), title: c.lesson ? `和第 ${c.lesson.n} 节${c.lesson.subject}课冲突` : c.b ? `和「${c.b.title}」相隔不到半小时` : c.why });
  }
  if (unread) facts.push({ k: "u", l: "未读通知", v: <><b className="t-num">{unread}</b> 条</>, due: true, go: (el) => go("campus/notice", el) });
  return (
    <ul className="facts exc" data-rv aria-label="需要你看一下">
      {facts.map((f) => (
        <li key={f.k}><button type="button" className={"fact" + (f.due ? " is-due" : "")} title={f.title} onClick={(e) => f.go(e.currentTarget)}>
          <span className="fact-l">{f.l}</span><span className="fact-v">{f.v}</span>
        </button></li>
      ))}
    </ul>
  );
}

/* ---------------- the letter: the one object on the page ---------------- */
function Letter() {
  const letters = useStore((s) => s.letters);
  const items = useStore((s) => s.items);
  const [reading, setReading] = useState<{ id: string; rect: DOMRect } | null>(null);
  const ritual = reading && <Suspense fallback={null}><Arrival id={reading.id} from={{ rect: reading.rect, sel: `[data-env="${reading.id}"]` }} onClose={() => setReading(null)} /></Suspense>;
  if (!letters.length) return ritual || null;
  const now = clockNow().getTime();
  const arrived = letters.filter((l) => l.state === "arrived");
  const asking = letters.find((l) => l.state === "candidate");
  if (arrived.length) {
    const l = arrived[0];
    return (
      <>
      <button type="button" className="env" data-rv data-env={l.id} onClick={(e) => setReading({ id: l.id, rect: e.currentTarget.getBoundingClientRect() })} aria-label={`${arrived.length > 1 ? arrived.length + " 封信到了" : "一封信到了"}：${l.title}`}>
        <span className="env-stamp"><Suspense fallback={<i className="env-stamp-ph" />}><LetterStamp letter={l} f={1} className="env-cv" /></Suspense></span>
        <span className="env-tx"><b className="t-voice">{l.title}</b><small>{arrived.length > 1 ? `还有 ${arrived.length - 1} 封也到了 · ` : ""}{md(l.sentAt)}寄出，走了 {daysOnRoad(l, now)} 天</small></span>
      </button>
      {ritual}
      </>
    );
  }
  if (ritual) return ritual;
  if (asking) {
    return (
      <button type="button" className="exc-letter" data-rv onClick={(e) => go("post", e.currentTarget)}>
        <b>「{asking.title}」在等你确认</b><small>{asking.candidate?.reason ?? ""}</small><Chev size={14} />
      </button>
    );
  }
  const soon = letters.filter((l) => l.state === "sealed").map((l) => ({ l, at: dueAt(l, items) })).filter((x) => x.at && x.at - now < 2 * DAY && x.at > now).sort((a, b) => a.at! - b.at!)[0];
  if (!soon) return null;
  return (
    <button type="button" className="exc-letter" data-rv onClick={(e) => go("post", e.currentTarget)}>
      <b>{new Date(soon.at!).getDate() === new Date(now).getDate() ? "今天" : "明天"}有一封信抵达</b><small>「{soon.l.title}」</small><Chev size={14} />
    </button>
  );
}
const md = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}月${d.getDate()}日`; };

/* ---------------- the line: what there is to do, on the time axis ----------------
   Substance: lessons moved up into the bells; this line is only the things a student does or attends,
   so the whole of today's work fits on the first screen. "Now" is still a lamp hairline between rows. */
function Line({ items, t }: { items: CampusItem[]; t: Date }) {
  const ms = t.getTime();
  const rows = [...items].sort((a, b) => dueOf(a) - dueOf(b));
  if (!rows.length) return <p className="td-empty">今天没有要交的东西</p>;
  const nowIdx = rows.findIndex((r) => dueOf(r) > ms);
  const tomorrow0 = day0(t).getTime() + DAY;
  const marker = <li key="now" className="line-now" aria-label={`现在 ${hm(t)}`}><span className="t-num">{hm(t)}</span><i /></li>;
  return (
    <ol className="line line--todo" aria-label="今天要做的">
      {rows.map((it, i) => [i === nowIdx && i > 0 ? marker : null, <ItemRow key={it.id} it={it} t={t} day={dueOf(it) >= tomorrow0} />])}
      {nowIdx === -1 && marker}
    </ol>
  );
}

/**
 * Substance · 节律带. The day's lessons are the rhythm, not the content: all of them fit in two short
 * rows (morning, afternoon), each cell one lesson at its true place in the order of the day. What has
 * passed recedes, the one in progress carries the lamp, the next is drawn with an edge. A room is
 * printed only where it differs from the home room, so a printed room means "go somewhere else".
 */
function Bells({ t }: { t: Date }) {
  const list = todayCourses();
  if (!list.length) return null;
  const n = t.getHours() * 60 + t.getMinutes();
  const nextIdx = list.findIndex((c) => mins(c.start) > n);
  const half = (am: boolean) => list.filter((c) => (mins(c.start) < 12 * 60) === am);
  const home = (c: (typeof list)[number]) => c.building === "一号教学楼" && c.room === "302";
  const left = list.filter((c) => mins(c.end) > n).length;
  const last = list[list.length - 1];
  const [open, setOpen] = useState(false);
  // a half-day that is over folds to one quiet line, so the evening's work moves up
  const over = (row: typeof list) => !open && row.every((c) => mins(c.end) <= n);
  return (
    <div className="bells" aria-label={`今天 ${list.length} 节课，还剩 ${left} 节，${last.end} 放学`}>
      {[true, false].map((am) => {
        const row = half(am);
        if (!row.length) return null;
        if (over(row)) return (
          <button key={String(am)} type="button" className="bells-done" onClick={() => setOpen(true)} aria-label={`${am ? "上午" : "下午"}的课已上完，展开`}>
            <span className="bells-k">{am ? "上午" : "下午"}</span><span>{row.map((c) => c.subject).join(" ")}</span><small>上完了</small>
          </button>
        );
        return (
          <div key={String(am)} className="bells-row" style={{ ["--n" as string]: row.length }}>
            <span className="bells-k">{am ? "上午" : "下午"}</span>
            {row.map((c) => {
              const past = mins(c.end) <= n, cur = mins(c.start) <= n && n < mins(c.end), next = list[nextIdx] === c && !cur;
              return (
                <button key={c.n} type="button" data-unit="lesson" style={cur ? { ["--p" as string]: ((n - mins(c.start)) / (mins(c.end) - mins(c.start))).toFixed(3) } : undefined} className={"bell" + (past ? " is-past" : "") + (cur ? " is-now" : "") + (next ? " is-next" : "")} onClick={(e) => openCourse(c.n, e.currentTarget)} aria-label={`第 ${c.n} 节 ${c.start} ${c.subject} ${c.building}${c.room}`}>
                  <span className="bell-t t-num">{c.start}</span>
                  <b className={c.subject.length > 3 ? "is-long" : undefined}>{c.subject}</b>
                  {!home(c) && <small>{c.room}</small>}
                </button>
              );
            })}
          </div>
        );
      })}
      <p className="bells-f">{left ? <>还剩 <b className="t-num">{left}</b> 节 · <span className="t-num">{last.end}</span> 放学</> : <>今天的课上完了</>}</p>
    </div>
  );
}

function ItemRow({ it, t, day }: { it: CampusItem; t: Date; day?: boolean }) {
  const done = it.status === "done";
  const s = dueOf(it);
  const ms = t.getTime();
  const exact = exactTime(it);
  const near = !done && it.when?.deadline && exact && s > ms && s - ms <= 3 * 36e5;
  const past = !done && s < ms;
  const w = it.when!;
  const tm = exact ? hm(new Date(w.start!)) : "";
  const meta = [ITEM_KIND_LABEL[it.kind], it.place, it.recipient && `交给${it.recipient}`].filter(Boolean).join(" · ");
  return (
    <li className={"line-row line-item" + (done ? " is-done" : "") + (near ? " is-near" : "") + (past ? " is-late" : "")}>
      <button type="button" className="line-b" data-up={it.id} onClick={(e) => open(it.id, e.currentTarget)}>
        <span className="line-t t-num">
          {day && <small>{dayWord(new Date(s), t) === "明天" && new Date(s).getHours() < 12 ? "明早" : dayWord(new Date(s), t)}</small>}
          {tm ? <Guess guessed={guessedWhen(it)}>{tm}</Guess> : <Guess guessed={guessedWhen(it)}>{w.deadline ? "截止" : "全天"}</Guess>}
          {w.deadline && tm && <small>前</small>}
        </span>
        <span className="line-w"><b>{it.title}</b>{meta && <small>{meta}</small>}</span>
        {sealOf(it) !== "我" ? <SealMark seal={sealOf(it)} /> : <span />}
      </button>
      {doable(it) ? <Check checked={done} onChange={() => { const el = document.querySelector(`[data-up="${it.id}"]`); if (!done) { beatOn(el?.closest(".line-row") ?? el); three(); } updateItem(it.id, (x) => complete(x, !done)); }} label={it.title} /> : <span className="chk-sp" />}
    </li>
  );
}
/** something you finish (a task, a deadline, a thing to bring) gets a check; an event or exam happens */
const doable = (it: CampusItem) => !!it.when?.deadline || it.kind === "homework" || it.kind === "deadline" || it.kind === "bring";
const dayWord = (d: Date, t: Date) => {
  const diff = Math.round((day0(d).getTime() - day0(t).getTime()) / DAY);
  return diff === 0 ? "今天" : diff === 1 ? "明天" : diff === 2 ? "后天" : `周${WEEKDAY_CN[d.getDay()]}`;
};

/* ---------------- later: the rest of the week, things only ---------------- */
function Later({ list, t }: { list: CampusItem[]; t: Date }) {
  const [all, setAll] = useState(false);
  if (!list.length) return <><h2 className="td-h">之后</h2><p className="td-empty">这一周没有别的安排</p></>;
  const groups: { label: string; items: CampusItem[] }[] = [];
  for (const it of all ? list : list.slice(0, 7)) {
    const lab = dayWord(new Date(dueOf(it)), t);
    const g = groups.find((x) => x.label === lab);
    if (g) g.items.push(it); else groups.push({ label: lab, items: [it] });
  }
  return (
    <>
      {groups.map((g) => (
        <div key={g.label} className="later-g">
          <h2 className="td-h">{g.label}</h2>
          <ol className="line">{g.items.map((it) => <ItemRow key={it.id} it={it} t={t} />)}</ol>
        </div>
      ))}
      {list.length > 7 && <button type="button" className="td-more" onClick={() => setAll((v) => !v)}>{all ? "收起" : `另外 ${list.length - 7} 项`}</button>}
    </>
  );
}

/** the past is compressed: one hairline per item; tap to unfold */
function Strata({ passed, undated }: { passed: CampusItem[]; undated: CampusItem[] }) {
  const [openP, setOpenP] = useState(false);
  if (!passed.length && !undated.length) return null;
  return (
    <div className="strata">
      {undated.length > 0 && <button type="button" className="strata-row" onClick={(e) => open(undated[0].id, e.currentTarget)}><span>{undated.length} 项没有写时间</span><small>补上时间</small></button>}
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

/** the weekend: Monday's lessons fold to one line */
function Folded() {
  const [unfold, setUnfold] = useState(false);
  const list = todayCourses();
  if (!unfold) {
    return (
      <button type="button" className="td-fold" onClick={() => setUnfold(true)}>
        <span className="t-num">{list.length} 节</span><span>{list[0].start} {list[0].subject} 起 · {list.map((c) => c.subject).slice(0, 4).join(" ")}…</span><Chev size={14} />
      </button>
    );
  }
  return (
    <ol className="line">
      {list.map((c) => (
        <li key={c.n} className="line-row line-lesson"><button type="button" onClick={(e) => openCourse(c.n, e.currentTarget)}><span className="line-t t-num">{c.start}</span><span className="line-w">{c.subject}</span><span className="line-r">{c.room}</span></button></li>
      ))}
    </ol>
  );
}

