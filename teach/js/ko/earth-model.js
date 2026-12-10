// Earth's motion · model. No DOM, no WebGL: shared by the 3D object, the charts and the tests.
// Simplifications (stated in the course): the orbit is drawn as a circle, but the sun's ecliptic longitude
// follows the low-precision almanac formula (mean longitude + equation of centre, year 2026), so the earth
// moves faster in January than in July and the equinox/solstice dates come out right to within a day.
// Constant obliquity 23.44°; day length from the geometric sunrise (no refraction, sun as a point:
// real day length is ≈ 4–8 min longer).

export const OBLIQUITY = 23.44;
const R = Math.PI / 180;

// Ecliptic longitude of the sun, degrees, from day of year (0 = 1 Jan 00:00). L = 0 at the March equinox (≈ 20 Mar = day 79).
// Low-precision formula (Astronomical Almanac): accurate to ~0.01° for 1950–2050. Year fixed to 2026.
const J2000_TO_2026 = 9496.5; // days from 2000-01-01 12:00 TT to 2026-01-01 00:00
export function solarLongitude(day) {
  const n = J2000_TO_2026 + day;
  const L = 280.46 + 0.9856474 * n;
  const g = (357.528 + 0.9856003 * n) * Math.PI / 180;
  return (((L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) % 360) + 360) % 360;
}
export function declination(day) { return Math.asin(Math.sin(OBLIQUITY * R) * Math.sin(solarLongitude(day) * R)) / R; }

// Hours of daylight at latitude φ (degrees) on a given day.
export function dayLength(lat, day) {
  const d = declination(day) * R, p = lat * R;
  const c = -Math.tan(p) * Math.tan(d);
  if (c <= -1) return 24; // polar day
  if (c >= 1) return 0;   // polar night
  return (2 * Math.acos(c)) / R / 15;
}
// Noon solar altitude, degrees.
export function noonAltitude(lat, day) { return 90 - Math.abs(lat - declination(day)); }
// Sunrise local solar time, hours.
export function sunrise(lat, day) { const L = dayLength(lat, day); return 12 - L / 2; }

function dayOfLongitude(target) {
  let lo = 0, hi = 365;
  const f = (d) => ((solarLongitude(d) - target + 540) % 360) - 180;
  // coarse search then bisection
  let best = 0, bv = 1e9;
  for (let d = 0; d < 365; d += 1) { const v = Math.abs(f(d)); if (v < bv) { bv = v; best = d; } }
  lo = best - 1; hi = best + 1;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; (f(m) < 0 ? (lo = m) : (hi = m)); }
  return (lo + hi) / 2;
}
export const SEASONS = [
  { lon: 0, name: '春分', en: 'March equinox' },
  { lon: 90, name: '夏至', en: 'June solstice' },
  { lon: 180, name: '秋分', en: 'September equinox' },
  { lon: 270, name: '冬至', en: 'December solstice' },
].map((q) => { const day = dayOfLongitude(q.lon); return { ...q, day, note: '' }; });

export const HAIKOU = { name: '海口', lat: 20.03, lon: 110.32 };
SEASONS.forEach((q) => { q.note = dateLabel(q.day); });

export function dateLabel(day) {
  const m = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let d = Math.floor(((day % 365) + 365) % 365);
  let i = 0;
  while (d >= m[i]) { d -= m[i]; i++; }
  return `${i + 1} 月 ${d + 1} 日`;
}
export function timeLabel(hour) {
  const h = ((hour % 24) + 24) % 24;
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

// Subsolar point (lat, lon) for a day and a local solar time at Haikou.
export function subsolar(day, hour) {
  return { lat: declination(day), lon: HAIKOU.lon + (12 - hour) * 15 };
}
