// Prints the model values quoted in docs/ACCURACY.md. usage: node tools/verify-models.mjs
const F = await import('../js/ko/freefall-model.js');
const E = await import('../js/ko/earth-model.js');
console.log('g Haikou', F.gAtLatitude(20.03).toFixed(4), 'Beijing', F.gAtLatitude(39.9).toFixed(4), 'eq', F.gAtLatitude(0).toFixed(4), 'pole', F.gAtLatitude(90).toFixed(4));
for (const b of ['steel','pingpong','paperball','sheet','feather','coconut']) { const body=F.BODIES[b]; const T = F.landingTime(1.8, {g:9.786, body, air:1}); console.log(b, JSON.stringify(body).slice(0,90), 'T=', T.toFixed(3), 'vt=', F.terminalV(body, 9.786).toFixed(2)); }
console.log('vacuum T', Math.sqrt(2*1.8/9.786).toFixed(4), 'moon', Math.sqrt(2*1.8/1.62).toFixed(3));
const s = F.strobe ? F.strobe : null; console.log('diff fn', typeof F.differences);
console.log(E.SEASONS.map(x=>JSON.stringify(x).slice(0,80)).join('\n'));
for (const d of [138,139,140,141,202,203,204,205]) console.log('day', d, E.dateLabel(d), 'dec', E.declination(d).toFixed(3));
console.log('Haikou daylen summer', E.dayLength(20.03, 171.35).toFixed(2), 'winter', E.dayLength(20.03, 354.87).toFixed(2), 'Beijing summer', E.dayLength(39.9, 171.35).toFixed(2), 'eq', E.dayLength(0, 171.35).toFixed(2));
console.log('noon alt Haikou summer', E.noonAltitude(20.03, 171.35).toFixed(1), 'winter', E.noonAltitude(20.03, 354.87).toFixed(1));
