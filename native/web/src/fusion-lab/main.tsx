import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import type { SourceTrust } from "../intel/structure/decode";
import type { Span } from "../intel/types";
import { similarity,type Output } from "../intel/fusion/types";
import { runFusion } from "../intel/fusion/runtime";
import "../intelligence-lab/style.css";
import "../structure-lab/style.css";
import "../fields-lab/style.css";
import "./style.css";

type Run=Awaited<ReturnType<typeof runFusion>>;
const models:Record<string,string>={Claude:"Claude Core + Exp.4",R8:"R8",
  "R9-full":"R9 全参数","R9-expanded":"R9 条件扩充","R10-biaffine":"R10 Biaffine",
  "R10-edges":"R10 独立起止","R10-gplinker":"R10 GPLinker",Fusion:"融合"};
const fields:Record<string,string>={action:"动作",object:"对象",time:"时间",location:"地点",condition:"条件",audience:"适用人群",
  requirement:"附加要求",negative:"否定",exemption:"豁免",target:"变更目标"};
const roles:Record<string,string>={task:"事项",shared_object:"共享对象",requirement:"要求",conditional_exemption:"条件豁免",
  completed_exemption:"完成者豁免",negation:"否定",uncertain:"待确认",defer:"暂缓",cancel:"取消",reschedule:"改期"};

