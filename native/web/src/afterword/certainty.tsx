/**
 * 下文 · 信息确定性. Four independent questions, each with one visual answer, simplified so nobody
 * has to learn a legend:
 *
 *   你确认了吗？   字重。没确认的候选是细的；确认之后正常。（"下一件事"用最粗的一档，只给一件事）
 *   谁说的？       行尾一个小字印：师（班级空间）· 群（班群）· 转（转发、粘贴、截图）· 我（自己记的）。
 *   机器有把握吗？ 只在候选的、拿不准的那一格：虚线 + "?"。确认即消失。
 *   时间定了吗？   没定的时间是雾（渐隐），并写明"时间未定"。
 *
 * Anything important that is uncertain (time, place, whether to hand in, a letter's arrival) also
 * gets a sentence saying what is uncertain and what to do — never a visual hint alone.
 */
import type { ReactNode } from "react";
import type { CampusItem, SourceKind } from "../domain/model";
import type { Origin, TimeValue } from "../intel/types";

export type Seal = "师" | "群" | "转" | "我";
const SEAL_OF: Record<SourceKind, Seal> = { class: "师", wechat: "群", qq: "群", tim: "群", dingtalk: "群", chaoxing: "群", share: "转", paste: "转", ocr: "转", file: "转", manual: "我", voice: "我" };
const SEAL_NAME: Record<Seal, string> = { 师: "来自班级空间（老师发布）", 群: "来自班群消息", 转: "来自转发、粘贴或截图", 我: "你自己记的" };

export function sealOf(it: Pick<CampusItem, "sources">): Seal {
  const s = it.sources?.[0]?.source;
  return s ? SEAL_OF[s] ?? "转" : "我";
}

export function SealMark({ seal, className }: { seal: Seal; className?: string }) {
  return <span className={"seal seal--" + ({ 师: "t", 群: "g", 转: "f", 我: "m" } as const)[seal] + (className ? " " + className : "")} title={SEAL_NAME[seal]} aria-label={SEAL_NAME[seal]}>{seal}</span>;
}

/** a field the model guessed (and nobody confirmed): dashed, with a question mark */
export function Guess({ children, guessed, why }: { children: ReactNode; guessed?: boolean; why?: string }) {
  if (!guessed) return <>{children}</>;
  return <span className="guess" title={why ?? "HAIZ 推测的，请核对"}>{children}<i aria-hidden="true">?</i><span className="sr">（推测，请核对）</span></span>;
}

export const timeUnsettled = (w?: TimeValue | null) => !w || !w.start || w.precision === "vague";

/** time as it is: exact, a day, or fog */
export function When({ w, text }: { w?: TimeValue | null; text: string }) {
  if (timeUnsettled(w)) return <span className="fog" aria-label={(text || "") + "（时间未定）"}>{text || "时间未定"}</span>;
  return <>{text}</>;
}

const guessed = (o?: Origin) => o === "inferred";
/**
 * Did HAIZ guess this item's time from a message? Only a message can be misread: an item the
 * student wrote themselves (no source; older builds marked migrated to-dos "inferred") is theirs.
 */
export const guessedWhen = (it: Pick<CampusItem, "origin" | "sources">) => guessed(it.origin.when) && (it.sources?.length ?? 0) > 0;

/** the sentence that must accompany important uncertainty */
export function uncertaintyNote(it: CampusItem): string | null {
  const parts: string[] = [];
  const fromMsg = (it.sources?.length ?? 0) > 0;
  if (timeUnsettled(it.when)) parts.push(it.when?.label ? `只写了「${it.when.label}」，具体时间未定` : "没有写时间");
  else if (fromMsg && guessed(it.origin.when)) parts.push(it.when?.label ? `原文写的是「${it.when.label}」，具体时间是推测的` : "原文没有写时间，这个时间是推测的");
  if (fromMsg && guessed(it.origin.place) && it.place) parts.push(`地点「${it.place}」是推测的`);
  if (fromMsg && guessed(it.origin.recipient) && it.recipient) parts.push(`交给「${it.recipient}」是推测的`);
  if (it.appliesToMe == null && it.audience) parts.push(`只针对「${it.audience}」，不确定包括你`);
  if (!parts.length) return null;
  return parts.join("；") + (fromMsg ? "，以老师的通知为准" : "");
}

/** a hairline chevron: "this opens" */
export const Chev = ({ size = 14 }: { size?: number }) => (
  <svg className="chev" width={size} height={size} viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 L10.5 8 L6 12.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
