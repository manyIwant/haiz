/**
 * 案头 · the Today workbench (Native 004). Not a dashboard: one sheet of paper on the desk that says,
 * in sentences, what is new, what changed, what is next and what to bring. Everything on it is a
 * real 事项 with a source; nothing is a score, a streak or a ranking, and a missed time is only
 * moved quietly to 「已过时间」 without red alarms.
 */
import { useMemo } from "react";
import { useStore, setState, updateItem, toast } from "../app/store";
import { go } from "../app/router";
import { Check } from "../ui/controls";
import { digest, conflicts } from "../domain/views";
import { complete } from "../domain/ops";
import { fmtTime } from "../intel/time";
import { ITEM_KIND_LABEL } from "../intel/types";
import { prevSeenAt } from "../identity/session";
import { contextNow } from "../services/intel";
import type { CampusItem } from "../domain/model";

const open = (id: string, el: Element) => setState({ inspector: { kind: "item", id, from: el.getBoundingClientRect() } });
const WD = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function Desk() {
  const items = useStore((s) => s.items);
  const raws = useStore((s) => s.raws);
  const profile = useStore((s) => s.profile);
  const d = useMemo(() => digest(items, raws, prevSeenAt, new Date()), [items, raws]);
  const clash = useMemo(() => conflicts(items, contextNow().schedule).slice(0, 2), [items]);
  const now = new Date();
  // boarders bring things on the return trip; day students the night before
  const ret = profile.boarding && profile.returnTime ? profile.returnTime : null;
  const returning = ret && (now.getDay() === (ret.weekday % 7) || (now.getDay() + 1) % 7 === ret.weekday % 7);
  const empty = !d.review.length && !d.changes.length && !d.now.length && !d.week.length && !d.bring.length && !d.undated.length;

  return (
    <section className="desk" data-rv aria-label="案头">
      {d.awayDays && <p className="desk-away">你离开了 {d.awayDays} 天。这段时间{d.review.length ? <>收到 <b>{d.review.length}</b> 条需要看的消息</> : "没有新的通知"}{d.changes.length ? <>，有 <b>{d.changes.length}</b> 处安排变了</> : ""}。</p>}

      {d.review.length > 0 && (
        <button type="button" className="desk-new" onClick={(e) => go("inbox", e.currentTarget)}>
          <i /><span><b className="t-num">{d.review.length}</b> 条新消息等你确认</span>
          <small>{d.review.slice(0, 2).map((r) => r.result!.items[0]?.title ?? r.text.slice(0, 10)).join("、")}{d.review.length > 2 ? "…" : ""}</small>
        </button>
      )}

      {d.changes.length > 0 && (
        <div className="desk-block">
          <h3 className="desk-h">有变化</h3>
          <ul className="desk-changes">
            {d.changes.slice(0, 3).map(({ item, entry }) => (
              <li key={entry.id}><button type="button" onClick={(e) => open(item.id, e.currentTarget)}>
                <b>{item.title}</b><span>{entry.op === "cancel" || entry.op === "retract" ? "取消了" : entry.note}</span>
              </button></li>
            ))}
          </ul>
        </div>
      )}

      {clash.length > 0 && <p className="desk-clash">{clash.map((c, i) => <span key={i}>「{c.a.title}」{c.b ? `和「${c.b.title}」` : ""}{c.why}。</span>)}</p>}

      {(d.now.length > 0 || d.bring.length > 0) && (
        <div className="desk-block">
          <h3 className="desk-h">接下来</h3>
          <ol className="desk-line">{d.now.slice(0, 6).map((i) => <Row key={i.id} it={i} />)}</ol>
          {d.bring.length > 0 && (
            <p className="desk-bring"><span>{returning ? "返校记得带" : "明天带上"}</span>{[...new Set(d.bring.flatMap((b) => b.things))].slice(0, 8).map((t) => <em key={t}>{t}</em>)}</p>
          )}
        </div>
      )}

      {d.week.length > 0 && (
        <div className="desk-block">
          <h3 className="desk-h">这周</h3>
          <ul className="desk-week">{d.week.slice(0, 6).map((i) => (
            <li key={i.id}><button type="button" onClick={(e) => open(i.id, e.currentTarget)}><span className="t-num">{WD[new Date(i.when!.start!).getDay()]}</span><b>{i.title}</b></button></li>
          ))}</ul>
        </div>
      )}

      {(d.undated.length > 0 || d.passed.length > 0) && (
        <p className="desk-quiet">
          {d.undated.length > 0 && <button type="button" className="link" onClick={(e) => open(d.undated[0].id, e.currentTarget)}>{d.undated.length} 项没有写时间</button>}
          {d.undated.length > 0 && d.passed.length > 0 && " · "}
          {d.passed.length > 0 && <button type="button" className="link" onClick={(e) => open(d.passed[0].id, e.currentTarget)}>{d.passed.length} 项已过时间，可以完成或改期</button>}
        </p>
      )}

      {empty && <p className="desk-calm">案头是空的。收到通知时，粘贴或分享给 HAIZ，它会被拆成一件件可以做的事放在这里。</p>}
    </section>
  );
}

function Row({ it }: { it: CampusItem }) {
  const done = it.status === "done";
  const steps = it.steps.length ? `${it.steps.filter((s) => s.done).length}/${it.steps.length} 步` : "";
  return (
    <li className={"desk-row desk-row--" + it.kind + (done ? " is-done" : "")}>
      <Check checked={done} onChange={() => { updateItem(it.id, (x) => complete(x, !done)); if (!done) toast("完成了一项", { tone: "lit" }); }} label={it.title} />
      <button type="button" onClick={(e) => open(it.id, e.currentTarget)}>
        <span className="desk-when t-num">{it.when ? fmtTime(it.when) : ""}</span>
        <b>{it.title}</b>
        <small>{[ITEM_KIND_LABEL[it.kind], it.place, it.recipient && `交给${it.recipient}`, steps].filter(Boolean).join(" · ")}</small>
      </button>
    </li>
  );
}