function App() {
  const [text,setText]=useState("第三节下课后领实验盒，已经拿过的小组不用再领。等老师确认后再交封面，周四下午三点把量尺还给实验室。");
  const [original,setOriginal]=useState("");
  const [source,setSource]=useState<SourceTrust>("unknown");
  const [now,setNow]=useState("2026-11-29T20:00");
  const [history,setHistory]=useState("");
  const [diagnostics,setDiagnostics]=useState(false);
  const [progress,setProgress]=useState("");
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState<Span>();
  const [run,setRun]=useState<Run>();
  const [error,setError]=useState("");
  const [rejected,setRejected]=useState(false);
  const choose=(span:Span,label?:string)=><button className="pill" type="button" onClick={()=>setSelected(span)}
    title={`原文偏移 ${span.s}–${span.e}`}>{label?label+" · ":""}{span.text}</button>;
  async function submit(e:FormEvent) {
    e.preventDefault();
    if (!text.trim()||!now) return;
    setSelected(undefined);setRun(undefined);setOriginal(text);setBusy(true);setError("");
    try {setRun(await runFusion(text,source,now,history.split("\n"),diagnostics,setProgress));}
    catch(error){setError((error as Error).message);}
    finally{setBusy(false);setProgress("");}
  }
  const show=(o:Output)=><ol className="fusion-frames">{o.frames.map((f,i)=><li key={i}>
    <strong>{roles[f.role]??f.role} {i+1}</strong> {choose(f.span)} {f.from&&<small>{models[f.from]??f.from}</small>}
    {f.parent!=null&&<small>归属事项 {f.parent+1}</small>}
    <div className="field-chips">{f.fields.map((d,j)=><span key={j}>{choose(d,fields[d.type]??d.type)}
      {d.from&&<small>{models[d.from]??d.from}</small>}</span>)}</div>
    {f.semanticTimes?.map((t,j)=><p key={j}>{choose(t.value.evidence,"时间证据")} {t.value.knownDate??""} {t.value.knownClock??""}
      {t.value.reference?" · "+t.value.reference:""} {t.owner>=0&&t.owner!==i?" · 来自事项 "+(t.owner+1):""}</p>)}
    {f.change&&<p>{f.change.reason} {f.change.candidates.join("、")}</p>}
    {f.reviewReason&&<p>{f.reviewReason}</p>}
  </li>)}</ol>;
  return <main>
    <header><a href="./rbt3-fields-lab.html">字段实验场</a>
      {import.meta.env.VITE_HAIZ_EXTERNAL_DIAGNOSTICS==="1"&&<a href="./external-diagnostics.html">预训练模型逐条对照</a>}
      {import.meta.env.VITE_HAIZ_UNIFIED==="1"&&<a href="./unified-lab.html">Unified 实时推理与回放</a>}
      <h1>HAIZ Intelligence Lab · Fusion</h1>
      <p>查看快速解析、深度路由、字段证据及冲突。消息在浏览器内运行。</p></header>
    <form className="panel controls" onSubmit={submit}><h2>校园通知</h2><fieldset disabled={busy}>
      <div className="message-meta"><label>来源<select value={source} onChange={e=>setSource(e.target.value as SourceTrust)}>
        <option value="unknown">来源不明</option><option value="peer">同学转述</option><option value="official">已核实通知方</option>
      </select></label><label>本地参考时间<input type="datetime-local" value={now} onChange={e=>setNow(e.target.value)}/></label></div>
      <div className="message"><textarea aria-label="通知原文" value={text} maxLength={4000} onChange={e=>setText(e.target.value)}/></div>
      <details><summary>历史事项</summary><textarea aria-label="历史事项" placeholder="每行一条，最多 6 条" value={history}
        maxLength={1500} onChange={e=>setHistory(e.target.value)}/></details>
      <label className="diagnostics"><input type="checkbox" checked={diagnostics} onChange={e=>setDiagnostics(e.target.checked)}/>
        加载全部研究模型，查看逐版本对照</label>
      <div className="actions"><button className="primary" type="submit">运行 Fusion</button></div>
    </fieldset></form>
    <p role="status">{busy?"正在运行 "+(models[progress]??progress)+"…":error}</p>
    {run&&<>
      <section className="panel"><h2>原文证据</h2><pre className="source">{selected?<>{original.slice(0,selected.s)}
        <mark>{original.slice(selected.s,selected.e)}</mark>{original.slice(selected.e)}</>:original}</pre></section>
      <div className="field-results">
        <section className="panel"><h2>最终融合</h2><p>基于 {models[run.route.primary.name]??run.route.primary.name} 的事项结构</p>{show(run.result.output)}</section>
        <section className="panel"><h2>路由与分歧</h2><p>{run.route.used?"已调用深度理解":run.route.requested?"深度理解不可用":"采用快速解析"}</p>
          <ul>{run.route.reasons.map(r=><li key={r}>{r}</li>)}</ul>
          {run.failures.map(r=><p key={r}>{r}</p>)}
          {Object.entries(run.diagnosticsByName).filter(([k])=>k!==run.route.primary.name).map(([k,v])=>{
            const misses=v.frames.filter(f=>!run.route.primary.frames.some(g=>f.role===g.role&&similarity(f.span,g.span)>=.52));
            return <details key={k}><summary>{models[k]??k} · {misses.length} 项结构分歧</summary>
              <ul>{misses.map((m,i)=><li key={i}>{choose(m.span,roles[m.role]??m.role)}</li>)}</ul></details>;
          })}
        </section>
        <section className="panel"><h2>字段审核</h2>
          <label><input type="checkbox" checked={rejected} onChange={e=>setRejected(e.target.checked)}/>显示拒绝项</label>
          <ol>{run.result.trace.filter(x=>rejected||x.status==="accepted").map((d,i)=><li key={i}>
            <strong>{d.status==="accepted"?"采用":"拒绝"} · {models[d.from]??d.from}</strong> {d.field&&choose(d.field,fields[d.field.type])}
            <p>{d.reason}</p></li>)}</ol>
          {!run.result.trace.some(x=>x.status==="accepted")&&<p>本次没有新增字段。</p>}
        </section>
      </div>
      <section className="panel"><h2>各模型原始结果</h2><div className="field-results">
        {Object.entries(run.diagnosticsByName).map(([id,out])=><details key={id} open={id==="Claude"}><summary>{models[id]??id}
          {" · "+out.frames.length+" 段 · "+out.ms.toFixed(0)+" ms"}</summary>{show(out)}
          {out.rawFields&&<details><summary>原文字段候选</summary><div className="field-chips">{out.rawFields.map((s,i)=>
            <span key={i}>{choose(s,fields[s.type]??s.type)}</span>)}</div></details>}</details>)}
      </div></section>
    </>}
  </main>;
}
createRoot(document.getElementById("root")!).render(<App/>);
