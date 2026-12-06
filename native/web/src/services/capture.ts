/**
 * HAIZ Capture → Action. Every source (notification, share sheet, paste, picture, voice, manual,
 * class space) goes through ingest(): dedupe against what was already received, read by the
 * engine, kept as a raw message with candidates. The student's decisions turn candidates into 事项
 * and change proposals into updates of existing 事项 — the only path that writes items from text.
 */
import { getState, setState, toast } from "../app/store";
import { understandCore } from "../intel/core";
import { similarText } from "../intake/analyze";
import { applyChange, fromCandidate, newId } from "../domain/ops";
import type { CampusItem, RawMessage, SourceKind } from "../domain/model";
import { contextNow, understandQueued } from "./intel";
import { relate } from "../intel/relation";
import { pointAt } from "../intel/point";

const DUP_MS = 7 * 864e5;
const USER_SOURCES = new Set<SourceKind>(["paste", "manual", "ocr", "share", "voice", "file"]);

export async function ingest(input: { source: SourceKind; group?: string; sender?: string; text: string; at?: number; image?: RawMessage["image"]; id?: string }): Promise<RawMessage | null> {
  const text = input.text.trim();
  if (!text) return null;
  const at = input.at ?? Date.now();
  const raws = getState().raws;
  const dup = raws.find((r) => Math.abs(r.receivedAt - at) < DUP_MS && similarText(r.text, text));
  if (dup) {
    if (input.group !== dup.group || input.source !== dup.source) setState((s) => ({ raws: s.raws.map((r) => (r === dup ? { ...r, also: [...r.also, { source: input.source, group: input.group ?? "", at }] } : r)) }));
    return null;
  }
  const ctx = contextNow({ group: input.group, sender: input.sender, now: new Date(Math.max(at, Date.now() - 60e3) > at ? at : Date.now()) });
  // Core first (instant), so the card appears at once; a model pass may refine it in the queue
  const core = relate(understandCore(text, ctx), ctx);
  if (core.irrelevant && !USER_SOURCES.has(input.source)) return null; // chat noise from a group is not kept
  const raw: RawMessage = { id: input.id ?? newId("raw"), source: input.source, group: input.group ?? "", sender: input.sender ?? "", text, receivedAt: at, image: input.image, result: core, decisions: {}, also: [], settled: core.irrelevant };
  setState((s) => ({ raws: [raw, ...s.raws].slice(0, 400) }));
  void understandQueued(text, ctx, input.source === "ocr" ? "ocr" : input.source === "paste" ? "paste" : "notice").then((u) => {
    if (u.tier === "core") { setState((s) => ({ raws: s.raws.map((r) => (r.id === raw.id ? { ...r, result: { ...r.result!, wants: u.wants, routeWhy: u.routeWhy } } : r)) })); return; }
    setState((s) => ({ raws: s.raws.map((r) => (r.id === raw.id && !Object.keys(r.decisions).length ? { ...r, result: u, settled: u.irrelevant } : r)) }));
  });
  return raw;
}

const decide = (rawId: string, key: string, d: "accepted" | "dismissed", itemId?: string) => (r: RawMessage): RawMessage => {
  if (r.id !== rawId) return r;
  const decisions = { ...r.decisions, [key]: { d, itemId, at: Date.now() } };
  const keys = [...(r.result?.items ?? []).map((i) => i.id), ...(r.result?.changes ?? []).map((c) => c.id)];
  return { ...r, decisions, settled: keys.every((k) => decisions[k]) };
};

export function acceptCandidate(rawId: string, candId: string, edit: Partial<CampusItem> = {}): CampusItem | null {
  const raw = getState().raws.find((r) => r.id === rawId);
  const c = raw?.result?.items.find((i) => i.id === candId);
  if (!raw || !c || raw.decisions[candId]?.d === "accepted") return null;
  const item = fromCandidate(c, raw, edit);
  // a class post: remember which post and version this mirrors, so revisions and withdrawals follow it
  if (raw.source === "class" && raw.id.startsWith("cr-")) {
    const st = getState().classes.find((k) => k.role === "student" && k.seen[raw.id.slice(3)] !== undefined);
    if (st) item.classRef = { classId: st.classId, postId: raw.id.slice(3), version: st.seen[raw.id.slice(3)] };
  }
  setState((s) => ({ items: [item, ...s.items], raws: s.raws.map(decide(rawId, candId, "accepted", item.id)) }));
  return item;
}
export function acceptAll(rawId: string) {
  const raw = getState().raws.find((r) => r.id === rawId);
  if (!raw?.result) return 0;
  let n = 0;
  for (const c of raw.result.items) if (!raw.decisions[c.id] && c.appliesToMe !== false && !c.duplicateOf) { if (acceptCandidate(rawId, c.id)) n++; }
  return n;
}
export function dismiss(rawId: string, key: string) { setState((s) => ({ raws: s.raws.map(decide(rawId, key, "dismissed")) })); }
export function ignoreRaw(rawId: string) { setState((s) => ({ raws: s.raws.map((r) => (r.id === rawId ? { ...r, settled: true } : r)) })); }
export function forgetRaw(rawId: string) { setState((s) => ({ raws: s.raws.filter((r) => r.id !== rawId) })); }

/** confirm a change proposal against an item (the proposal's match, or one the student picked) */
export function applyProposal(rawId: string, changeId: string, itemId?: string): boolean {
  const s = getState();
  const raw = s.raws.find((r) => r.id === rawId);
  const ch = raw?.result?.changes.find((c) => c.id === changeId);
  const target = itemId ?? ch?.match?.eventId;
  const item = s.items.find((i) => i.id === target);
  if (!raw || !ch || !item) return false;
  const next = applyChange(item, ch, raw, `${rawId}:${changeId}`);
  setState((st) => ({ items: st.items.map((i) => (i.id === item.id ? next : i)), raws: st.raws.map(decide(rawId, changeId, "accepted", item.id)) }));
  toast(`已更新：${item.title.slice(0, 16)}`, { tone: "lit" });
  return true;
}

/** 指着原文改: the student says what a few selected words of the message are */
export function pointRaw(rawId: string, sel: { s: number; e: number }, as: import("../intel/point").PointAs): string | null {
  const raw = getState().raws.find((r) => r.id === rawId);
  if (!raw?.result) return "这条消息还没有读完";
  const out = pointAt(raw.result, sel, as, contextNow({ group: raw.group, now: new Date() }), (id) => !!raw.decisions[id]);
  if ("error" in out) return out.error;
  setState((s) => ({ raws: s.raws.map((r) => (r.id === rawId ? { ...r, result: out.u, settled: false } : r)) }));
  return null;
}
