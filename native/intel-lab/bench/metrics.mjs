/** scoring of one prediction against a gold answer (see samples/handwritten.mjs for the gold format) */
const norm = (s) => String(s ?? "").replace(/[\s，,。.：:（）()·]/g, "");
const has = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };

export function score(sample, pred) {
  const g = sample.gold;
  const r = { irrGold: !!g.irrelevant, irrPred: !!pred.irrelevant, goldItems: 0, predItems: 0, tp: 0, kindOk: 0, timeN: 0, timeOk: 0, nullTimeN: 0, fabTime: 0, placeN: 0, placeOk: 0, nullPlaceN: 0, fabPlace: 0, recN: 0, recOk: 0, nullRecN: 0, fabRec: 0, audN: 0, audOk: 0, nullAudN: 0, fabAud: 0, multi: false, multiOk: false, chGold: 0, chPred: 0, chOpOk: 0, chTargetN: 0, chTargetOk: 0, chTimeN: 0, chTimeOk: 0, dupN: 0, dupOk: 0, misses: [], extras: [] };
  const items = g.irrelevant ? [] : (g.items ?? []);
  const P = pred.irrelevant ? [] : (pred.items ?? []);
  r.goldItems = items.length; r.predItems = P.length;
  const used = new Set();
  for (const gi of items) {
    const [kind, key, subj, when, place, rec, aud] = gi;
    let k = P.findIndex((p, i) => !used.has(i) && has(p.title, key));
    if (k < 0) k = P.findIndex((p, i) => !used.has(i) && p.span && norm(p.span.text).includes(norm(key)));
    if (k < 0) { r.misses.push(key); continue; }
    used.add(k);
    const p = P[k];
    r.tp++;
    if (p.kind === kind) r.kindOk++;
    if (when === null) { r.nullTimeN++; if (p.when?.value?.start) r.fabTime++; }
    else if (when !== undefined) {
      r.timeN++;
      const m = /^(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?(<)?$/.exec(when);
      const ps = p.when?.value?.start;
      if (ps && m && ps.slice(0, 10) === m[1] && (!m[2] || ps.slice(11, 16) === m[2])) r.timeOk++;
    }
    const fld = (gv, pv, n, ok, nn, fab) => { if (gv === null) { r[nn]++; if (pv) r[fab]++; } else if (gv !== undefined) { r[n]++; if (pv && has(pv, gv)) r[ok]++; } };
    fld(place, p.place?.value, "placeN", "placeOk", "nullPlaceN", "fabPlace");
    fld(rec, p.recipient?.value, "recN", "recOk", "nullRecN", "fabRec");
    fld(aud, p.audience?.value, "audN", "audOk", "nullAudN", "fabAud");
    void subj;
  }
  P.forEach((p, i) => { if (!used.has(i)) r.extras.push(p.title); });
  if (items.length >= 2) { r.multi = true; r.multiOk = r.tp === items.length && P.length === items.length; }
  // changes
  const C = pred.irrelevant ? [] : (pred.changes ?? []);
  const golds = g.changes ?? [];
  r.chGold = golds.length; r.chPred = C.length;
  const cu = new Set();
  for (const [op, target, newDay] of golds) {
    let k = C.findIndex((c, i) => !cu.has(i) && c.op === op);
    if (k < 0) k = C.findIndex((c, i) => !cu.has(i));
    if (k < 0) continue;
    cu.add(k);
    const c = C[k];
    if (c.op === op) r.chOpOk++;
    if (target && target !== "msg") { r.chTargetN++; if (c.match?.eventId === target) r.chTargetOk++; }
    if (newDay) { r.chTimeN++; if (c.newWhen?.value?.start?.slice(0, 10) === newDay) r.chTimeOk++; }
  }
  for (const d of g.dup ?? []) { r.dupN++; if (P.some((p) => p.duplicateOf?.eventId === d)) r.dupOk++; }
  return r;
}

export function summarize(rows) {
  const S = (k) => rows.reduce((a, x) => a + (x[k] || 0), 0);
  const pct = (a, b) => (b ? +(100 * a / b).toFixed(1) : null);
  const irrTP = rows.filter((x) => x.irrGold && x.irrPred).length, irrFP = rows.filter((x) => !x.irrGold && x.irrPred).length, irrFN = rows.filter((x) => x.irrGold && !x.irrPred).length;
  const multi = rows.filter((x) => x.multi);
  return {
    samples: rows.length,
    itemPrecision: pct(S("tp"), S("predItems")), itemRecall: pct(S("tp"), S("goldItems")),
    kindAccuracy: pct(S("kindOk"), S("tp")),
    multiSplitAccuracy: pct(multi.filter((x) => x.multiOk).length, multi.length), multiN: multi.length,
    timeAccuracy: pct(S("timeOk"), S("timeN")), timeN: S("timeN"),
    fabricatedTimeRate: pct(S("fabTime"), S("nullTimeN")), nullTimeN: S("nullTimeN"),
    placeAccuracy: pct(S("placeOk"), S("placeN")), fabricatedPlaceRate: pct(S("fabPlace"), S("nullPlaceN")),
    recipientAccuracy: pct(S("recOk"), S("recN")), fabricatedRecipientRate: pct(S("fabRec"), S("nullRecN")),
    audienceAccuracy: pct(S("audOk"), S("audN")), fabricatedAudienceRate: pct(S("fabAud"), S("nullAudN")),
    fabricationRate: pct(S("fabTime") + S("fabPlace") + S("fabRec"), S("nullTimeN") + S("nullPlaceN") + S("nullRecN")),
    irrelevantF1: (() => { const p = irrTP / Math.max(1, irrTP + irrFP), r = irrTP / Math.max(1, irrTP + irrFN); return +(100 * (p + r ? 2 * p * r / (p + r) : 0)).toFixed(1); })(),
    falseDrop: irrFP,
    changeOpAccuracy: pct(S("chOpOk"), S("chGold")), changeLinkAccuracy: pct(S("chTargetOk"), S("chTargetN")), changeTimeAccuracy: pct(S("chTimeOk"), S("chTimeN")), changeN: S("chGold"),
    duplicateLinkAccuracy: pct(S("dupOk"), S("dupN")),
  };
}
