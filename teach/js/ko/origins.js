// Knowledge Object · 中华文明的起源（考古遗址 · 地图 · 年代）
// One set of site objects, shown three ways:
//   map        each site is a point at its true longitude/latitude, present only while it is "alive" at the chosen year
//   chrono     the same points travel to a time chart and stretch into bars of their own duration (geo → chrono morph)
//   evidence   the selected site opens beside the map: what was found (史料) is kept apart from what is inferred (解释)
// Dates are calibrated radiocarbon ranges as published (see SITES[].ref); negative years are BCE.
import { makePlate, paperTexture, font, line, lerp, clamp, smooth, SEM } from '../core/plate.js';
import { spring, tick, motion } from '../core/clock.js';

export const meta = { id: 'origins', title: '中华文明的起源', representations: ['map', 'chrono', 'evidence'] };
export const HC = { site: '#b8462b', past: '#8d8579', river: '#2c5f8d', find: '#1d2422', date: '#9a7230', infer: '#2c5f8d', limit: '#59625d' };
export const Y0 = -7500, Y1 = -1000;

export const SITES = [
  {
    id: 'jiahu', name: '贾湖', culture: '裴李岗文化时期', place: '河南舞阳', lon: 113.67, lat: 33.62, from: -7000, to: -5800, region: '淮河上游', dx: 10, dy: 16,
    finds: ['骨笛（用鹤类尺骨制成，多数有七孔）', '炭化稻米', '刻有符号的龟甲'],
    dating: '多个碳十四测年数据，约公元前 7000—前 5800 年。',
    infer: ['已经开始栽培水稻，也采集和渔猎。', '骨笛能吹出多个音阶，说明音乐活动相当成熟。'],
    limit: '龟甲上的刻画符号是否与后来的文字有关，学界没有定论。',
    ref: 'Juzhong Zhang et al., Nature 401 (1999)；河南省文物考古研究所《舞阳贾湖》(1999)。',
  },
  {
    id: 'banpo', name: '半坡', culture: '仰韶文化', place: '陕西西安', lon: 109.05, lat: 34.27, from: -4700, to: -3600, region: '黄河中游', dx: -12, dy: -12, align: 'right',
    finds: ['环壕围绕的村落，半地穴式圆形和方形房屋', '粟的遗存、彩陶（人面鱼纹盆）', '陶器上的刻画符号', '集中的公共墓地'],
    dating: '碳十四测年约公元前 4700—前 3600 年。',
    infer: ['以种植粟为主的定居农业村落。', '房屋大小相近、墓葬差别不大，社会分化还不明显。'],
    limit: '陶器符号多为单个出现，可能是记号而不是记录语言的文字。',
    ref: '中国科学院考古研究所《西安半坡》(1963)。',
  },
  {
    id: 'hemudu', name: '河姆渡', culture: '河姆渡文化', place: '浙江余姚', lon: 121.35, lat: 29.98, from: -5500, to: -3300, region: '长江下游', dx: 10, dy: 18,
    finds: ['大量稻谷、稻壳和骨耜', '干栏式建筑的木构件（榫卯）', '漆木碗'],
    dating: '碳十四测年约公元前 5500—前 3300 年。',
    infer: ['稻作农业已经是重要的生活来源。', '适应湿热多水环境，房屋架空建造。'],
    limit: '稻作是否已完全驯化，要结合田螺山等遗址的植物考古证据判断。',
    ref: '浙江省文物考古研究所《河姆渡》(2003)。',
  },
  {
    id: 'hongshan', name: '牛河梁', culture: '红山文化', place: '辽宁朝阳', lon: 119.5, lat: 41.3, from: -4700, to: -2900, region: '西辽河', dx: 10, dy: -10,
    finds: ['祭坛、“女神庙”和积石冢', '玉龙、玉猪龙等玉器', '泥塑人像残块'],
    dating: '红山文化碳十四测年约公元前 4700—前 2900 年。',
    infer: ['出现了大型公共祭祀中心。', '玉器集中在少数大墓，可能已有掌握祭祀权力的人。'],
    limit: '“女神庙”是发掘者的命名，塑像的身份是推测。',
    ref: '辽宁省文物考古研究所《牛河梁》(2012)。',
  },
  {
    id: 'liangzhu', name: '良渚', culture: '良渚文化', place: '浙江杭州余杭', lon: 119.99, lat: 30.40, from: -3300, to: -2300, region: '长江下游', dx: -12, dy: -14, align: 'right',
    finds: ['约 300 万平方米的内城和外郭', '由高坝、低坝组成的外围水利系统', '反山、瑶山的高等级墓葬与玉琮、玉钺'],
    dating: '碳十四测年约公元前 3300—前 2300 年。2019 年列入《世界遗产名录》。',
    infer: ['修建城墙和水坝需要组织大量人力，可能已出现区域性的早期国家。', '玉琮、玉钺集中在高等级墓葬中，体现了神权与军权。'],
    limit: '良渚没有发现成体系的文字，“国家”的判断来自城址、水利和墓葬等级。',
    ref: 'UNESCO World Heritage List 1592；浙江省文物考古研究所《良渚古城综合研究报告》(2019)。',
  },
  {
    id: 'taosi', name: '陶寺', culture: '陶寺文化', place: '山西襄汾', lon: 111.50, lat: 35.88, from: -2300, to: -1900, region: '黄河中游', dx: -12, dy: 4, align: 'right',
    finds: ['中期城址约 280 万平方米', '大型夯土建筑，被认为与观测日出有关', '大小悬殊的墓葬：少数大墓随葬龙纹陶盘、玉器、鼍鼓'],
    dating: '碳十四测年约公元前 2300—前 1900 年。',
    infer: ['社会已经明显分层。', '有学者认为它可能与文献中的“尧都”有关。'],
    limit: '“观象台”和“尧都”都是解释；遗址本身没有出土能自证身份的文字。',
    ref: '何努等，陶寺遗址系列发掘报告；《中国社会科学网》石峁与陶寺比较研究 (2022)。',
  },
  {
    id: 'shimao', name: '石峁', culture: '石峁文化', place: '陕西神木', lon: 110.29, lat: 38.57, from: -2300, to: -1800, region: '河套地区', dx: 10, dy: 4,
    finds: ['石砌城址，面积超过 400 万平方米', '“皇城台”高台建筑与精美石雕', '城门附近的人头骨坑'],
    dating: '碳十四测年约公元前 2300—前 1800 年（距今约 4300—3800 年）。',
    infer: ['北方出现了规模巨大的中心城址。', '与陶寺同时并存，说明当时有多个强大的区域中心。'],
    limit: '城的性质和人头骨坑的含义，仍在研究中。',
    ref: '陕西省考古研究院石峁考古队发掘简报；《中国社会科学网》石峁与陶寺比较研究 (2022)。',
  },
  {
    id: 'erlitou', name: '二里头', culture: '二里头文化', place: '河南偃师', lon: 112.69, lat: 34.70, from: -1750, to: -1530, region: '黄河中游', dx: 10, dy: 16,
    finds: ['宫城城墙与成组的大型宫殿建筑', '井字形的道路网', '青铜爵等青铜礼器、绿松石龙形器', '铸铜作坊'],
    dating: '2007 年以来的碳十四测年约公元前 1750—前 1530 年。',
    infer: ['具备王都的规模和布局，是一个广域王权国家的中心。', '许多中国学者认为它是夏代晚期的都城。'],
    limit: '二里头没有发现能说明自己是“夏”的同时代文字，夏都的认定依靠文献与考古的对应，有学者认为证据还不够。',
    ref: '中国社会科学院考古研究所《二里头》(2014)；Radiocarbon 49 (2007) 二里头测年。',
  },
  {
    id: 'yinxu', name: '殷墟', culture: '商代晚期', place: '河南安阳', lon: 114.31, lat: 36.13, from: -1300, to: -1046, region: '黄河中下游', dx: 10, dy: -8,
    finds: ['十几万片刻辞甲骨（甲骨文）', '宫殿宗庙基址、王陵', '司母戊（后母戊）鼎等青铜器'],
    dating: '据文献和甲骨文，盘庚迁殷约在公元前 1300 年；商亡于公元前 1046 年（夏商周断代工程）。',
    infer: ['甲骨文记载的商王世系与《史记·殷本纪》基本相合，商代成为“信史”。'],
    limit: '甲骨文主要是占卜记录，反映的多是王室的活动。',
    ref: '中国社会科学院考古研究所《殷墟的发现与研究》(1994)；《夏商周断代工程报告》(2022)。',
  },
  {
    id: 'sanxingdui', name: '三星堆', culture: '三星堆文化', place: '四川广汉', lon: 104.20, lat: 30.99, from: -1600, to: -1000, region: '长江上游', dx: 10, dy: 16, pit: true,
    finds: ['青铜纵目面具、青铜神树、青铜大立人像', '金杖、金面罩', '8 个器物坑（“祭祀坑”）'],
    dating: '城址延续较长；2022 年公布的器物坑测年集中在公元前 1131—前 1012 年（商代晚期）。',
    infer: ['与殷墟同时，却有风格独特的青铜艺术，长江上游存在自成体系的发达文明。', '玉璋、青铜尊等器物又与中原相似，说明彼此有交流。'],
    limit: '三星堆没有发现文字，器物坑为何掩埋仍有不同解释。',
    ref: '四川省文物考古研究院等，三星堆 3—8 号坑碳十四测年 (2022)。',
  },
];
const BYID = Object.fromEntries(SITES.map((s) => [s.id, s]));

