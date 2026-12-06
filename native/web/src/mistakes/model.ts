/**
 * 错题本 · a mistake is a slip cut from the paper, and forgetting is drawn as the teacher's red ink
 * fading from it. No counters and no streaks: a slip comes back when its ink has faded, on the
 * day the spacing says (1, 3, 7, 14, 30 days after the last redo), and after the 30-day redo it is
 * kept: it leaves the book and is only counted.
 *
 * HAIZ never grades the redo. The student redoes it on paper, lifts the ink to compare, and says
 * whether it held.
 */
export type Cause = "concept" | "slip" | "time";
export const CAUSE_LABEL: Record<Cause, string> = { concept: "没想到", slip: "算错", time: "没做完" };

export type Slip = {
  id: string;
  subject: string;
  /** what the paper was, as the student or HAIZ named it: 「物理 第13周周测」 */
  paper: string;
  cutAt: number;
  /** the cut as it was on the paper, with the red ink */
  img: string;
  /** the same cut with the red ink lifted off (what a redo starts from) */
  plain: string;
  w: number; h: number;
  cause?: Cause;
  /** 0‥4 while in the book; 5 = kept */
  stage: number;
  lastAt: number;
  dueAt: number;
  reviews: { at: number; held: boolean }[];
  demo?: boolean;
};

export const DAY = 864e5;
export const STEPS = [1, 3, 7, 14, 30];
const day0 = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** a slip is due from the start of its day: it is there when the student sits down that evening */
export const dueOn = (from: number, stage: number) => day0(from) + STEPS[Math.min(stage, STEPS.length - 1)] * DAY;
export const isKept = (s: Slip) => s.stage >= STEPS.length;
export const isDue = (s: Slip, now: number) => !isKept(s) && now >= s.dueAt;

/**
 * How much of the red ink is still there, 1 → 0.18. It falls fast at first and then slowly, the
 * shape of forgetting, and reaches the floor on the day the slip is due.
 */
export function ink(s: Slip, now: number): number {
  if (isKept(s)) return 1;
  const span = Math.max(1, s.dueAt - s.lastAt);
  const t = Math.min(1, Math.max(0, (now - s.lastAt) / span));
  const k = 1.8, e = Math.exp(-k);
  return 0.18 + 0.82 * ((Math.exp(-k * t) - e) / (1 - e));
}

export function cut(p: { id: string; subject: string; paper: string; img: string; plain: string; w: number; h: number; at: number; demo?: boolean }): Slip {
  return { id: p.id, subject: p.subject, paper: p.paper, cutAt: p.at, img: p.img, plain: p.plain, w: p.w, h: p.h, stage: 0, lastAt: p.at, dueAt: dueOn(p.at, 0), reviews: [], demo: p.demo };
}

/** held: the next return is further away; not held: it comes back tomorrow and starts over */
export function redo(s: Slip, held: boolean, now: number): Slip {
  const stage = held ? s.stage + 1 : 0;
  return { ...s, stage, lastAt: now, dueAt: stage >= STEPS.length ? now : dueOn(now, stage), reviews: [...s.reviews, { at: now, held }] };
}

/** 「明天回来」「周三回来」「12月20日回来」 */
export function returnsLabel(s: Slip, now: number): string {
  if (isKept(s)) return "已收起";
  if (isDue(s, now)) return "该回看了";
  const d = Math.round((day0(s.dueAt) - day0(now)) / DAY);
  const x = new Date(s.dueAt);
  if (d === 1) return "明天回来";
  if (d < 7) return `周${"日一二三四五六"[x.getDay()]}回来`;
  return `${x.getMonth() + 1}月${x.getDate()}日回来`;
}

export type Shelf = { due: Slip[]; holding: Slip[]; kept: Slip[]; causes: Record<Cause, number> };
export function shelve(all: Slip[], now: number): Shelf {
  const due = all.filter((s) => isDue(s, now)).sort((a, b) => a.dueAt - b.dueAt);
  const holding = all.filter((s) => !isKept(s) && !isDue(s, now)).sort((a, b) => a.dueAt - b.dueAt);
  const kept = all.filter(isKept).sort((a, b) => b.lastAt - a.lastAt);
  const causes = { concept: 0, slip: 0, time: 0 } as Record<Cause, number>;
  for (const s of all) if (s.cause && !isKept(s)) causes[s.cause]++;
  return { due, holding, kept, causes };
}
