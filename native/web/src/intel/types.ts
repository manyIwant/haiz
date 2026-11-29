/**
 * HAIZ Intelligence · the shapes every tier (Core rules, Lite extraction, Deep language model)
 * produces and the validator checks. Nothing here is a fact until the student confirms it.
 *
 * Every field records where it came from:
 *  - explicit  : the words are in the message (evidence span points at them)
 *  - lexicon   : a term the student defined in their campus dictionary (晚一 → 19:00)
 *  - schedule  : resolved through the student's own timetable / bell schedule (第三节下课 → 10:20)
 *  - inferred  : HAIZ's suggestion, never shown as the teacher's requirement
 *  - user      : the student typed or changed it
 */
export type Origin = "explicit" | "lexicon" | "schedule" | "inferred" | "user";
export type Span = { s: number; e: number; text: string };
export type Field<T> = { value: T; origin: Origin; evidence?: Span; note?: string };

export type ItemKind = "homework" | "exam" | "event" | "deadline" | "bring" | "notice";
export const ITEM_KIND_LABEL: Record<ItemKind, string> = { homework: "作业", exam: "考试", event: "活动", deadline: "截止", bring: "携带", notice: "通知" };

/** steps: what the notice demands, what HAIZ suggests, what the student added — never mixed */
export type StepOrigin = "notice" | "haiz" | "me";
export type Step = { id: string; text: string; origin: StepOrigin; evidence?: Span; done?: boolean };

export type Precision = "minute" | "part" | "day" | "vague";
export type TimeValue = {
  /** local ISO "YYYY-MM-DDTHH:mm" */
  start: string | null;
  end: string | null;
  /** 「之前 / 截止 / 前交」: the time is a latest moment, not a start */
  deadline: boolean;
  precision: Precision;
  /** the words it was read from, e.g. 「周日晚自习之前」 */
  label: string;
};

export type Candidate = {
  id: string;
  kind: ItemKind;
  title: string;
  subject?: Field<string>;
  when?: Field<TimeValue>;
  place?: Field<string>;
  recipient?: Field<string>;
  /** who it applies to: 「参加合唱的同学」. Absent = everyone the message addresses. */
  audience?: Field<string>;
  /** whether the student is in that audience, if HAIZ can tell from their profile */
  appliesToMe?: boolean | null;
  scope?: Field<string>;
  materials: Field<string>[];
  requirements: Field<string>[];
  exceptions: Field<string>[];
  steps: Step[];
  /** fields HAIZ could not find and will not make up */
  missing: ("when" | "place" | "subject")[];
  confidence: number;
  span: Span;
  /** the relation engine thinks this is an arrangement the student already has */
  duplicateOf?: { eventId: string; score: number } | null;
};

export type ChangeOp = "reschedule" | "cancel" | "retract" | "amend" | "exempt";
export const CHANGE_LABEL: Record<ChangeOp, string> = { reschedule: "改期", cancel: "取消", retract: "撤回", amend: "补充", exempt: "免除" };
export type TargetRef = { text?: string; subject?: string; keywords: string[]; oldWhen?: TimeValue | null; explicitPast: boolean; inMessageItem?: string };
export type ChangeProposal = {
  id: string;
  op: ChangeOp;
  target: TargetRef;
  newWhen?: Field<TimeValue>;
  amend?: Field<string>;
  audience?: Field<string>;
  span: Span;
  /** filled in by the relation engine */
  match?: { eventId: string; score: number; why: string[] } | null;
  alternatives?: { eventId: string; score: number }[];
  /** a change to an existing arrangement is always a proposal; it never applies itself */
  requiresConfirm: true;
};

export type Unresolved = { term: string; span: Span; hint: string };

export type Tier = "core" | "lite" | "deep";
export type Understanding = {
  text: string;
  irrelevant: boolean;
  irrelevantWhy?: string;
  items: Candidate[];
  changes: ChangeProposal[];
  unresolved: Unresolved[];
  /** the tier that produced the final result, and which tiers it would have liked */
  tier: Tier;
  wants: Tier;
  routeWhy: string[];
  ms: number;
  /** what the validator removed or downgraded (model output that had no support in the text) */
  rejected?: string[];
};

/* ---------------------------------------------------------------- context */
export type BellPeriod = { n: number; start: string; end: string };
export type ScheduleContext = {
  periods: BellPeriod[];
  /** evening self-study sessions, 晚一 / 晚二 / 晚三 */
  evening: BellPeriod[];
  morningRead?: string;   // 早读
  bigBreak?: { start: string; end: string }; // 大课间
  lunch?: { start: string; end: string };
  dismiss?: string;       // 放学
  /** boarders: when the school week starts (返校). null = not set, ask */
  returnTime?: { weekday: number; time: string } | null;
  /** Monday-first, subject names per period */
  week: string[][];
  boarding: boolean;
};
export type LexiconEntry = {
  term: string;
  /** what it means: a time anchor, a person, a place, an object, or free text */
  kind: "time" | "person" | "place" | "thing" | "text";
  value: string;
  /** "builtin" ships with HAIZ; "mine" is what the student confirmed */
  by: "builtin" | "mine";
};
export type KnownEvent = {
  id: string; title: string; subject?: string; kind?: ItemKind;
  start?: string | null; deadline?: boolean;
  group?: string; lastMentionAt?: number; done?: boolean; status?: "active" | "done" | "cancelled";
};
export type Context = {
  now: Date;
  schedule: ScheduleContext;
  lexicon: LexiconEntry[];
  events: KnownEvent[];
  /** what the student belongs to: 「合唱」「篮球队」「住校生」 */
  memberships: string[];
  /** the group / sender a message came from, for thread-local references */
  group?: string;
  sender?: string;
};