export function defaultState(o = {}) {
  return { yr: -3000, sel: 'liangzhu', playing: false, seed: 1, view: { chrono: 0, relief: 1, evidence: 0, labels: 1 }, ...o };
}
export const fmtYear = (y) => { const r = Math.round(y / 10) * 10; return r < 0 ? `公元前 ${-r} 年` : `公元 ${r} 年`; };
export const fmtBP = (y) => `距今约 ${Math.round((2000 - y) / 100) * 100} 年`;
export const liveMap = {
  yr: { get: (s) => s.yr, set: (v) => ({ yr: clamp(Math.round(v / 50) * 50, Y0, Y1) }), fmt: (v) => `公元前 ${-Math.round(v / 10) * 10}` },
  sel: { get: (s) => s.sel, set: (v) => ({ sel: v }) },
};
export const alive = (site, y) => y >= site.from && y <= site.to;

let GEO = null;
let RELIEF = null;
function loadAssets(base, done) {
  if (!GEO) fetch(new URL('../../assets/geo/china-early.json', import.meta.url)).then((r) => r.json()).then((j) => { GEO = j; done(); }).catch(() => {});
  if (!RELIEF) { const im = new Image(); im.onload = () => { RELIEF = im; done(); }; im.src = new URL('../../assets/geo/china-relief.jpg', import.meta.url).href; }
}

