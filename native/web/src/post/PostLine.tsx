/**
 * The one line Today gives the letters: only when a letter needs the student (it arrived, or HAIZ
 * is asking whether its event happened), or one arrives within three days. Otherwise nothing.
 */
import { useStore } from "../app/store";
import { go } from "../app/router";
import { now as clockNow } from "../app/time";
import { Chev } from "../afterword/certainty";
import { daysOnRoad, dueAt, DAY } from "./model";

export function PostLine() {
  const letters = useStore((s) => s.letters);
  const items = useStore((s) => s.items);
  if (!letters.length) return null;
  const now = clockNow().getTime();
  const arrived = letters.filter((l) => l.state === "arrived");
  const asking = letters.find((l) => l.state === "candidate");
  let lead: string, sub: string;
  if (arrived.length) { const l = arrived[0]; lead = arrived.length > 1 ? `${arrived.length} 封信到了` : "一封信到了"; sub = `「${l.title}」走了 ${daysOnRoad(l, now)} 天`; }
  else if (asking) { lead = "一封信在等你确认"; sub = asking.candidate?.reason ?? asking.title; }
  else {
    const soon = letters.filter((l) => l.state === "sealed").map((l) => ({ l, at: dueAt(l, items) })).filter((x) => x.at && x.at - now < 3 * DAY).sort((a, b) => a.at! - b.at!)[0];
    if (!soon) return null;
    const d = Math.max(1, Math.ceil((soon.at! - now) / DAY));
    lead = d === 1 ? "明天有信抵达" : `${d} 天后有信抵达`; sub = `「${soon.l.title}」`;
  }
  return (
    <button type="button" className="td-review td-post" data-rv onClick={(e) => go("post", e.currentTarget)}>
      <svg className="td-post-i" viewBox="0 0 28 22" width="28" height="22" aria-hidden="true"><rect x="1" y="1" width="26" height="20" rx="2" fill="none" stroke="currentColor" strokeWidth="1.2" /><path d="M1.5 2l12.5 10L26.5 2" fill="none" stroke="currentColor" strokeWidth="1.2" /><rect x="19" y="4" width="5" height="6" fill="var(--lamp)" /></svg>
      <span>{lead}<small>{sub}</small></span>
      <Chev size={16} />
    </button>
  );
}
