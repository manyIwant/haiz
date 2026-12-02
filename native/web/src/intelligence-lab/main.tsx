import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { isNative, saveText } from "../platform/native";
import { inspectMessage, inspectThread, type Inspection, type InspectionOptions, type LabMessage } from "../intel/experiment/inspect";
import { addFieldScope } from "../intel/experiment/field-scope";
import { makeContext } from "../intel/context";
import { scoreInspection, type AnnotatedMessage } from "../intel/experiment/score";
import { diagnose, labOptions, releaseCharacter, type LabRoute } from "../intel/experiment/runtime";
import { releaseClauseModel } from "../intel/clause";
import { ITEM_KIND_LABEL, CHANGE_LABEL, type Span } from "../intel/types";
import fixtures from "../../../intel-lab/r6/probes.json";
import "./style.css";

const ROUTES: Record<LabRoute, string> = {
  rules: "纯 Core", r5: "Exp.4 · 联合切分", char: "字符边界 + Core",
  heads: "字符三头 + Core", fusion: "字符边界 + Exp.4 角色",
};
const ROLE: Record<string, string> = {
  ...CHANGE_LABEL, item: "事项", none: "闲聊 / 无行动", attach: "附加要求",
};
const examples: LabMessage[] = [
  { text: "明天带数学练习册英语报纸物理实验报告周五交", at: "2026-11-29T20:00", source: "课代表" },
  { text: "封面写上班级姓名", at: "2026-11-29T20:05", source: "课代表" },
  { text: "物理实验报告改到下周一", at: "2026-11-29T20:10", source: "课代表" },
];
const pct = (number?: number | null) => number == null || !Number.isFinite(number) ? "—" : `${(number * 100).toFixed(0)}%`;
const clock = (ms: number) => `${ms.toFixed(2)} ms`;
type Scored = { row: AnnotatedMessage; left: ReturnType<typeof scoreInspection>; right: ReturnType<typeof scoreInspection> };
type Run = { messages: LabMessage[]; left: Inspection[]; right: Inspection[]; mode: LabRoute; fieldScope: boolean; models: { name: string; bytes: number }[] };

function adaptTime(value: string, zone: string) {
  if (!value || !/^[+-]\d{2}:\d{2}$/.test(zone)) throw new Error("请填写每条消息的时间和 UTC 时差");
  const at = new Date(value + zone);
  if (!Number.isFinite(at.getTime())) throw new Error("消息时间无效");
  return at.toISOString();
}

function Evidence({ x, active }: { x: Inspection; active?: Span }) {
  if (!active) return <pre className="source">{x.raw}</pre>;
  return <pre className="source">{x.raw.slice(0, active.s)}<mark>{x.raw.slice(active.s, active.e)}</mark>{x.raw.slice(active.e)}</pre>;
}

