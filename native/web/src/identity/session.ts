/**
 * 校园身份 · the session: which identity the app is, restoring it on launch, switching, and
 * saving its data as it changes. Switching re-renders the whole app from the new identity's data
 * (the App root is keyed by the identity), so no state of one identity can leak into another.
 */
import { getState, setState, subscribe } from "../app/store";
import { applyIdentityData, NOTICES, TASKS } from "../data/demo";
import { onIdentityActivated } from "../intake/inbox";
import { currentId, listIdentities, loadIdentity, markUsed, writeRecords, type Identity, type Prefs } from "./repo";
import { DEFAULT_PROFILE } from "../domain/model";
import { migrateLegacy } from "../domain/migrate";
import { sweepArchive } from "../domain/ops";
import { contextNow } from "../services/intel";

export async function restoreLastIdentity(): Promise<Identity | null> {
  try {
    let id = await currentId();
    if (!id) { const all = await listIdentities(); id = all.sort((a, b) => b.lastUsedAt - a.lastUsedAt)[0]?.id ?? null; }
    if (!id) return null;
    return await activate(id);
  } catch (e) {
    console.warn("[identity] restore failed", e);
    return null;
  }
}

let saving = false;
/** when this identity was last open before now: Today's summary of what happened while away counts from here */
export let prevSeenAt = 0;

export async function activate(id: string): Promise<Identity | null> {
  const l = await loadIdentity(id);
  if (!l) return null;
  await flush();
  saving = false;
  applyIdentityData(l.data);
  const p = l.prefs;
  setState({
    identity: l.identity,
    role: l.identity.role,
    tasks: l.data.tasks.map((t) => ({ ...t })),
    notices: NOTICES.map((n) => ({ ...n, unread: l.notices[n.id] === undefined ? n.unread : !l.notices[n.id] })),
    favorites: l.favorites,
    events: l.data.events.map((e) => ({ ...e })),
    inbox: l.inbox,
    intake: { enabled: false, groups: [], sources: {}, ...(l.intake ?? {}) },
    theme: p.theme, intensity: p.intensity, notify: p.notify, railCompact: p.railCompact, keyboard: p.keyboard,
    inspector: null, searchOpen: false, lensOpen: false,
  });
  // Native 004 · one item list; an identity from 003 is migrated once (old records are kept)
  const profile = { ...DEFAULT_PROFILE, ...(l.profile ?? {}) };
  let items = l.items, raws = l.raws;
  if (!items) { const m = migrateLegacy({ tasks: l.data.tasks, events: l.data.events, inbox: l.inbox }, contextNow()); items = m.items; raws = [...m.raws, ...raws]; }
  prevSeenAt = profile.lastSeenAt;
  setState({ items: sweepArchive(items), raws, lexicon: l.lexicon, classes: l.classes ?? [], letters: l.letters ?? [], mistakes: l.mistakes === undefined ? [] : l.mistakes, profile: { ...profile, lastSeenAt: Date.now() } });
  await markUsed(id);
  snapshot = sig();
  if (!l.items) void persistNow();
  saving = true;
  void onIdentityActivated();
  return l.identity;
}

/* ---------------- autosave ---------------- */
/* Native 002 · what is saved is compared by reference (the store replaces a slice when it changes),
   not by stringifying everything on every store update: the focus clock and toasts update the
   store often, and the inbox can hold a few hundred messages. */
let snapshot: unknown[] = [];
const sig = (): unknown[] => { const s = getState(); return [s.tasks, s.notices, s.favorites, s.theme, s.intensity, s.notify, s.railCompact, s.keyboard, s.role, s.events, s.inbox, s.intake, s.items, s.raws, s.lexicon, s.profile, s.classes, s.letters, s.mistakes]; };
const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);
let timer = 0;
let pending: Promise<void> | null = null;
function persistNow() {
  const s = getState();
  const id = s.identity?.id;
  if (!id) return Promise.resolve();
  const prefs: Prefs = { theme: s.theme, intensity: s.intensity, notify: s.notify, railCompact: s.railCompact, keyboard: s.keyboard };
  const notices: Record<string, boolean> = {};
  for (const n of s.notices) notices[n.id] = !n.unread;
  pending = writeRecords(id, { tasks: s.tasks, notices, favorites: s.favorites, prefs, events: s.events, inbox: s.inbox, intake: s.intake, items: s.items, raws: s.raws, lexicon: s.lexicon, profile: s.profile, classes: s.classes, letters: s.letters, mistakes: s.mistakes }).catch((e) => console.warn("[identity] save failed", e)).then(() => { pending = null; });
  return pending;
}
export async function flush() { if (timer) { clearTimeout(timer); timer = 0; await persistNow(); } else if (pending) await pending; }
subscribe(() => {
  if (!saving) return;
  const n = sig();
  if (same(n, snapshot)) return;
  snapshot = n;
  clearTimeout(timer);
  timer = window.setTimeout(() => { timer = 0; void persistNow(); }, 400);
});
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (document.hidden) void flush(); });
void TASKS;
