/**
 * Letters for a sample identity (the demo, and "start from the sample"), so the mailbox shows every
 * state from the first minute: one arrived, one waiting for the student's confirmation, three on the
 * road, three reunited. Stamps come from the same smart composer real letters use.
 */
import { smart } from "./engine/compose";
import type { Letter, StampSpec, Trigger, PrintRecord } from "./model";

const D = 864e5;
const AUTO: PrintRecord = { mis: [[0, 0], [1.1, -0.7], [0, 0]], relief: 12, exposure: 1.1, wash: 1, light: [-0.5, -0.6, 0.65], auto: true };
const at = (t: number, h = 21, m = 40) => { const d = new Date(t); d.setHours(h, m, 0, 0); return d.toISOString(); };

export function sampleLetters(now = Date.now()): Letter[] {
  const mk = (i: number, title: string, body: string, sentAgo: number, trigger: Trigger, state: Letter["state"], extra: Partial<Letter> = {}, pick = 0): Letter => {
    const sentAt = at(now - sentAgo * D, 20 + (i % 3), 10 + i * 7);
    const stamp = smart({ title, body, send: sentAt, arrive: trigger.kind === "date" ? trigger.at : null })[pick] as StampSpec;
    return { id: `Lsample${i}`, title, body, sentAt, trigger, state, stamp, print: AUTO, history: [{ at: new Date(sentAt).getTime(), op: "posted", note: "寄出（示例）" }], ...extra };
  };
  return [
    mk(1, "期中前一周的我", "先把错题本从头翻一遍，再做新题。\n物理最后一道大题如果又没做完，下次先做它。考完去吃一碗清补凉。", 46, { kind: "date", at: at(now - 0.2 * D, 7, 0) }, "arrived", { arrivedAt: now - 0.2 * D }),
    mk(2, "化学实验做完那天", "记得把实验报告的数据先拍照，别像上次一样被水打湿。", 20, { kind: "event", text: "化学实验" }, "candidate", { candidate: { at: now - 3600e3, reason: "上周五的化学课在化学实验室 1 上过了" } }, 0),
    mk(3, "寒假回家的我", "车票放在书包最里层。到家先睡一觉。", 12, { kind: "date", at: at(now + 47 * D, 7, 0) }, "sealed", {}, 2),
    mk(4, "高二的我", "希望你还在早上跑步，也还在写这个本子。", 70, { kind: "date", at: at(now + 230 * D, 7, 0) }, "sealed", {}, 1),
    mk(5, "台风过去以后", "停课的那几天，把错题本整理完了吗？", 5, { kind: "event", text: "台风停课结束" }, "sealed", {}, 0),
    mk(6, "开学第一周", "新同桌好像不太爱说话，过一周再看看。", 98, { kind: "date", at: at(now - 84 * D, 7, 0) }, "reunited", { arrivedAt: now - 84 * D, postmark: [228, 230, -0.2], reply: { text: "早熟了", weight: 520, at: now - 84 * D }, reunitedAt: now - 84 * D }, 1),
    mk(7, "第一次晚修", "九点半的时候，宿舍楼的灯会一起亮。", 91, { kind: "date", at: at(now - 60 * D, 7, 0) }, "reunited", { arrivedAt: now - 60 * D, postmark: [232, 226, 0.1], reunitedAt: now - 60 * D }, 0),
    mk(8, "运动会之后", "800 米跑完别马上坐下。", 40, { kind: "date", at: at(now - 26 * D, 7, 0) }, "reunited", { arrivedAt: now - 26 * D, postmark: [224, 236, -0.3], reply: { text: "跑完了", weight: 700, at: now - 26 * D }, reunitedAt: now - 25 * D }, 2),
  ];
}
