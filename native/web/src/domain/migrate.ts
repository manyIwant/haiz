/**
 * Native 003 → 004 data migration, per identity, run once when an identity without `items` is
 * opened. Tasks, schedule entries and inbox notices become 事项 / raw messages; nothing is
 * deleted (the old records stay in the database untouched, so a rollback can still read them).
 */
import type { Event, Task } from "../data/demo";
import type { InboxItem } from "../intake/types";
import { readTime, isoLocal } from "../intel/time";
import type { Context } from "../intel/types";
import type { CampusItem, RawMessage, SourceKind } from "./model";
import { newId } from "./ops";

export const DATA_VERSION = 4;

export function migrateLegacy(o: { tasks?: Task[]; events?: Event[]; inbox?: InboxItem[] }, ctx: Context): { items: CampusItem[]; raws: RawMessage[] } {
  const now = Date.now();
  const items: CampusItem[] = [];
  const mig = (note: string) => [{ id: newId("h"), at: now, op: "migrated" as const, by: "haiz" as const, note }];
  for (const t of o.tasks ?? []) {
    const th = t.due ? readTime(t.due, ctx) : null;
    items.push({
      id: t.id, kind: /考试|测验|小测|月考|期中|期末|模考/.test(t.title) ? "exam" : "homework", title: t.title, subject: t.subject, when: th ? { ...th.field.value, deadline: true } : null,
      materials: [], requirements: t.note ? [t.note] : [], steps: [], status: t.done ? "done" : "active", doneAt: t.done ? now : undefined,
      origin: { title: "user", when: th ? "user" : undefined, subject: "user" }, sources: [], history: mig(`从旧版待办迁移（原截止「${t.due}」）`),
      createdAt: now, updatedAt: now, version: 1,
    });
  }
  for (const e of o.events ?? []) {
    const base = e.date ? new Date(e.date + "T00:00") : new Date(ctx.now.getFullYear(), ctx.now.getMonth(), ctx.now.getDate() + e.day);
    const [h, m] = /^\d{1,2}:\d{2}$/.test(e.time) ? e.time.split(":").map(Number) : [0, 0];
    const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m);
    items.push({
      id: e.id, kind: e.kind === "exam" ? "exam" : "event", title: e.title, place: e.place, when: { start: isoLocal(start), end: null, deadline: false, precision: /^\d/.test(e.time) ? "minute" : "day", label: e.time },
      materials: [], requirements: [], steps: [], status: "active", origin: { title: "user", when: "user", place: "user" }, sources: [], history: mig("从旧版日程迁移"),
      createdAt: now, updatedAt: now, version: 1,
    });
  }
  const raws: RawMessage[] = (o.inbox ?? []).map((i) => ({
    id: i.id, source: (i.source as SourceKind) ?? "share", group: i.group, sender: i.sender, text: i.text, receivedAt: i.receivedAt,
    result: null, decisions: {}, also: (i.also ?? []).map((g) => ({ source: i.source as SourceKind, group: g, at: i.receivedAt })), settled: i.status !== "pending",
  }));
  return { items, raws };
}
