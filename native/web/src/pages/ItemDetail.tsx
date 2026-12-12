import {Checkbox} from '@/components/liquid-glass/controls/Checkbox'
import {GlassInput} from '@/components/liquid-glass/glass-input'
/**
 * 事项详情. What, why, when, where, what to bring, steps (each marked as the notice's, HAIZ's
 * suggestion or the student's own), and the full history back to the original messages.
 * Simple items stay simple: empty sections are not drawn.
 */
import { useState } from "react";
import { setState, toast, useStore, updateItem, startFocus } from "../app/store";
import { go } from "../app/router";
import { Button } from "../ui/controls";
import { fmtTime } from "../intel/time";
import { ITEM_KIND_LABEL, type TimeValue } from "../intel/types";
import { complete, cancel, edit, toggleStep, addStep, dropStep } from "../domain/ops";
import { SOURCE_NAME } from "../domain/model";
import { SealMark, sealOf, Guess, When, uncertaintyNote, guessedWhen } from "../afterword/certainty";
import { writeTo } from "../post/clock";
import { conflicts } from "../domain/views";
import { contextNow } from "../services/intel";
import { now as clockNow } from "../app/time";

const ORIGIN: Record<string, string> = { lexicon: "词典", schedule: "课表", inferred: "HAIZ 推断", user: "我改的" };
const BY: Record<string, string> = { notice: "通知", me: "我", class: "班级", haiz: "HAIZ" };
const stamp = (t: number) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const toLocal = (w?: TimeValue | null) => (w?.start ?? "").slice(0, 16);

