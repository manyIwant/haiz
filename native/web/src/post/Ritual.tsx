/**
 * 仪式层 · the two full-screen rituals of a letter, hosted over the app:
 *   Workshop — design the stamp, print it by hand, tear, split along the time seam, post
 *   Arrival  — open, postmark, read, reply (pressed in), reunite the two halves
 * The canvas is the stage (stage.ts); everything you read or type is React on top of it, so text
 * stays selectable and accessible. Every gesture step has 跳过, and closing never loses the letter:
 * the workshop posts with the stamp as printed so far only when you reach the end, and the arrival
 * saves the postmark, the reply and the reunion as each happens.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PostStage } from "./stage";
import { smart, random, SERIES, MOTIFS, INKSETS, LAYOUTS, GROUNDS } from "./engine/compose";
import { SpecStamp, lampColor } from "./StampView";
import { letterFor, postLetter, markOpened, saveReply, reunite, type Draft } from "./store";
import type { Letter, Series, StampSpec } from "./model";
import { useStore, toast } from "../app/store";
import { three } from "../afterword/beat";
import "./post.css";

type Snap = { step: string; hint: { k: string; h: string; s: string }; dark: boolean; sheet: string | null; skippable: boolean; drawing: boolean; spec: StampSpec | null; extra: string | null };

function useStage(mode: "make" | "arrive", opts: Record<string, unknown>) {
  const cv = useRef<HTMLCanvasElement>(null);
  const st = useRef<any>(null);
  const [snap, setSnap] = useState<Snap | null>(null);
  const o = useRef(opts);
  o.current = opts;
  useLayoutEffect(() => {
    if (!cv.current) return;
    const s = new PostStage(cv.current, {
      ...o.current, mode, lamp: lampColor(), onChange: (x: Snap) => setSnap(x),
      onDone: (r: unknown) => (o.current.onDone as any)?.(r), onPostmark: (p: unknown) => (o.current.onPostmark as any)?.(p),
      onReply: (t: string, w: number) => (o.current.onReply as any)?.(t, w), onReunite: () => (o.current.onReunite as any)?.(),
    });
    st.current = s;
    return () => { s.destroy(); st.current = null; };
  }, [mode]);
  return { cv, st, snap };
}

/**
 * 下文 II · continuity. When a ritual opens from an object on the page (an envelope), the desk
 * grows out of that object: the layer is clipped to the envelope's rectangle and opens to the full
 * screen, so the student sees the thing they touched become the place they are in. Closing folds
 * the desk back into the envelope if it is still there; otherwise it fades. One clip-path animation,
 * no blur on a moving surface. Under reduced motion it is a cross-fade.
 */
