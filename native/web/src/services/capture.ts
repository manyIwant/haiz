import { unifiedProduct } from "../intel/unified/experiment-flag";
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

const DUP_MS = 7 * 864e5;
const USER_SOURCES = new Set<SourceKind>(["paste", "manual", "ocr", "share", "voice", "file"]);

export async function ingest(input: { source: SourceKind; group?: string; sender?: string; text: string; at?: number; image?: RawMessage["image"]; id?: string; actor?: string }): Promise<RawMessage | null> {
  const text = input.text.trim();
  if (!text) return null;
  const at = input.at ?? Date.now();
  const profile = getState().identity?.id;
  const actor = unifiedProduct && input.actor && /^[0-9a-f]{64}$/.test(input.actor) ? input.actor : undefined;
  const raws = getState().raws;
  const dup = raws.find((r) => Math.abs(r.receivedAt - at) < DUP_MS && similarText(r.text, text) &&
    (!actor || (r.source===input.source && r.group===input.group && profile && readLocalActor(profile,r.id)===actor)));
  if (dup) {
    if (input.group !== dup.group || input.source !== dup.source) setState((s) => ({ raws: s.raws.map((r) => (r === dup ? { ...r, also: [...r.also, { source: input.source, group: input.group ?? "", at }] } : r)) }));
    return null;
  }
  const ctx = contextNow({ group: input.group, sender: input.sender, now: new Date(Math.max(at, Date.now() - 60e3) > at ? at : Date.now()) });
  if (unifiedProduct && profile && ["wechat","qq","tim"].includes(input.source)) {
    const id = input.id ?? newId("raw");
    const raw: RawMessage={id,source:input.source,group:input.group??"",sender:input.sender??"",text,
      receivedAt:at,decisions:{},also:[],result:null,settled:false};
    const result=await runLocalUnified(raw,profile,actor);
    if (getState().identity?.id!==profile) throw new Error("身份已切换，保留待处理通知");
    if (actor) storeLocalActor(profile,id,actor);
    const ready={...raw,result,settled:result.irrelevant};
    setState(s=>({raws:[ready,...s.raws].slice(0,400)}));
    return ready;
  }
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
  if (unifiedProduct && ch.id.startsWith("u-change-") && (target!==ch.match?.eventId || item.status!=="active")) return false;
  const next = applyChange(item, ch, raw, `${rawId}:${changeId}`);
  setState((st) => ({ items: st.items.map((i) => (i.id === item.id ? next : i)), raws: st.raws.map(decide(rawId, changeId, "accepted", item.id)) }));
  if (unifiedProduct && (ch.op==="cancel" || ch.op==="reschedule")) void import("../platform/native").then(({HaizIntake})=>HaizIntake.reminder({id:item.id,clear:true})).catch(()=>{});
  toast(`已更新：${item.title.slice(0, 16)}`, { tone: "lit" });
  return true;
}

const actorPrefix = "haiz.unified.actor.";
const actorStore = (profile:string) => actorPrefix + profile;
function localActors(profile:string): Record<string,string> {
  try { return JSON.parse(localStorage.getItem(actorStore(profile))??"{}"); } catch { return {}; }
}
function storeLocalActor(profile:string, raw:string, key:string) {
  const entries = Object.entries({...localActors(profile), [raw]:key});
  localStorage.setItem(actorStore(profile),JSON.stringify(Object.fromEntries(entries.slice(-400))));
}
export const readLocalActor = (profile:string, raw:string) => localActors(profile)[raw];
async function runLocalUnified(raw:RawMessage, profile:string, actor?:string): Promise<import("../intel/types").Understanding> {
  const {understandUnifiedNotice} = await import("../intel/unified/product");
  const {findSender} = await import("../intake/unified-sender");
  const context = contextNow({group:raw.group,now:new Date(raw.receivedAt)});
  const sender = await findSender(profile,raw.source,raw.group,actor,raw.sender);
  try {
    return await understandUnifiedNotice({raw:raw.text,context,sender,source:sender.state==="confirmed"&&sender.assignment.role==="teacher"?"official":"unknown"});
  } catch (error) {
    const result=relate(understandCore(raw.text,context),context);
    return {...result,items:[],changes:[],irrelevant:false,routeWhy:["Unified 运行失败，原文留待核对",String(error)],
      unresolved:[{term:"本地推理",span:{s:0,e:raw.text.length,text:raw.text},hint:"本地推理失败，原文保留，未生成待办或变更"}]};
  }
}
export async function setLocalNoticeSender(raw:RawMessage, role:import("../intel/sender/context").Role|"", subject:string) {
  const profile=getState().identity?.id;
  if (!unifiedProduct || !profile || !raw.result) return;
  const actor=readLocalActor(profile,raw.id);
  if (!actor) throw new Error("没有接收到结构化发信人");
  const {setNoticeSender}=await import("../intake/unified-sender");
  await setNoticeSender(profile,raw.source,raw.group,actor,role,subject);
  if (Object.keys(raw.decisions).length) return;
  const result=await runLocalUnified(raw,profile,actor);
  if (getState().identity?.id!==profile) return;
  setState(s=>({raws:s.raws.map(r=>r.id===raw.id&&!Object.keys(r.decisions).length?{...r,result,settled:result.irrelevant}:r)}));
}
