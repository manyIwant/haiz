import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import type { Frame, SourceTrust, StructureResult } from "../intel/structure/decode";
import { releaseStructure, runStructure, type StructureMessage, type StructureRoute, type StructureStudent } from "../intel/structure/runtime";
import type { Span } from "../intel/types";
import { saveText } from "../platform/native";
import "../intelligence-lab/style.css";
import "./style.css";

const FAILURE_LABEL: Record<string,string> = {
  boundary:"切分", "task cardinality or span":"事项数量或范围", exemption:"豁免", "requirement owner":"要求归属",
  "shared object":"共享对象", "time scope":"时间范围", "change or source":"变更或来源",
  "inaction promoted to task":"无需行动误判成事项", evidence:"原文证据",
};
const LABEL: Record<string,string> = {
  task: "独立事项", shared_object: "共享动作对象", requirement: "附加要求", completed_exemption: "完成者豁免",
  conditional_exemption: "条件豁免", negation: "否定", defer: "暂缓", uncertain: "传闻或不确定",
  cancel: "取消", reschedule: "改期", time: "时间", action: "动作", object: "对象", audience: "适用人群",
  negative: "否定证据", condition: "条件", target: "历史对象",
};
const SOURCES: Record<SourceTrust,string> = { official:"已核实的通知方", peer:"同学转述", unknown:"来源不明确" };
const ROUTES: Record<StructureRoute,string> = { joint:"联合结构评分", pipeline:"逐级解析", fusion:"联合结构评分 + Exp.4" };
const EXAMPLES: StructureMessage[] = [
  { text:"周五交研学小报封面写小组名参考链接附在最后周四带地图", at:"2026-11-29T20:00", source:"official" },
  { text:"小道消息研学小报取消了真的假的", at:"2026-11-29T20:05", source:"peer" },
  { text:"研学小报改到下周一", at:"2026-11-29T20:06", source:"official" },
];
type Experiment = Awaited<ReturnType<typeof runStructure>>;
type Audit = { overall: { complete: number; n: number }; failures: { id: string; text: string; source: SourceTrust; reasons: string[] }[] };

function Evidence({ span, highlight }: { span: Span; highlight: (span: Span) => void }) {
  return <button className="pill" onClick={() => highlight(span)} type="button" title={`[${span.s}, ${span.e})`}>{span.text}</button>;
}

function Node({ frame, index, frames, highlight }: { frame:Frame; index:number; frames:Frame[]; highlight:(span:Span)=>void }) {
  const children = frames.flatMap((f, i) => f.parent === index ? [{ frame:f,index:i }] : []);
  return <li className="tree-node">
    <div className="node-heading"><strong>{LABEL[frame.role]}</strong><Evidence span={frame.span} highlight={highlight} />
      <small>{Math.round(frame.confidence*100)}% · [{frame.span.s}, {frame.span.e})</small></div>
    {frame.fields.length > 0 && <dl>{frame.fields.map((field,i) => <div key={i}>
      <dt>{LABEL[field.type]}</dt><dd><Evidence span={field} highlight={highlight} /></dd>
    </div>)}</dl>}
    {frame.action && frame.action.owner !== index && <p className="small">继承动作 <Evidence span={frame.action.evidence} highlight={highlight} /></p>}
    {frame.time && <p className="small">{frame.time.owner === index ? "局部时间" : "继承时间"} · {frame.time.value.start ?? frame.time.value.label} <Evidence span={frame.time.evidence} highlight={highlight} /></p>}
    {frame.change && <p className="small" role="note">{frame.change.reason}{frame.change.candidates.length > 0 && ` · ${frame.change.candidates.join(" / ")}`}</p>}
    {children.length > 0 && <ul>{children.map(({ frame,index }) => <Node key={index} frame={frame} index={index} frames={frames} highlight={highlight} />)}</ul>}
  </li>;
}

function Preview({ result }: { result:StructureResult }) {
  const [choice,setChoice] = useState(0);
  const [selected,setSelected] = useState<Span>();
  const candidate = result.candidates[choice];
  return <article className="comparison">
    <section className="panel">
      <div className="bar"><h2>语义结构</h2><span className="small">{result.model} · {(result.bytes/1024).toFixed(1)} KiB · {result.ms.toFixed(2)} ms</span></div>
      <pre className="source" aria-label="原文证据">{selected
        ? <>{result.raw.slice(0,selected.s)}<mark>{result.raw.slice(selected.s,selected.e)}</mark>{result.raw.slice(selected.e)}</>
        : result.raw}</pre>
      <p className="small">词表外字符 {result.unknown} / {result.characters} · 首选结构包含 {result.tasks.length} 个事项</p>
      <div className="columns">
        <div>
          <h3>结构树</h3>
          <ul className="tree">{(candidate?.frames ?? []).flatMap((frame,index) => frame.parent === null
            ? [<Node key={index} frame={frame} index={index} frames={candidate.frames} highlight={setSelected} />] : [])}</ul>
        </div>
        <div>
          <h3>切分候选</h3>
          <div className="clauses" role="group" aria-label="切分候选">
            {result.candidates.map((c,i) => <button className="clause" aria-pressed={choice === i} type="button" key={i}
              onClick={() => { setChoice(i); setSelected(undefined); }}>
              <strong>{c.name} · {c.score.toFixed(2)}{i === 0 && " · 首选"}</strong>
              <small>边界 {c.terms.boundary.toFixed(2)} · 角色 {c.terms.role.toFixed(2)} · 结构 {c.terms.structure.toFixed(2)}</small>
              <span>{c.frames.map((f) => f.span.text).join(" ｜ ")}</span>
            </button>)}
          </div>
        </div>
      </div>
    </section>
  </article>;
}

