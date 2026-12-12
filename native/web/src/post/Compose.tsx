import {GlassSelect} from '@/components/liquid-glass/glass-select'
import {GlassTabs,GlassSlideToConfirm,GlassActionButton} from '@/components/liquid-glass'
import {GlassDateReel} from '@/components/liquid-glass/glass-date-reel'
import {GlassInput} from '@/components/liquid-glass/glass-input'
import {GlassDialog,GlassDialogTrigger,GlassDialogContent,GlassDialogTitle,GlassDialogDescription,GlassDialogClose,GlassDialogFooter} from '@/components/liquid-glass/glass-dialog'
import {sweepPage} from '@/components/liquid-glass/glass-sweep'
/**
 * 写信. Two paths from one sheet:
 *   寄出      — HAIZ composes the stamp from the letter (the first smart candidate, or 换一枚 for a
 *              random one) and posts it at once; a one-second send plays over the page and can be
 *              tapped away
 *   去工坊印  — the full workshop: design, print by hand, tear, split, post
 * A letter goes to a date, to an item already in the schedule, or to an event described in words.
 * The last two never arrive on their own: HAIZ proposes, the student confirms.
 */
import { useEffect, useMemo, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { useStore, toast } from "../app/store";
import { now as clockNow } from "../app/time";
import { clock } from "../kernel/motion";
import { random } from "./engine/compose";
import { autoStamp, letterFor, postLetter, AUTO_PRINT, type Draft } from "./store";
import { SpecStamp } from "./StampView";
import type { Letter, StampSpec, Trigger } from "./model";
import { three } from "../afterword/beat";
import "./post.css";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at7 = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 7, 0).toISOString(); };

