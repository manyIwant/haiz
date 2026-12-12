/**
 * 收件 · HAIZ Capture (Native 004). One entry for everything that should become an action: chosen
 * class-group notifications, the share sheet, a pasted text, a picture of a notice, voice. Each
 * message shows what HAIZ read and where in the text it read it; items are added with one tap,
 * changes to existing 事项 are shown as a before → after the student confirms. Nothing is added
 * from a message without that tap, and HAIZ never claims it received everything.
 */
import { Guess, When } from "../afterword/certainty";
import { WEEK, PERIODS } from "../data/demo";
import { mins, now as clockNow } from "../app/time";
import { three, beatOn } from "../afterword/beat";
import { useMemo, useRef, useState } from "react";
import { useStore, setState, toast } from "../app/store";
import { go } from "../app/router";
import { PageHead } from "../ui/PageHead";
import { Section } from "../ui/Section";
import { Segmented } from "../ui/controls";
import { ingest, acceptAll, acceptCandidate, applyProposal, dismiss, ignoreRaw, forgetRaw, pointRaw } from "../services/capture";
import { POINT_LABEL, type PointAs } from "../intel/point";
import { fmtTime } from "../intel/time";
import { CHANGE_LABEL, ITEM_KIND_LABEL, type Candidate, type ChangeProposal, type Origin, type Span, type TimeValue } from "../intel/types";
import { SOURCE_NAME, type RawMessage } from "../domain/model";
import { IntakeSettings } from "./Inbox";
import { recognizeImage, ocrStatus } from "../services/ocr";
import { looksMarked, handPaper } from "../mistakes/cut";
import "./inbox.css";
import "./capture.css";

const ORIGIN_NAME: Record<Origin, string> = { explicit: "原文", lexicon: "词典", schedule: "课表", inferred: "推断", user: "我改的" };
const ago = (t: number) => { const d = (Date.now() - t) / 6e4; return d < 1 ? "刚刚" : d < 60 ? `${Math.floor(d)} 分钟前` : d < 1440 ? `${Math.floor(d / 60)} 小时前` : `${new Date(t).getMonth() + 1}月${new Date(t).getDate()}日`; };

export function Capture(_p: { phone: boolean }) {
  const raws = useStore((s) => s.raws);
  const [tab, setTab] = useState<"open" | "done">("open");
  const list = useMemo(() => raws.filter((r) => (tab === "open" ? !r.settled : r.settled)).slice(0, 60), [raws, tab]);
  const open = raws.filter((r) => !r.settled).length;
  return (
    <div className="inbox cap">
      <PageHead title="收件" sub="只在本机识别" />
      <Composer />
      <Section title="待处理" action={<Segmented value={tab} onChange={setTab} size="sm" label="收件分类" options={[{ id: "open", label: `待处理 ${open || ""}`.trim() }, { id: "done", label: "已处理" }]} />}>
        {list.length ? <ul className="ib-list">{list.map((r, n) => <RawCard key={r.id} raw={r} n={n} />)}</ul>
          : <p className="ib-empty">{tab === "open" ? "没有待处理的消息" : "处理过的消息会留在这里，可以回看原文"}</p>}
      </Section>
      <Boundary />
      <details className="cap-fold"><summary>班群通知接入（Android）</summary><IntakeSettings /></details>
    </div>
  );
}