const clipOf = (r: DOMRect) => `inset(${Math.max(0, r.top).toFixed(1)}px ${Math.max(0, innerWidth - r.right).toFixed(1)}px ${Math.max(0, innerHeight - r.bottom).toFixed(1)}px ${Math.max(0, r.left).toFixed(1)}px round 3px)`;
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function Shell({ snap, onClose, cv, st, children, label, from, shut }: { snap: Snap | null; onClose(): void; cv: React.RefObject<HTMLCanvasElement | null>; st: React.MutableRefObject<any>; children?: React.ReactNode; label: string; from?: { rect: DOMRect; sel?: string }; shut?: React.MutableRefObject<() => void> }) {
  const root = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    const el = root.current;
    const src = from?.sel ? document.querySelector(from.sel) : null;
    if (!el || reduced()) { onClose(); return; }
    const a = src && src.isConnected
      ? el.animate([{ clipPath: "inset(0px 0px 0px 0px round 0px)" }, { clipPath: clipOf(src.getBoundingClientRect()) }], { duration: 300, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" })
      : el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-out", fill: "forwards" });
    a.onfinish = () => onClose();
  };
  if (shut) shut.current = close;
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !from) return;
    el.style.animation = "none";
    if (reduced()) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" }); return; }
    el.animate([{ clipPath: clipOf(from.rect) }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }], { duration: 460, easing: "cubic-bezier(.32,.72,0,1)" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", k);
    const html = document.documentElement; const prev = html.style.overflow; html.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); html.style.overflow = prev; };
  }, [onClose]);
  const h = snap?.hint;
  return createPortal(
    <div ref={root} className={"rit" + (snap?.dark ? " is-dark" : "")} role="dialog" aria-modal="true" aria-label={label}>
      <div className="rit-stage">
        <canvas ref={cv} className="rit-cv" aria-hidden="true" />
        <div className="rit-top">
          <button type="button" className="rit-x" onClick={close} aria-label="关闭">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
          {snap?.skippable && <button type="button" className="rit-skip" onClick={() => st.current?.skip()}>跳过</button>}
        </div>
        {h && (h.k || h.h) && !snap?.sheet && (
          <div className="rit-hint" aria-live="polite">
            {h.k && <span className="rit-hint-k">{h.k}</span>}
            {h.h && <b>{h.h}</b>}
            {h.s && <small>{h.s}</small>}
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

/* ================================================================ workshop */
const SERIES_IDS: Series[] = ["intaglio", "riso", "emboss", "cyanotype"];
const MEDIUM: Record<Series, string> = { intaglio: "雕版", riso: "孔版", emboss: "压印", cyanotype: "蓝晒" };

export function Workshop({ draft, start, onClose, onPosted }: { draft: Draft; start?: StampSpec; onClose(): void; onPosted(l: Letter): void }) {
  const sentAt = useRef(new Date().toISOString()).current;
  const L = letterFor(draft, sentAt);
  const cands = useRef(smart(L) as StampSpec[]).current;
  const [tab, setTab] = useState<"smart" | "free" | "random">("smart");
  const [pick, setPick] = useState(0);
  const [seed, setSeed] = useState(() => (Math.random() * 1e9) | 0);
  const fakeLetter = useRef({ title: L.title, trigger: draft.trigger, sentAt, stamp: start ?? cands[0] } as unknown as Letter).current;
  const { cv, st, snap } = useStage("make", {
    spec: start ?? cands[0], letter: fakeLetter,
    onDone: ({ spec, print }: { spec: StampSpec; print: any }) => { const l = postLetter(draft, spec, print, sentAt); toast("信寄出了", { tone: "lit" }); onPosted(l); },
  });
  const spec = snap?.spec ?? start ?? cands[0];
  const set = (p: Partial<StampSpec>) => st.current?.setSpec({ ...spec, ...p });
  const S = SERIES[spec.series];
  return (
    <Shell snap={snap} onClose={onClose} cv={cv} st={st} label="邮票工坊">
      {snap?.sheet === "compose" && (
        <div className="rit-sheet rit-sheet--compose">
          <div className="seg3" role="tablist" aria-label="构图方式">
            {([["smart", "推荐"], ["free", "自己调"], ["random", "随机"]] as const).map(([id, n]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => { setTab(id); if (id === "random") st.current?.setSpec(random(L, seed)); if (id === "smart") st.current?.setSpec(cands[pick]); }}>{n}</button>
            ))}
          </div>
          {tab === "smart" && (
            <div className="cands">
              {cands.map((c, i) => (
                <button key={i} type="button" className={"cand" + (pick === i ? " on" : "")} onClick={() => { setPick(i); st.current?.setSpec(c); }}>
                  <SpecStamp spec={c} className="cand-st" label={`${MEDIUM[c.series]}候选`} />
                  <b>{MEDIUM[c.series]}</b>
                </button>
              ))}
            </div>
          )}
          {tab === "smart" && cands[pick]?.why && (
            <ul className="whys">{cands[pick].why!.map((w) => { const real = /（实）/.test(w); return <li key={w} className={real ? "is-real" : "is-cand"}><i>{real ? "实" : "候选"}</i>{w.replace("（实）", "")}</li>; })}</ul>
          )}
          {tab === "free" && (
            <div className="free">
              <Row name="媒介">{SERIES_IDS.map((s) => <Chip2 key={s} on={spec.series === s} onClick={() => { const T = SERIES[s]; set({ series: s, layout: T.layouts.includes(spec.layout) ? spec.layout : T.layouts[0], ground: T.grounds.includes(spec.ground) ? spec.ground : T.grounds[0], ink: 0 }); }}>{MEDIUM[s]}</Chip2>)}</Row>
              <Row name="版式">{S.layouts.map((x: string) => <Chip2 key={x} on={spec.layout === x} onClick={() => set({ layout: x })}>{(LAYOUTS as any)[x].name.replace(/（.*）/, "")}</Chip2>)}</Row>
              {spec.layout === "glyph"
                ? <Row name="字"><input className="glyph-in" maxLength={1} value={spec.glyph ?? ""} onChange={(e) => e.target.value && set({ glyph: e.target.value.slice(-1) })} aria-label="邮票上的字" /></Row>
                : <Row name="图案">{Object.keys(MOTIFS).filter((m) => m !== "none").map((m) => <Chip2 key={m} on={spec.motifs[0] === m} onClick={() => set({ motifs: [m] })}>{(MOTIFS as any)[m].name.replace(/（.*）/, "")}</Chip2>)}</Row>}
              {S.grounds.length > 1 && <Row name="底">{S.grounds.map((g: string) => <Chip2 key={g} on={spec.ground === g} onClick={() => set({ ground: g })}>{(GROUNDS as any)[g].name}</Chip2>)}</Row>}
              <Row name="墨">{(INKSETS as any)[spec.series].map((k: any, i: number) => <Chip2 key={i} on={spec.ink === i} onClick={() => set({ ink: i })}><span className="inkdot" style={{ background: k.ink1, boxShadow: `inset 0 0 0 2px ${k.paper}` }} />{k.name.split(" · ")[0]}</Chip2>)}</Row>
              <Row name="手绘"><Chip2 on={snap.drawing} onClick={() => st.current?.setDrawing(!snap.drawing)}>{snap.drawing ? "画完了" : "在邮票上画"}</Chip2>{!!spec.doodle?.length && <Chip2 onClick={() => { st.current?.clearDoodle(); st.current?.setSpec({ ...spec, doodle: [] }); }}>擦掉</Chip2>}</Row>
            </div>
          )}
          {tab === "random" && (
            <div className="rand">
              <button type="button" className="btn-sec" onClick={() => { const s2 = (Math.random() * 1e9) | 0; setSeed(s2); st.current?.setSpec(random(L, s2)); }}>再开一枚</button>
              <small className="t-num">种子 {seed}，同一个种子总是同一枚</small>
            </div>
          )}
          <div className="rit-acts">
            <button type="button" className="btn-lamp" onClick={() => { three(); st.current?.stepPrint(); }}>开始印{MEDIUM[spec.series]}</button>
          </div>
        </div>
      )}
      {snap?.sheet === "printed" && (
        <div className="rit-sheet">
          <b className="rit-sheet-t">印好了</b>
          {snap.extra && <p className="rit-sheet-s">{snap.extra}</p>}
          <p className="rit-sheet-s">右边的半枚会随信上路，在路上按真实天数慢慢印完</p>
          <div className="rit-acts">
            <button type="button" className="btn-lamp" onClick={() => st.current?.stepTear()}>撕下来</button>
            <button type="button" className="btn-sec" onClick={() => { st.current?.stepTear(); st.current?.skip(); st.current?.skip(); st.current?.skip(); }}>直接寄出</button>
          </div>
        </div>
      )}
    </Shell>
  );
}

function Row({ name, children }: { name: string; children: React.ReactNode }) {
  return <div className="frow"><span className="frow-n">{name}</span><div className="frow-c">{children}</div></div>;
}
function Chip2({ on, onClick, children }: { on?: boolean; onClick(): void; children: React.ReactNode }) {
  return <button type="button" className={"chip2" + (on ? " on" : "")} aria-pressed={!!on} onClick={onClick}>{children}</button>;
}

/* ================================================================ arrival */
export function Arrival({ id, onClose, from }: { id: string; onClose(): void; from?: { rect: DOMRect; sel?: string } }) {
  const letter = useStore((s) => s.letters.find((l) => l.id === id));
  const shut = useRef<() => void>(onClose);
  const first = useRef(letter).current;
  const [reply, setReply] = useState(first?.reply?.text ?? "");
  const { cv, st, snap } = useStage("arrive", {
    letter: first,
    onPostmark: (p: [number, number, number]) => markOpened(id, p),
    onReply: (t: string, w: number) => { if (t.trim()) saveReply(id, t.trim(), w); },
    onReunite: () => reunite(id),
  });
  if (!first) return null;
  const l = letter ?? first;
  const sent = new Date(l.sentAt);
  return (
    <Shell snap={snap} onClose={onClose} cv={cv} st={st} label={`来信：${l.title}`} from={from} shut={shut}>
      {snap?.sheet === "read" && (
        <div className="rit-sheet rit-sheet--read">
          <div className="letter-meta t-num">{sent.getFullYear()}.{sent.getMonth() + 1}.{sent.getDate()} 寄出</div>
          <b className="rit-sheet-t">{l.title}</b>
          <div className="letter-body">{l.body || "（这封信只有邮票）"}</div>
          {l.reply && <p className="rit-sheet-s">你的回信：「{l.reply.text}」</p>}
          <div className="rit-acts">
            {!l.reply && <button type="button" className="btn-sec" onClick={() => st.current?.startReply()}>回信</button>}
            <button type="button" className="btn-lamp" onClick={() => st.current?.stepReunion()}>把两半拼回去</button>
          </div>
        </div>
      )}
      {snap?.sheet === "reply" && (
        <div className="rit-sheet">
          <label className="rit-sheet-s" htmlFor="reply-in">写几个字，按住下面的按钮压进邮票</label>
          <input id="reply-in" className="reply-in" maxLength={8} value={reply} autoFocus onChange={(e) => { setReply(e.target.value); st.current?.setReply(e.target.value); }} placeholder="最多 8 个字" />
          <div className="rit-acts">
            <button type="button" className="btn-lamp press" disabled={!reply.trim()}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); st.current?.press(true); }}
              onPointerUp={() => st.current?.press(false)} onPointerCancel={() => st.current?.press(false)}
              onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) st.current?.press(true); }}
              onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") st.current?.press(false); }}>按住压印</button>
            <button type="button" className="btn-sec" onClick={() => st.current?.stepReunion()}>好了，拼回去</button>
          </div>
        </div>
      )}
      {snap?.sheet === "reunited" && (
        <div className="rit-sheet">
          <b className="rit-sheet-t">{snap.hint.h}</b>
          <p className="rit-sheet-s">收进相册了</p>
          <div className="rit-acts"><button type="button" className="btn-lamp" onClick={() => shut.current()}>好</button></div>
        </div>
      )}
    </Shell>
  );
}
