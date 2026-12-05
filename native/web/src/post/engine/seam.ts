// @ts-nocheck
// 时间缝: the seam's teeth come from the day, hour and minute it was posted (from future-post/stamp.js).
import { W, H } from "./media";
export function seamPath(spec, w = W, h = H) {
  const t = spec.send ? new Date(spec.send) : new Date(0);
  const digits = (String(t.getUTCDate()).padStart(2, "0") + String((t.getUTCHours() + 8) % 24).padStart(2, "0") + String(t.getUTCMinutes()).padStart(2, "0")).split("").map(Number);
  const segs = 12, cx = w * 0.5; const pts = [[cx, 0]];
  for (let i = 0; i < segs; i++) {
    const y0 = (i / segs) * h, y1 = ((i + 1) / segs) * h, dgt = digits[i % digits.length];
    const dep = 4 + dgt * 1.6, dir = i % 2 ? 1 : -1;
    pts.push([cx, y0 + (y1 - y0) * 0.25], [cx + dir * dep, y0 + (y1 - y0) * 0.38], [cx + dir * dep, y0 + (y1 - y0) * 0.62], [cx, y0 + (y1 - y0) * 0.75], [cx, y1]);
  }
  return pts;
}
