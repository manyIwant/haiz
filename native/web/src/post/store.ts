/**
 * 未来信箱 · actions over the identity's letters (saved with the identity, like every other record).
 */
import { getState, setState, subscribe, toast } from "../app/store";
import { now as clockNow } from "../app/time";
import { smart } from "./engine/compose";
import { advance, confirmCandidate, uid, type Letter, type PrintRecord, type StampSpec, type Trigger } from "./model";

export const AUTO_PRINT: PrintRecord = { mis: [[0, 0], [1.1, -0.7], [0, 0]], relief: 12, exposure: 1.1, wash: 1, light: [-0.5, -0.6, 0.65], auto: true };

export type Draft = { title: string; body: string; trigger: Trigger };

/** the letter as the stamp engine reads it (send = now, arrive = the date, when there is one) */
export function letterFor(d: Draft, sentAt = clockNow().toISOString()) {
  return { title: d.title.trim() || "给未来的我", send: sentAt, arrive: d.trigger.kind === "date" ? d.trigger.at : null };
}
/** the quick path: HAIZ composes the stamp from the letter (the first of the three smart candidates) */
export function autoStamp(d: Draft, sentAt?: string): StampSpec {
  return smart(letterFor(d, sentAt))[0] as StampSpec;
}

export function postLetter(d: Draft, stamp: StampSpec, print: PrintRecord, sentAt = clockNow().toISOString()): Letter {
  const items = getState().items;
  const routeAt = d.trigger.kind === "item" ? items.find((i) => i.id === (d.trigger as any).itemId)?.when?.start ?? null : null;
  const l: Letter = {
    id: uid(), title: d.title.trim() || "给未来的我", body: d.body, sentAt, trigger: d.trigger, state: "sealed",
    stamp: { ...stamp, title: d.title.trim() || stamp.title, send: sentAt }, print, routeAt,
    history: [{ at: Date.now(), op: "posted", note: print.auto ? "寄出（自动邮票）" : "寄出（亲手印的邮票）" }],
  };
  setState((s) => ({ letters: [l, ...s.letters] }));
  return l;
}
export function updateLetter(id: string, f: (l: Letter) => Letter) { setState((s) => ({ letters: s.letters.map((l) => (l.id === id ? f(l) : l)) })); }
export function answerCandidate(id: string, yes: boolean) {
  updateLetter(id, (l) => confirmCandidate(l, yes, Date.now()));
  toast(yes ? "信到了" : "好的，信继续等", { tone: yes ? "lit" : "plain" });
}
export function markOpened(id: string, postmark: [number, number, number]) { updateLetter(id, (l) => (l.state === "arrived" ? { ...l, state: "opened", postmark, history: [...l.history, { at: Date.now(), op: "opened", note: "盖上抵达邮戳" }] } : l)); }
export function saveReply(id: string, text: string, weight: number) { updateLetter(id, (l) => ({ ...l, state: l.state === "reunited" ? l.state : "replied", reply: { text, weight, at: Date.now() }, history: [...l.history, { at: Date.now(), op: "replied", note: `回信「${text}」` }] })); }
export function reunite(id: string) { updateLetter(id, (l) => ({ ...l, state: "reunited", reunitedAt: Date.now(), history: [...l.history, { at: Date.now(), op: "reunited", note: "两半缝回一枚，收进相册" }] })); }
export function deleteLetter(id: string) { setState((s) => ({ letters: s.letters.filter((l) => l.id !== id) })); }

/* the clock: letters move when the app opens, when items change, and every ten minutes */
let lastItems: unknown = null, lastLetters: unknown = null;
function run() {
  const s = getState();
  if (!s.identity || !s.letters.length) return;
  const n = advance(s.letters, s.items, clockNow().getTime());
  if (n !== s.letters) setState({ letters: n });
}
export function installPostClock() {
  subscribe(() => { const s = getState(); if (s.items !== lastItems || s.letters !== lastLetters) { lastItems = s.items; lastLetters = s.letters; queueMicrotask(run); } });
  setInterval(run, 10 * 60e3);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) run(); });
}
