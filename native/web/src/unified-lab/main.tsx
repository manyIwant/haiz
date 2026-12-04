import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import type { Role } from "../intel/sender/context";
import { runUnified } from "../intel/unified/runtime";
import "../intelligence-lab/style.css";
import "./style.css";

type Result = Awaited<ReturnType<typeof runUnified>>;
const reminder = {review:"条件或来源待确认","suggested-after-confirmation":"确认后可设置提醒",
  "retain-words":"保留相对时间","no-time":"没有明确时间"};

function App() {
  const [raw,setRaw] = useState("晚饭过后交读书交流页，旧版的先别传。");
  const [now,setNow] = useState("2026-11-30T16:00");
  const [role,setRole] = useState<Role|"">("");
  const [subject,setSubject] = useState("");
  const [source,setSource] = useState(false);
  const [history,setHistory] = useState("");
  const [result,setResult] = useState<Result>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");

  async function submit(e:FormEvent) {
    e.preventDefault();
    if (!raw.trim() || !now) return;
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      setResult(await runUnified(raw,now,history.split("\n"),role?{
        state:"confirmed",assignment:{role,subject:subject.trim()||undefined},
      }:{state:"unknown"},source?"official":"unknown"));
    } catch (e) {
      setError(e instanceof Error?e.message:String(e));
    } finally {
      setBusy(false);
    }
  }

  return <div className="unified">
    <header>
      <nav><a href="./fusion-lab.html">Fusion Lab</a><a href="./unified-replay.html">冻结评测与模块消融</a></nav>
      <h1>HAIZ Intelligence Unified</h1>
      <p>实时模式在浏览器中运行本地 R9 和 Core。请用虚构通知和身份。</p>
    </header>
    <form className="panel" onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>通知原文<textarea value={raw} onChange={e=>setRaw(e.target.value)} maxLength={4000}/></label>
        <div className="unified-inputs">
          <label>参考时间<input type="datetime-local" required value={now} onChange={e=>setNow(e.target.value)}/></label>
          <label>虚构发信人角色<select value={role} onChange={e=>setRole(e.target.value as Role|"")}>
            <option value="">未知</option><option value="teacher">教师</option><option value="representative">课代表</option>
            <option value="monitor">班长</option><option value="peer">同学</option>
          </select></label>
          <label>已确认任教学科<input value={subject} onChange={e=>setSubject(e.target.value)} maxLength={20}/></label>
          <label><input type="checkbox" checked={source} onChange={e=>setSource(e.target.checked)}/> 将通知来源设为独立已核实</label>
        </div>
        <label>已确认历史事项（每行一条）<textarea value={history} onChange={e=>setHistory(e.target.value)} maxLength={1500}/></label>
        <button type="submit">实时运行</button>
      </fieldset>
    </form>
    <p aria-live="polite">{busy?"本地推理中…":error}</p>
    {result&&<section className="panel">
      <h2>学生会看到什么</h2>
      <p>建议基于 {result.unified.anchor}。实时研究配置保留 R9 的时间证据，事项与提醒需学生确认。</p>
      {!result.unified.tasks.length&&<p>没有可建议的新待办。</p>}
      {result.unified.tasks.map(t=><article key={t.index}>
        <h3>{t.evidence.text}</h3>
        {t.subject&&<p>科目 {t.subject.value} · {t.subject.origin==="inferred"?"发信人上下文":"原文"}</p>}
        {t.audience&&<p>适用人群 {t.audience.value}</p>}
        {t.conditions.map(c=><p key={c.s}>条件 {c.text}</p>)}
        {t.requirements.map(c=><p key={c.s}>附加要求 {c.text}</p>)}
        {t.exemptions.map(c=><p key={c.s}>豁免 {c.text}</p>)}
        <p>{reminder[t.reminder]} {t.time?.evidence.text} {t.time?.normalized?.start}</p>
      </article>)}
      {result.unified.reviews.map((r,i)=><article key={i}><h3>{r.evidence.text}</h3><p>{r.reason} {r.target}</p></article>)}
      <details><summary>Claude、R9、Unified 与 Core 时间覆盖对照</summary><pre>{JSON.stringify(result,null,2)}</pre></details>
    </section>}
  </div>;
}

createRoot(document.getElementById("root")!).render(<App/>);
