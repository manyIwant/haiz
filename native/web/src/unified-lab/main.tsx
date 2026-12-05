import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import type { Role } from "../intel/sender/context";
import { runUnified } from "../intel/unified/runtime";
import { makeContext } from "../intel/context";
import type { SenderContext } from "../intel/sender/context";
import type { KnownEvent } from "../intel/types";
import type { runSegmentStudy } from "../intel/unified/segment-runtime";
import { classifyDirective } from "../intel/unified/directive.mjs";
import directiveWeights from "../../../intel-lab/unified/next/results/directive.json";
import "../intelligence-lab/style.css";
import "./style.css";

type Result = Awaited<ReturnType<typeof runUnified>>;
const reminder = {review:"条件或来源待确认","suggested-after-confirmation":"确认后可设置提醒",
  "retain-words":"保留相对时间","no-time":"没有明确时间"};

function historyEvents(input:string,group:string,lastMentionAt:number):KnownEvent[] {
  return input.split("\n").map(line => {
    const [title,subject] = line.split("|",2).map(value => value.trim());
    return {title,subject:subject||undefined};
  }).filter(event=>event.title).slice(0,6).map((event,i)=>({
    ...event,id:"history-"+(i+1),group,lastMentionAt,status:"active",
  }));
}

function App() {
  const [raw,setRaw] = useState("晚饭过后交读书交流页，旧版的先别传。");
  const [now,setNow] = useState("2026-11-30T16:00");
  const [role,setRole] = useState<Role|"">("");
  const [subject,setSubject] = useState("");
  const [source,setSource] = useState(false);
  const [history,setHistory] = useState("");
  const [result,setResult] = useState<Result>();
  const segmentApk = import.meta.env.VITE_HAIZ_SEGMENT_APK === "1";
  const [segmentMode,setSegmentMode] = useState(segmentApk);
  const [segmentResult,setSegmentResult] = useState<Awaited<ReturnType<typeof runSegmentStudy>>>();
  const [directive,setDirective] = useState<ReturnType<typeof classifyDirective>>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [teacherAnswer,setTeacherAnswer]=useState<{variant:string;raw:string;ms:number;error?:string}>();
  const [teacherTicket,setTeacherTicket]=useState("");
  const [teacherError,setTeacherError]=useState("");
  async function exportTeacher() {
    if (!raw.trim()||!now) return;
    const group="Unified Lab";
    const events=historyEvents(history,group,new Date(now).getTime()-120_000);
    const input={id:"lab-fictional",fictional:true,text:raw,now,channel:group,events, sender:source?"official":"unknown",
      senderContext:role?{state:"confirmed",assignment:{role,subject:subject.trim()||undefined}}:{state:"unknown"}};
    const payload=JSON.stringify(input)+"\n";
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(payload));
    const sha=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
    setTeacherTicket(sha);
    setTeacherAnswer(undefined);
    setTeacherError("");
    const url=URL.createObjectURL(new Blob([payload],{type:"application/jsonl"}));
    const link=document.createElement("a");
    link.href=url;link.download="haiz-teacher-input.jsonl";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  async function importTeacher(file:File) {
    setTeacherError("");
    try {
      if (file.size>1000000) throw Error("文件超出一条通知的结果大小");
      const json=JSON.parse(await file.text());
      const answer=json.predictions?.["lab-fictional"];
      if (json.scope!=="live"||json.dataSha256!==teacherTicket||!answer||typeof answer.raw!=="string"||!Number.isFinite(answer.ms))
          throw Error("教师结果与当前已导出的通知不匹配");
      setTeacherAnswer({...answer,variant:json.variant});
    } catch (error) { setTeacherAnswer(undefined);setTeacherError(String(error)); }
  }

  async function submit(e:FormEvent) {
    e.preventDefault();
    if (!raw.trim() || !now) return;
    setBusy(true);
    setError("");
    setResult(undefined);
    setSegmentResult(undefined);
    setDirective(undefined);
    try {
      const trust=source?"official":"unknown";
      const sender:SenderContext=role?{state:"confirmed",assignment:{role,subject:subject.trim()||undefined}}:{state:"unknown"};
      const titles=history.split("\n");
      if (import.meta.env.VITE_HAIZ_SEGMENT_LAB==="1" && segmentMode) {
        const {runSegmentStudy}=await import("../intel/unified/segment-runtime");
        const context=makeContext({now,group:"Unified Lab"});
        context.events=historyEvents(history,"Unified Lab",context.now.getTime()-120_000);
        setSegmentResult(await runSegmentStudy({raw,context,sender,source:trust}));
        return;
      }
      const next=await runUnified(raw,now,titles,sender,trust);
      setResult(next);
      if (import.meta.env.VITE_HAIZ_PRODUCT_VALIDATION==="1") {
        setDirective(classifyDirective(raw,trust,next.unified.output.frames,directiveWeights));
      }
    } catch (e) {
      setError(e instanceof Error?e.message:String(e));
    } finally {
      setBusy(false);
    }
  }

  return <div className="unified">
    <header>
      <nav>
        {!segmentApk&&<><a href="./fusion-lab.html">Fusion Lab</a>
        <a href="./unified-replay.html">冻结评测与模块消融</a></>}
        {segmentApk&&<a href="./unified-candidates.html">事项候选回放</a>}
        {!segmentApk&&import.meta.env.VITE_HAIZ_PRODUCT_VALIDATION==="1"&&<>
          <a href="./unified-independent.html">300 情境与续训回放</a>
          <a href="./unified-confirmation.html">新确认集回放</a>
          <a href="./unified-scope.html">条件与豁免专项回放</a>
          <a href="./unified-condition-heads.html">条件事项恢复回放</a>
          <a href="./unified-condition-prospective.html">24 条条件恢复确认集</a>
          <a href="./unified-condition-linker.html">条件与动作配对回放</a>
          <a href="./unified-linker-prospective.html">18 条配对确认集</a>
          <a href="./unified-linker-merge-audit.html">12 条片段合并核验</a>
          <a href="./unified-candidates.html">事项候选回放</a>
          <a href="./unified-teachers.html">产品集教师回放</a>
          <a href="./unified-teacher-development.html">开发集教师回放</a>
        </>}
        <a href="./unified-author.html">录入独立虚构通知</a>
      </nav>
      <h1>HAIZ Intelligence Unified</h1>
      <p>实时模式在浏览器中运行本地 R9 和 Core。请用虚构通知和身份。</p>
      <p>生成式教师使用云端离线运行，已归档的实际推理在冻结回放中展示。蒸馏模型尚未训练。</p>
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
        <label>已确认历史事项（每行一条）<textarea value={history} onChange={e=>setHistory(e.target.value)} maxLength={1500}
          aria-describedby={segmentMode?"history-format":undefined}/></label>
        {segmentMode&&<small id="history-format">可填写「事项标题 | 科目」。</small>}
        {!segmentApk&&import.meta.env.VITE_HAIZ_SEGMENT_LAB==="1"&&<label><input type="checkbox" checked={segmentMode}
          onChange={e=>setSegmentMode(e.target.checked)}/> 对照半马尔可夫候选</label>}
        <button type="submit">实时运行</button>
      </fieldset>
    </form>
    <details className="panel">
      <summary>云端教师对照</summary>
      <p>仅导出当前这条虚构通知。云端离线生成后，把原始结果导入本页。浏览器不会自动发送正文。</p>
      <button type="button" onClick={()=>void exportTeacher()} disabled={!raw.trim()||!now}>导出虚构通知</button>
      <label>导入对应的教师结果 <input type="file" accept=".json" disabled={!teacherTicket} onChange={e=>{
        const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file) void importTeacher(file);
      }}/></label>
      <p role="status">{teacherError}</p>
      {teacherAnswer&&<><p>{teacherAnswer.variant} · 云端生成 · {(teacherAnswer.ms/1000).toFixed(1)} 秒 {teacherAnswer.error}</p>
        <pre>{teacherAnswer.raw}</pre></>}
    </details>
    <p aria-live="polite">{busy?"本地推理中…":error}</p>
    {segmentResult&&<section className="panel">
      <h2>本地结构候选对照</h2>
      <p>{segmentResult.selected<0?"验证器保留扩展 R9 的建议。":"验证器采纳一处修订。建议仍需人工确认。"}</p>
      {segmentResult.historyChanges>0&&<p>已重新核对 {segmentResult.historyChanges} 处历史变更。</p>}
      {[[ "扩展 R9", segmentResult.baseline ], [ "候选择优", segmentResult.adjusted ]].map(([name, graph])=>{
        const output=graph as Result["r9"];
        return <section key={String(name)}><h3>{String(name)}</h3>
          {output.frames.length?<ul>{output.frames.map((frame,i)=>
            <li key={i}>{frame.role} · {frame.span.text} {frame.reviewReason}
              {frame.change&&<small> {frame.change.reason}</small>}
              {frame.fields.filter(f=>f.type==="action"||f.type==="object").map((f,j)=>
                <small key={j}> {f.type==="action"?"动作":"对象"} {f.text}</small>)}</li>)}</ul>:<p>无事项结构</p>}
        </section>;
      })}
      <details><summary>四种候选及编辑分数</summary><pre>{JSON.stringify({plans:segmentResult.plans,
        edits:segmentResult.edits,selected:segmentResult.selected,adjusted:segmentResult.adjusted},null,2)}</pre></details>
    </section>}
    {result&&<section className="panel">
      <details><summary>Claude 和 R9 的实际通知拆分</summary>
        {[["Claude",result.claude],["R9",result.r9]].map(([name,output])=>{
          const graph=output as Result["r9"];
          return <div key={String(name)}><h3>{String(name)}</h3><ul>{graph.frames.map((f,i)=><li key={i}>
            {f.role} · {f.span.text}{f.parent==null?"":" · 归属 "+(f.parent+1)}
          </li>)}</ul></div>;
        })}
      </details>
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
      {directive&&<details open>
        <summary>待办判别研究对照</summary>
        <p>{directive.blocked? "实验配置将该建议转为人工核对。":"实验配置保留冻结 Unified 的建议。"}</p>
        {directive.evidence&&<p>{directive.evidence.text}</p>}
        <p>分类分数 {(directive.p*100).toFixed(1)}% · 阈值 {(directive.threshold*100).toFixed(0)}%</p>
      </details>}
      <details><summary>Claude、R9、Unified 与 Core 时间覆盖对照</summary><pre>{JSON.stringify(result,null,2)}</pre></details>
    </section>}
  </div>;
}

createRoot(document.getElementById("root")!).render(<App/>);
