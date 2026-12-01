/**
 * The app side of HAIZ Intelligence: builds the engine's Context from the current identity, keeps
 * the model work off the interaction path (one queue, run when the hand is still, cancelled when
 * the app hides), and decides per job whether Lite / Deep may run right now (budget).
 */
import { getState } from "../app/store";
import { WEEK } from "../data/demo";
import { defaultSchedule, mergeLexicon } from "../intel/lexicon";
import { understand as engineUnderstand, getProviders, setClauseGuesser } from "../intel/engine";
import { clauseMeta, guessClauses, guessBoundary, releaseClauseModel } from "../intel/clause";
import type { Context, KnownEvent, Understanding } from "../intel/types";
import "./lite";
import { refresh as refreshPacks } from "./assets";

// what is installed decides which tiers exist; checked once at start (and after every install)
if (typeof caches !== "undefined" || typeof (globalThis as any).Capacitor !== "undefined") void refreshPacks().catch(() => {});

export function contextNow(o: { group?: string; sender?: string; now?: Date } = {}): Context {
  const s = getState();
  const prof = s.profile;
  const sched = defaultSchedule(WEEK.map((d) => d.map((c) => c.subject)), prof.boarding);
  sched.returnTime = prof.boarding ? prof.returnTime : null;
  const events: KnownEvent[] = s.items.filter((i) => i.status === "active" || i.status === "done").slice(0, 200).map((i) => ({
    id: i.id, title: i.title, subject: i.subject, kind: i.kind, start: i.when?.start ?? null, deadline: i.when?.deadline,
    group: i.sources[i.sources.length - 1]?.group, lastMentionAt: Math.max(i.updatedAt, ...i.sources.map((x) => x.at)), done: i.status === "done", status: i.status === "done" ? "done" : "active",
  }));
  return { now: o.now ?? new Date(), schedule: sched, lexicon: mergeLexicon(s.lexicon), events, memberships: prof.memberships, group: o.group, sender: o.sender };
}

/* ---------------- round 4 · the bundled clause model ---------------- */
export const clauseOn = () => getState().intelPrefs.clause !== false;
if (typeof window !== "undefined") void clauseMeta().then((m) => {
  if (!m) return;
  setClauseGuesser({
    id: `子句模型（${(m.bytes / 1048576).toFixed(1)} MB）`,
    enabled: () => clauseOn() && !lowMemory && thermal < 3,
    guess: guessClauses,
    thresholds: () => ({ ...m.t, ...(m.tBoundary ? { split: m.tBoundary } : {}) }),
    // round 5 · a model with a boundary head also re-cuts the message before its clauses are judged
    ...(m.outputs?.includes("boundary_logits") ? { boundary: guessBoundary } : {}),
  });
});

/* ---------------- resource governor ---------------- */
let lastTouch = 0;
let lowMemory = false, thermal = 0;
if (typeof window !== "undefined") {
  addEventListener("pointerdown", () => { lastTouch = performance.now(); }, { capture: true, passive: true });
  addEventListener("pointermove", (e) => { if ((e as PointerEvent).buttons) lastTouch = performance.now(); }, { capture: true, passive: true });
}
export function setDeviceState(p: { lowMemory?: boolean; thermal?: number }) { if (p.lowMemory !== undefined) lowMemory = p.lowMemory; if (p.thermal !== undefined) thermal = p.thermal; if (lowMemory) void releaseClauseModel(); }
export function budget() {
  const prefs = getState().intelPrefs;
  if (typeof document !== "undefined" && document.hidden) return { allowLite: false, allowDeep: false, reason: "应用在后台" };
  if (lowMemory) return { allowLite: prefs.lite, allowDeep: false, reason: "系统内存紧张" };
  if (thermal >= 3) return { allowLite: false, allowDeep: false, reason: "手机温度偏高" };
  return { allowLite: prefs.lite, allowDeep: prefs.deep, reason: prefs.deep ? undefined : "Deep 未开启" };
}

/* ---------------- one queue, idle-time ---------------- */
type Job = { text: string; ctx: Context; source: "notice" | "paste" | "ocr" | "share"; resolve: (u: Understanding) => void; ctl: AbortController };
const queue: Job[] = [];
let running = false;
const idle = () => new Promise<void>((r) => {
  const wait = () => { if (performance.now() - lastTouch < 900) setTimeout(wait, 300); else if ("requestIdleCallback" in window) (window as any).requestIdleCallback(() => r(), { timeout: 1500 }); else setTimeout(r, 50); };
  wait();
});
async function pump() {
  if (running) return;
  running = true;
  while (queue.length) {
    const j = queue.shift()!;
    if (j.ctl.signal.aborted) continue;
    await idle();
    const u = await engineUnderstand(j.text, j.ctx, { source: j.source, budget: budget(), signal: j.ctl.signal });
    j.resolve(u);
  }
  running = false;
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (document.hidden) for (const j of queue) j.ctl.abort(); });

/** Core answers at once (it is a few milliseconds); a model pass, if wanted, runs in the queue */
export function understandQueued(text: string, ctx: Context, source: Job["source"] = "notice"): Promise<Understanding> {
  return new Promise((resolve) => { queue.push({ text, ctx, source, resolve, ctl: new AbortController() }); void pump(); });
}
export function modelStatus() {
  const p = getProviders();
  return { lite: p.find((x) => x.tier === "lite" && x.ready())?.id ?? null, deep: p.find((x) => x.tier === "deep" && x.ready())?.id ?? null, queue: queue.length, running };
}
