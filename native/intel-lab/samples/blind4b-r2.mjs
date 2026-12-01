/**
 * Blind 4-B · time-base correction rerun (not a new blind run). The owner's correct base is Sunday 2026-11-29 20:00
 * Asia/Shanghai, so 明天 = Mon 11-30 (was Tue 12-01 in the first run) and 周五 = Fri 12-04 (unchanged). Texts and
 * units are the sealed ones from blind4b.mjs with tomorrow's date moved; B05's preset 大扫除 moves to 11-30 16:30.
 * Two scorings are kept, as the owner asked:
 *   original   B01's 「物理实验报告周五提交」 must be a deadline (the flag I had added before the first run)
 *   corrected  that flag removed, matching the owner's standard answer (「周五提交」, no time of day)
 */
import { MESSAGES, GROUPS as G1 } from "./blind4b.mjs";
export { MESSAGES };
export const NOW = "2026-11-29T20:00";
const shift = (o) => JSON.parse(JSON.stringify(o).replaceAll("2026-12-01", "2026-11-30"));
export const GROUPS = shift(G1);
export const GROUPS_ORIGINAL = shift(G1);
GROUPS_ORIGINAL.B01.gold.units[1].deadline = true;