export function ItemBody({ id, close }: { id: string; close: () => void }) {
  const items = useStore((s) => s.items);
  const it = items.find((x) => x.id === id);
  const [step, setStep] = useState("");
  const [moving, setMoving] = useState(false);
  const [when, setWhen] = useState("");
  if (!it) return <p className="dt-p">这项事已经不在了</p>;
  const done = it.status === "done", gone = it.status === "cancelled";
  // where a field came from only matters when someone else's message wrote the item; on the student's own items every field is theirs
  const o = (k: keyof typeof it.origin) => (it.sources.length && it.origin[k] && it.origin[k] !== "explicit" ? <em className="cap-o">{ORIGIN[it.origin[k]!]}</em> : null);
  const startMs = it.when?.start ? new Date(it.when.start).getTime() : null;
  const ahead = startMs !== null && startMs > clockNow().getTime();
  // finishing means something for a task; an event or exam that has not happened yet cannot be "done"
  const finishable = !!it.when?.deadline || it.kind === "homework" || it.kind === "deadline" || it.kind === "bring" || !ahead;
  const clash = !done && !gone ? conflicts(items, contextNow().schedule).find((c) => c.a.id === it.id || c.b?.id === it.id) : undefined;
  const move = (iso: string) => {
    const precision = iso.length > 10 ? "minute" : "day";
    const v: TimeValue = { start: iso, end: null, deadline: it.when?.deadline ?? false, precision, label: "我改的时间" };
    updateItem(it.id, (x) => edit(x, { when: v }, `改到 ${fmtTime(v)}`));
    setMoving(false); toast(`已改到 ${fmtTime(v)}`);
  };
  return (
    <>
      <div className="dt-k">{ITEM_KIND_LABEL[it.kind]}{it.subject && <> · {it.subject}{o("subject")}</>}{gone && " · 不做了"}{sealOf(it) !== "我" && <SealMark seal={sealOf(it)} />}</div>
      <h3 className={"dt-t" + (done || gone ? " is-done" : "")}>{it.title}</h3>
      <div className="dt-rows">
        <div className="dt-row"><span>时间</span><span className="t-num"><Guess guessed={guessedWhen(it)}><When w={it.when} text={it.when ? fmtTime(it.when) : "待确认"} /></Guess>{o("when")}</span></div>
        {it.place && <div className="dt-row"><span>地点</span><span>{it.place}{o("place")}</span></div>}
        {it.recipient && <div className="dt-row"><span>交给</span><span>{it.recipient}{o("recipient")}</span></div>}
        {it.scope && <div className="dt-row"><span>范围</span><span>{it.scope}</span></div>}
        {it.audience && <div className="dt-row"><span>适用</span><span>{it.audience}{it.appliesToMe === false ? " · 与我无关" : it.appliesToMe ? " · 我在其中" : ""}</span></div>}
        {it.materials.length > 0 && <div className="dt-row"><span>携带</span><span>{it.materials.join("、")}</span></div>}
      </div>
      {uncertaintyNote(it) && <p className="unsure-note">{uncertaintyNote(it)}</p>}
      {it.requirements.length > 0 && <div className="dt-sub"><span className="t-label">要求与补充</span>{it.requirements.map((r, i) => <p key={i} className="dt-p">{r}</p>)}</div>}
      {(it.steps.length > 0 || !done) && (
        <div className="dt-sub">
          <span className="t-label">步骤</span>
          {it.steps.map((s) => (
            <div key={s.id} className={"it-step" + (s.done ? " is-done" : "")}>
              <Checkbox label={s.text} checked={!!s.done} onChange={() => updateItem(it.id, (x) => toggleStep(x, s.id))} />

              <em>{s.origin === "notice" ? "通知要求" : s.origin === "haiz" ? "HAIZ 建议" : "我加的"}</em>
              {s.origin !== "notice" && <button type="button" aria-label="去掉这一步" onClick={(e) => { e.preventDefault(); updateItem(it.id, (x) => dropStep(x, s.id)); }}>×</button>}
            </div>
          ))}
          <form className="it-add" onSubmit={(e) => { e.preventDefault(); if (step.trim()) { updateItem(it.id, (x) => addStep(x, step.trim())); setStep(""); } }}>
            <GlassInput value={step} aria-label="加一步" placeholder="加一步（可选）" onValueChange={setStep}/>
          </form>
        </div>
      )}
      {clash && (
        <p className="dt-clash">{clash.lesson ? `和第 ${clash.lesson.n} 节${clash.lesson.subject}课冲突` : `和「${(clash.a.id === it.id ? clash.b : clash.a)?.title}」相隔不到半小时`}，可以改时间，或者先留着</p>
      )}
      {!gone && (
        <div className="dt-acts">
          {finishable && !clash
            ? <Button kind={done ? "sec" : "pri"} onClick={() => { updateItem(it.id, (x) => complete(x, !done)); toast(done ? "已恢复为未完成" : "完成了一项", { tone: done ? "plain" : "lit" }); }}>{done ? "恢复未完成" : "完成"}</Button>
            : null}
          {!done && <Button kind={finishable && !clash ? "sec" : "pri"} onClick={() => { setMoving(!moving); setWhen(toLocal(it.when)); }}>改时间</Button>}
          {!done && (
            <details className="dt-more">
              <summary>更多</summary>
              <div>
                {finishable && <Button kind="ghost" icon="focus" onClick={() => { startFocus(25, it.title.slice(0, 12)); close(); go("focus"); }}>专注 25 分钟</Button>}
                {ahead && <Button kind="ghost" onClick={() => { close(); writeTo(it.id); go("post"); }}>给那天的自己寄一封信</Button>}
                <Button kind="ghost" onClick={() => { updateItem(it.id, cancel); toast("移到了不做了，这里可以恢复"); }}>不做了</Button>
              </div>
            </details>
          )}
        </div>
      )}
      {moving && (
        <div className="it-move">
          {it.when?.start && <button type="button" className="ib-pill" onClick={() => { const d = new Date(it.when!.start!); d.setDate(d.getDate() + 1); const p = (n: number) => String(n).padStart(2, "0"); move(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}${it.when!.start!.slice(10, 16)}`); }}>推迟一天</button>}
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          <button type="button" className="ib-pill ib-pill--pri" disabled={!when} onClick={() => move(when)}>确定</button>
        </div>
      )}
      {gone && <div className="dt-acts"><Button kind="sec" onClick={() => updateItem(it.id, (x) => complete(x, false))}>恢复这项</Button></div>}
      {it.sources.length > 0 && (
        <div className="dt-sub">
          <span className="t-label">来源</span>
          {it.sources.map((s, i) => (
            <button key={i} type="button" className="dt-link it-src" onClick={() => { setState({ inspector: null }); go("inbox"); }}>
              <b>「{s.quote.length > 60 ? s.quote.slice(0, 60) + "…" : s.quote}」</b>
              <span>{SOURCE_NAME[s.source] ?? s.source}{s.group ? ` · ${s.group}` : ""} · {stamp(s.at)}</span>
            </button>
          ))}
        </div>
      )}
      <details className="it-hist">
        <summary>变更记录（{it.history.length}）</summary>
        <ol>{[...it.history].reverse().map((h) => <li key={h.id}><time>{stamp(h.at)}</time><b>{BY[h.by]}</b><span>{h.note}</span></li>)}</ol>
      </details>
    </>
  );
}
