/**
 * 下文 · 一屏一盏灯. The lamp the student picked on the wall becomes the app's one accent: the next
 * thing, the primary action, the thread a letter travels along. Each tone has a paper value
 * (contrast ≥ 4.5:1 on the light paper) and a night value.
 */
import type { LampTone } from "../identity/repo";

export const LAMP: Record<LampTone, { day: string; night: string; soft: string; line: string; name: string }> = {
  amber: { day: "#b9661f", night: "#f0a35a", soft: "rgba(214, 128, 52, 0.13)", line: "rgba(185, 102, 31, 0.36)", name: "琥珀" },
  ivory: { day: "#8a6a3c", night: "#e9c99c", soft: "rgba(176, 140, 88, 0.13)", line: "rgba(138, 106, 60, 0.36)", name: "月白" },
  jade: { day: "#2f7a5b", night: "#5fc497", soft: "rgba(47, 122, 91, 0.12)", line: "rgba(47, 122, 91, 0.34)", name: "青玉" },
  dusk: { day: "#7656a8", night: "#b9a0e6", soft: "rgba(118, 86, 168, 0.12)", line: "rgba(118, 86, 168, 0.34)", name: "暮紫" },
};

export function applyLamp(tone: LampTone | undefined) {
  const t = LAMP[tone ?? "amber"] ?? LAMP.amber;
  const r = document.documentElement;
  r.dataset.lamp = tone ?? "amber";
  r.style.setProperty("--lamp-day", t.day);
  r.style.setProperty("--lamp-night", t.night);
  r.style.setProperty("--lamp-soft", t.soft);
  r.style.setProperty("--lamp-line", t.line);
}