export function Compose({ onClose, onWorkshop, presetItem }: { onClose(): void; onWorkshop(d: Draft, spec: StampSpec): void; presetItem?: string }) {
  const items = useStore((s) => s.items);
  const t = clockNow();
  const later = useMemo(() => items.filter((i) => i.status === "active" && i.when?.start && i.when.precision !== "vague" && new Date(i.when.start).getTime() > t.getTime()).sort((a, b) => a.when!.start!.localeCompare(b.when!.start!)).slice(0, 30), [items]);
  const [kind, setKind] = useState<Trigger["kind"]>(presetItem ? "item" : "date");
  const [date, setDate] = useState(() => { const d = new Date(t); d.setDate(d.getDate() + 30); return ymd(d); });
  const [itemId, setItemId] = useState(presetItem ?? later[0]?.id ?? "");
  const [event, setEvent] = useState("");
  const [title, setTitle] = useState(() => (presetItem ? `给${items.find((i) => i.id === presetItem)?.title ?? ""}那天的我` : ""));
  const [body, setBody] = useState("");
  const [seed, setSeed] = useState<number | null>(null);
  const [sent, setSent] = useState<Letter | null>(null);

  const trigger: Trigger | null = kind === "date" ? (date && new Date(at7(date)).getTime() > t.getTime() ? { kind: "date", at: at7(date) } : null)
    : kind === "item" ? (itemId ? { kind: "item", itemId, label: items.find((i) => i.id === itemId)?.title ?? "" } : null)
    : event.trim() ? { kind: "event", text: event.trim() } : null;
  const draft: Draft = { title, body, trigger: trigger ?? { kind: "date", at: at7(date) } };
  const spec = useMemo(() => (seed == null ? autoStamp(draft) : (random(letterFor(draft), seed) as StampSpec)), [title, seed, kind, date]);
  const ok = !!trigger && (title.trim() || body.trim());

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector('[role="dialog"][data-open],dialog[open]')) onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  useEffect(() => {
    if (!sent) return;
    const id = window.setTimeout(onClose, clock.intensity < 0.04 ? 0 : 1100);
    return () => clearTimeout(id);
  }, [sent, onClose]);

  const sending=useRef(false)
  const send = () => {
    if (!ok || !trigger || sending.current) return;
    const l = postLetter({ ...draft, trigger }, spec, AUTO_PRINT);
    sending.current=true;
    three();
    toast(kind === "date" ? "信寄出了" : "信寄出了，那件事发生时会先问你", { tone: "lit" });
    const change=()=>setSent(l)
    if(!sweepPage({at:{x:innerWidth/2,y:innerHeight/2},work:Promise.resolve(l),change})) change()
  };

  const quick = (days: number) => { const d = new Date(t); d.setDate(d.getDate() + days); setDate(ymd(d)); };

  return createPortal(
    <div className={"cmp-scrim" + (sent ? " is-sent" : "")} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {sent ? (
        <button type="button" className="qs" onClick={onClose} aria-label="已寄出，点一下关闭">
          <span className="qs-past"><SpecStamp spec={sent.stamp} half="past" className="qs-st" /></span>
          <span className="qs-fut"><SpecStamp spec={sent.stamp} half="future" className="qs-st" /></span>
          <span className="qs-note">左半枚留在存根，右半枚上路了</span>
        </button>
      ) : (
        <div className="cmp" role="dialog" aria-modal="true" aria-label="写信">
          <header className="cmp-h">
            <b>写信</b>
            <button type="button" className="cmp-x" onClick={onClose}>取消</button>
          </header>

          <div className="cmp-sec">
            <span className="cmp-l">寄到</span>
            <GlassTabs className="rf-tabs" aria-label="什么时候抵达" value={kind} onValueChange={setKind} options={[{value:'date',label:'日期'},{value:'item',label:'日程'},{value:'event',label:'事件'}]}/>
            {kind === "date" && (
              <div className="cmp-date">
                <GlassDateReel mode="date" locale="zh-CN" aria-label="抵达日期" min={ymd(new Date(t.getTime()+864e5))} value={date} onValueChange={x=>x&&setDate(x)}/>
                <div className="cmp-quick">{([[7, "一周后"], [30, "一个月后"], [100, "一百天后"], [365, "一年后"]] as const).map(([d, n]) => <button key={d} type="button" onClick={() => quick(d)}>{n}</button>)}</div>
              </div>
            )}
            {kind === "item" && (later.length ? (
              <GlassSelect label="日程里的事" value={itemId} onValueChange={v=>v&&setItemId(v)} options={later.map(i=>({value:i.id,label:i.when!.start!.slice(5,10)+" · "+i.title}))}/>
            ) : <p className="cmp-note">日程里还没有以后的事</p>)}
            {kind === "event" && <GlassInput value={event} onValueChange={setEvent} placeholder="比如：期中考试考完" maxLength={30} aria-label="哪件事" />}
            {kind !== "date" && <p className="cmp-note">信不会自己抵达。到时 HAIZ 会问你这件事是不是已经发生，你确认后才送到；事情改期，信跟着改寄</p>}
          </div>

          <div className="cmp-sec">
            <GlassInput value={title} onValueChange={setTitle} placeholder="标题" maxLength={24} aria-label="标题" />
            <textarea className="cmp-body" value={body} onChange={(e) => setBody(e.target.value)} placeholder="想对那时的自己说的话" rows={6} maxLength={2000} aria-label="正文" />
          </div>

          <div className="cmp-foot">
            <button type="button" className="cmp-stamp" onClick={() => setSeed((Math.random() * 1e9) | 0)} aria-label="换一枚邮票">
              <SpecStamp spec={spec} className="cmp-st" label="自动生成的邮票" />
              <small>换一枚</small>
            </button>
            <div className="cmp-acts">
              <GlassDialog><GlassDialogTrigger disabled={!ok}>寄出</GlassDialogTrigger><GlassDialogContent>
<GlassDialogTitle>{title.trim()||"给未来的我"}</GlassDialogTitle>
<GlassDialogDescription>{kind==="date"?date+" 早上 7 点抵达":kind==="item"?later.find(i=>i.id===itemId)?.title:event}</GlassDialogDescription>
<GlassSlideToConfirm onConfirm={send} pendingLabel="投递中" successLabel="已寄出" errorLabel="请重试">滑动寄出</GlassSlideToConfirm>
<GlassDialogFooter><GlassDialogClose>继续编辑</GlassDialogClose></GlassDialogFooter>
</GlassDialogContent></GlassDialog>
              <GlassActionButton disabled={!ok} pendingLabel="准备邮票" successLabel="已备好" onAction={() => trigger && onWorkshop({ ...draft, trigger }, spec)}>去工坊亲手印</GlassActionButton>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