/* ------------------------------------------------------------ input */
function Composer() {
  const [t, setT] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [img, setImg] = useState<RawMessage["image"]>();
  // a marked paper is not a notice: say so, and hand it to the 错题本
  const [paper, setPaper] = useState<File | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const send = async (text: string, source: "paste" | "ocr", image?: RawMessage["image"]) => {
    const r = await ingest({ source, group: source === "paste" ? "" : "图片", text, image });
    setImg(undefined);
    setMsg(!r ? "这条和已经收到的消息重复了" : r.result?.irrelevant ? `没有找到需要做的事（${r.result.irrelevantWhy}）` : `读出 ${r.result!.items.length} 个事项${r.result!.changes.length ? `、${r.result!.changes.length} 处变更` : ""}`);
  };
  const pick = async (f: File) => {
    setBusy(true); setMsg("正在本机识别图片…"); setPaper(null);
    void looksMarked(f).then((y) => { if (y) setPaper(f); });
    try {
      const r = await recognizeImage(f);
      if (!r.text.trim()) { setMsg(`没有识别到文字（${r.engine}）。`); return; }
      setT(r.text);
      setImg({ name: (f as File).name || "图片", dataUrl: r.thumb, engine: r.engine, confidence: r.lines?.length ? r.lines.reduce((a, l) => a + l.conf, 0) / r.lines.length : undefined });
      setMsg(`已用 ${r.engine} 识别（${Math.round(r.ms)} ms）。请核对文字后点「识别」。原图只保存在本机。`);
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="ib-paste cap-comp" data-rv>
      <textarea value={t} rows={3} placeholder="粘贴班群通知、老师的消息或作业要求。例如：周日晚自习之前把物理实验报告交给课代表，数学练习册做到第38页" onChange={(e) => { setT(e.target.value); setMsg(""); }} />
      <div className="ib-paste-r">
        <small>{paper ? <>这像是批改过的卷子 <button type="button" className="link" onClick={() => { handPaper(paper); setPaper(null); go("mistakes"); }}>去剪错题</button></> : msg || "也可以在微信里长按文字 → 分享给 HAIZ；或者选一张通知截图"}</small>
        <span className="cap-btns">
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = ""; }} />
          <button type="button" className="ib-pill" disabled={busy} onClick={() => file.current?.click()} title={ocrStatus().note}>图片</button>
          <button type="button" className="ib-pill ib-pill--pri" disabled={!t.trim() || busy} onClick={() => { const x = t.trim(); setT(""); void send(x, img ? "ocr" : "paste", img); }}>识别</button>
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ one message */
function marks(text: string, r: RawMessage["result"]): { s: number; e: number; cls: string; tip: string }[] {
  if (!r) return [];
  const out: { s: number; e: number; cls: string; tip: string }[] = [];
  const add = (sp: Span | undefined, cls: string, tip: string) => { if (sp && text.slice(sp.s, sp.e) === sp.text) out.push({ s: sp.s, e: sp.e, cls, tip }); };
  for (const i of r.items) { add(i.when?.evidence, "m-time", "时间"); add(i.place?.evidence, "m-place", "地点"); add(i.recipient?.evidence, "m-who", "交给"); add(i.audience?.evidence, "m-aud", "适用对象"); add(i.subject?.evidence, "m-subj", "科目"); }
  for (const c of r.changes) add(c.newWhen?.evidence, "m-time", "新时间");
  for (const u of r.unresolved) add(u.span, "m-ask", "需要确认");
  return out.sort((a, b) => a.s - b.s).filter((m, i, a) => i === 0 || m.s >= a[i - 1].e);
}
function Marked({ raw }: { raw: RawMessage }) {
  const ms = marks(raw.text, raw.result);
  const parts: React.JSX.Element[] = [];
  let k = 0;
  for (const m of ms) { if (m.s > k) parts.push(<span key={k} data-o={k}>{raw.text.slice(k, m.s)}</span>); parts.push(<mark key={"m" + m.s} data-o={m.s} className={m.cls} title={m.tip}>{raw.text.slice(m.s, m.e)}</mark>); k = m.e; }
  if (k < raw.text.length) parts.push(<span key={k} data-o={k}>{raw.text.slice(k)}</span>);
  return <p className="cap-text">{parts}</p>;
}
/** where a DOM selection falls in the message text (each run carries its offset as data-o) */
function selIn(root: Element | null): { s: number; e: number } | null {
  const sel = window.getSelection();
  if (!root || !sel || sel.isCollapsed || !sel.rangeCount) return null;
  const off = (n: Node, o: number) => { const el = (n.nodeType === 3 ? n.parentElement : n as Element)?.closest("[data-o]"); return el && root.contains(el) ? Number(el.getAttribute("data-o")) + (n.nodeType === 3 ? o : 0) : null; };
  const r = sel.getRangeAt(0);
  const a = off(r.startContainer, r.startOffset), b = off(r.endContainer, r.endOffset);
  return a === null || b === null || b <= a ? null : { s: a, e: b };
}

function RawCard({ raw, n }: { raw: RawMessage; n: number }) {
  const r = raw.result;
  const [why, setWhy] = useState(false);
  const slip = useRef<HTMLDivElement>(null);
  const [pt, setPt] = useState<{ s: number; e: number } | null>(null);
  const [ptMsg, setPtMsg] = useState("");
  const look = () => { const s = selIn(slip.current?.querySelector(".cap-text") ?? null); if (s) { setPt(s); setPtMsg(""); } };
  const point = (as: PointAs) => { if (!pt) return; const err = pointRaw(raw.id, pt, as); if (err) setPtMsg(err); else { setPt(null); window.getSelection()?.removeAllRanges(); toast(`记下了：「${raw.text.slice(pt.s, pt.e).trim().slice(0, 12)}」是${POINT_LABEL[as]}`); } };
  const pendingItems = (r?.items ?? []).filter((i) => !raw.decisions[i.id]);
  return (
    <li className={"ib-card cap-card" + (raw.settled ? " is-dismissed" : "")} style={{ ["--i" as any]: Math.min(n, 8) }}>
      <div className="cap-slip" ref={slip} onMouseUp={look} onTouchEnd={() => setTimeout(look, 30)} onKeyUp={look}>
        <div className="ib-src">
          <span className={`ib-app ib-app--${raw.source}`}>{SOURCE_NAME[raw.source] ?? raw.source}</span>
          {(raw.group || raw.sender) && <span className="ib-grp">{raw.group}{raw.sender && <em>{raw.group ? " · " : ""}{raw.sender}</em>}</span>}
          {raw.also.length ? <span className="ib-grp"><em>另有 {raw.also.length} 处相同</em></span> : null}
          <time>{ago(raw.receivedAt)}</time>
        </div>
        <Marked raw={raw} />
        {pt && !raw.settled && (
          <div className="cap-point" role="group" aria-label="指着原文改">
            <span>「{raw.text.slice(pt.s, pt.e).trim().slice(0, 14)}」是</span>
            {(Object.keys(POINT_LABEL) as PointAs[]).map((k) => <button key={k} type="button" className="ib-pill" onClick={() => point(k)}>{POINT_LABEL[k]}</button>)}
            <button type="button" className="link" onClick={() => { setPt(null); setPtMsg(""); }}>算了</button>
            {ptMsg && <small>{ptMsg}</small>}
          </div>
        )}
      </div>
      {raw.image && <figure className="cap-img">{raw.image.dataUrl && <img src={raw.image.dataUrl} alt="原图" loading="lazy" />}<figcaption>由这张图识别（{raw.image.engine}{raw.image.confidence ? `，平均置信 ${Math.round(raw.image.confidence * 100)}%` : ""}）· 原图只存在本机</figcaption></figure>}
      {r?.irrelevant && <p className="ib-empty">没有需要做的事：{r.irrelevantWhy}</p>}
      {r?.unresolved.map((u) => <AskTerm key={u.term} term={u.term} hint={u.hint} />)}
      {r?.items.map((c) => <CandidateRow key={c.id} raw={raw} c={c} />)}
      {r?.changes.map((c) => <ChangeRow key={c.id} raw={raw} ch={c} />)}
      <div className="ib-acts">
        {pendingItems.length > 1 && <button type="button" className="ib-act ib-act--pri" onClick={() => { const k = acceptAll(raw.id); toast(`已加入 ${k} 项`, { tone: "lit" }); }}>全部加入（{pendingItems.filter((i) => i.appliesToMe !== false && !i.duplicateOf).length}）</button>}
        {!raw.settled && <button type="button" className="ib-act ib-act--ghost" onClick={() => ignoreRaw(raw.id)}>整条忽略</button>}
        {raw.settled && <button type="button" className="ib-act ib-act--del" onClick={() => forgetRaw(raw.id)}>删除原文</button>}
        <button type="button" className={"ib-act" + (why ? " is-on" : "")} onClick={() => setWhy(!why)}>{r ? (r.tier === "core" ? "规则" : r.tier === "lite" ? "Lite" : "Deep") : "—"} · 依据</button>
      </div>
      {why && r && <div className="ib-why"><span>{r.tier === "core" ? "规则引擎" : r.tier === "lite" ? "Lite 抽取模型" : "Deep 端侧模型"}，{r.ms.toFixed(r.ms < 10 ? 1 : 0)} ms</span>{r.routeWhy.map((w, i) => <span key={i}>{w}</span>)}{r.rejected?.map((w, i) => <span key={"r" + i} className="cap-rej">校验：{w}</span>)}</div>}
    </li>
  );
}

function OriginTag({ o }: { o?: Origin }) { return o && o !== "explicit" ? <em className={"cap-o cap-o--" + o}>{ORIGIN_NAME[o]}</em> : null; }

function CandidateRow({ raw, c }: { raw: RawMessage; c: Candidate }) {
  const d = raw.decisions[c.id];
  const memberships = useStore((s) => s.profile.memberships);
  const [mine, setMine] = useState<boolean | null>(c.appliesToMe ?? null);
  const items = useStore((s) => s.items);
  const dup = c.duplicateOf ? items.find((i) => i.id === c.duplicateOf!.eventId) : null;
  const audTopic = c.audience && /^参加(.{1,6}?)的/.exec(c.audience.value)?.[1];
  return (
    <div className={`cap-item cap-item--${c.kind}` + (d ? " is-decided" : "")}>
      <div className="ib-read">
        <span className={`ib-kind ib-kind--${c.kind}`}>{ITEM_KIND_LABEL[c.kind]}</span>
        <div className="ib-what">
          <b className={"ib-title" + (d ? "" : " w-cand")}>{c.title}</b>
          <span className="ib-meta">
            {c.subject && <span>{c.subject.value}<OriginTag o={c.subject.origin} /></span>}
            <span className={c.when ? "ib-due" : "cap-missing"}>{c.when ? <Guess guessed={c.when.origin === "inferred"}><When w={c.when.value} text={fmtTime(c.when.value)} /></Guess> : <>时间待确认（原文没有写）<small className="cap-hint">原文里其实有？选中那几个字</small></>}{c.when && <OriginTag o={c.when.origin} />}</span>
            {c.place && <span>{c.place.value}<OriginTag o={c.place.origin} /></span>}
            {c.recipient && <span>交给 {c.recipient.value}</span>}
            {c.scope && <span>{c.scope.value}</span>}
          </span>
          {c.audience && (
            <span className="cap-aud">仅适用于：{c.audience.value}
              {mine === null && audTopic && <><button type="button" onClick={() => { setMine(true); setState((s) => ({ profile: { ...s.profile, memberships: [...new Set([...memberships, audTopic])] } })); }}>我是</button><button type="button" onClick={() => setMine(false)}>不是我</button></>}
              {mine === true && <b> · 适用于我</b>}{mine === false && <b> · 与我无关</b>}
            </span>
          )}
          {c.materials.length > 0 && <span className="cap-sub">携带：{c.materials.map((m) => m.value).join("、")}</span>}
          {c.requirements.map((q, i) => <span key={i} className="cap-sub">要求：{q.value}</span>)}
          {c.exceptions.map((q, i) => <span key={i} className="cap-sub">例外：{q.value}</span>)}
          {c.steps.length > 0 && <ol className="cap-steps">{c.steps.map((s) => <li key={s.id} className={"cap-step--" + s.origin}>{s.text}<em>{s.origin === "notice" ? "通知要求" : s.origin === "haiz" ? "HAIZ 建议" : "我加的"}</em></li>)}</ol>}
          {!d && c.when?.value?.start && <Landing w={c.when.value} />}
          {!d && c.when?.origin === "inferred" && <span className="unsure-note">原文没有写明时间，{fmtTime(c.when.value)}是 HAIZ 推测的，加入前请核对</span>}
          {dup && <span className="cap-dup">可能已经有了：「{dup.title}」</span>}
        </div>
      </div>
      {!d && (
        <div className="ib-acts">
          <button type="button" className="ib-act ib-act--pri" onClick={(e) => { beatOn(e.currentTarget.closest(".cap-item")); three(); const it = acceptCandidate(raw.id, c.id, mine === false ? { appliesToMe: false } : mine === true ? { appliesToMe: true } : {}); if (it) toast(`已加入：${it.title.slice(0, 16)}`, { tone: "lit" }); }}>{dup ? "仍然加入" : "加入"}</button>
          <button type="button" className="ib-act ib-act--ghost" onClick={() => dismiss(raw.id, c.id)}>{dup ? "已有，忽略" : "不需要"}</button>
        </div>
      )}
      {d && <span className="ib-linked">{d.d === "accepted" ? <>已加入 · <button type="button" className="link" onClick={() => setState({ inspector: { kind: "item", id: d.itemId! } })}>查看</button></> : "已忽略"}</span>}
    </div>
  );
}

/**
 * 下文 II · where it will land. Before the student accepts, the candidate is shown on a small ruler
 * of that day: the day's lessons as a faint rhythm, the item as one mark. A time known only to the
 * day is drawn as the whole day, dashed — never as a point it does not have.
 */
function Landing({ w }: { w: TimeValue }) {
  const d = new Date(w.start!);
  const wd = (d.getDay() + 6) % 7;
  const lessons = wd < 5 ? WEEK[wd] : null;
  const x0 = 7 * 60, x1 = 22 * 60;
  const px = (m: number) => `${(((Math.min(x1, Math.max(x0, m)) - x0) / (x1 - x0)) * 100).toFixed(2)}%`;
  const m = d.getHours() * 60 + d.getMinutes();
  const exact = w.precision === "minute";
  let where = "";
  if (exact && lessons) {
    PERIODS.forEach((p) => { const s0 = mins(p.start), e0 = mins(p.end); if (m === e0) where = `第 ${p.n} 节后`; else if (m >= s0 && m < e0) where = `第 ${p.n} 节${lessons[p.n - 1]?.subject ?? ""}课上`; });
    if (!where && m > mins(PERIODS[PERIODS.length - 1].end)) where = "放学后";
  }
  return (
    <span className={"land" + (exact ? "" : " is-day")} aria-label={exact ? `放在${dayLabelOf(d)} ${where}` : `放在${dayLabelOf(d)}这一天，没有具体时间`}>
      <span className="land-day">{dayLabelOf(d)}{exact ? (where ? ` · ${where}` : "") : " · 只写了这一天"}</span>
      <span className="land-ruler" aria-hidden="true">
        {lessons && PERIODS.map((p) => <i key={p.n} className="land-les" style={{ left: px(mins(p.start)), width: `calc(${px(mins(p.end))} - ${px(mins(p.start))})` }} />)}
        {[8, 12, 17, 21].map((h) => <b key={h} className="land-tick" style={{ left: px(h * 60) }}><small>{h}</small></b>)}
        {exact ? <em className="land-mark" style={{ left: px(m) }} /> : <em className="land-span" />}
      </span>
    </span>
  );
}
const dayLabelOf = (d: Date) => {
  const t0 = new Date(clockNow()); t0.setHours(0, 0, 0, 0);
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  const diff = Math.round((x.getTime() - t0.getTime()) / 864e5);
  const wdn = "日一二三四五六"[d.getDay()];
  return diff === 0 ? "今天" : diff === 1 ? "明天" : diff > 1 && diff < 7 ? `周${wdn}` : `${d.getMonth() + 1}月${d.getDate()}日 周${wdn}`;
};

function ChangeRow({ raw, ch }: { raw: RawMessage; ch: ChangeProposal }) {
  const d = raw.decisions[ch.id];
  const items = useStore((s) => s.items);
  const [pick, setPick] = useState<string | undefined>(ch.match?.eventId);
  const target = items.find((i) => i.id === pick);
  const alts = (ch.alternatives ?? []).map((a) => items.find((i) => i.id === a.eventId)).filter(Boolean) as typeof items;
  return (
    <div className="cap-item cap-change">
      <div className="ib-read">
        <span className="ib-kind cap-kind-change">{CHANGE_LABEL[ch.op]}</span>
        <div className="ib-what">
          <b className="ib-title">{target ? target.title : "需要你指出是哪一项"}</b>
          <span className="ib-meta">
            {ch.op === "reschedule" && target && <span className="cap-diff"><s>{fmtTime(target.when)}</s> → <b>{ch.newWhen ? fmtTime(ch.newWhen.value) : "时间未写明"}</b></span>}
            {(ch.op === "amend" || ch.op === "exempt") && <span>补充：{ch.amend?.value}</span>}
            {(ch.op === "cancel" || ch.op === "retract") && <span>{ch.op === "cancel" ? "取消这项安排" : "撤回这项通知"}</span>}
          </span>
          {ch.match && pick === ch.match.eventId && <small className="cap-sub">为什么是它：{ch.match.why.join("、")}</small>}
          {!d && alts.length > 1 && <span className="cap-alts">{alts.map((a) => <button key={a.id} type="button" className={"ib-pill" + (a.id === pick ? " is-on" : "")} onClick={() => setPick(a.id)}>{a.title.slice(0, 12)}</button>)}</span>}
          {!d && !alts.length && <small className="cap-sub">没有找到对应的已有事项。可能是在 HAIZ 之外布置的：可以把原通知也粘贴进来</small>}
        </div>
      </div>
      {!d && <div className="ib-acts">
        <button type="button" className="ib-act ib-act--pri" disabled={!pick} onClick={() => applyProposal(raw.id, ch.id, pick)}>确认修改</button>
        <button type="button" className="ib-act ib-act--ghost" onClick={() => dismiss(raw.id, ch.id)}>不改</button>
      </div>}
      {d && <span className="ib-linked">{d.d === "accepted" ? "已更新，历史可回看" : "未修改"}</span>}
    </div>
  );
}

function AskTerm({ term, hint }: { term: string; hint: string }) {
  const lex = useStore((s) => s.lexicon);
  const known = lex.find((e) => e.term === term && e.value);
  const [v, setV] = useState("");
  if (known) return <p className="cap-ask">「{term}」= {known.value}（你的词典）</p>;
  const isTime = /返校|几点|时间/.test(hint);
  return (
    <div className="cap-ask">
      <span>{hint}</span>
      <input value={v} placeholder={isTime ? "例如 17:30" : "例如 艺术楼二楼琴房"} onChange={(e) => setV(e.target.value)} />
      <button type="button" className="ib-pill" disabled={!v.trim()} onClick={() => {
        if (term === "返校" && /^\d{1,2}:\d{2}$/.test(v.trim())) setState((s) => ({ profile: { ...s.profile, returnTime: { weekday: 7, time: v.trim().padStart(5, "0") } } }));
        else setState((s) => ({ lexicon: [...s.lexicon.filter((e) => e.term !== term), { term, kind: isTime ? "time" : /地方|哪里/.test(hint) ? "place" : "thing", value: v.trim(), by: "mine" }] }));
        toast(`记住了：${term} = ${v.trim()}`);
      }}>记住</button>
      <button type="button" className="link" onClick={() => go("intel")}>词典</button>
    </div>
  );
}

/* ------------------------------------------------------------ honest limits */
function Boundary() {
  return (
    <details className="cap-fold cap-limits">
      <summary>HAIZ 能收到什么，收不到什么</summary>
      <ul>
        <li><b>能：</b>你选定的班群里、Android 推送到通知栏的新文字通知；你分享给 HAIZ 的文字；你粘贴的文字；你选的图片（本机识别）。</li>
        <li><b>收不到：</b>聊天里的图片、文件和语音内容（通知栏只显示“[图片]”）；设了免打扰或被系统折叠、没有推送的消息；开启接入之前的历史消息；被系统截断的长消息只能收到前半段。</li>
        <li>所以 HAIZ <b>不保证收全</b>。重要通知可以长按 → 分享给 HAIZ，或截图后在上面选图片补充</li>
        <li>不读取任何应用的聊天数据库，不需要账号密码，不上传图片、成绩或聊天内容</li>
      </ul>
    </details>
  );
}
export default Capture;
