/**
 * ClassService + AttendanceService, local mock (Native 004).
 *
 * A pretend class server that lives on this device (localStorage, outside every identity) and
 * delivers live to other tabs / identities through BroadcastChannel. It exists so the whole loop
 * can be tried today: a teacher publishes → the student's 收件 receives it → the student confirms →
 * it is a 事项 in todo / schedule → the teacher revises or withdraws → the student's 事项 follows,
 * with the change in its history.
 *
 * Honest limits, shown in the UI: nobody here is a verified teacher (a local identity is not an
 * account; real teacher rights need AuthService on a server), nothing leaves the device, and the
 * roster is fictional. Students' own items, notes and marks are never sent to the class.
 */
import { getState, setState } from "../app/store";
import { newId } from "../domain/ops";
import { fmtTime } from "../intel/time";
import type { CampusItem, HistoryEntry, RawMessage } from "../domain/model";
import type { Candidate, TimeValue, Understanding } from "../intel/types";
import type { AttendanceMark, ClassInfo, ClassPost } from "./contracts";

export type Post = ClassPost & {
  when?: TimeValue | null; place?: string; materials?: string[]; requirements?: string[];
  swap?: { date: string; period: number; from: string; to: string };
};
export type Klass = ClassInfo & { createdAt: number; roster: { id: string; name: string; seat: string }[]; duty: { day: number; names: string[] }[] };
type Server = { v: 1; classes: Klass[]; posts: Post[]; attendance: { classId: string; at: number; marks: Record<string, AttendanceMark>; note?: string }[] };

const KEY = "haiz:mock-class-server:v1";
const load = (): Server => { try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s?.v === 1) return s; } catch { /* empty */ } return { v: 1, classes: [], posts: [], attendance: [] }; };
const save = (s: Server) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* full or blocked */ } };
const bc: BroadcastChannel | null = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("haiz-class-mock") : null;
const subs = new Set<(p: Post | null) => void>();
const emit = (p: Post | null) => { subs.forEach((f) => f(p)); bc?.postMessage(p ? { post: p } : { ping: 1 }); };
(bc as any)?.unref?.(); // never keep a process alive (tests, workers)
bc?.addEventListener("message", (e) => { subs.forEach((f) => f((e.data as any)?.post ?? null)); });
if (typeof window !== "undefined") addEventListener("storage", (e) => { if (e.key === KEY) subs.forEach((f) => f(null)); });

/* ------------------------------------------------------------ fictional roster */
const SUR = "林陈王李张黄吴周郑何许谢冯符邢云蔡唐韩".split("");
const GIV = ["知夏", "子墨", "雨桐", "浩然", "思远", "一诺", "欣怡", "宇轩", "梓涵", "嘉懿", "沐阳", "若曦", "俊熙", "可馨", "皓轩", "语嫣", "明哲", "安琪", "博文", "诗涵", "天佑", "晓彤", "景行", "芷若"];
export function fictionalRoster(n = 45, seed = 7): Klass["roster"] {
  const out: Klass["roster"] = [];
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const used = new Set<string>();
  for (let i = 0; out.length < n && i < n * 10; i++) {
    const name = SUR[Math.floor(rnd() * SUR.length)] + GIV[Math.floor(rnd() * GIV.length)];
    if (used.has(name)) continue;
    used.add(name);
    const k = out.length;
    out.push({ id: "s" + (k + 1), name, seat: `${String.fromCharCode(65 + Math.floor(k / 8))}${(k % 8) + 1}` });
  }
  return out;
}
const code = () => Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

