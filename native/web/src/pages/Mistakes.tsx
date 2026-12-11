/**
 * 错题本 · the mistake book, made of slips cut from marked papers.
 *
 * Why it looks like this:
 * - The teacher has already marked the paper. HAIZ reads the red pen on the phone and proposes where
 *   to cut; the student moves the cut lines and presses once. A tick is never cut; a mark HAIZ cannot
 *   read is offered dashed. The photo of the whole paper is not kept.
 * - A mistake stays the paper it was, an object with the student's handwriting and the teacher's
 *   red, not a retyped record.
 * - Forgetting is drawn, not counted: the red ink fades from the slip over the days, and the slip
 *   comes back when it has faded (1, 3, 7, 14, 30 days after the last redo that held).
 * - A redo is a redo, not a reread: the slip opens with the red lifted off, the student does it on
 *   paper, holds the slip to see the marks again and says whether it held. HAIZ does not grade.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useStore, setState, getState, toast } from "../app/store";
import { go } from "../app/router";
import { now as clockNow } from "../app/time";
import { PageHead } from "../ui/PageHead";
import { Section } from "../ui/Section";
import { Button, Chip, Demo } from "../ui/controls";
import { three, beatOn } from "../afterword/beat";
import { readPaper, slipImages, takePaper, type Paper } from "../mistakes/cut";
import { cut as cutSlip, redo, ink, shelve, returnsLabel, isKept, CAUSE_LABEL, DAY, type Cause, type Slip } from "../mistakes/model";
import "./mistakes.css";

const SUBJECTS = ["语文", "数学", "英语", "物理", "化学", "生物", "历史", "地理", "政治"];
const uid = () => "sl" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const nowT = () => clockNow().getTime();

/* ------------------------------------------------------------ the sample book */
let seeding = false;
/** the sample book is cut from a drawn paper by the same reader a photo goes through */
export async function seedSample() {
  if (seeding || getState().mistakes !== null) return;
  seeding = true;
  try {
    const { drawDemoPaper } = await import("../mistakes/demoPaper");
    const p = await readPaper(drawDemoPaper());
    const t = nowT();
    const plan = [
      { back: 6, reviews: [{ d: 5, held: true }], cause: "concept" as Cause },   // came back today
      { back: 2, reviews: [], cause: "slip" as Cause },                          // first return, due since yesterday
      { back: 12, reviews: [{ d: 11, held: true }, { d: 2, held: true }], cause: "time" as Cause }, // holding, fading
    ];
    const slips = p.cuts.slice(0, plan.length).map((c, i) => {
      const at = t - plan[i].back * DAY;
      let s = cutSlip({ id: uid() + i, subject: "物理", paper: "第13周周测", ...slipImages(p, c), at, demo: true });
      for (const r of plan[i].reviews) s = redo(s, r.held, t - r.d * DAY);
      return { ...s, cause: plan[i].cause };
    });
    if (getState().mistakes === null) setState({ mistakes: slips });
  } catch (e) { console.warn("[mistakes] sample", e); setState({ mistakes: [] }); }
  finally { seeding = false; }
}
function useSlips(): Slip[] {
  const m = useStore((s) => s.mistakes);
  useEffect(() => { if (m === null) void seedSample(); }, [m]);
  return m ?? [];
}
/** the clock moves the ink; once a minute is plenty */
function useMinute() {
  const [t, setT] = useState(nowT);
  useEffect(() => { const h = setInterval(() => setT(nowT()), 60e3); return () => clearInterval(h); }, []);
  return t;
}

/* ------------------------------------------------------------ one slip, as paper */
export function SlipView({ s, level, reveal, className, style }: { s: Slip; level: number; reveal?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <span className={"slip" + (className ? " " + className : "")} style={{ ...style, ["--ink" as any]: reveal ? 1 : level, aspectRatio: `${s.w} / ${s.h}` }}>
      <img src={s.plain} alt="" draggable={false} />
      <img className="slip-red" src={s.img} alt={`${s.subject}错题`} draggable={false} />
    </span>
  );
}

/* ------------------------------------------------------------ 学习 · the section */
/** Substance · how many slips are due now (the 学习 desk's 复习 step) */
export function useDueSlips(): number { const all = useSlips(); const t = useMinute(); return shelve(all, t).due.length; }

