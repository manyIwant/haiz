/**
 * 错题本 · 演示卷. A marked physics quiz drawn on the device, so the sample book is cut by the same
 * red-ink reader a real photo goes through (nothing about the sample slips is pre-made). Questions,
 * answers and marks are fictional development samples.
 */
const Q: { lines: string[]; ans: string[]; mark: "tick" | "cross" | "score"; score?: string }[] = [
  { lines: ["1. 闭合线圈中磁通量增大时，感应电流的磁场方向（　　）", "A. 与原磁场相同　B. 与原磁场相反　C. 总是向上　D. 无法判断"], ans: ["B"], mark: "tick" },
  { lines: ["2. 条形磁铁N极向下靠近水平放置的铝环，铝环将（　　）", "A. 向上运动并扩张　B. 向上运动并收缩", "C. 静止不动　　　　D. 有远离磁铁并收缩的趋势"], ans: ["A"], mark: "cross" },
  { lines: ["3. 匝数为100的线圈，0.2 s 内磁通量由 0.01 Wb 增至 0.03 Wb，", "　 感应电动势 E = ________ V。"], ans: ["10"], mark: "tick" },
  { lines: ["4. 如图，导体棒 ab 长 0.5 m，以 4 m/s 向右匀速切割磁感线，", "　 B = 0.2 T，回路总电阻 R = 2 Ω。求：(1) 感应电流大小；", "　 (2) 维持匀速运动所需外力的功率。"], ans: ["E = BLv = 0.2×0.5×4 = 0.4 V", "I = E/R = 0.2 A", "P = Fv = BIL = 0.2×0.2×0.5 = 0.02 W"], mark: "cross", score: "-4" },
  { lines: ["5. 用如图装置探究感应电流方向，开关闭合瞬间电流计指针右偏。", "　 将滑片迅速左移时，指针 ________ 偏。"], ans: ["右"], mark: "score", score: "-2" },
];

export function drawDemoPaper(): HTMLCanvasElement {
  const W = 1000, H = 1420;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  // paper with a faint grain
  g.fillStyle = "#f6f3ea"; g.fillRect(0, 0, W, H);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(120,110,90,${0.03 + rnd() * 0.04})`; g.fillRect(rnd() * W, rnd() * H, 1.2, 1.2); }
  const sans = `"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`;
  g.fillStyle = "#26282a"; g.textBaseline = "alphabetic";
  g.font = `600 34px ${sans}`; g.fillText("物理 · 第13周周测", 64, 92);
  g.font = `400 20px ${sans}`; g.fillStyle = "#55575a"; g.fillText("高二（3）班　姓名 林同学　　满分 30　　演示样本", 64, 132);
  g.fillStyle = "#26282a";
  let y = 206;
  const hand = (t: string, x: number, yy: number) => { g.save(); g.translate(x, yy); g.rotate(-0.012 + rnd() * 0.01); g.font = `500 26px ${sans}`; g.fillStyle = "#1d2b4f"; g.fillText(t, 0, 0); g.restore(); };
  const red = () => { g.strokeStyle = "#d22a2a"; g.fillStyle = "#d22a2a"; g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = 5; };
  for (const q of Q) {
    const top = y;
    g.font = `400 24px ${sans}`; g.fillStyle = "#26282a";
    for (const l of q.lines) { g.fillText(l, 64, y); y += 42; }
    y += 6;
    for (const a of q.ans) { hand(a, 110, y); y += 40; }
    const mid = (top + y) / 2 - 20;
    red();
    if (q.mark === "tick") { g.beginPath(); g.moveTo(860, mid); g.quadraticCurveTo(872, mid + 18, 884, mid + 34); g.quadraticCurveTo(905, mid - 6, 936, mid - 36); g.stroke(); }
    if (q.mark === "cross") {
      g.beginPath(); g.moveTo(856, mid - 30); g.quadraticCurveTo(888, mid + 2, 920, mid + 32); g.stroke();
      g.beginPath(); g.moveTo(918, mid - 32); g.quadraticCurveTo(886, mid, 858, mid + 30); g.stroke();
    }
    if (q.score) { g.font = `600 34px ${sans}`; g.fillText(q.score, q.mark === "cross" ? 760 : 870, mid + 14); }
    if (q.mark === "cross" && q.ans.length > 1) { g.lineWidth = 3; g.beginPath(); g.moveTo(104, y - 40 + 10); g.lineTo(560, y - 40 + 10); g.stroke(); g.font = `500 24px ${sans}`; g.fillText("P = F·v，F = BIL", 590, y - 44); }
    if (q.mark === "cross" && q.ans.length === 1) { g.font = `500 26px ${sans}`; g.fillText("D", 160, y - 40); }
    y += 52;
  }
  return c;
}