/* ------------------------------------------------------------ service */
export const classService = {
  mock: true as const,
  async myClasses(): Promise<Klass[]> { const ids = new Set(getState().classes.map((c) => c.classId)); return load().classes.filter((c) => ids.has(c.id)); },
  get(id: string): Klass | undefined { return load().classes.find((c) => c.id === id); },
  async create(name: string, school: string, teacher: string): Promise<Klass> {
    const s = load();
    const k: Klass = { id: newId("cls"), name, school, code: code(), teacher, members: 0, mock: true, createdAt: Date.now(), roster: fictionalRoster(), duty: [0, 1, 2, 3, 4].map((d) => ({ day: d, names: [] })) };
    k.duty = k.duty.map((d, i) => ({ ...d, names: k.roster.slice(i * 4, i * 4 + 4).map((r) => r.name) }));
    s.classes.push(k); save(s);
    setState((st) => ({ classes: [...st.classes, { classId: k.id, role: "teacher", joinedAt: Date.now(), seen: {} }] }));
    emit(null);
    return k;
  },
  async join(c: string): Promise<Klass> {
    const s = load();
    const k = s.classes.find((x) => x.code === c.trim().toUpperCase());
    if (!k) throw new Error("没有找到这个班级码（模拟服务器只在这台设备上）");
    const had = getState().classes.find((x) => x.classId === k.id);
    if (had?.role === "teacher") throw new Error("这是你用这个身份创建的班级。用学生身份加入（在「我」里切换或新建一个校园身份）");
    if (had) return k;
    k.members++; save(s);
    setState((st) => ({ classes: [...st.classes, { classId: k.id, role: "student", joinedAt: Date.now(), seen: {} }] }));
    emit(null);
    syncFromClasses();
    return k;
  },
  async leave(classId: string) {
    const s = load(); const k = s.classes.find((x) => x.id === classId); if (k && k.members > 0) k.members--; save(s);
    setState((st) => ({ classes: st.classes.filter((c) => c.classId !== classId) }));
  },
  async posts(classId: string): Promise<Post[]> { return load().posts.filter((p) => p.classId === classId).sort((a, b) => b.at - a.at); },
  async publish(post: Omit<Post, "id" | "version" | "at">): Promise<Post> {
    assertTeacher(post.classId);
    const s = load(); const p: Post = { ...post, id: newId("post"), version: 1, at: Date.now() };
    s.posts.push(p); save(s); emit(p); return p;
  },
  async revise(postId: string, patch: Partial<Post>): Promise<Post> {
    const s = load(); const p = s.posts.find((x) => x.id === postId); if (!p) throw new Error("没有这条发布");
    assertTeacher(p.classId);
    Object.assign(p, patch, { version: p.version + 1, at: Date.now() }); save(s); emit(p); return p;
  },
  async withdraw(postId: string) {
    const s = load(); const p = s.posts.find((x) => x.id === postId); if (!p) return;
    assertTeacher(p.classId);
    p.withdrawn = true; p.version++; p.at = Date.now(); save(s); emit(p);
  },
  async setDuty(classId: string, duty: Klass["duty"]) { assertTeacher(classId); const s = load(); const k = s.classes.find((x) => x.id === classId); if (k) { k.duty = duty; save(s); emit(null); } },
  async setRoster(classId: string, roster: Klass["roster"]) { assertTeacher(classId); const s = load(); const k = s.classes.find((x) => x.id === classId); if (k) { k.roster = roster; save(s); emit(null); } },
  subscribe(f: (p: Post | null) => void) { subs.add(f); return () => void subs.delete(f); },
};
function assertTeacher(classId: string) {
  if (!getState().classes.some((c) => c.classId === classId && c.role === "teacher")) throw new Error("只有创建这个班级的教师身份可以发布（模拟权限，未经学校认证）");
}

export const attendanceService = {
  mock: true as const,
  async roster(classId: string) { return load().classes.find((c) => c.id === classId)?.roster ?? []; },
  async save(classId: string, session: { at: number; marks: Record<string, AttendanceMark>; note?: string }) {
    assertTeacher(classId);
    const s = load(); s.attendance.push({ classId, ...session }); s.attendance = s.attendance.slice(-200); save(s);
  },
  async history(classId: string) { return load().attendance.filter((a) => a.classId === classId).sort((a, b) => b.at - a.at); },
  /** a school-authorised NFC / card terminal would register here; none exists on this device */
  async readers(): Promise<{ id: string; kind: "nfc" | "card" | "terminal"; connected: boolean }[]> { return []; },
};

/** CSV / pasted roster: 「姓名,座位」 per line (座位 optional). Returns a preview; nothing is saved here. */
export function parseRoster(text: string): { rows: Klass["roster"]; skipped: string[] } {
  const rows: Klass["roster"] = [], skipped: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim(); if (!t || /^(姓名|name)/i.test(t)) continue;
    const [name, seat] = t.split(/[,，\t]/).map((x) => x.trim());
    if (!name || name.length > 12 || /\d{6,}/.test(name)) { skipped.push(t); continue; }
    rows.push({ id: "s" + (rows.length + 1), name, seat: seat || `${String.fromCharCode(65 + Math.floor(rows.length / 8))}${(rows.length % 8) + 1}` });
  }
  return { rows, skipped };
}

