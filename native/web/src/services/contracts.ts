/**
 * HAIZ Native 004 · service contracts. Every page talks to these interfaces, never to storage or a
 * network directly. Today each one has a local implementation (on-device) or a clearly-labelled
 * mock (班级、点名、账号): a real backend later replaces the implementation, not the pages.
 * See native/docs/DATA-AND-SERVICES.md for the data model, sync rules and server-side duties.
 */
import type { CampusItem, RawMessage, SourceKind } from "../domain/model";
import type { Context, LexiconEntry, Understanding } from "../intel/types";

export interface CaptureService {
  /** a message from any source becomes a raw message with the engines' reading (or null: duplicate) */
  ingest(input: { source: SourceKind; group?: string; sender?: string; text: string; at?: number; image?: RawMessage["image"] }): Promise<RawMessage | null>;
}
export interface OcrService {
  available(): Promise<{ engine: string; ready: boolean; needsPack?: string }>;
  recognize(image: Blob | string, o?: { mode?: "chat" | "table" | "print" | "hand" }): Promise<{ text: string; lines: { text: string; box: [number, number, number, number]; p: number }[]; engine: string; ms: number }>;
}
export interface IntelligenceService {
  understand(text: string, ctx: Context, o?: { source?: "notice" | "paste" | "ocr" | "share" }): Promise<Understanding>;
  status(): { lite: string; deep: string; budget: { allowLite: boolean; allowDeep: boolean; reason?: string } };
}
export interface TaskRepository {
  all(): CampusItem[];
  put(items: CampusItem[]): Promise<void>; // one transaction
}
export interface LexiconRepository { all(): LexiconEntry[]; put(e: LexiconEntry[]): Promise<void> }

/** 班级空间 (mock today): teacher publishes, students receive, nothing private is shared */
export type ClassPost = { id: string; classId: string; version: number; kind: "notice" | "exam" | "activity" | "timetable" | "duty" | "material" | "homework"; title: string; body: string; at: number; author: string; withdrawn?: boolean; audience?: string };
export type ClassInfo = { id: string; name: string; school: string; code: string; teacher: string; members: number; mock: true };
export interface ClassService {
  readonly mock: boolean;
  myClasses(): Promise<ClassInfo[]>;
  create(name: string, school: string, teacher: string): Promise<ClassInfo>;
  join(code: string): Promise<ClassInfo>;
  leave(classId: string): Promise<void>;
  posts(classId: string): Promise<ClassPost[]>;
  publish(post: Omit<ClassPost, "id" | "version" | "at">): Promise<ClassPost>;
  revise(postId: string, patch: Partial<ClassPost>): Promise<ClassPost>;
  withdraw(postId: string): Promise<void>;
  subscribe(f: (p: ClassPost) => void): () => void;
}
export type AttendanceMark = "present" | "absent" | "late" | "leave" | "unknown";
export interface AttendanceService {
  readonly mock: boolean;
  roster(classId: string): Promise<{ id: string; name: string; seat: string }[]>;
  save(classId: string, session: { at: number; marks: Record<string, AttendanceMark>; note?: string }): Promise<void>;
  history(classId: string): Promise<{ at: number; marks: Record<string, AttendanceMark> }[]>;
  /** a hardware reader (school-authorised NFC / card terminal) plugs in here; none is connected now */
  readers(): Promise<{ id: string; kind: "nfc" | "card" | "terminal"; connected: boolean }[]>;
}
export interface AuthService {
  /** local identities are NOT accounts: no server has verified them */
  current(): { kind: "local"; id: string; verified: false } | { kind: "account"; id: string; verified: true; roles: string[] } | null;
}
export interface SyncAdapter {
  readonly enabled: false | true;
  push(ops: { id: string; at: number; entity: string; patch: unknown }[]): Promise<{ accepted: string[]; conflicts: string[] }>;
  pull(since: number): Promise<unknown[]>;
}
