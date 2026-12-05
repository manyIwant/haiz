/**
 * 未来信箱 · the clock, kept apart from the stamp engine so the app's first load does not carry it.
 */
import { getState, setState, subscribe } from "../app/store";
import { now as clockNow } from "../app/time";
import { advance } from "./model";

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


/* an item's detail can start a letter addressed to it; the mailbox picks it up when it opens */
let pending: string | null = null;
export function writeTo(itemId: string) { pending = itemId; }
export function takePending() { const p = pending; pending = null; return p; }
