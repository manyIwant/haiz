import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import type { Frame, SourceTrust } from "../intel/structure/decode";
import type { Span } from "../intel/types";
import { continuation, type ContinuationStudent } from "../intel/continuation/runtime";
import { saveText } from "../platform/native";
import "../intelligence-lab/style.css";
import "../structure-lab/style.css";

const ROLE:Record<string,string>={task:"独立事项",requirement:"附加要求",shared_object:"共享对象",condition:"条件",
  completed_exemption:"完成者豁免",conditional_exemption:"条件豁免",defer:"暂缓",negation:"否定",
  uncertain:"传闻或不确定",cancel:"取消",reschedule:"改期",action:"动作",object:"对象",time:"时间",
  audience:"适用人群",negative:"否定证据",target:"变更对象"};
type Run=Awaited<ReturnType<typeof continuation>>;

function Evidence({span,select}:{span:Span;select:(span:Span)=>void}) {
  return <button className="pill" type="button" title={`[${span.s}, ${span.e})`} onClick={()=>select(span)}>{span.text}</button>;
}
function Tree({frames,index,select}:{frames:Frame[];index:number;select:(span:Span)=>void}) {
  const frame=frames[index];
  const children=frames.flatMap((f,i)=>f.parent===index?[i]:[]);
  return <li className="tree-node">
    <div className="node-heading"><strong>{ROLE[frame.role]}</strong><Evidence span={frame.span} select={select} />
      <small>{Math.round(frame.confidence*100)}% · [{frame.span.s}, {frame.span.e})</small></div>
    <dl>{frame.fields.map((field,i)=><div key={i}><dt>{ROLE[field.type]}</dt><dd><Evidence span={field} select={select}/></dd></div>)}</dl>
    {frame.action&&frame.action.owner!==index&&<p className="small">继承动作 <Evidence span={frame.action.evidence} select={select}/></p>}
    {frame.time&&<p className="small">{frame.time.owner===index?"独立时间":"继承时间"} · {frame.time.value.start??frame.time.value.label}
      {" "}<Evidence span={frame.time.evidence} select={select}/></p>}
    {frame.change&&<div className="small"><strong>{frame.change.state==="blocked"?"已阻止":"待确认"}</strong> · {frame.change.reason}
      {frame.change.candidates.length>0&&<ol>{frame.change.candidates.map((name)=><li key={name}>{name}</li>)}</ol>}</div>}
    {children.length>0&&<ul>{children.map(i=><Tree key={i} frames={frames} index={i} select={select}/>)}</ul>}
  </li>;
}

function App() {
  const [text,setText]=useState("明天早读前带作图纸和直尺封袋写名字周五交课堂展示提纲");
  const [student,setStudent]=useState<ContinuationStudent>("exp4");
  const [source,setSource]=useState<SourceTrust>("unknown");
  const [history,setHistory]=useState("");
  const [time,setTime]=useState("2026-11-29T20:00");
  const [status,setStatus]=useState("");
  const [run,setRun]=useState<Run>();
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState<Span>();
  const [candidate,setCandidate]=useState(0);
  async function submit(e:FormEvent) {
    e.preventDefault();
    if (!text.trim()||!time) {setStatus("请填写消息与本地时间");return;}
    setBusy(true);setStatus(student==="rbt3"?"正在加载或运行 RBT3 资源包…":"正在运行 Transformer…");
    try {
      const value=await continuation(text,student,source,time,history.split("\n"));
      setSelected(undefined);setCandidate(0);setRun(value);setStatus("");
    } catch (e) {setStatus((e as Error).message);}
    finally {setBusy(false);}
  }
  const active=run?.result.candidates[candidate];
  return <main>
    <header><a href="./structure-lab.html">R7 字符模型实验</a><h1>HAIZ Intelligence Lab</h1>
      <p>Exp.4 与 RBT3 持续训练对照。消息只在浏览器内推理。</p></header>
    <form className="panel controls" onSubmit={submit}>
      <h2>校园消息</h2>
      <fieldset disabled={busy}>
        <div className="message-meta">
          <label>Transformer <select value={student} onChange={e=>setStudent(e.target.value as ContinuationStudent)}>
            <option value="exp4">Exp.4 结构模型 · 约 3.8 MB</option>
            <option value="rbt3">RBT3 结构模型 · 约 38 MB</option>
          </select></label>
          <label>来源 <select value={source} onChange={e=>setSource(e.target.value as SourceTrust)}>
            <option value="unknown">来源不明</option><option value="peer">同学转述</option><option value="official">已核实的通知方</option>
          </select></label>
          <label>本地时间 <input type="datetime-local" value={time} onChange={e=>setTime(e.target.value)}/></label>
        </div>
        <div className="message"><textarea aria-label="输入通知" value={text} maxLength={4000} onChange={e=>setText(e.target.value)}/></div>
        <details><summary>添加历史事项供指代匹配</summary>
          <textarea aria-label="历史事项" placeholder="每行一条，最多使用前 6 条" maxLength={1800} value={history} onChange={e=>setHistory(e.target.value)}/>
        </details>
        <div className="actions"><button className="primary" type="submit">运行 Transformer 对照</button></div>
      </fieldset>
    </form>
    <p className="status" role="status">{status}</p>
    {run&&<>
      <section className="panel">
        <div className="bar"><h2>原文证据</h2><span className="small">{run.result.name} · {(run.result.bytes/1e6).toFixed(2)} MB · {run.result.ms.toFixed(1)} ms</span>
          <button className="quiet" type="button" onClick={()=>void saveText("haiz-transformer-comparison.json",JSON.stringify(run,null,2))}>导出 JSON</button></div>
        <pre className="source">{selected?<>{run.result.raw.slice(0,selected.s)}<mark>{run.result.raw.slice(selected.s,selected.e)}</mark>{run.result.raw.slice(selected.e)}</>:run.result.raw}</pre>
      </section>
      <div className="columns">
        <section className="panel"><h2>原始 Exp.4</h2>
          <ul className="clauses">{run.baseline.selected.map(s=><li key={s.s}>{s.text}</li>)}</ul>
          {run.baseline.result.items.map(item=><p key={item.id}><strong>{item.title}</strong> {item.when?.value.start}</p>)}
        </section>
        <section className="panel"><h2>持续训练的结构树</h2>
          <ul className="tree">{active?.frames.flatMap((f,i)=>f.parent===null?[<Tree key={i} frames={active.frames} index={i} select={setSelected}/>]:[])}</ul>
        </section>
      </div>
      <section className="panel"><h2>候选解码</h2><div className="clauses" role="group" aria-label="候选解码">
        {run.result.candidates.map((c,i)=><button className="clause" aria-pressed={candidate===i} type="button" key={i}
          onClick={()=>{setCandidate(i);setSelected(undefined);}}>
          <strong>{c.name} · {c.score.toFixed(2)}{i===0&&" · 首选"}</strong>
          <span>{c.frames.map(f=>f.span.text).join(" ｜ ")}</span>
          <small>边界 {c.terms.boundary.toFixed(2)} · 角色 {c.terms.role.toFixed(2)} · 结构 {c.terms.structure.toFixed(2)}</small>
        </button>)}</div></section>
    </>}
  </main>;
}
createRoot(document.getElementById("root")!).render(<App/>);
