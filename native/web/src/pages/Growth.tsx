/** 成长记录 · what you kept, not how you rank. */
import { useMemo, useState } from "react";
import { weekSoFar } from "../data/demo";
import { doneToday } from "../domain/ops";
import { PageHead } from "../ui/PageHead";
import { Section } from "../ui/Section";
import { Demo, Segmented } from "../ui/controls";
import { useStore, toast } from "../app/store";
import { now as clockNow } from "../app/time";
import { rings, ringSvg, yearbookHtml, archiveJson } from "../services/archive";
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
  return (
    <div className="growth">
      <PageHead title="成长记录" />
      <p className="growth-lede" data-rv>这周专注 <b className="t-num">{weekSum("focus")}</b> 分钟，完成 <b className="t-num">{weekSum("tasks")}</b> 项待办；年轮里记下了 <b className="t-num">{arch.reduce((a, r) => a + r.items.length, 0)}</b> 件事 <Demo /></p>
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
      <Section title="我的年轮" action={<button type="button" className="link" onClick={async () => { const d = new Date().toISOString().slice(0, 10); await saveText(`haiz-nianlun-${d}.html`, yearbookHtml()); await saveText(`haiz-nianlun-${d}.json`, archiveJson()); toast("已导出：纪念册（HTML）和完整数据（JSON）"); }}>导出纪念册</button>}>
        <div className="arch">
          <div className="arch-ring" dangerouslySetInnerHTML={{ __html: ringSvg(arch, 280) }} />
          <ul className="arch-m">{arch.slice().reverse().slice(0, 6).map((r) => <li key={r.key}><b>{r.label}</b><span>{r.items.length} 件事 · 完成 {r.done}{r.changed ? ` · ${r.changed} 件有过变化` : ""}</span></li>)}</ul>
        </div>
        <p className="foot-note">一圈一个月，一个点一件事</p>
      </Section>
    </div>
  );
}