/* ------------------------------------------------------------ student side: delivery and sync */
function textOf(p: Post) {
  return [p.title, p.body, p.when ? `时间：${fmtTime(p.when)}` : "", p.place ? `地点：${p.place}` : "", p.materials?.length ? `带上：${p.materials.join("、")}` : ""].filter(Boolean).join("\n");
}
const KIND: Record<Post["kind"], Candidate["kind"]> = { notice: "notice", exam: "exam", activity: "event", timetable: "event", duty: "notice", material: "notice", homework: "homework" };
function candidateOf(p: Post, text: string): Candidate {
  const at = (w: string) => { const s = text.indexOf(w); return s >= 0 ? { s, e: s + w.length, text: w } : undefined; };
  const whenText = p.when ? `时间：${fmtTime(p.when)}` : "";
  return {
    id: "cc-" + p.id, kind: KIND[p.kind], title: p.title, span: at(p.title)!,
    when: p.when ? { value: p.when, origin: "explicit", evidence: at(whenText) } : undefined,
    place: p.place ? { value: p.place, origin: "explicit", evidence: at(p.place) } : undefined,
    audience: p.audience ? { value: p.audience, origin: "explicit" } : undefined,
    materials: (p.materials ?? []).map((m) => ({ value: m, origin: "explicit" as const, evidence: at(m) })),
    requirements: (p.requirements ?? []).map((m) => ({ value: m, origin: "explicit" as const })),
    exceptions: [], steps: [], missing: p.when ? [] : ["when"], confidence: 1,
  };
}
function understandingOf(p: Post, text: string): Understanding {
  return { text, irrelevant: false, irrelevantWhy: "", items: [candidateOf(p, text)], changes: [], unresolved: [], tier: "core", wants: "core", routeWhy: ["教师在班级空间里发布的结构化内容，不需要识别"], ms: 0 };
}
const h = (op: HistoryEntry["op"], note: string, extra: Partial<HistoryEntry> = {}): HistoryEntry => ({ id: newId("h"), at: Date.now(), op, by: "class", note, ...extra });

/** bring every joined class's posts into 收件 / existing 事项. Idempotent: each post version is applied once. */
export function syncFromClasses() {
  const st = getState();
  const mine = st.classes.filter((c) => c.role === "student");
  if (!mine.length) return;
  const srv = load();
  let raws = st.raws, items = st.items, changed = false;
  const classes = st.classes.map((c) => ({ ...c, seen: { ...c.seen } }));
  for (const c of classes) {
    if (c.role !== "student") continue;
    const k = srv.classes.find((x) => x.id === c.classId); if (!k) continue;
    for (const p of srv.posts.filter((x) => x.classId === c.classId && x.at >= c.joinedAt - 7 * 864e5)) {
      if ((c.seen[p.id] ?? 0) >= p.version) continue;
      c.seen[p.id] = p.version; changed = true;
      const text = textOf(p);
      const item = items.find((i) => i.classRef?.postId === p.id);
      const raw = raws.find((r) => r.id === "cr-" + p.id);
      if (item) {
        if (p.withdrawn) items = items.map((i) => (i === item ? { ...i, status: "cancelled", classRef: { ...i.classRef!, version: p.version }, history: [...i.history, h("class-withdraw", `${k.teacher}撤回了这条发布`)], updatedAt: Date.now(), version: i.version + 1 } : i));
        else {
          const after: Partial<CampusItem> = { title: p.title, when: p.when ?? null, place: p.place, materials: p.materials ?? [], requirements: p.requirements ?? [] };
          const before: Partial<CampusItem> = { title: item.title, when: item.when, place: item.place, materials: item.materials, requirements: item.requirements };
          const what = [item.title !== p.title && "标题", JSON.stringify(item.when) !== JSON.stringify(p.when ?? null) && `时间 ${fmtTime(item.when)} → ${fmtTime(p.when)}`, (item.place ?? "") !== (p.place ?? "") && `地点 → ${p.place || "无"}`].filter(Boolean).join("，") || "内容";
          items = items.map((i) => (i === item ? { ...i, ...after, classRef: { ...i.classRef!, version: p.version }, history: [...i.history, h("class-update", `${k.teacher}修改了：${what}`, { before, after })], updatedAt: Date.now(), version: i.version + 1 } : i));
        }
      } else if (raw) {
        // not confirmed yet: the card in 收件 simply shows the newest version (or that it was withdrawn)
        raws = raws.map((r) => (r === raw ? { ...r, text, result: p.withdrawn ? { ...understandingOf(p, text), items: [], irrelevant: true, irrelevantWhy: "老师已撤回" } : understandingOf(p, text), settled: !!p.withdrawn, decisions: {} } : r));
      } else if (!p.withdrawn) {
        const r: RawMessage = { id: "cr-" + p.id, source: "class", group: k.name, sender: k.teacher, text, receivedAt: p.at, result: understandingOf(p, text), decisions: {}, also: [], settled: false };
        raws = [r, ...raws];
      }
    }
  }
  if (changed) setState({ raws, items, classes });
}

classService.subscribe(() => syncFromClasses());
