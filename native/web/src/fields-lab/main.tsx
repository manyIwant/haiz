import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { compareFieldModel, type LabModel } from "../intel/fields/runtime";
import type { SourceTrust } from "../intel/structure/decode";
import type { Span } from "../intel/types";
import "../intelligence-lab/style.css";
import "../structure-lab/style.css";
import "./style.css";

type Result=Awaited<ReturnType<typeof compareFieldModel>>;
const models:Record<LabModel,string>={r8:"R8 冻结基线",r9:"R9 全参数微调",r10:"R10 字段模型"};
const fieldLabels:Record<string,string>={action:"动作",object:"对象",time:"时间",location:"地点",condition:"条件",audience:"适用人群",
  requirement:"附加要求",negative:"否定",exemption:"豁免",target:"变更对象"};
const roles:Record<string,string>={task:"事项",shared_object:"共享对象",requirement:"附加要求",completed_exemption:"完成者豁免",
  conditional_exemption:"条件豁免",negation:"否定",defer:"暂缓",uncertain:"待确认",cancel:"取消",reschedule:"改期"};
const relations:Record<string,string>={before:"之前",after:"之后",during:"期间",until:"截至",pending:"待确认"};
const timeTypes:Record<string,string>={calendar:"日历时间",range:"时间区间","event-relative":"事件相对时间",pending:"待通知",unresolved:"未归一化"};

function App() {
  const [text,setText]=useState("第三节下课后带数学书和英语书到图书室，已经借过的同学不用领卡。要是阅览室没开就把回执留给老师，等老师通知再补登记。");
  const [source,setSource]=useState<SourceTrust>("unknown");
  const [history,setHistory]=useState("");
  const [now,setNow]=useState("2026-11-29T20:00");
  const [choice,setChoice]=useState<LabModel|"all">("all");
  const [results,setResults]=useState<Partial<Record<LabModel,Result>>>({});
  const [selected,setSelected]=useState<Span>();
  const [status,setStatus]=useState("");
  const [running,setRunning]=useState(false);
  const raw=Object.values(results)[0]?.raw;
  async function submit(e:FormEvent) {
    e.preventDefault();
    if (!text.trim()||!now) return;
    setRunning(true);setResults({});setSelected(undefined);
    const errors:string[]=[];
    const plan:LabModel[]=choice==="all"?["r10","r9","r8"]:[choice];
    for (const name of plan) {
      setStatus("正在加载并运行 "+models[name]+"…");
      try {
        const value=await compareFieldModel(text,name,source,now,history.split("\n"));
        setResults(prev=>({...prev,[name]:value}));
      } catch(e) { errors.push(models[name]+" · "+(e as Error).message); }
    }
    setStatus(errors.join("｜"));setRunning(false);
  }
  const evidence=(span:Span,label?:string)=><button type="button" className="pill" onClick={()=>setSelected(span)}
    title={`原文偏移 ${span.s}–${span.e}`}>{label?label+" · ":""}{span.text}</button>;
  return <main>
    <header><a href="./exp4-continuation-lab.html">上一轮实验场</a>{import.meta.env.VITE_HAIZ_FUSION==="1"&&
      <>{" · "}<a href="./fusion-lab.html">Fusion 模式</a></>}<h1>HAIZ Intelligence Lab</h1>
      <p>在同一条原文上对照 R8、R9、R10 的字段、候选边界和处理后的事项。消息只在浏览器中运行。</p></header>
    <form className="panel controls" onSubmit={submit}>
      <h2>校园通知</h2>
      <fieldset disabled={running}>
        <div className="message-meta">
          <label>模型<select value={choice} onChange={e=>setChoice(e.target.value as LabModel|"all")}>
            <option value="all">同屏对照 · 三个约 38 MB 的资源</option>
            {Object.entries(models).map(([name,label])=><option key={name} value={name}>{label}</option>)}</select></label>
          <label>来源<select value={source} onChange={e=>setSource(e.target.value as SourceTrust)}>
            <option value="unknown">来源不明</option><option value="peer">同学转述</option><option value="official">已核实通知方</option>
          </select></label>
          <label>本地参考时间<input type="datetime-local" value={now} onChange={e=>setNow(e.target.value)}/></label>
        </div>
        <div className="message"><textarea aria-label="通知原文" value={text} maxLength={4000} onChange={e=>setText(e.target.value)}/></div>
        <details><summary>添加历史事项</summary><textarea aria-label="历史事项" placeholder="每行一条，最多使用前 6 条"
          maxLength={1500} value={history} onChange={e=>setHistory(e.target.value)} /></details>
        <div className="actions"><button className="primary" type="submit">运行对照</button></div>
      </fieldset>
    </form>
    <p role="status">{status}</p>
    {raw&&<section className="panel"><h2>原文证据</h2>
      <pre className="source">{selected?<>{raw.slice(0,selected.s)}<mark>{raw.slice(selected.s,selected.e)}</mark>{raw.slice(selected.e)}</>:raw}</pre></section>}
    <div className="field-results">
      {(Object.keys(models) as LabModel[]).map(name=>{
        const value=results[name];
        if (!value) return null;
        return <article className="panel" key={name}><h2>{models[name]}</h2>
          <p>{(value.meta.bytes/1e6).toFixed(1)} MB · {value.ms.toFixed(0)} ms</p>
          <details open><summary>解码前字段 · {value.rawFields.length} 条</summary>
            <p className="field-chips">{value.rawFields.map((f,i)=><span key={i}>{evidence(f,fieldLabels[f.type])}</span>)}</p></details>
          <details><summary>候选边界 · {value.boundaries.length} 组</summary><ol>{value.boundaries.map((c,i)=>
            <li key={i}><p>{c.name} · 旧分数 {c.score.toFixed(2)} · 字段 {c.fieldFit.toFixed(2)}</p>
              <p className="field-chips">{c.spans.map((s,j)=><span key={j}>{evidence(s)}</span>)}</p></li>)}</ol></details>
          <details open><summary>联合解码与规则修正</summary><ol>{value.frames.map((f,i)=>
            <li key={i}><strong>{roles[f.role]} {i+1}</strong> {evidence(f.span)}
              {f.parent!==null&&<p>归属事项 {f.parent+1}</p>}
              <ul>{f.fields.map((p,j)=><li key={j}>{evidence(p,fieldLabels[p.type])}{p.type==="condition"&&
                <span> 约束事项 {i+1}</span>}</li>)}</ul>
              {f.semanticTimes?.map((t,j)=><p key={j}>{timeTypes[t.value.type]}
                {t.owner>=0&&t.owner!==i? " · 来自事项 "+(t.owner+1):""} {evidence(t.value.evidence)}
                {t.value.reference&&t.value.relation?" · "+t.value.reference+" "+relations[t.value.relation]:""}
                {t.value.knownDate?" · "+t.value.knownDate:""}{t.value.knownClock?" · "+t.value.knownClock:""}</p>)}
              {f.change&&<p>{f.change.reason}{f.change.candidates.map(c=><span className="candidate-reference" key={c}>{c}</span>)}</p>}
              {f.reviewReason&&<p className="field-review">{f.reviewReason}</p>}
            </li>)}</ol></details>
          <details><summary>继承的 RBT3 解码结果</summary><ol>{value.inherited.selected.map((f,i)=><li key={i}>
            {roles[f.role]} {evidence(f.span)}</li>)}</ol></details>
        </article>;
      })}
    </div>
  </main>;
}
createRoot(document.getElementById("root")!).render(<App/>);
