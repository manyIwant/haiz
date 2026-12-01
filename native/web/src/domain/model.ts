/**
 * HAIZ Native 004 · the one domain model. Todo list, calendar, Today and the timetable's special
 * arrangements all read the same 事项 (CampusItem); a raw message (RawMessage) is where an item
 * came from. Every field keeps its origin, every change keeps a history entry, and an item can be
 * traced back to the exact words that created or changed it.
 */
import type { ChangeProposal, ItemKind, Origin, Step, TimeValue, Understanding } from "../intel/types";

export type SourceKind = "wechat" | "qq" | "tim" | "dingtalk" | "chaoxing" | "share" | "paste" | "ocr" | "manual" | "voice" | "class" | "file";
export const SOURCE_NAME: Record<SourceKind, string> = { wechat: "微信", qq: "QQ", tim: "TIM", dingtalk: "钉钉", chaoxing: "学习通", share: "系统分享", paste: "粘贴", ocr: "图片识别", manual: "手动", voice: "语音", class: "班级空间", file: "文件" };

export type Decision = "pending" | "accepted" | "dismissed";
export type RawMessage = {
  id: string;
  source: SourceKind;
  group: string;
  sender: string;
  text: string;
  receivedAt: number;
  /** a picture the text was read from (kept locally; never uploaded) */
  image?: { name: string; dataUrl?: string; engine: string; confidence?: number };
  /** the engines' reading, kept so the student can see why */
  result: Understanding | null;
  /** per candidate / change of `result`: what the student decided */
  decisions: Record<string, { d: Decision; itemId?: string; at: number }>;
  /** other sources that carried the same message */
  also: { source: SourceKind; group: string; at: number }[];
  /** not shown in the review list any more (everything decided, or ignored as a whole) */
  settled: boolean;
};

export type ItemStatus = "active" | "done" | "cancelled" | "archived";
export type HistoryOp = "created" | "migrated" | "edit" | "reschedule" | "amend" | "cancel" | "retract" | "exempt" | "done" | "reopen" | "postpone" | "archive" | "class-update" | "class-withdraw" | "step";
export type HistoryEntry = { id: string; at: number; op: HistoryOp; by: "notice" | "me" | "class" | "haiz"; note: string; rawId?: string; before?: Partial<CampusItem>; after?: Partial<CampusItem> };

export type CampusItem = {
  id: string;
  kind: ItemKind;
  title: string;
  subject?: string;
  when?: TimeValue | null;
  place?: string;
  recipient?: string;
  audience?: string;
  appliesToMe?: boolean | null;
  scope?: string;
  materials: string[];
  requirements: string[];
  steps: Step[];
  /** why: the sentence of the notice it came from */
  why?: string;
  note?: string;
  status: ItemStatus;
  doneAt?: number;
  /** where each field came from (explicit / lexicon / schedule / inferred / user) */
  origin: Partial<Record<"when" | "place" | "recipient" | "audience" | "subject" | "scope" | "title", Origin>>;
  sources: { rawId: string; quote: string; at: number; source: SourceKind; group: string }[];
  history: HistoryEntry[];
  remind?: { at: string; on: boolean } | null;
  /** class space: the teacher's published entry it mirrors */
  classRef?: { classId: string; postId: string; version: number } | null;
  createdAt: number;
  updatedAt: number;
  version: number;
};

export type Profile = {
  /** what the student belongs to (合唱, 篮球队…): items for an audience they are in apply to them */
  memberships: string[];
  boarding: boolean;
  returnTime: { weekday: number; time: string } | null;
  /** when the app was last opened: Today shows what changed since */
  lastSeenAt: number;
  /** auto-listen notification apps & chosen groups live in IntakeConfig (kept from Native 003) */
  reviewMode: "each" | "batch";
};
export const DEFAULT_PROFILE: Profile = { memberships: [], boarding: true, returnTime: { weekday: 7, time: "17:30" }, lastSeenAt: 0, reviewMode: "batch" };

export type { ChangeProposal, ItemKind, Step, TimeValue, Understanding };
