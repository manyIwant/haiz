/**
 * 未来信箱 · the letter and its life.
 *
 *   sealed     → posted, on the road; the future half develops one ring per real day
 *   candidate  → (event letters only) HAIZ thinks the event has happened and asks; nothing arrives
 *                until the student says yes. A guess is never taken as a fact.
 *   arrived    → the date came, or the student confirmed the event
 *   opened     → postmarked and read
 *   replied    → a reply pressed into the future half
 *   reunited   → the two halves stitched back together; it goes into the album
 *
 * Every change keeps a history entry, so a letter re-addressed because a notice moved its event
 * still shows where it was going first (改寄).
 */
import type { CampusItem } from "../domain/model";

export type Series = "intaglio" | "riso" | "emboss" | "cyanotype";
export type StampSpec = {
  engine: string; seed: number; series: Series; layout: string; ground: string; motifs: string[];
  glyph?: string; ink: number; title: string; send: string | null; arrive: string | null; days: number | null;
  misreg?: [number, number] | null; doodle?: { pts: [number, number][]; w?: number; layer?: string; v?: number }[]; why?: string[];
};
export type PrintRecord = {
  /** how the student printed it (or the automatic defaults) */
  mis: [number, number][]; relief: number; exposure: number; wash: number; light: [number, number, number];
  auto: boolean;
};
export type Trigger =
  | { kind: "date"; at: string }
  | { kind: "item"; itemId: string; label: string }
  | { kind: "event"; text: string };
export type LetterState = "sealed" | "candidate" | "arrived" | "opened" | "replied" | "reunited";
export type LetterEvent = { at: number; op: "posted" | "candidate" | "rejected" | "confirmed" | "arrived" | "rerouted" | "opened" | "replied" | "reunited"; note: string };
export type Letter = {
  id: string;
  title: string;
  body: string;
  sentAt: string;            // ISO, the real moment it was posted
  trigger: Trigger;
  state: LetterState;
  stamp: StampSpec;
  print: PrintRecord;
  /** event letters: what HAIZ proposes as the event (waits for the student) */
  candidate?: { at: number; itemId?: string; reason: string } | null;
  /** items the student said were not the event: never proposed again */
  rejected?: string[];
  /** item letters: the event's time when last seen (to notice it moving) */
  routeAt?: string | null;
  arrivedAt?: number;
  postmark?: [number, number, number] | null;
  reply?: { text: string; weight: number; at: number } | null;
  reunitedAt?: number;
  history: LetterEvent[];
};

export const DAY = 864e5;
export const uid = () => "L" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** when a letter is due, if that is known */
export function dueAt(l: Letter, items: CampusItem[]): number | null {
  if (l.trigger.kind === "date") return new Date(l.trigger.at).getTime();
  if (l.trigger.kind === "item") {
    const itemId = l.trigger.itemId;
    const it = items.find((i) => i.id === itemId);
    if (it?.when?.start && it.when.precision !== "vague") return new Date(it.when.start).getTime();
  }
  return null;
}

/** 0 (just posted) → 1 (arrived): how far the future half has developed */
export function developed(l: Letter, items: CampusItem[], now: number): number {
  if (l.state !== "sealed" && l.state !== "candidate") return 1;
  const s = new Date(l.sentAt).getTime();
  const due = dueAt(l, items);
  const days = Math.floor((now - s) / DAY);
  if (due && due > s) { const total = Math.max(1, Math.round((due - s) / DAY)); return Math.min(0.95, days / total); }
  return Math.min(0.9, 1 - Math.exp(-days / 14)); // unknown date: develops slower and slower, never finishes alone
}
/** calendar days between posting and arrival (10/22 evening → 12/7 morning is 46 days, as a person counts them) */
export function daysOnRoad(l: Letter, now: number) {
  const a = new Date(l.arrivedAt ?? now), s = new Date(l.sentAt);
  return Math.max(0, Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime() - new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime()) / DAY));
}

