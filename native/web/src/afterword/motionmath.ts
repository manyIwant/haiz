/**
 * 下文 II · the arithmetic behind numerals and urgency, kept pure so it can be tested.
 */

/**
 * Where a digit column turns to. `from` is the strip position the column is at now (a strip of
 * 0–9 repeated, 10 = digit 0 of the middle band; may be fractional mid-turn), `to` the new digit,
 * `down` whether the whole number decreased. The turn is the shortest one in the number's direction,
 * never a full spin the wrong way.
 */
export function turnTarget(from: number, to: number, down: boolean): number {
  const f = ((from % 10) + 10) % 10;
  const fwd = (((to - f) % 10) + 10) % 10;
  const back = (((f - to) % 10) + 10) % 10;
  return down ? from - back : from + fwd;
}

/** how long a turn of `steps` digits takes (ms): short for one step, capped for big jumps */
export const turnDuration = (steps: number, arrival: boolean) => (arrival ? 720 + steps * 14 : Math.min(460, 170 + steps * 32));

export type Urgent = { v: number; unit: string; tone: "lamp" | "due" };
/**
 * When a big number helps. Minutes only, and only when the time is known to the minute:
 *   a lesson ending — the last 5 minutes;  a lesson starting — the last 15;
 *   a deadline — the last hour (in 榄仁);  an event starting — the last 15.
 * A time known only to the day returns null: it is never counted down.
 */
export function urgency(kind: "lessonEnd" | "lessonStart" | "deadline" | "start", leftMs: number, exact: boolean): Urgent | null {
  if (!exact || leftMs < 0) return null;
  const left = Math.ceil(leftMs / 6e4);
  if (kind === "lessonEnd") return left <= 5 ? { v: left, unit: "分钟后下课", tone: "lamp" } : null;
  if (kind === "lessonStart") return left <= 15 ? { v: left, unit: "分钟后上课", tone: "lamp" } : null;
  if (kind === "deadline") return left <= 60 ? { v: left, unit: "分钟后截止", tone: "due" } : null;
  return left <= 15 ? { v: left, unit: "分钟后开始", tone: "lamp" } : null;
}