export function mount(host, store, { interactive = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'ko-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '中华文明起源的考古遗址地图与年代图');
  host.appendChild(canvas);
  let ready = false;
  const plate = makePlate(canvas, () => ready && draw());
  const ctx = plate.ctx;
  const V = {};
  ['chrono', 'relief', 'evidence', 'labels'].forEach((k) => (V[k] = spring(store.get().view[k] ?? 0, { stiffness: 80, damping: 18, onChange: () => draw() })));
  loadAssets(import.meta.url, () => draw());
  let hover = null;

  // ---------------- layout
  const BOX = [95, 125, 18, 45];
  const COS = Math.cos((31.5 * Math.PI) / 180);
  function layout() {
    const w = plate.w, h = plate.h;
    const e = smooth(V.evidence.value);
    const pad = Math.max(16, Math.min(w, h) * 0.035);
    const tall = h > w * 1.05;
    const narrow = !tall && w < 640; // phones: the evidence sheet slides over the map instead of squeezing it
    const tlH = clamp(h * 0.17, 74, 130);
    // evidence panel: right side when wide, below when tall
    const panelW = tall || narrow ? 0 : lerp(0, Math.min(w * 0.42, 520), e);
    const panelH = tall ? lerp(0, h * 0.5, e) : 0;
    const area = { x: pad, y: pad, w: w - pad * 2 - panelW - (panelW ? pad : 0), h: h - pad * 2 - tlH - 10 - panelH };
    const aspect = ((BOX[1] - BOX[0]) * COS) / (BOX[3] - BOX[2]);
    let mw = area.w, mh = mw / aspect;
    if (mh > area.h) { mh = area.h; mw = mh * aspect; }
    const M = { x: area.x + (area.w - mw) / 2, y: area.y + (area.h - mh) / 2, w: mw, h: mh };
    const T = { x: pad + 8, y: h - pad - tlH, w: w - pad * 2 - 16 - panelW - (panelW ? pad : 0), h: tlH };
    // the big chart used by the chrono view occupies the map area
    const C = { x: area.x + 74, y: area.y + 24, w: Math.max(80, area.w - 74 - 150), h: area.h - 40 };
    const P = narrow ? { x: lerp(w, pad, e), y: pad, w: w - pad * 2, h: T.y - pad - 12 }
      : tall ? { x: pad, y: h - pad - panelH, w: w - pad * 2, h: panelH - 8 } : { x: w - pad - panelW, y: pad, w: panelW, h: h - pad * 2 };
    return { w, h, M, T, C, P, pad, e, tall };
  }
  const geo = (L, lon, lat) => [L.M.x + ((lon - BOX[0]) / (BOX[1] - BOX[0])) * L.M.w, L.M.y + ((BOX[3] - lat) / (BOX[3] - BOX[2])) * L.M.h];
  const tx = (R, y) => R.x + ((y - Y0) / (Y1 - Y0)) * R.w;
  const ty = (R, x) => Y0 + ((x - R.x) / R.w) * (Y1 - Y0);
  // rows of the time chart: north → south, so the chart reads like the map turned on its side
  const ORDER = SITES.slice().sort((a, b) => b.lat - a.lat);
  const rowY = (L, s) => L.C.y + ((ORDER.indexOf(s) + 0.5) / ORDER.length) * L.C.h;

  // site position: geo point → chart bar (same object, one interpolation)
  function siteGeom(L, s, k) {
    const [gx, gy] = geo(L, s.lon, s.lat);
    const bx0 = tx(L.C, s.from), bx1 = tx(L.C, s.to), by = rowY(L, s);
    return { x0: lerp(gx, bx0, k), x1: lerp(gx, bx1, k), y: lerp(gy, by, k), gx, gy };
  }

  function draw() {
    if (!ready) return;
    const s = store.get();
    const L = layout();
    const { w, h, M } = L;
    const k = smooth(V.chrono.value);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(paperTexture(Math.ceil(w), Math.ceil(h)), 0, 0, w, h);

    // ---- map
    const mapA = 1 - 0.93 * k;
    ctx.save(); ctx.globalAlpha = mapA;
    if (RELIEF && V.relief.value > 0.01) {
      ctx.save(); ctx.globalAlpha = mapA * 0.62 * V.relief.value; ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(RELIEF, M.x, M.y, M.w, M.h); ctx.restore();
    }
    ctx.strokeStyle = 'rgba(29,36,34,.35)'; ctx.lineWidth = 1; ctx.strokeRect(M.x, M.y, M.w, M.h);
    if (GEO) {
      ctx.save(); ctx.beginPath(); ctx.rect(M.x, M.y, M.w, M.h); ctx.clip();
      ctx.strokeStyle = 'rgba(29,36,34,.55)'; ctx.lineWidth = 0.9;
      GEO.coast.forEach((run) => path(L, run));
      GEO.rivers.forEach((r) => {
        const major = r.name === 'Huang' || r.name === 'Yangtze' || r.name === 'Chang Jiang' || r.name === 'Jinsha' || r.name === 'Tongtian';
        ctx.strokeStyle = major ? 'rgba(44,95,141,.85)' : 'rgba(44,95,141,.4)'; ctx.lineWidth = major ? 1.8 : 0.8;
        path(L, r.pts);
      });
      ctx.restore();
      // river names in the map's own type
      const fsR = clamp(M.w * 0.022, 10, 16);
      ctx.font = font(fsR, { family: 'serif', italic: true }); ctx.fillStyle = 'rgba(44,95,141,.95)'; ctx.textAlign = 'center';
      const [hx, hy] = geo(L, 108.6, 39.6); ctx.fillText('黄 河', hx, hy);
      const [cx, cy] = geo(L, 114.6, 29.4); ctx.fillText('长 江', cx, cy);
      ctx.font = font(fsR * 0.85, { family: 'serif' }); ctx.fillStyle = 'rgba(89,98,93,.9)';
      const [sx, sy] = geo(L, 122.6, 26.5); ctx.fillText('东 海', sx, sy);
    }
    // scale bar: 500 km along latitude 25°N (1° latitude ≈ 111 km)
    const kmPx = M.h / ((BOX[3] - BOX[2]) * 111.2);
    ctx.strokeStyle = SEM.ink; ctx.lineWidth = 1.5;
    const sbx = M.x + 12, sby = M.y + M.h - 14;
    line(ctx, sbx, sby, sbx + 500 * kmPx, sby); line(ctx, sbx, sby - 4, sbx, sby + 2); line(ctx, sbx + 500 * kmPx, sby - 4, sbx + 500 * kmPx, sby + 2);
    ctx.font = font(11, { family: 'sans' }); ctx.fillStyle = SEM.ink; ctx.textAlign = 'left'; ctx.fillText('500 km', sbx, sby - 7);
    ctx.textAlign = 'right'; ctx.fillStyle = SEM.graphite; ctx.fillText('今天的海岸线与河道 · 不显示现代政区', M.x + M.w - 8, M.y + M.h - 8);
    ctx.restore();

    // ---- time chart (chrono view)
    if (k > 0.01) {
      ctx.save(); ctx.globalAlpha = k;
      const C = L.C;
      ctx.font = font(11, { family: 'sans' }); ctx.textAlign = 'center';
      for (let y = -7000; y <= -1000; y += 500) {
        const x = tx(C, y);
        ctx.strokeStyle = y % 1000 === 0 ? 'rgba(29,36,34,.16)' : 'rgba(29,36,34,.07)'; ctx.lineWidth = 1; line(ctx, x, C.y - 6, x, C.y + C.h);
        if (y % 1000 === 0) { ctx.fillStyle = SEM.graphite; ctx.fillText(`前 ${-y}`, x, C.y - 10); }
      }
      // the 5000-years-ago line the textbook speaks of
      const x5 = tx(C, -3000);
      ctx.strokeStyle = 'rgba(184,70,43,.45)'; ctx.setLineDash([4, 4]); line(ctx, x5, C.y - 6, x5, C.y + C.h); ctx.setLineDash([]);
      ctx.fillStyle = HC.site; ctx.textAlign = 'left'; ctx.fillText('距今约 5000 年', x5 + 4, C.y + C.h - 4);
      ctx.textAlign = 'right'; ctx.font = font(11, { family: 'sans' }); ctx.fillStyle = SEM.graphite;
      ORDER.forEach((st) => { ctx.fillText(st.region, C.x - 8, rowY(L, st) + 4); });
      ctx.restore();
    }

    // ---- sites (one object, map point ↔ chart bar)
    const fs = clamp(Math.min(w, h) * 0.024, 12, 19);
    SITES.forEach((st) => {
      const g = siteGeom(L, st, k);
      const on = alive(st, s.yr), past = s.yr > st.to, future = s.yr < st.from;
      const sel = s.sel === st.id;
      // on the map a site exists only between its dates; on the chart every bar is shown, the living ones inked
      const a = lerp(on ? 1 : past ? 0.55 : 0, on ? 1 : 0.4, k);
      if (a < 0.02) return;
      ctx.save(); ctx.globalAlpha = a;
      const col = on ? HC.site : HC.past;
      const bw = Math.max(0, g.x1 - g.x0);
      const r = lerp(on ? 6 : 4.5, 5, k);
      if (bw > 1) {
        ctx.fillStyle = col; ctx.globalAlpha = a * (on ? 0.9 : 0.5);
        roundRect(g.x0, g.y - r, bw, r * 2, r); ctx.fill();
        ctx.globalAlpha = a;
      } else {
        ctx.beginPath(); ctx.arc(g.x0, g.y, r, 0, 7);
        if (on) { ctx.fillStyle = col; ctx.fill(); } else { ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke(); }
      }
      if (sel) { ctx.strokeStyle = SEM.ink; ctx.lineWidth = 1.5; if (bw > 1) { roundRect(g.x0 - 4, g.y - r - 4, bw + 8, r * 2 + 8, r + 4); ctx.stroke(); } else { ctx.beginPath(); ctx.arc(g.x0, g.y, r + 5, 0, 7); ctx.stroke(); } }
      if (V.labels.value > 0.05) {
        ctx.globalAlpha = a * V.labels.value;
        const right = k > 0.5 ? true : st.align !== 'right';
        const lx = k > 0.5 ? g.x1 + 10 : g.x0 + st.dx, ly = k > 0.5 ? g.y + fs * 0.35 : g.y + st.dy;
        ctx.textAlign = right ? 'left' : 'right';
        ctx.font = font(fs, { family: 'serif', weight: sel ? 700 : 600 });
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(243,240,231,.9)'; ctx.strokeText(st.name, lx, ly); ctx.fillStyle = on ? SEM.ink : SEM.graphite; ctx.fillText(st.name, lx, ly);
        if (on || k > 0.5) {
          const wName = ctx.measureText(st.name).width;
          ctx.font = font(fs * 0.62, { family: 'sans' });
          const sub = k > 0.5 ? `${-st.from}—${-st.to}` : st.culture;
          const sx2 = right ? lx + wName + 5 : lx - wName - 5;
          ctx.strokeText(sub, sx2, ly); ctx.fillStyle = SEM.graphite; ctx.fillText(sub, sx2, ly);
        }
      }
      ctx.restore();
    });

    // ---- the year ruler (always) and the cursor
    drawRuler(L, s, k);
    // ---- evidence
    if (L.e > 0.02 && BYID[s.sel]) drawEvidence(L, BYID[s.sel], s);
  }

  function drawRuler(L, s, k) {
    const T = L.T;
    ctx.save();
    const y = T.y + T.h * 0.62;
    ctx.strokeStyle = SEM.ink; ctx.lineWidth = 1; line(ctx, T.x, y, T.x + T.w, y);
    ctx.font = font(11, { family: 'sans' }); ctx.fillStyle = SEM.graphite; ctx.textAlign = 'center';
    const every = T.w / 6.5 < 52 ? 2000 : 1000; // keep labels apart on a phone
    for (let yy = -7000; yy <= -1000; yy += 500) {
      const x = tx(T, yy); line(ctx, x, y, x, y + (yy % 1000 === 0 ? 7 : 4));
      if (yy % every === 0) ctx.fillText(`前 ${-yy}`, x, y + 20);
    }
    // site spans as thin ticks above the ruler (the ruler is a miniature of the chart)
    SITES.forEach((st, i) => {
      const on = alive(st, s.yr);
      ctx.strokeStyle = on ? HC.site : 'rgba(89,98,93,.45)'; ctx.lineWidth = 2;
      const yy = y - 6 - (ORDER.indexOf(st) % 5) * 4;
      line(ctx, tx(T, st.from), yy, tx(T, st.to), yy);
    });
    // cursor
    const cx = tx(T, s.yr);
    ctx.strokeStyle = SEM.t; ctx.lineWidth = 2; line(ctx, cx, T.y + 4, cx, y + 8);
    ctx.fillStyle = SEM.t; ctx.beginPath(); ctx.moveTo(cx - 6, T.y); ctx.lineTo(cx + 6, T.y); ctx.lineTo(cx, T.y + 8); ctx.fill();
    const fs = clamp(Math.min(L.w, L.h) * 0.026, 13, 20);
    ctx.font = font(fs, { family: 'serif', weight: 700 }); ctx.textAlign = cx > T.x + T.w * 0.7 ? 'right' : 'left';
    const lab = `${fmtYear(s.yr)}`, lab2 = fmtBP(s.yr);
    const lx = cx + (ctx.textAlign === 'left' ? 10 : -10);
    ctx.fillStyle = SEM.t; ctx.fillText(lab, lx, T.y + fs * 0.9);
    ctx.font = font(fs * 0.62, { family: 'sans' }); ctx.fillStyle = SEM.graphite; ctx.fillText(lab2, lx, T.y + fs * 1.75);
    // in the chart, the same cursor crosses every row
    if (k > 0.01) {
      ctx.globalAlpha = k; const x2 = tx(L.C, s.yr);
      ctx.strokeStyle = 'rgba(154,114,48,.7)'; ctx.lineWidth = 1.5; line(ctx, x2, L.C.y - 4, x2, L.C.y + L.C.h);
    }
    ctx.restore();
  }

  let closeBox = null;
  function drawEvidence(L, st, s) {
    const P = L.P;
    ctx.save(); ctx.globalAlpha = L.e;
    ctx.fillStyle = 'rgba(250,248,241,.96)'; ctx.fillRect(P.x, P.y, P.w, P.h);
    ctx.strokeStyle = 'rgba(29,36,34,.25)'; ctx.lineWidth = 1; line(ctx, P.x, P.y, P.x, P.y + P.h);
    ctx.beginPath(); ctx.rect(P.x, P.y, P.w, P.h); ctx.clip();
    const fs = clamp(Math.min(P.w * 0.034, P.h * 0.032), 11, 17);
    let y = P.y + fs * 2;
    const x = P.x + fs * 1.3, wTxt = P.w - fs * 2.6;
    ctx.textAlign = 'left';
    ctx.font = font(fs * 1.9, { family: 'serif', weight: 700 }); ctx.fillStyle = SEM.ink; ctx.fillText(st.name, x, y);
    const nw = ctx.measureText(st.name).width;
    ctx.font = font(fs * 0.85, { family: 'sans' }); ctx.fillStyle = SEM.graphite; ctx.fillText(`${st.culture} · ${st.place}`, x + nw + 12, y);
    y += fs * 1.2;
    ctx.font = font(fs * 0.9, { family: 'sans', weight: 600 }); ctx.fillStyle = HC.date; ctx.fillText(`约 ${fmtYear(st.from)} — ${fmtYear(st.to).replace('公元前 ', '前 ')}`, x, y);
    // where the chosen year stands relative to this site: the card never pretends a site exists when it does not
    const when = alive(st, s.yr) ? '此刻：遗址正在使用' : s.yr < st.from ? `此刻（${fmtYear(Math.round(s.yr))}）：还要约 ${Math.round(st.from - s.yr)} 年才出现` : `此刻：已衰落约 ${Math.round(s.yr - st.to)} 年`;
    y += fs * 1.25;
    ctx.font = font(fs * 0.82, { family: 'sans' }); ctx.fillStyle = alive(st, s.yr) ? SEM.ink : SEM.graphite; ctx.fillText(when, x, y);
    y += fs * 1.5;
    // close (a large target: the whole top-right corner of the sheet)
    const cs = Math.max(32, fs * 2.2);
    closeBox = { x: P.x + P.w - cs, y: P.y, w: cs, h: cs };
    ctx.strokeStyle = SEM.graphite; ctx.lineWidth = 1.5; const cx0 = closeBox.x + cs / 2, cy0 = closeBox.y + cs / 2, q = cs * 0.16;
    line(ctx, cx0 - q, cy0 - q, cx0 + q, cy0 + q); line(ctx, cx0 + q, cy0 - q, cx0 - q, cy0 + q);
    const section = (title, color, items, mark, italic = false) => {
      ctx.strokeStyle = color; ctx.lineWidth = 2; line(ctx, x, y - fs * 0.35, x + 14, y - fs * 0.35);
      ctx.font = font(fs * 0.82, { family: 'sans', weight: 700 }); ctx.fillStyle = color; ctx.fillText(title, x + 20, y);
      y += fs * 1.35;
      ctx.font = font(fs, { family: 'serif', italic }); ctx.fillStyle = color === HC.find ? SEM.ink : color;
      items.forEach((t) => {
        const lines = wrap(t, wTxt - fs * 1.2, fs);
        ctx.fillStyle = color; ctx.fillText(mark, x, y);
        ctx.fillStyle = color === HC.find ? SEM.ink : color;
        lines.forEach((ln) => { ctx.fillText(ln, x + fs * 1.2, y); y += fs * 1.45; });
        y += fs * 0.2;
      });
      y += fs * 0.5;
    };
    section('考古发现 · 史料', HC.find, st.finds, '▪');
    section('年代从哪里来', HC.date, [st.dating], '▪');
    section('学者的推断 · 解释', HC.infer, st.infer, '→', true);
    section('证据的限度', HC.limit, [st.limit], '?');
    ctx.font = font(fs * 0.7, { family: 'sans' }); ctx.fillStyle = SEM.graphite;
    wrap('依据：' + st.ref, wTxt, fs * 0.7).forEach((ln) => { if (y < P.y + P.h - 8) ctx.fillText(ln, x, y); y += fs * 1.05; });
    ctx.restore();
  }
  function wrap(text, maxW, fs) {
    const out = []; let cur = '';
    for (const ch of text) {
      const t = cur + ch;
      if (ctx.measureText(t).width > maxW && cur) {
        // keep closing punctuation on the line it closes, and an opening bracket with the word it opens
        if (/[，。；：、）》」]/.test(ch)) { out.push(t); cur = ''; }
        else if (/[《（「]$/.test(cur)) { out.push(cur.slice(0, -1)); cur = cur.slice(-1) + ch; }
        else { out.push(cur); cur = ch; }
      }
      else cur = t;
    }
    if (cur) out.push(cur);
    return out;
  }
  function path(L, pts) {
    ctx.beginPath();
    pts.forEach(([lon, lat], i) => { const [x, y] = geo(L, lon, lat); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
  }
  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // ---------------- pointer: drag the ruler (or the chart) to move through time; tap a site to open its evidence
  if (interactive) {
    canvas.style.touchAction = 'none';
    let drag = null;
    const pt = (e) => { const r = canvas.getBoundingClientRect(); const z = plate.zoom || 1; return [(e.clientX - r.left) * (plate.w * z / r.width) / z, (e.clientY - r.top) * (plate.h * z / r.height) / z]; };
    const hit = (x, y) => {
      const L = layout(), k = smooth(V.chrono.value), yr = store.get().yr;
      let best = null, bd = 18;
      SITES.forEach((st) => {
        if (k < 0.5 && !(alive(st, yr) || yr > st.to)) return;
        const g = siteGeom(L, st, k);
        const d = k > 0.5 ? (x >= g.x0 - 6 && x <= g.x1 + 60 ? Math.abs(y - g.y) : 99) : Math.hypot(x - g.x0, y - g.y);
        if (d < bd) { bd = d; best = st; }
      });
      return best;
    };
    canvas.addEventListener('pointerdown', (e) => {
      const [x, y] = pt(e); const L = layout();
      if (y > L.T.y - 6 && x >= L.T.x - 10 && x <= L.T.x + L.T.w + 10) { drag = 'ruler'; canvas.setPointerCapture(e.pointerId); store.set(liveMap.yr.set(ty(L.T, x))); return; }
      const cb = closeBox && V.evidence.value > 0.5 ? closeBox : null;
      if (cb && x >= cb.x && x <= cb.x + cb.w && y >= cb.y && y <= cb.y + cb.h) { store.set({ view: { ...store.get().view, evidence: 0 } }); return; }
      const st = hit(x, y);
      if (st) { const v = store.get().view; store.set({ sel: st.id, view: { ...v, evidence: v.evidence && store.get().sel === st.id ? 0 : 1 } }); return; }
      if (smooth(V.chrono.value) > 0.5 && x > L.C.x && x < L.C.x + L.C.w) { drag = 'chart'; canvas.setPointerCapture(e.pointerId); store.set(liveMap.yr.set(ty(L.C, x))); }
    });
    canvas.addEventListener('pointermove', (e) => {
      const [x, y] = pt(e); const L = layout();
      if (drag === 'ruler') store.set(liveMap.yr.set(ty(L.T, x)));
      else if (drag === 'chart') store.set(liveMap.yr.set(ty(L.C, x)));
      else { const h2 = hit(x, y); canvas.style.cursor = h2 ? 'pointer' : y > L.T.y - 6 ? 'ew-resize' : 'default'; }
    });
    const end = () => (drag = null);
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  }

  // ---------------- time: let the millennia pass (about 14 s from 7500 BCE to 1000 BCE)
  let stopT = null;
  function play() {
    if (store.get().yr >= Y1) store.set({ yr: Y0 });
    store.set({ playing: true });
    if (stopT) return;
    stopT = tick((dt) => {
      const s = store.get();
      if (!s.playing) { stopT = null; return false; }
      const yr = Math.min(Y1, s.yr + dt * 460 * motion.scale);
      store.set({ yr }, 'clock');
      if (yr >= Y1) { store.set({ playing: false }); stopT = null; return false; }
      return true;
    });
  }
  function pause() { store.set({ playing: false }); }

  const unsub = store.subscribe((s, ch) => { if (ch.includes('view')) Object.keys(V).forEach((k) => V[k].to(s.view[k] ?? 0)); draw(); });
  ready = true;
  Object.keys(V).forEach((k) => V[k].set(store.get().view[k] ?? 0));
  draw();
  return {
    canvas, draw, play, pause,
    toggle() { store.get().playing ? pause() : play(); },
    stepFrame(dir = 1) { store.set(liveMap.yr.set(store.get().yr + dir * 100)); },
    scrub: { get: (s) => (s.yr - Y0) / (Y1 - Y0), set: (f) => liveMap.yr.set(Y0 + f * (Y1 - Y0)), label: (s) => fmtYear(s.yr) },
    resize: () => { plate.fit(); draw(); },
    dispose() { unsub(); plate.dispose(); canvas.remove(); stopT && stopT(); },
  };
}

export const recordReady = (s) => !!BYID[s.sel];
export function recordRow(s) {
  const st = BYID[s.sel];
  return { name: st.name, culture: st.culture, region: st.region, from: -st.from, to: -st.to, alive: alive(st, s.yr) ? '是' : '否' };
}
export function readouts(s) {
  const on = SITES.filter((st) => alive(st, s.yr));
  return [['t', fmtYear(s.yr), ''], ['v', on.length ? `同时存在：${on.map((x) => x.name).join('、')}` : '这一年没有选入的遗址', '']];
}
