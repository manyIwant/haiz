/**
 * A stamp on a page. Rendering one costs a few milliseconds of GPU and a canvas copy, so stamps are
 * drawn one at a time, only when they come near the screen, and only again when what they show
 * changes (a new day of development, a postmark, a reply). The canvas is sized by CSS.
 */
import { useEffect, useRef } from "react";
import type { Letter, PrintRecord, StampSpec } from "./model";
import { letterImage, texture, grow, halfOnly, W, H } from "./render";

type Job = { el: HTMLCanvasElement; make: () => HTMLCanvasElement; key: string };
const queue: Job[] = [];
let busy = false;
const idle: (f: () => void) => void = (window as any).requestIdleCallback ? (f) => (window as any).requestIdleCallback(f, { timeout: 300 }) : (f) => setTimeout(f, 16);
function pump() {
  if (busy) return;
  const j = queue.shift();
  if (!j) return;
  busy = true;
  idle(() => {
    try {
      if (j.el.isConnected && j.el.dataset.key !== j.key) {
        const src = j.make();
        j.el.width = src.width; j.el.height = src.height;
        const g = j.el.getContext("2d");
        g?.clearRect(0, 0, src.width, src.height);
        g?.drawImage(src, 0, 0);
        j.el.dataset.key = j.key;
        j.el.classList.add("is-in");
        keep(j.key, j.el);
      }
    } catch (e) { console.warn("[post] stamp render failed", e); }
    busy = false;
    pump();
  });
}
/* the last few stamps drawn, kept as small images: a stamp already printed is shown again on the
   next visit without re-running the engine (the first print of a stamp still costs one render) */
const CACHE = "haiz.stampcache.v1", KEEP = 8;
function cached(key: string): string | null { try { return (JSON.parse(localStorage.getItem(CACHE) || "{}") as Record<string, string>)[key] ?? null; } catch { return null; } }
function keep(key: string, el: HTMLCanvasElement) {
  try {
    const m = JSON.parse(localStorage.getItem(CACHE) || "{}") as Record<string, string>;
    delete m[key]; m[key] = el.toDataURL("image/webp", 0.86);
    const ks = Object.keys(m); for (const k of ks.slice(0, Math.max(0, ks.length - KEEP))) delete m[k];
    localStorage.setItem(CACHE, JSON.stringify(m));
  } catch { /* storage full or tainted: just skip the cache */ }
}
function fromCache(el: HTMLCanvasElement, key: string): boolean {
  const url = cached(key);
  if (!url) return false;
  const img = new Image();
  img.onload = () => { if (!el.isConnected) return; el.width = img.width; el.height = img.height; el.getContext("2d")?.drawImage(img, 0, 0); el.dataset.key = key; el.classList.add("is-in"); };
  img.src = url;
  return true;
}

function enqueue(j: Job) {
  if (j.el.dataset.key !== j.key && fromCache(j.el, j.key)) return;
  const i = queue.findIndex((q) => q.el === j.el);
  if (i >= 0) queue.splice(i, 1);
  queue.push(j);
  pump();
}

function useStamp(make: () => HTMLCanvasElement, key: string) {
  const ref = useRef<HTMLCanvasElement>(null);
  const mk = useRef(make);
  mk.current = make;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) { enqueue({ el, make: () => mk.current(), key }); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); enqueue({ el, make: () => mk.current(), key }); } }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [key]);
  return ref;
}

export const lampColor = () => getComputedStyle(document.documentElement).getPropertyValue("--lamp").trim() || "#b9661f";

/** a letter as it is now: the developing future half on the road, the whole stamp once reunited */
export function LetterStamp({ letter, f, className, label }: { letter: Letter; f: number; className?: string; label?: string }) {
  const day = Math.round(f * 40);
  const key = [letter.id, letter.state, day, lampColor(), letter.postmark?.join(",") ?? "", letter.reply?.text ?? "", letter.reply?.weight ?? ""].join("|");
  // a letter just posted still shows its sketch: the plate is never blank on the road
  const ref = useStamp(() => letterImage(letter, letter.state === "sealed" || letter.state === "candidate" ? 0.14 + 0.86 * f : f, lampColor()), key);
  return <canvas ref={ref} className={"stamp " + (letter.state === "reunited" ? "stamp--whole " : "stamp--half ") + (className ?? "")} width={letter.state === "reunited" ? W : 160} height={H} role="img" aria-label={label ?? letter.title} />;
}

/** a spec on its own (the compose preview and the candidate thumbnails) */
export function SpecStamp({ spec, print, half, className, label }: { spec: StampSpec; print?: PrintRecord | null; half?: "future" | "past"; className?: string; label?: string }) {
  const key = JSON.stringify([spec.seed, spec.series, spec.layout, spec.ground, spec.motifs, spec.glyph, spec.ink, spec.title, (spec as any).doodleV ?? 0, half ?? "", print?.auto ?? ""]);
  const ref = useStamp(() => { const t = texture(spec, grow(spec, 1)); return half ? halfOnly(t, spec, half) : t; }, key);
  return <canvas ref={ref} className={"stamp " + (className ?? "")} width={half ? 150 : W} height={H} role="img" aria-label={label ?? "邮票预览"} />;
}
