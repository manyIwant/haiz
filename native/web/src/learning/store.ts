/**
 * The 学习 page's learning objects. v1 keeps the student's decisions (kept / put away) on the device,
 * per identity key; objects themselves come from the producer (demo now, HAIZ Intelligence later)
 * through `accept()`, so nothing unchecked reaches the page.
 */
import { useSyncExternalStore } from "react";
import { accept, confirm, type LearningObject, type LearningSource } from "./contract";

type Decisions = { kept: string[]; dropped: string[] };
const KEY = "haiz:learn:v1";
let objs: LearningObject[] = [];
let sources = new Map<string, LearningSource>();
let dec: Decisions = { kept: [], dropped: [] };
try { dec = { kept: [], dropped: [], ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { /* private mode */ }
const subs = new Set<() => void>();
let snap: LearningObject[] = [];
const emit = () => {
  snap = objs.filter((o) => !dec.dropped.includes(o.id)).map((o) => (dec.kept.includes(o.id) ? confirm(o) : o));
  subs.forEach((f) => f());
};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(dec)); } catch { /* private */ } emit(); };

/** Load what a producer sends. Returns the refusals, so a producer can be told why. */
export function receive(list: unknown[], srcs: LearningSource[] = []): string[] {
  for (const s of srcs) sources.set(s.id, s);
  const why: string[] = [];
  for (const raw of list) {
    const r = accept(raw, sources);
    if (!r.ok) { why.push(r.why); continue; }
    objs = objs.filter((o) => o.id !== r.obj.id).concat(r.obj);
  }
  emit();
  return why;
}
export const keep = (id: string) => { dec.kept = [...new Set([...dec.kept, id])]; dec.dropped = dec.dropped.filter((x) => x !== id); save(); };
export const putAway = (id: string) => { dec.dropped = [...new Set([...dec.dropped, id])]; save(); };
export const sourceOf = (id: string) => sources.get(id);
export function useLearning(): LearningObject[] {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => snap, () => snap);
}
