/**
 * 智能与资源 · HAIZ Intelligence Lab inside the app. What runs on this phone, what is installed and
 * how big it is, a place to try any notice against each tier, the campus dictionary, the measured
 * results (labelled with where they were measured), and diagnostics to export. No model output on
 * this page is simulated: a tier that is not installed says so.
 */
import { mirrorRank } from "../services/assets";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useStore, setState, toast } from "../app/store";
import { PageHead } from "../ui/PageHead";
import { Section } from "../ui/Section";
import { Segmented, Switch } from "../ui/controls";
import { manifest, packState, onPacks, install, pause, remove, refresh, usage, packBytes, fmtMB, type PackId } from "../services/assets";
import { ocrStatus, recognizeImage } from "../services/ocr";
import { liteProvider } from "../services/lite";
import { contextNow, budget } from "../services/intel";
import { understandCore, clauses as coreClauses, clean as coreClean } from "../intel/core";
import { relate } from "../intel/relation";
import { merge, getProviders } from "../intel/engine";
import { fmtTime } from "../intel/time";
import { BUILTIN_LEXICON } from "../intel/lexicon";
import { ITEM_KIND_LABEL, CHANGE_LABEL, type Understanding, type LexiconEntry } from "../intel/types";
import { isNative, saveText } from "../platform/native";
import { clauseMeta, loadClauseModel, releaseClauseModel, guessClauses, type ClauseMeta, guessBoundary } from "../intel/clause";
import { coreWithModel } from "../intel/engine";
import { CLAUSE_BENCH_MSGS } from "../intel/clause-bench";
import { clauseOn } from "../services/intel";
import { HaizInfer } from "../platform/infer";
import results from "../intel/lab-results.json";
import "./inbox.css";
import "./capture.css";

type Tab = "packs" | "model" | "try" | "dict" | "bench" | "diag";
const usePacks = () => useSyncExternalStore(onPacks, () => manifest().map((p) => packState(p.id).state + packState(p.id).received).join("|"));

export function Intel(_p: { phone: boolean }) {
  const [tab, setTab] = useState<Tab>("packs");
  useEffect(() => { void refresh(); }, []);
  return (
    <div className="inbox intel">
      <PageHead kicker="Intelligence · 智能与资源" title="智能与资源"
        sub={<>规则引擎随应用内置，不下载任何模型也能用。轻量理解和文字识别是可选资源包，只在你点下载、看过大小之后才下载；全部在本机运行，不上传。</>} />
      <Segmented<Tab> value={tab} onChange={setTab} size="sm" label="分页" options={[{ id: "packs", label: "资源包" }, { id: "model", label: "专用模型" }, { id: "try", label: "试一试" }, { id: "dict", label: "词典" }, { id: "bench", label: "测评" }, { id: "diag", label: "诊断" }]} />
      {tab === "packs" && <Packs />}
      {tab === "model" && <ClauseLab />}
      {tab === "try" && <Try />}
      {tab === "dict" && <Dict />}
      {tab === "bench" && <Bench />}
      {tab === "diag" && <Diag />}
    </div>
  );
}

/* ------------------------------------------------------------ packs */
function Packs() {
  usePacks();
  const prefs = useStore((s) => s.intelPrefs);
  const [u, setU] = useState<{ packsBytes: number; freeBytes?: number }>();
  useEffect(() => { void usage().then(setU); }, [usePacks()]);
  return (
    <Section kicker="Packs" title="资源包">
      <div className="pk-list">
        <div className="pk">
          <div className="pk-h"><b>规则引擎</b><small>内置 · 约 60 KB</small></div>
          <p>拆分多事项、读时间（含晚自习、大课间这类校园说法）、地点、提交对象、适用对象、变更与撤回。每一项都标出原文依据。</p>
          <span className="pk-meta">始终可用 · 离线</span>
        </div>
        {manifest().map((p) => <PackCard key={p.id} id={p.id} />)}
        <div className="set">
          <div className="set-row"><div><b>允许轻量理解</b><small>装好后，复杂通知会在你停手时由 UIE 补全一遍，结果仍要过校验。</small></div><Switch checked={prefs.lite} onChange={(v) => setState({ intelPrefs: { ...prefs, lite: v } })} label="轻量理解" /></div>
        </div>
        {u && <p className="pk-meta">资源包共占用 {fmtMB(u.packsBytes)}{u.freeBytes !== undefined ? ` · 剩余空间 ${fmtMB(u.freeBytes)}` : ""}。删除资源包只会让对应功能回到不用模型的方式。</p>}
      </div>
    </Section>
  );
}