function App() {
  const [messages,setMessages] = useState<StructureMessage[]>([EXAMPLES[0]]);
  const [route,setRoute] = useState<StructureRoute>("joint");
  const [student,setStudent] = useState<StructureStudent>("joint");
  const [result,setResult] = useState<Experiment>();
  const [audit,setAudit] = useState<Audit>();
  const [index,setIndex] = useState(0);
  const [status,setStatus] = useState("");
  const [busy,setBusy] = useState(false);
  const [reason,setReason] = useState("");
  function update(i:number, fields:Partial<StructureMessage>) {
    setMessages((current) => current.map((m,j) => i === j ? { ...m,...fields } : m));
  }
  async function analyze(event:FormEvent) {
    event.preventDefault();
    setBusy(true); setStatus("");
    try {
      const input = messages.filter((message) => message.text.trim());
      if (!input.length) throw new Error("请填写一条校园通知");
      if (input.some((message) => !message.at)) throw new Error("请为消息填写时间");
      const run = await runStructure(input,route,student);
      setIndex(0); setResult(run);
    } catch (e) { setStatus((e as Error).message); }
    finally { setBusy(false); }
  }
  async function loadFailures() {
    try {
      const response = await fetch("models/structure/audit.json");
      if (!response.ok) throw new Error("回归报告加载失败");
      setAudit(await response.json());
    } catch (e) { setStatus((e as Error).message); }
  }
  return <main>
    <header><a href="./intelligence-lab.html">R6 对照实验</a> · <a href="./exp4-continuation-lab.html">Transformer 持续训练</a><h1>HAIZ Intelligence Lab</h1><p>R7 语义结构实验 · 输入在浏览器内推理。使用虚构或去标识化的内容。</p></header>
    <form className="panel controls" onSubmit={analyze}>
      <div className="bar"><h2>校园消息</h2><button className="quiet" type="button" disabled={busy} onClick={() => setMessages(EXAMPLES)}>载入连续消息</button></div>
      <fieldset disabled={busy}>
        <label>解码路线 <select value={route} onChange={(event) => setRoute(event.target.value as StructureRoute)}>
          {Object.entries(ROUTES).map(([key,value]) => <option key={key} value={key}>{value}</option>)}</select></label>
        <label>字符模型 <select value={student} onChange={(event) => setStudent(event.target.value as StructureStudent)}>
          <option value="joint">结构联合训练</option><option value="distilled">Exp.4 边界蒸馏</option>
        </select></label>
        {messages.map((message,i) => <div className="message" key={i}>
          <div className="message-meta">
            <label>本地时间 <input type="datetime-local" value={message.at} onChange={(event) => update(i,{ at:event.target.value })} /></label>
            <label>来源 <select value={message.source} onChange={(event) => update(i,{ source:event.target.value as SourceTrust })}>
              {Object.entries(SOURCES).map(([key,value]) => <option key={key} value={key}>{value}</option>)}
            </select></label>
            {messages.length > 1 && <button type="button" className="quiet" onClick={() => setMessages((list) => list.filter((_,j) => i !== j))}>移除</button>}
          </div>
          <textarea aria-label={`消息 ${i+1}`} value={message.text} maxLength={4000} onChange={(event) => update(i,{ text:event.target.value })} />
        </div>)}
        <div className="actions">
          <button type="button" className="quiet" onClick={() => setMessages((last) => [...last,{ text:"",source:"unknown",at:last[last.length-1].at }])}>添加消息</button>
          <button type="submit" className="primary">运行结构分析</button>
          <button type="button" className="quiet" onClick={() => { void releaseStructure().then(() => setStatus("已释放模型"), (e) => setStatus(String(e))); }}>释放模型</button>
        </div>
      </fieldset>
    </form>
    <p className="status" role="status">{status || (busy ? "正在运行本地模型…" : "")}</p>
    {result && <>
      <div className="panel bar">
        <span className="small">{result.runtime} · 模型加载 {result.loadMs.toFixed(1)} ms</span>
        {result.results.length > 1 && <label>查看消息 <select value={index} onChange={(event) => setIndex(+event.target.value)}>
          {result.results.map((row,i) => <option key={i} value={i}>{row.at.slice(11,16)} · {row.raw.slice(0,16)}</option>)}
        </select></label>}
        <button className="quiet" onClick={() => void saveText("haiz-r7-structure.json",JSON.stringify(result,null,2))}>导出结构 JSON</button>
      </div>
      <Preview key={`${index}/${result.results[index].raw}/${result.route}/${result.student}`} result={result.results[index]} />
    </>}
    <section className="panel">
      <div className="bar"><h2>留出集失败案例</h2><button className="quiet" onClick={loadFailures}>查看评估</button></div>
      {audit && <><p>完整正确 {audit.overall.complete} / {audit.overall.n}</p>
        <label>按原因筛选<select value={reason} onChange={(event) => setReason(event.target.value)}>
          <option value="">全部</option>
          {[...new Set(audit.failures.flatMap((row) => row.reasons))].map((r) => <option value={r} key={r}>{FAILURE_LABEL[r] ?? r}</option>)}
        </select></label>
        <ul className="results">{audit.failures.filter((row) => !reason || row.reasons.includes(reason)).map((row) =>
          <li key={row.id}><button className="text-button" onClick={() => setMessages([{ ...EXAMPLES[0], text:row.text, source:row.source }])}>{row.text}</button>
            <small>{row.reasons.map((r) => FAILURE_LABEL[r] ?? r).join("、") || "结构不完整"}</small></li>)}</ul>
      </>}
    </section>
  </main>;
}

createRoot(document.getElementById("root")!).render(<App />);