const norm = (s: string) => s.replace(/[\s·、，。,.!！?？「」“”"'（）()]/g, "").toLowerCase();
function similar(a: string, b: string) {
  const A = norm(a), B = norm(b);
  if (!A || !B) return 0;
  if (A.includes(B) || B.includes(A)) return 1;
  const grams = (s: string) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
  const ga = grams(A), gb = grams(B);
  let n = 0; ga.forEach((g) => { if (gb.has(g)) n++; });
  return (2 * n) / Math.max(1, ga.size + gb.size);
}

/**
 * Moves letters along by the clock and the item list. Returns a new array only when something
 * changed. Arrival by date is a fact; arrival by event is only ever proposed.
 */
export function advance(letters: Letter[], items: CampusItem[], now: number): Letter[] {
  let changed = false;
  const out = letters.map((l) => {
    if (l.state !== "sealed" && l.state !== "candidate") return l;
    if (l.trigger.kind === "date") {
      const at = new Date(l.trigger.at).getTime();
      if (now >= at) { changed = true; return { ...l, state: "arrived" as const, arrivedAt: at, history: [...l.history, { at: now, op: "arrived" as const, note: "到了寄往的日子" }] }; }
      return l;
    }
    if (l.state === "candidate") return l;
    if (l.trigger.kind === "item") {
      const itemId = l.trigger.itemId;
      const it = items.find((i) => i.id === itemId);
      if (!it) return l;
      // the event moved: re-address and keep the old address in the history (改寄)
      const at = it.when?.start ?? null;
      if (at && l.routeAt && at !== l.routeAt) {
        changed = true;
        l = { ...l, routeAt: at, history: [...l.history, { at: now, op: "rerouted", note: `「${it.title}」从 ${l.routeAt.replace("T", " ")} 改到 ${at.replace("T", " ")}，信跟着改寄` }] };
      }
      const start = it.when?.start ? new Date(it.when.start).getTime() : null;
      const happened = it.status === "done" || (start !== null && it.when?.precision !== "vague" && now >= start);
      if (happened) {
        changed = true;
        return { ...l, state: "candidate" as const, candidate: { at: now, itemId: it.id, reason: it.status === "done" ? `你把「${it.title}」标成了完成` : `「${it.title}」的时间到了` }, history: [...l.history, { at: now, op: "candidate" as const, note: "等你确认这件事已经发生" }] };
      }
      return l;
    }
    // free-text event: look for an item that reads like it and has happened
    const ev = l.trigger.text;
    const hit = items
      .filter((i) => !(l.rejected ?? []).includes(i.id))
      .map((i) => ({ i, s: similar(i.title, ev) }))
      .filter(({ i, s }) => s >= 0.5 && (i.status === "done" || (i.when?.start && i.when.precision !== "vague" && now >= new Date(i.when.start).getTime())))
      .sort((a, b) => b.s - a.s)[0];
    if (hit) {
      changed = true;
      return { ...l, state: "candidate" as const, candidate: { at: now, itemId: hit.i.id, reason: `「${hit.i.title}」看起来就是「${ev}」` }, history: [...l.history, { at: now, op: "candidate" as const, note: "HAIZ 找到一件可能的事，等你确认" }] };
    }
    return l;
  });
  return changed ? out : letters;
}

export function confirmCandidate(l: Letter, yes: boolean, now: number): Letter {
  if (l.state !== "candidate") return l;
  if (yes) return { ...l, state: "arrived", arrivedAt: now, candidate: null, history: [...l.history, { at: now, op: "confirmed", note: "你确认了这件事已经发生" }] };
  return { ...l, state: "sealed", candidate: null, rejected: [...(l.rejected ?? []), ...(l.candidate?.itemId ? [l.candidate.itemId] : [])], history: [...l.history, { at: now, op: "rejected", note: "不是这件事，信继续等" }] };
}

export function triggerText(t: Trigger, items: CampusItem[]): string {
  if (t.kind === "date") { const d = new Date(t.at); return `${d.getMonth() + 1}月${d.getDate()}日`; }
  if (t.kind === "item") { const itemId = t.itemId; const it = items.find((i) => i.id === itemId); return `「${it?.title ?? t.label}」发生时`; }
  return `「${t.text}」发生时`;
}