function Inspector({ value, title }: { value: Inspection; title: string }) {
  const [active, setActive] = useState<Span>();
  const predicted = new Set(value.selected.slice(1).map((u) => u.s));
  const ruleCuts = new Set(value.rules.slice(1).map((u) => u.s));
  const modelCuts = value.boundary.flatMap((p, i) => p !== null && p >= value.thresholds.split ? [i] : []);
  return <section className="panel output" aria-label={title}>
    <div className="bar"><h2>{title}</h2><span className="stat">{clock(value.ms)}</span></div>
    {value.fallback && <p role="status">推理降级 · {value.fallback}</p>}
    <h3>原文</h3>
    <Evidence x={value} active={active} />
    <div className="offsets">
      <span>规则切点 <strong>{[...ruleCuts].join("、") || "—"}</strong></span>
      <span>模型候选 <strong>{modelCuts.join("、") || "—"}</strong></span>
      <span>最终切点 <strong>{[...predicted].join("、") || "—"}</strong></span>
    </div>
    {value.boundary.length > 0 && <p className="small">拆分阈值 {pct(value.thresholds.split)} · 换行合并阈值 {pct(value.thresholds.merge)} · UTF-16</p>}
    <details>
      <summary>规则候选与 Token（{value.tokens.length}）</summary>
      <div className="token-row">
        {value.tokens.map((t, i) => <span className={predicted.has(t.s) ? "token cut" : ruleCuts.has(t.s) ? "token rule" : "token"} key={i}
          title={`#${t.id} [${t.s}, ${t.e}) · ${pct(value.boundary[t.s])}`}>{t.char === "\n" ? "↵" : t.char === " " ? "␣" : t.char}<small>{t.s} · {pct(value.boundary[t.s])}</small></span>)}
      </div>
      <ol>{value.rules.map((part) => <li key={part.s}><button className="text-button" onClick={() => setActive(part.original)}>{part.text}</button></li>)}</ol>
    </details>
    <h3>最终子句</h3>
    <div className="clauses">
      {value.selected.map((part) => {
        const advice = part.characterAdvice ?? (part.advice?.p ? part.advice : undefined);
        return <button key={part.s} className="clause" onClick={() => setActive(part.original)}>
          <span>{part.text}</span>
          <small>{part.s}–{part.e} {part.score !== undefined ? ` · 边界 ${pct(part.score)}` : ""}</small>
          {advice && <small>{ROLE[advice.role]} {pct(advice.p)}{advice.kind ? ` · ${ITEM_KIND_LABEL[advice.kind]} ${pct(advice.kp)}` : ""}</small>}
          {part.characterAdvice && part.advice?.p && part.advice !== part.characterAdvice && <small>采用 Exp.4 · {ROLE[part.advice.role]} {pct(part.advice.p)}{part.advice.kind ? ` · ${ITEM_KIND_LABEL[part.advice.kind]} ${pct(part.advice.kp)}` : ""}</small>}
        </button>;
      })}
    </div>
    <h3>事项与变更</h3>
    <ul className="results">
      {value.result.items.map((item) => <li key={item.id}><strong>{item.title}</strong><small>{ITEM_KIND_LABEL[item.kind]}{item.when ? ` · ${item.when.value.start ?? item.when.value.label}` : ""}{item.place ? ` · ${item.place.value}` : ""}</small></li>)}
      {value.result.changes.map((change) => <li key={change.id}><strong>{CHANGE_LABEL[change.op]} · {change.target.text ?? change.span.text}</strong><small>{change.match ? `候选 ${change.match.eventId} · ${change.match.why.join("、")}` : change.alternatives?.length ? `有 ${change.alternatives.length} 个候选` : "未定位对象"} · 待确认</small></li>)}
    </ul>
    {!value.result.items.length && !value.result.changes.length && <p>{value.result.irrelevantWhy ?? "暂无事项"}</p>}
    {value.evidence.length > 0 && <details open>
      <summary>字段原文（{value.evidence.length}）</summary>
      <div className="evidence">
        {value.evidence.map((field, i) => <button key={i} className="pill" onClick={() => setActive(field.original)}
          title={field.original ? `原文 [${field.original.s}, ${field.original.e})` : "偏移无法映射"}>{field.label} · {field.original?.text ?? field.normalized.text}{!field.valid && " ⚠"}</button>)}
      </div>
    </details>}
    <details><summary>结构化 JSON</summary><pre className="json">{JSON.stringify(value.result, null, 2)}</pre></details>
  </section>;
}

function parseRows(text: string): AnnotatedMessage[] {
  const rows = (text.trim().startsWith("[") ? JSON.parse(text) : text.trim().split("\n").map((line) => JSON.parse(line))) as AnnotatedMessage[];
  if (!Array.isArray(rows) || !rows.length) throw new Error("请选择包含标注记录的 JSON 或 JSONL");
  for (const row of rows) {
    if (typeof row.id !== "string" || typeof row.text !== "string" || !Array.isArray(row.units)) throw new Error("标注记录需要 id、text 和 units");
    let end = 0;
    for (const unit of row.units) {
      if (!Number.isInteger(unit.s) || !Number.isInteger(unit.e) || unit.s < end || unit.e <= unit.s || unit.e > row.text.length || !(unit.role in ROLE)) throw new Error("标注偏移或语义角色无效 · " + row.id);
      end = unit.e;
    }
  }
  return rows;
}

