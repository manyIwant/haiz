import {GlassTabs,GlassActionButton} from '@/components/liquid-glass'
/** 成长记录 · what you kept, not how you rank. */
import { useMemo, useState } from "react";
import { weekSoFar } from "../data/demo";
import { doneToday } from "../domain/ops";
import { PageHead } from "../ui/PageHead";
import { Section } from "../ui/Section";
import { Demo, Segmented } from "../ui/controls";
import { useStore, toast } from "../app/store";
import { now as clockNow, teachingWeek } from "../app/time";
import { Roll } from "../afterword/Roll";
import { YearDial, WEEKS, midtermWeek, weekWeights } from "../afterword/YearDial";
import { rings, yearbookHtml, archiveJson } from "../services/archive";
import { saveText } from "../platform/native";
import "./pages.css";
import "./desk.css";

const DAYS = ["一", "二", "三", "四", "五", "六", "日"];
type K = "focus" | "tasks" | "reading";
const META: Record<K, { label: string; unit: string }> = { focus: { label: "专注", unit: "分钟" }, tasks: { label: "完成待办", unit: "项" }, reading: { label: "阅读", unit: "分钟" } };

export function Growth({ phone }: { phone: boolean }) {
  const [k, setK] = useState<K>("focus");
  // the week runs Monday → today; days that have not happened yet have no value (the demo data does)
  const todayIdx = (clockNow().getDay() + 6) % 7;
  const items = useStore((st) => st.items);
  const dn = doneToday(items, clockNow());
  const data = weekSoFar(k, clockNow(), dn);
  const max = Math.max(1, ...data.map((v) => v ?? 0));
  const sum = data.reduce<number>((a, b) => a + (b ?? 0), 0);
  const weekSum = (kk: K) => weekSoFar(kk, clockNow(), dn).reduce<number>((a, b) => a + (b ?? 0), 0);
  const [hi, setHi] = useState<number | null>(null);
  const arch = useMemo(() => rings(items), [items]);
  const wk = Math.min(WEEKS, teachingWeek());
  const weights = useMemo(() => weekWeights(items, clockNow()), [items]);
  const kept = weights.reduce((a, b) => a + b, 0);
  const [pick, setPick] = useState<number | null>(null);
  return (
    <div className="growth">
      <PageHead title="成长记录" />
      <div className="gr-top" data-rv>
        <YearDial weeks={WEEKS} week={wk} mid={midtermWeek(items)} weights={weights} size={phone ? 256 : 280} onPick={setPick} />
        <div className="gr-facts">
          <p className="gr-lead" aria-live="polite"><Roll value={String(pick === null ? kept : weights[pick])} className="gr-n t-num" label={`${pick === null ? kept : weights[pick]} 件事`} /><span className="gr-u">件事</span></p>
          <p className="gr-sub">{pick === null ? "这学期记下的" : pick === wk - 1 ? "这周记下的" : `第 ${pick + 1} 周记下的`} <Demo /></p>
          <GlassTabs aria-label="统计范围" options={[{value:"term",label:"学期"},{value:"week",label:"本周"}]} value={pick===null?"term":pick===wk-1?"week":null} onValueChange={v=>setPick(v==="term"?null:wk-1)}/>
<dl className="facts">
            <div><dt>这是第</dt><dd><b className="t-num">{wk}</b> 周</dd></div>
            <div><dt>这周专注</dt><dd><b className="t-num">{weekSum("focus")}</b> 分钟</dd></div>
            <div><dt>这周完成</dt><dd><b className="t-num">{weekSum("tasks")}</b> 项</dd></div>
          </dl>
        </div>
      </div>
      <Section title={`${META[k].label} · ${sum} ${META[k].unit}`} action={<Segmented<K> value={k} onChange={setK} size="sm" options={(Object.keys(META) as K[]).map((id) => ({ id, label: META[id].label }))} />}>
        <div className="band" onPointerLeave={() => setHi(null)}>
          {data.map((v, i) => (
            <div key={i} className={"band-c" + (hi === i ? " is-hi" : "") + (i === todayIdx ? " is-today" : "") + (v === null ? " is-future" : "")} onPointerEnter={() => setHi(i)}>
              <span className="band-v t-num">{v ?? ""}</span>
              <span className="band-bar"><i style={{ height: `${v ? (v / max) * 100 : 0}%` }} /></span>
              <span className="band-d">{DAYS[i]}</span>
            </div>
          ))}
        </div>
      </Section>
      <Section title="每个月" action={<GlassActionButton pendingLabel="导出中" successLabel="已导出" resetAfter={1800} onAction={async () => { const d = new Date().toISOString().slice(0, 10); await saveText(`haiz-nianlun-${d}.html`, yearbookHtml()); await saveText(`haiz-nianlun-${d}.json`, archiveJson()); toast("已导出：纪念册（HTML）和完整数据（JSON）"); }}>导出纪念册</GlassActionButton>}>
        <div className="arch arch--list">
          <ul className="arch-m">{arch.slice().reverse().slice(0, 6).map((r) => <li key={r.key}><b>{r.label}</b><span>{r.items.length} 件事 · 完成 {r.done}{r.changed ? ` · ${r.changed} 件有过变化` : ""}</span></li>)}</ul>
        </div>
      </Section>
    </div>
  );
}
