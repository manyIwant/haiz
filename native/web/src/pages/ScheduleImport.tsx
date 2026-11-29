/** 导入课表 / 日历: choose or paste → preview → confirm → undo. Nothing changes before 确认. */
import { useRef, useState } from "react";
import { toast } from "../app/store";
import { WEEKDAYS, PERIODS } from "../data/demo";
import { parseTimetable, parseIcs, icsToItems, applyWeek, applyItems, undoLast, canUndo, type WeekPreview, type IcsEvent } from "../services/scheduleImport";

export function ScheduleImport() {
  const [txt, setTxt] = useState("");
  const [week, setWeekP] = useState<WeekPreview | null>(null);
  const [ics, setIcs] = useState<{ events: IcsEvent[]; warnings: string[] } | null>(null);
  const [, force] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  const read = (t: string, name = "") => {
    setTxt(t);
    if (/BEGIN:VCALENDAR/.test(t) || name.endsWith(".ics")) { setIcs(parseIcs(t)); setWeekP(null); }
    else { setWeekP(parseTimetable(t)); setIcs(null); }
  };
  return (
    <details className="cap-fold sched-imp">
      <summary>导入课表或日历</summary>
      <p className="ib-hint">表格：第一行写「周一 … 周五」，每行一节课，格子写「数学」或「数学@一号楼302」。可以从 Excel / WPS 里选中单元格复制后粘贴，或选 .csv 文件；.ics 日历文件会作为考试和活动导入。先预览，确认后才生效，导入后可以撤销。</p>
      <textarea className="klass-ta" rows={4} value={txt} placeholder={"节次,周一,周二,周三,周四,周五\n1,语文,数学,英语,物理,化学"} onChange={(e) => read(e.target.value)} />
      <div className="ib-acts">
        <input ref={file} type="file" hidden accept=".csv,.tsv,.txt,.ics,text/csv,text/calendar" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) read(await f.text(), f.name.toLowerCase()); }} />
        <button type="button" className="ib-act" onClick={() => file.current?.click()}>选择文件</button>
        {canUndo() && <button type="button" className="ib-act ib-act--ghost" onClick={async () => { toast(await undoLast()); force((x) => x + 1); }}>撤销上次导入</button>}
      </div>
      {week && (
        <div className="imp-prev">
          {week.warnings.map((w, i) => <p key={i} className="pk-meta">{w}</p>)}
          <p className="pk-meta">读到 {week.filled} 节课（{week.periods} 节 × 5 天）。下面是导入后的课表：</p>
          <div className="imp-grid">
            <span />{WEEKDAYS.slice(0, 5).map((w) => <b key={w}>{w}</b>)}
            {PERIODS.map((p, r) => [<small key={"p" + r}>{p.n}</small>, ...week.week.map((d, i) => <span key={i + "-" + r} className={d[r]?.subject ? "" : "is-empty"}>{d[r]?.subject || "—"}</span>)])}
          </div>
          <div className="ib-acts"><button type="button" className="ib-act ib-act--pri" disabled={!week.filled} onClick={async () => { await applyWeek(week.week); setWeekP(null); setTxt(""); toast("课表已更新，可以撤销"); }}>确认替换课表</button></div>
        </div>
      )}
      {ics && (
        <div className="imp-prev">
          {ics.warnings.map((w, i) => <p key={i} className="pk-meta">{w}</p>)}
          <ul className="klass-feed">{ics.events.slice(0, 20).map((e, i) => <li key={i}><b>{e.title}</b><small>{e.start.replace("T", " ")}{e.place ? ` · ${e.place}` : ""}</small></li>)}</ul>
          <div className="ib-acts"><button type="button" className="ib-act ib-act--pri" disabled={!ics.events.length} onClick={() => { applyItems(icsToItems(ics.events)); setIcs(null); setTxt(""); toast(`已导入 ${ics.events.length} 项，可以撤销`); }}>确认导入 {ics.events.length} 项</button></div>
        </div>
      )}
    </details>
  );
}