function App() {
  const [messages, setMessages] = useState([examples[0]]);
  const [route, setRoute] = useState<LabRoute>("fusion");
  const [zone, setZone] = useState("+08:00");
  const [run, setRun] = useState<Run>();
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState<AnnotatedMessage[]>(() => fixtures.probes.map((row) => ({ ...row, group: row.id })) as AnnotatedMessage[]);
  const [batch, setBatch] = useState<Scored[]>();
  const [failures, setFailures] = useState(true);
  const [device, setDevice] = useState<Awaited<ReturnType<typeof diagnose>>>();
  const [modelOn, setModelOn] = useState(true);
  const [fieldScope, setFieldScope] = useState(false);

  async function work(fn: () => Promise<void>) {
    setBusy(true);
    setStatus("");
    try { await fn(); } catch (error) { setStatus((error as Error).message); }
    finally { setBusy(false); }
  }

  function inputs() {
    const ordered = messages.filter((m) => m.text.trim()).map((m) => ({ ...m, localAt: m.at, at: adaptTime(m.at, zone) }))
      .sort((a, b) => a.at.localeCompare(b.at));
    if (!ordered.length) throw new Error("请输入一条消息");
    return ordered;
  }

  async function opts(mode: LabRoute): Promise<InspectionOptions> {
    try { return await labOptions(mode); }
    catch (error) {
      setStatus(`模型暂不可用，已使用 Core · ${(error as Error).message}`);
      return {};
    }
  }

  async function compare(event?: FormEvent) {
    event?.preventDefault();
    await work(async () => {
      const ordered = inputs(), mode = modelOn ? route : "rules";
      const options = await opts(mode);
      const left = await inspectThread(ordered);
      const predictions = await inspectThread(ordered, options);
      const right = fieldScope ? predictions.map(addFieldScope) : predictions;
      const models = [options.character?.meta, options.clause?.meta].flatMap((m) => m ? [{ name: m.name, bytes: m.bytes }] : []);
      setRun({ messages: ordered, left, right, mode: models.length ? mode : "rules", fieldScope, models });
      setActive(0);
    });
  }

  async function evaluate() {
    await work(async () => {
      const options = await opts(modelOn ? route : "rules");
      const results: Scored[] = [];
      for (const [i, row] of rows.entries()) {
        const events = row.events;
        const ctx = makeContext({ now: "2026-11-29T20:00:00", group: "实验场", events });
        const left = await inspectMessage(row.text, ctx);
        const prediction = await inspectMessage(row.text, ctx, options);
        const right = fieldScope ? addFieldScope(prediction) : prediction;
        results.push({ row, left: scoreInspection(row, left), right: scoreInspection(row, right) });
        if (i % 10 === 0) setStatus(`批量评估 ${i + 1} / ${rows.length}`);
      }
      setBatch(results);
      setStatus(`已完成 ${rows.length} 条`);
    });
  }

  return <main>
    <header><a href="./structure-lab.html">R7 语义结构实验</a><h1>HAIZ Intelligence Lab</h1><p>在本设备运行 Core 和 ONNX，对照切分、事项与原文证据。</p></header>
    <form className="panel controls" onSubmit={compare}>
      <div className="bar"><h2>输入消息</h2><button className="quiet" type="button" disabled={busy} onClick={() => setMessages(examples)}>载入连贯示例</button></div>
      <fieldset disabled={busy}>
        <div className="setup">
          <label>对照模型<select value={route} onChange={(e) => setRoute(e.target.value as LabRoute)}>
            {Object.entries(ROUTES).filter(([k]) => k !== "rules").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
          <label>消息时差<input value={zone} onChange={(e) => setZone(e.target.value)} placeholder="+08:00" /></label>
          <label className="toggle"><input type="checkbox" checked={modelOn} onChange={(e) => {
            setModelOn(e.target.checked);
            if (!e.target.checked) void Promise.allSettled([releaseCharacter(), releaseClauseModel()]);
          }} /> 启用模型推理</label>
          <label className="toggle"><input type="checkbox" checked={fieldScope} onChange={(e) => setFieldScope(e.target.checked)} /> 实验字段补全</label>
        </div>
        {messages.map((message, i) => <div className="message" key={i}>
          <div className="message-meta">
            <label>时间<input type="datetime-local" value={message.at} onChange={(e) => setMessages((old) => old.map((m, j) => j === i ? { ...m, at: e.target.value } : m))} /></label>
            <label>来源<input value={message.source ?? ""} onChange={(e) => setMessages((old) => old.map((m, j) => j === i ? { ...m, source: e.target.value } : m))} placeholder="例如课代表" /></label>
            {messages.length > 1 && <button type="button" className="quiet" aria-label={`移除消息 ${i + 1}`} onClick={() => setMessages((old) => old.filter((_m, j) => i !== j))}>移除</button>}
          </div>
          <textarea aria-label={`原始消息 ${i + 1}`} value={message.text} onChange={(e) => setMessages((old) => old.map((m, j) => j === i ? { ...m, text: e.target.value } : m))} placeholder="粘贴校园通知" />
        </div>)}
        <div className="actions">
          <button type="button" className="quiet" onClick={() => setMessages((old) => [...old, { text: "", at: old[old.length - 1]?.at ?? examples[0].at }])}>添加消息</button>
          <button className="primary" type="submit">运行对照</button>
          <button type="button" className="quiet" onClick={() => work(async () => {
            const report = await diagnose(inputs(), modelOn ? route : "rules");
            setDevice(report);
          })}>{isNative() ? "真机诊断" : "运行基准诊断"}</button>
        </div>
      </fieldset>
    </form>
    <p role="status" className="status">{status || (busy ? "正在推理…" : "")}</p>
    {run && <section className="comparison">
      <div className="panel runbar">
        <div>
          <h2>对照结果</h2>
          {run.fieldScope && <p className="small">已启用实验字段补全</p>}
          {run.models.map((m) => <p className="small" key={m.name}>{m.name} · {(m.bytes / 1024).toFixed(1)} KiB</p>)}
        </div>
        {run.messages.length > 1 && <label>查看消息<select value={active} onChange={(e) => setActive(+e.target.value)}>
          {run.messages.map((m, i) => <option key={i} value={i}>{(m.localAt ?? m.at).slice(11, 16)} · {m.text.slice(0, 16)}</option>)}
        </select></label>}
        <button disabled={busy} className="quiet" onClick={() => work(async () => { await saveText("haiz-lab-comparison.json", JSON.stringify(run, null, 2)); })}>导出对照 JSON</button>
      </div>
      <div className="columns">
        <Inspector key={`left-${active}-${run.left[active].raw}`} title="纯 Core" value={run.left[active]} />
        <Inspector key={`right-${active}-${run.right[active].raw}`} title={ROUTES[run.mode]} value={run.right[active]} />
      </div>
    </section>}
    {device && <section className="panel">
      <div className="bar"><h2>诊断结果</h2><button className="quiet" onClick={() => work(async () => { await saveText("haiz-lab-diagnostics.json", JSON.stringify(device, null, 2)); })}>导出诊断 JSON</button></div>
      <p>{device.engine} · 冷加载 {clock(device.coldMs)} · p50 {clock(device.p50Ms)} · p95 {clock(device.p95Ms)} · {device.n} 次 · 降级 {device.fallback}</p>
      {device.before && device.after && <p>{device.after.model} · Android {device.after.android} · PSS {device.before.appPssMB} → {device.after.appPssMB} MB · 温度状态 {device.after.thermal ?? "—"}</p>}
    </section>}
    <section className="panel batch">
      <div className="bar"><h2>批量评估</h2><button className="quiet" disabled={busy} onClick={evaluate}>运行 {rows.length} 条</button></div>
      <label>可导入标注 JSON / JSONL<input type="file" accept=".json,.jsonl,application/json" disabled={busy} onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) void work(async () => { setRows(parseRows(await file.text())); setBatch(undefined); });
      }} /></label>
      {batch && <>
        <div className="batch-summary">
          <span>完整正确 · Core {batch.filter((x) => x.left.complete).length} / {batch.length} · 对照 {batch.filter((x) => x.right.complete).length} / {batch.length}</span>
          <label className="toggle"><input type="checkbox" checked={failures} onChange={(e) => setFailures(e.target.checked)} /> 只看对照失败</label>
          <button className="quiet" onClick={() => work(async () => { await saveText("haiz-lab-batch.json", JSON.stringify(batch, null, 2)); })}>导出批量 JSON</button>
        </div>
        <ul className="results">{batch.filter((x) => !failures || !x.right.complete).map((x) => <li key={x.row.id}>
          <strong>{x.row.text}</strong><small>{x.right.complete ? "完整正确" : x.right.errors.join("、") || "事项缺失或重复"}</small>
        </li>)}</ul>
      </>}
    </section>
  </main>;
}

createRoot(document.getElementById("root")!).render(<App />);
