/**
 * Substance · material tier. One decision, made once at start, that every glass surface reads.
 *
 *   high      the Design Lab's optical glass (refraction through an SVG displacement map; Chromium only)
 *   standard  the protected liquid dock / sidebar / sheets as they are (backdrop blur + saturate)
 *   low       no backdrop pass at all: the same glaze colour, more opaque, a hairline rim and the
 *             same soft shadow. Chosen for school machines and small phones, and whenever the
 *             reader asks the system for less transparency.
 *
 * Order: ?tier= in the URL, then the reader's own choice (我 › 设计实验室), then the device.
 * The device rule is deliberately narrow (≤ 4 cores or ≤ 3 GB): a vivo S10 (8 cores, 8 GB) stays
 * standard, because its glass is not the measured bottleneck (see experiments/substance/PERFORMANCE.md).
 */
export type Tier = "high" | "standard" | "low";
const KEY = "haiz:tier";

export function deviceTier(nav: { hardwareConcurrency?: number; deviceMemory?: number; userAgent?: string } = typeof navigator === "undefined" ? {} : navigator as never, lessTransparency = false): Tier {
  if (lessTransparency) return "low";
  // WebKit rounds hardwareConcurrency for privacy and has no deviceMemory; Apple GPUs composite
  // backdrop filters cheaply, so Apple devices are never downgraded by the core count.
  if (/iPhone|iPad|Macintosh/.test(nav.userAgent ?? "")) return "standard";
  const cores = nav.hardwareConcurrency ?? 8;
  const mem = nav.deviceMemory ?? 8;
  if (cores <= 4 || mem <= 3) return "low";
  return "standard";
}

export function chosenTier(): Tier | null {
  try {
    const q = new URLSearchParams(location.search).get("tier") ?? localStorage.getItem(KEY);
    return q === "high" || q === "standard" || q === "low" ? q : null;
  } catch { return null; }
}

export function currentTier(): Tier {
  if (typeof document === "undefined") return "standard";
  return (document.documentElement.dataset.tier as Tier) || "standard";
}

export function applyTier(t?: Tier | null) {
  if (typeof document === "undefined") return;
  const less = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-transparency: reduce)").matches;
  document.documentElement.dataset.tier = t ?? chosenTier() ?? deviceTier(undefined, less);
}

export function setTier(t: Tier | null) {
  try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* private mode */ }
  applyTier(t);
}
