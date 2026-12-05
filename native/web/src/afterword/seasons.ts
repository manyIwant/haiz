/** 下文 · 季节. Pure date math for the year dial: no DOM, no store. */
const TAU = Math.PI * 2;

/** hours of daylight in Haikou (20.04° N) on a date, from the solar declination */
export function dayLength(d: Date, lat = 20.04) {
  const start = Date.UTC(d.getFullYear(), 0, 0);
  const g = (TAU / 365) * ((d.getTime() - start) / 864e5 - 1);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const c = -Math.tan(lat * Math.PI / 180) * Math.tan(decl);
  return (2 * Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI) / 15;
}

export function semesterStart(d: Date) {
  const y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
  return new Date(y, 8, 1);
}