export function StudySlips() {
  const all = useSlips();
  const t = useMinute();
  const sh = shelve(all, t);
  const open = (s: Slip, el: Element) => setState({ inspector: { kind: "slip", id: s.id, from: el.getBoundingClientRect() } });
  return (
    <Section title="错题" action={<button type="button" className="link" onClick={() => go("mistakes")}>错题本</button>}>
      {sh.due.length > 0 ? (
        <div className="ss-due">
          <button type="button" className="ss-stack" onClick={(e) => open(sh.due[0], e.currentTarget)} aria-label={`回看 ${sh.due.length} 道错题`}>
            {sh.due.slice(0, 3).reverse().map((s, i, a) => <SlipView key={s.id} s={s} level={ink(s, t)} style={{ ["--k" as any]: a.length - 1 - i }} />)}
          </button>
          <div className="ss-say">
            <b><span className="t-num">{sh.due.length}</span> 道该回看了</b>
            <span className="t-meta">{sh.due[0].subject} · {sh.due[0].paper}{sh.due[0].demo && <> <Demo /></>}</span>
          </div>
          <Button kind="sec" onClick={(e) => open(sh.due[0], e.currentTarget)}>回看</Button>
        </div>
      ) : sh.holding.length ? (
        <dl className="facts ss-facts">
          <div><dt>还记得</dt><dd><b className="t-num">{sh.holding.length}</b>道</dd></div>
          <div><dt>下一道</dt><dd>{returnsLabel(sh.holding[0], t)}</dd></div>
        </dl>
      ) : (
        <p className="ss-empty">老师批改过的卷子发回来后，拍一张：HAIZ 找出红叉，把那道题剪下来 <button type="button" className="link" onClick={() => go("mistakes")}>拍卷子</button></p>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------ the page */
export function Mistakes({ phone }: { phone: boolean }) {
  const all = useSlips();
  const t = useMinute();
  const sh = shelve(all, t);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const read = async (src: Blob | HTMLCanvasElement) => {
    setBusy(true); setErr("");
    try { const p = await readPaper(src); setPaper(p); if (!p.cuts.length) setErr(p.marks.length ? "只找到对勾，没有需要剪的题" : "没有找到红笔批改。可以换个角度、让光线均匀再拍一张"); }
    catch (e) { setErr("这张图片读不出来：" + (e as Error).message); }
    finally { setBusy(false); }
  };
  useEffect(() => { const f = takePaper(); if (f) void read(f); }, []);
  const open = (s: Slip, el: Element) => setState({ inspector: { kind: "slip", id: s.id, from: el.getBoundingClientRect() } });
  const shoot = <>
    <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ""; }} />
    <Button kind={all.length ? "sec" : "pri"} disabled={busy} onClick={() => file.current?.click()}>{busy ? "正在找红笔…" : "拍卷子"}</Button>
  </>;
  const causeN = (Object.keys(CAUSE_LABEL) as Cause[]).filter((c) => sh.causes[c]);
  return (
    <div className="mistakes">
      <PageHead title="错题本" sub="只在本机找红笔批改，整张卷子不保存" aside={!phone && !paper && shoot} />
      {phone && !paper && <div className="mk-shoot">{shoot}</div>}
      {err && <p className="mk-err">{err}</p>}
      {paper && paper.cuts.length > 0 && <CutTray paper={paper} onDone={() => setPaper(null)} />}

      {sh.due.length > 0 && (
        <Section title="该回看了">
          <ul className="mk-due">
            {sh.due.map((s) => (
              <li key={s.id}>
                <button type="button" className="mk-slip" onClick={(e) => open(s, e.currentTarget)}>
                  <SlipView s={s} level={ink(s, t)} />
                  <span className="mk-cap"><b>{s.subject}</b><span>{s.paper}</span>{s.demo && <Demo />}<em>{s.reviews.length ? `第 ${s.reviews.length + 1} 次回看` : "第一次回看"}</em></span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {sh.holding.length > 0 && (
        <Section title="还记得">
          <ul className="mk-rows">
            {sh.holding.map((s) => (
              <li key={s.id}>
                <button type="button" className="mk-row" onClick={(e) => open(s, e.currentTarget)}>
                  <SlipView s={s} level={ink(s, t)} className="slip--thumb" />
                  <span className="mk-row-m"><b>{s.subject} · {s.paper}</b><small>{s.cause ? "错在" + CAUSE_LABEL[s.cause] : "　"}{s.demo && <> <Demo /></>}</small></span>
                  <span className="mk-row-k">{returnsLabel(s, t)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {causeN.length > 0 && (
        <Section title="错在哪">
          <dl className="facts">{causeN.map((c) => <div key={c}><dt>{CAUSE_LABEL[c]}</dt><dd><b className="t-num">{sh.causes[c]}</b>道</dd></div>)}</dl>
        </Section>
      )}

      {sh.kept.length > 0 && <p className="mk-kept">已收起 <b className="t-num">{sh.kept.length}</b> 道：隔了一个月重做仍然对，就不再回来</p>}
      {!all.length && !paper && <p className="ss-empty mk-empty">还没有错题。老师批改过的卷子发回来后拍一张：HAIZ 找出红叉，把那道题剪下来；对勾不剪，看不懂的记号会问你</p>}
    </div>
  );
}

/* ------------------------------------------------------------ cutting */
type Edit = { y0: number; y1: number; x0: number; x1: number; on: boolean; sure: boolean };
function CutTray({ paper, onDone }: { paper: Paper; onDone: () => void }) {
  const H = paper.img.height, W = paper.img.width;
  const [cuts, setCuts] = useState<Edit[]>(() => paper.cuts.map((c) => ({ y0: c.y0, y1: c.y1, x0: c.x0, x1: c.x1, on: c.sure, sure: c.sure })));
  const last = useStore((s) => s.mistakes?.[0]?.subject);
  const [subject, setSubject] = useState(last ?? "数学");
  const [name, setName] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ i: number; edge: "y0" | "y1" } | null>(null);
  const n = cuts.filter((c) => c.on).length;
  const move = (e: React.PointerEvent) => {
    const d = drag.current, el = box.current;
    if (!d || !el) return;
    const r = el.getBoundingClientRect();
    const y = Math.max(0, Math.min(H, ((e.clientY - r.top) / r.height) * H));
    setCuts((cs) => cs.map((c, i) => i !== d.i ? c : d.edge === "y0" ? { ...c, y0: Math.min(y, c.y1 - H * 0.02) } : { ...c, y1: Math.max(y, c.y0 + H * 0.02) }));
  };
  const commit = (e: React.MouseEvent<HTMLButtonElement>) => {
    const at = nowT();
    const paperName = name.trim() || `${new Date(at).getMonth() + 1}月${new Date(at).getDate()}日的卷子`;
    const slips = cuts.filter((c) => c.on).map((c, i) => cutSlip({ id: uid() + i, subject, paper: paperName, ...slipImages(paper, c), at }));
    beatOn(e.currentTarget.closest(".mk-tray")); three();
    setState((s) => ({ mistakes: [...slips, ...(s.mistakes ?? [])] }));
    toast(`剪下 ${slips.length} 道 · 明天回来`, { tone: "lit" });
    onDone();
  };
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <section className="mk-tray" data-rv>
      <div ref={box} className="mk-paper" style={{ aspectRatio: `${W} / ${H}` }} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
        <img src={paper.url} alt="卷子" draggable={false} />
        {paper.marks.map((m, i) => <i key={i} className={"mk-mark mk-mark--" + m.kind} style={{ left: pct(m.x, W), top: pct(m.y, H), width: pct(m.w, W), height: pct(m.h, H), ["--d" as any]: `${i * 90}ms` }} />)}
        {cuts.map((c, i) => (
          <div key={i} className={"mk-cut" + (c.on ? " is-on" : "") + (c.sure ? "" : " is-unsure")} style={{ top: pct(c.y0, H), height: pct(c.y1 - c.y0, H), ["--d" as any]: `${300 + i * 120}ms` }}>
            <button type="button" className="mk-edge mk-edge--t" aria-label="上边的剪线" onPointerDown={(e) => { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); drag.current = { i, edge: "y0" }; }} onPointerMove={move} onPointerUp={() => (drag.current = null)} />
            <button type="button" className="mk-edge mk-edge--b" aria-label="下边的剪线" onPointerDown={(e) => { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); drag.current = { i, edge: "y1" }; }} onPointerMove={move} onPointerUp={() => (drag.current = null)} />
            <button type="button" className="mk-toggle" aria-pressed={c.on} onClick={() => setCuts((cs) => cs.map((x, j) => (j === i ? { ...x, on: !x.on } : x)))}>{c.on ? "剪" : c.sure ? "不剪" : "也剪？"}</button>
          </div>
        ))}
      </div>
      <div className="mk-form">
        <p className="mk-read">{readout(paper)}</p>
        <div className="chips" role="radiogroup" aria-label="科目">{SUBJECTS.map((s) => <Chip key={s} on={subject === s} onClick={() => setSubject(s)}>{s}</Chip>)}</div>
        <label className="mk-name"><span>卷子</span><input value={name} placeholder={`${subject} 第几周周测`} onChange={(e) => setName(e.target.value)} /></label>
        <div className="mk-acts">
          <Button kind="pri" disabled={!n} onClick={commit}>{n ? `剪下 ${n} 道` : "选一道再剪"}</Button>
          <Button kind="ghost" onClick={onDone}>不剪了</Button>
        </div>
      </div>
    </section>
  );
}
/** what the reader saw, said once */
function readout(p: Paper) {
  const cross = p.marks.filter((m) => m.kind === "cross").length, tick = p.marks.filter((m) => m.kind === "tick").length;
  const unsure = p.cuts.filter((c) => !c.sure).length;
  const parts = [cross && `${cross} 个红叉`, tick && `${tick} 个对勾`].filter(Boolean).join("、");
  return `找到${parts ? " " + parts : "红笔记号"}${unsure ? `；另有 ${unsure} 道题旁的记号看不懂，要不要剪由你定` : ""}。拖动剪线可以多留或少留一点`;
}

/* ------------------------------------------------------------ redo (detail body) */
export function SlipRedo({ id, close }: { id: string; close: () => void }) {
  const s = useStore((st) => st.mistakes?.find((x) => x.id === id));
  const t = nowT();
  const [seen, setSeen] = useState(false);
  const [hold, setHold] = useState(false);
  const [cause, setCause] = useState<Cause | undefined>(s?.cause);
  const [del, setDel] = useState(false);
  if (!s) return <p className="ss-empty">这道错题已经不在了</p>;
  const lvl = ink(s, t);
  const done = (held: boolean) => {
    const n = redo({ ...s, cause }, held, nowT());
    setState((st) => ({ mistakes: (st.mistakes ?? []).map((x) => (x.id === s.id ? n : x)) }));
    if (held) three();
    toast(isKept(n) ? "收起来了：一个月后仍然会" : held ? returnsLabel(n, nowT()) : "明天再回来", { tone: held ? "lit" : "plain" });
    close();
  };
  return (
    <div className="redo">
      <div className="dt-k">{s.subject} · {s.paper}{s.demo && <> <Demo /></>}</div>
      <div className="dt-t">{isKept(s) ? "已经收起" : seen ? "这次做对了吗" : "先在纸上重做一遍"}</div>
      <button type="button" className={"redo-slip" + (hold ? " is-hold" : "")}
        onPointerDown={() => { setHold(true); setSeen(true); }} onPointerUp={() => setHold(false)} onPointerLeave={() => setHold(false)} onPointerCancel={() => setHold(false)}
        onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { setHold(true); setSeen(true); } }} onKeyUp={() => setHold(false)}
        onContextMenu={(e) => e.preventDefault()} aria-label="按住看当时的批改">
        <SlipView s={s} level={seen ? lvl : 0} reveal={hold} />
      </button>
      <p className="redo-hint">{hold ? "松开，红笔再淡下去" : seen ? "按住还能再看" : "做完以后，按住纸条看当时的批改"}</p>
      {!isKept(s) && <>
        <div className="redo-cause" role="radiogroup" aria-label="错在哪">
          <span>错在</span>{(Object.keys(CAUSE_LABEL) as Cause[]).map((c) => <Chip key={c} on={cause === c} onClick={() => setCause(cause === c ? undefined : c)}>{CAUSE_LABEL[c]}</Chip>)}
        </div>
        <div className="dt-acts">
          <Button kind="pri" disabled={!seen} onClick={() => done(true)}>这次做对了</Button>
          <Button kind="line" disabled={!seen} onClick={() => done(false)}>还是不会</Button>
        </div>
      </>}
      <dl className="facts redo-facts">
        <div><dt>剪下</dt><dd>{new Date(s.cutAt).getMonth() + 1}月{new Date(s.cutAt).getDate()}日</dd></div>
        <div><dt>回看过</dt><dd><b className="t-num">{s.reviews.length}</b>次</dd></div>
        <div><dt>{isKept(s) ? "状态" : "下次"}</dt><dd>{returnsLabel(s, t)}</dd></div>
      </dl>
      <button type="button" className={"redo-del" + (del ? " is-armed" : "")} onClick={() => { if (del) { setState((st) => ({ mistakes: (st.mistakes ?? []).filter((x) => x.id !== s.id) })); close(); } else { setDel(true); setTimeout(() => setDel(false), 2600); } }}>{del ? "再点一次删除" : "删除这道"}</button>
    </div>
  );
}
export default Mistakes;