function PackCard({ id }: { id: PackId }) {
  usePacks();
  const p = manifest().find((x) => x.id === id)!;
  const s = packState(id);
  const [armed, setArmed] = useState(false);
  const total = packBytes(p);
  const pct = s.total ? Math.round((s.received / s.total) * 100) : 0;
  return (
    <div className="pk">
      <div className="pk-h"><b>{p.name}</b><small>{total ? fmtMB(total) : "—"}{p.runtimeMB ? ` · 运行约 ${p.runtimeMB} MB 内存` : ""}</small></div>
      <p>{p.what}</p>
      {(s.state === "downloading" || s.state === "paused" || s.state === "verifying") && <div className="pk-bar" aria-label={`${pct}%`}><i style={{ width: pct + "%" }} /></div>}
      <span className="pk-meta">{p.source} · {p.license} · {p.version}</span>
      {s.state === "unavailable" && <span className="pk-meta">{s.error}</span>}
      {s.state === "failed" && <span className="pk-err">{s.error}</span>}
      <span className="pk-meta">{p.fallback}</span>
      {p.mirrors && <span className="pk-meta">下载来源（同一批文件，按 sha256 校验，哪个快用哪个，断了自动换下一个）：{(mirrorRank().length ? mirrorRank().map((r) => `${r.mirror.label}${r.ms != null ? ` ${r.ms} ms` : " 无响应"}`) : p.mirrors.map((m) => m.label)).join(" · ")}</span>}
      <div className="ib-acts">
        {(s.state === "absent" || s.state === "failed") && <button type="button" className="ib-act ib-act--pri" onClick={() => void install(id)}>{(navigator as any).connection?.type === "cellular" ? "用移动数据下载 " : "下载 "}{fmtMB(total)}</button>}
        {s.state === "paused" && <button type="button" className="ib-act ib-act--pri" onClick={() => void install(id)}>继续（已下 {fmtMB(s.received)}）</button>}
        {s.state === "downloading" && <button type="button" className="ib-act" onClick={() => void pause(id)}>暂停 · {pct}%</button>}
        {s.state === "verifying" && <span className="ib-linked">正在校验 sha256…</span>}
        {s.state === "ready" && <span className="ib-linked">已安装，校验通过</span>}
        {(s.state === "ready" || s.state === "paused") && <button type="button" className={"ib-act ib-act--del" + (armed ? " is-armed" : "")} onClick={() => { if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 3000); return; } void remove(id).then((b) => toast(`已删除，释放 ${fmtMB(b)}`)); }}>{armed ? "再点一次删除" : "删除"}</button>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ try */
const SAMPLE = "周日晚自习之前把物理实验报告交给课代表，数学练习册做到第38页，参加合唱的同学周一下午五点到音乐教室集合，之前说的周二英语听写改到周三。";
type Run = { tier: string; u?: Understanding; ms: number; err?: string };
function Try() {
  usePacks();
  const [t, setT] = useState(SAMPLE);
  const [runs, setRuns] = useState<Run[]>([]);
  const [busy, setBusy] = useState(false);
  const [ocr, setOcr] = useState<string>("");
  const file = useRef<HTMLInputElement>(null);
  const go = async () => {
    setBusy(true);
    const ctx = contextNow();
    const out: Run[] = [];
    const t0 = performance.now();
    const core = relate(understandCore(t, ctx), ctx);
    out.push({ tier: "规则（Core）", u: core, ms: performance.now() - t0 });
    setRuns([...out]);
    if (liteProvider.ready()) {
      try {
        const t1 = performance.now();
        const r = await liteProvider.run(t, ctx, core);
        const u = relate(merge(core, r.raw, ctx, "lite"), ctx);
        out.push({ tier: "规则 + 轻量理解（UIE）", u, ms: performance.now() - t1 });
      } catch (e) { out.push({ tier: "轻量理解", ms: 0, err: (e as Error).message }); }
    } else out.push({ tier: "轻量理解", ms: 0, err: "资源包未安装，没有运行（这里不会显示模拟结果）" });
    setRuns(out); setBusy(false);
  };
  return (
    <Section kicker="Try" title="试一试">
      <div className="ib-paste cap-comp">
        <textarea rows={4} value={t} onChange={(e) => setT(e.target.value)} />
        <div className="ib-paste-r">
          <small>{ocr || "这里的测试不会加入你的事项。"}</small>
          <span className="cap-btns">
            <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { setOcr("识别中…"); const r = await recognizeImage(f); setT(r.text); setOcr(`${r.engine} · ${Math.round(r.ms)} ms · ${r.lines?.length ?? 0} 行`); } catch (er) { setOcr((er as Error).message); } }} />
            <button type="button" className="ib-pill" title={ocrStatus().note} onClick={() => file.current?.click()}>图片</button>
            <button type="button" className="ib-pill ib-pill--pri" disabled={busy || !t.trim()} onClick={() => void go()}>运行</button>
          </span>
        </div>
      </div>
      <div className="pk-list">{runs.map((r, i) => <RunCard key={i} r={r} />)}</div>
    </Section>
  );
}
function RunCard({ r }: { r: Run }) {
  if (!r.u) return <div className="pk"><div className="pk-h"><b>{r.tier}</b></div><p className="pk-err">{r.err}</p></div>;
  const u = r.u;
  return (
    <div className="pk">
      <div className="pk-h"><b>{r.tier}</b><small>{r.ms.toFixed(r.ms < 10 ? 1 : 0)} ms</small></div>
      {u.irrelevant && <p>不是需要做的事：{u.irrelevantWhy}</p>}
      {u.items.map((c) => (
        <div key={c.id} className="cap-item">
          <div className="ib-read"><span className="ib-kind">{ITEM_KIND_LABEL[c.kind]}</span>
            <div className="ib-what"><b className="ib-title">{c.title}</b>
              <span className="ib-meta">
                <span>{c.when ? fmtTime(c.when.value) : "时间：原文没有"}</span>
                {c.place && <span>地点 {c.place.value}</span>}{c.recipient && <span>交给 {c.recipient.value}</span>}{c.audience && <span>仅 {c.audience.value}</span>}
              </span>
              {c.steps.length > 0 && <ol className="cap-steps">{c.steps.map((s) => <li key={s.id}>{s.text}<em>{s.origin === "notice" ? "通知要求" : "HAIZ 建议"}</em></li>)}</ol>}
            </div>
          </div>
        </div>
      ))}
      {u.changes.map((c) => <div key={c.id} className="cap-item cap-change"><span className="ib-meta"><b>{CHANGE_LABEL[c.op]}</b> · 「{c.span.text}」 → {c.match ? `关联到已有事项（${c.match.why.join("、")}）` : "没有找到对应事项，需要你指出"}</span></div>)}
      {u.unresolved.map((x) => <p key={x.term} className="cap-ask">{x.hint}</p>)}
      {u.rejected?.length ? <p className="pk-meta">校验移除：{u.rejected.join("；")}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------ dictionary */
function Dict() {
  const mine = useStore((s) => s.lexicon);
  const [term, setTerm] = useState(""), [val, setVal] = useState(""), [kind, setKind] = useState<LexiconEntry["kind"]>("place");
  const all = useMemo(() => { const m = new Map<string, LexiconEntry>(); for (const e of BUILTIN_LEXICON) m.set(e.term, e); for (const e of mine) m.set(e.term, e); return [...m.values()]; }, [mine]);
  const save = () => { if (!term.trim() || !val.trim()) return; setState((s) => ({ lexicon: [...s.lexicon.filter((e) => e.term !== term.trim()), { term: term.trim(), kind, value: val.trim(), by: "mine" }] })); setTerm(""); setVal(""); };
  return (
    <Section kicker="Campus words" title="校园词典">
      <p className="ib-hint">学校里的说法因校而异。HAIZ 遇到不认识或没有填写的词（比如「老地方」），会在收件里问你一次，记在这里，只存在本机。</p>
      <div className="ib-add">
        <input value={term} placeholder="词，例如 老地方" onChange={(e) => setTerm(e.target.value)} />
        <input value={val} placeholder={kind === "time" ? "时间，例如 19:00" : "意思，例如 艺术楼二楼琴房"} onChange={(e) => setVal(e.target.value)} />
        <Segmented<LexiconEntry["kind"]> value={kind} onChange={setKind} size="sm" label="类型" options={[{ id: "place", label: "地点" }, { id: "time", label: "时间" }, { id: "person", label: "人" }, { id: "thing", label: "物品" }]} />
        <button type="button" className="ib-pill ib-pill--pri" onClick={save}>保存</button>
      </div>
      <ul className="ib-list dict">
        {all.map((e) => (
          <li key={e.term} className="dict-row"><b>{e.term}</b><span>{e.value || <em className="cap-missing">未填写：遇到时会问你</em>}</span><small>{e.by === "mine" ? "我的" : "内置"}</small>
            {e.by === "mine" && <button type="button" className="link" onClick={() => setState((s) => ({ lexicon: s.lexicon.filter((x) => x.term !== e.term) }))}>删除</button>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* ------------------------------------------------------------ bench */
const envName = (e: any) => (typeof e === "string" ? e : e?.kind === "desktop-node" ? `桌面 Node（${e.arch}，${e.cpus} 核）` : e?.kind ?? "?");
function Bench() {
  const all = (results as any).rows as any[];
  const rows = all.filter((r) => !r.blind), blind = all.filter((r) => r.blind);
  const M: [string, string][] = [["itemRecall", "召回"], ["itemPrecision", "精确"], ["multiSplitAccuracy", "多事项拆分"], ["timeAccuracy", "时间"], ["fabricationRate", "编造率"], ["changeLinkAccuracy", "变更关联"], ["irrelevantF1", "闲聊识别 F1"]];
  return (
    <Section kicker="Bench" title="测评结果">
      <p className="ib-hint">330 条虚构校园通知（165 条调试集 / 165 条测试集，下表为测试集）。每一行都注明在哪里测得：桌面、CI 服务器或真机，三者不能互相代替。</p>
      <div className="bench-wrap">
        <table className="bench">
          <thead><tr><th>组</th>{M.map(([, n]) => <th key={n}>{n}</th>)}<th>p50 / p95</th><th>环境</th></tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}><th>{r.group}</th>{M.map(([k]) => <td key={k}>{r.test?.[k] ?? "—"}</td>)}<td>{r.latencyMs ? `${r.latencyMs.p50} / ${r.latencyMs.p95} ms` : "—"}</td><td>{envName(r.env)}</td></tr>)}</tbody>
        </table>
      </div>
      {blind.length > 0 && <>
        <p className="ib-hint">盲测集：在规则定稿之前写好并标好答案的新通知，定稿后只跑一次。盲测集 1（48 条）在第二轮调规则时已经用过；盲测集 2（60 条）在第二轮改规则之前封存（sha256 记录在案），v2.1 定稿后只跑了一次，是目前最可信的数字。上面的测试集在调规则时看过，所以偏乐观。</p>
        <div className="bench-wrap">
          <table className="bench">
            <thead><tr><th>组（盲测）</th>{M.map(([, n]) => <th key={n}>{n}</th>)}<th>p50 / p95</th><th>环境</th></tr></thead>
            <tbody>{blind.map((r, i) => <tr key={i}><th>{r.group}</th>{M.map(([k]) => <td key={k}>{r.blind?.[k] ?? "—"}</td>)}<td>{r.latencyMs ? `${r.latencyMs.p50} / ${r.latencyMs.p95} ms` : "—"}</td><td>{envName(r.env)}</td></tr>)}</tbody>
          </table>
        </div>
      </>}
      <p className="pk-meta">生成于 {(results as any).generatedAt?.slice(0, 16).replace("T", " ")}。</p>
    </Section>
  );
}

/* ------------------------------------------------------------ the bundled clause model + one-tap device test */
const pct = (a: number[], q: number) => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return +b[Math.min(b.length - 1, Math.floor(q * b.length))].toFixed(2); };
type ClauseReport = Record<string, any>;
function ClauseLab() {
  const prefs = useStore((s) => s.intelPrefs);
  const [meta, setMeta] = useState<ClauseMeta | null | undefined>(undefined);
  const [busy, setBusy] = useState("");
  const [rep, setRep] = useState<ClauseReport | null>(null);
  useEffect(() => { void clauseMeta().then(setMeta); }, []);
  const run = async () => {
    if (busy) return;
    const r: ClauseReport = { kind: "haiz-clause-bench", at: new Date().toISOString(), native: isNative(), ua: navigator.userAgent, model: meta, messages: CLAUSE_BENCH_MSGS.length };
    try {
      setBusy("冷启动加载…");
      await releaseClauseModel();
      if (isNative()) r.before = await HaizInfer.info().catch(() => null);
      const t0 = performance.now();
      const l = await loadClauseModel();
      r.load = { wallMs: +(performance.now() - t0).toFixed(1), sessionMs: +l.loadMs.toFixed(1), engine: l.sess.engine, pssBeforeMB: l.pssBeforeMB, pssAfterMB: l.pssAfterMB };
      setBusy("预热…");
      for (const m of CLAUSE_BENCH_MSGS.slice(0, 3)) await coreWithModel(m, contextNow(), [], 10000);
      const perMsg: number[] = [], perClause: number[] = [], core: number[] = [], both: number[] = [], bnd: number[] = [];
      const hasBoundary = !!l.meta.outputs?.includes("boundary_logits");
      const diffs: any[] = [];
      let clausesN = 0;
      for (let round = 0; round < 3; round++) {
        for (const [i, m] of CLAUSE_BENCH_MSGS.entries()) {
          setBusy(`第 ${round + 1}/3 轮 · ${i + 1}/${CLAUSE_BENCH_MSGS.length}`);
          const ctx = contextNow();
          const cs = coreClauses(coreClean(m));
          const pairs = cs.map((c, k) => ({ prev: k ? cs[k - 1].text : "", text: c.text }));
          let t = performance.now();
          if (hasBoundary) { await guessBoundary(coreClean(m)); bnd.push(performance.now() - t); t = performance.now(); }
          await guessClauses(pairs); const g = performance.now() - t;
          perMsg.push(g); perClause.push(g / Math.max(1, pairs.length)); if (round === 0) clausesN += pairs.length;
          t = performance.now(); const a = understandCore(m, ctx); core.push(performance.now() - t);
          t = performance.now(); const b = await coreWithModel(m, ctx, [], 10000); both.push(performance.now() - t);
          if (round === 0) {
            const sig = (u: Understanding) => u.irrelevant ? "（无事项）" : [...u.items.map((x) => `${ITEM_KIND_LABEL[x.kind]}·${x.title}`), ...u.changes.map((c) => `${CHANGE_LABEL[c.op] ?? c.op}`)].join(" | ");
            const sa = sig(a), sb = sig(b);
            if (sa !== sb) diffs.push({ text: m, rules: sa, withModel: sb });
          }
          await new Promise((res) => setTimeout(res, 0));
        }
      }
      r.latency = {
        modelPerMessageMs: { p50: pct(perMsg, 0.5), p95: pct(perMsg, 0.95), max: pct(perMsg, 1) },
        modelPerClauseMs: { p50: pct(perClause, 0.5), p95: pct(perClause, 0.95) },
        ...(hasBoundary ? { boundaryPerMessageMs: { p50: pct(bnd, 0.5), p95: pct(bnd, 0.95), max: pct(bnd, 1) } } : {}),
        coreOnlyMs: { p50: pct(core, 0.5), p95: pct(core, 0.95) },
        corePlusModelMs: { p50: pct(both, 0.5), p95: pct(both, 0.95) },
        clausesPerMessage: +(clausesN / CLAUSE_BENCH_MSGS.length).toFixed(2), runs: perMsg.length,
      };
      r.changedReadings = { n: diffs.length, of: CLAUSE_BENCH_MSGS.length, examples: diffs.slice(0, 20) };
      if (isNative()) r.after = await HaizInfer.info().catch(() => null);
      r.jsHeapMB = (performance as any).memory ? Math.round((performance as any).memory.usedJSHeapSize / 1048576) : null;
    } catch (e) { r.error = String((e as Error)?.message ?? e); }
    setRep(r); setBusy("");
  };
  const save = async () => { if (!rep) return; try { const where = await saveText(`haiz-clause-bench-${Date.now()}.json`, JSON.stringify(rep, null, 1)); toast(`已保存：${where}`); } catch (e) { toast(`未保存：${(e as Error).message}`); } };
  const L = rep?.latency;
  return (
    <Section kicker="Clause model" title="专用模型">
      {meta === undefined ? <p className="ib-hint">读取中…</p> : meta === null ? <p className="ib-hint">这个版本没有内置专用模型，只用规则引擎。</p> : <>
        <p className="ib-hint">HAIZ 自己训练的子句模型，随应用内置（{(meta.bytes / 1048576).toFixed(1)} MB），不需要下载。{meta.outputs?.includes("boundary_logits") ? "它先通读整条消息，找出每件事从哪里开始（不只看标点、空格和换行），再读每个子句和它前一句，" : "它读每个子句和它前一句，"}判断是新事项、补充说明、变更还是闲聊，并给出事项类型；规则引擎仍然做主，模型只在把握足够大时纠正规则。全部在本机运行，不联网。</p>
        <dl className="ib-diag-dl">
          <dt>模型</dt><dd>{meta.name}（{meta.base ?? "hfl/minirbt-h256 派生"}，{meta.license ?? "Apache-2.0"}）</dd>
          <dt>校验</dt><dd>sha256 {meta.sha256.slice(0, 12)}…</dd>
        </dl>
        <div className="set-row"><div><b>让专用模型参与判断</b><small>关闭后只用规则。内存紧张或手机过热时会自动停用。</small></div><Switch checked={prefs.clause !== false} onChange={(v) => setState({ intelPrefs: { ...prefs, clause: v } })} label="专用模型" /></div>
        <p className="ib-hint">一键真机测试：冷启动加载模型，再把 {CLAUSE_BENCH_MSGS.length} 条内置示例通知各跑三轮，记录加载时间、每条耗时、内存变化，以及模型改变了几条规则判断。示例是训练用句子，只测速度和内存，不代表准确率。测试约需半分钟，期间可以看到进度。</p>
        <button type="button" className="ib-pill" onClick={run} disabled={!!busy}>{busy || "一键真机测试"}</button>
        {rep && <>
          {rep.error ? <p className="ib-hint">测试未完成：{rep.error}</p> : <dl className="ib-diag-dl">
            <dt>引擎</dt><dd>{rep.load?.engine === "native-ort" ? `原生 ONNX Runtime ${rep.after?.ortVersion ?? ""}` : "ONNX Runtime Web"}{clauseOn() ? "" : "（开关已关，测试仍会运行模型）"}</dd>
            <dt>冷启动加载</dt><dd>{rep.load?.wallMs} ms{rep.load?.pssAfterMB != null ? `，内存 ${Math.round(rep.load.pssBeforeMB)} → ${Math.round(rep.load.pssAfterMB)} MB` : ""}</dd>
            <dt>每条消息（模型）</dt><dd>p50 {L.modelPerMessageMs.p50} ms · p95 {L.modelPerMessageMs.p95} ms（平均 {L.clausesPerMessage} 个子句）</dd>
            {L.boundaryPerMessageMs && <><dt>每条消息（语义边界）</dt><dd>p50 {L.boundaryPerMessageMs.p50} ms · p95 {L.boundaryPerMessageMs.p95} ms</dd></>}
            <dt>每个子句</dt><dd>p50 {L.modelPerClauseMs.p50} ms · p95 {L.modelPerClauseMs.p95} ms</dd>
            <dt>规则 / 规则+模型</dt><dd>{L.coreOnlyMs.p50} ms / {L.corePlusModelMs.p50} ms（p50）</dd>
            {rep.after?.pssMB != null && <><dt>测试后进程内存</dt><dd>{Math.round(rep.after.pssMB)} MB（可用 {Math.round(rep.after.availMB)} MB）</dd></>}
            <dt>改变的判断</dt><dd>{rep.changedReadings.n} / {rep.changedReadings.of} 条</dd>
          </dl>}
          {rep.changedReadings?.examples?.length > 0 && <div className="bench-wrap"><table className="bench"><thead><tr><th>通知</th><th>只用规则</th><th>规则 + 模型</th></tr></thead>
            <tbody>{rep.changedReadings.examples.map((d: any, i: number) => <tr key={i}><td>{d.text}</td><td>{d.rules}</td><td>{d.withModel}</td></tr>)}</tbody></table></div>}
          <button type="button" className="ib-pill" onClick={save}>保存测试报告（JSON）</button>
        </>}
      </>}
    </Section>
  );
}

/* ------------------------------------------------------------ diagnostics */
function Diag() {
  usePacks();
  const [info, setInfo] = useState<any>(null);
  useEffect(() => { if (isNative()) void HaizInfer.info().then(setInfo).catch((e) => setInfo({ error: String(e?.message ?? e) })); }, []);
  const b = budget();
  const data = {
    at: new Date().toISOString(), native: isNative(), ua: navigator.userAgent,
    packs: manifest().map((p) => packState(p.id)), providers: getProviders().map((p) => p.id), budget: b, runtime: info,
    memoryJS: (performance as any).memory ? Math.round((performance as any).memory.usedJSHeapSize / 1048576) : null,
  };
  const exportIt = () => {
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `haiz-intel-diag-${Date.now()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  return (
    <Section kicker="Diagnostics" title="诊断">
      <p className="ib-hint">只包含设备与资源状态，不含任何消息文字。</p>
      <dl className="ib-diag-dl">
        <dt>推理引擎</dt><dd>{isNative() ? (info?.error ? `原生 ONNX Runtime 不可用：${info.error}` : `原生 ONNX Runtime ${info?.ortVersion ?? "…"}，线程 ≤ ${info?.threads ?? 2}`) : "ONNX Runtime Web（WebAssembly）"}</dd>
        <dt>已加载模型</dt><dd>{info?.sessions?.length ? info.sessions.join("、") : "无（用到时加载，闲置一分钟释放）"}</dd>
        {info?.pssMB != null && <><dt>进程内存</dt><dd>{Math.round(info.pssMB)} MB（可用 {Math.round(info.availMB)} MB{info.lowMemory ? "，系统内存紧张" : ""}）</dd></>}
        {info?.thermal != null && info.thermal >= 0 && <><dt>温控</dt><dd>{["正常", "轻微", "中等", "严重", "危急", "紧急", "关机"][info.thermal] ?? info.thermal}</dd></>}
        <dt>当前可用层级</dt><dd>规则{b.allowLite && liteProvider.ready() ? " + 轻量理解" : ""}{b.reason ? `（${b.reason}）` : ""}</dd>
        <dt>已注册模型</dt><dd>{data.providers.join("、") || "无"}</dd>
      </dl>
      <button type="button" className="ib-pill" onClick={exportIt}>导出诊断</button>
    </Section>
  );
}
export default Intel;
