/**
 * Round 5 · a new boundary test set ("Boundary-N"). Written in this thread before the round-5 model was trained,
 * then sealed (results/boundary-new-seal.json). It is NOT an independent blind set: the author also wrote the
 * training generator, so it measures this round's aims, not unbiased accuracy. Challenge sets 4-A and 4-B are
 * regression sets only. Nothing here is used for training or for choosing a threshold.
 *
 * One message per line. Each unit ends with a tag (as in hand4.mjs):
 *   #ih homework  #ie exam  #id deadline  #ib bring  #iv event  #in notice   (#i: kind not scored)
 *   #a detail of the item before   #n nothing to do   #e exemption   #c cancel   #r reschedule   #x retract   #m amend
 * ⏎ stands for a line break inside the message. Base time: Sun 2026-11-29 20:00 Asia/Shanghai.
 */
const RAW = `
周一早上7点10分到班#in 带好物理练习册#ib
明天6点40到校#in 早饭在教室吃#a
化学方程式默写三遍#ih生物填空题写完#ih历史不用写#n
数学卷子订正#ih 英语背U4单词#ih 语文没作业#n
周三交生物实验报告#ih⏎周四交化学周练#ih
明天体育课测800米#ie⏎别穿板鞋#a
带三角板#ib/带量角器#ib/草稿纸学校发#n
英语听写U6#ie+语文默写离骚#ie
地理图册第九页填完#ih😂政治没有#n
历史 quiz 周二第三节#ie 范围是第四单元#a
周五ddl交选课表#id 填错了找班长改#a
Physics lab report周四交#ih 两人一组#a
明晚之前把研学心得发邮箱#ih 文件名写学号加姓名#a
周二下午拍毕业照#iv 穿正装#a 女生可以化淡妆#n
今晚不上晚自习#n 明天正常上课#n
计算器明天不用带了#n 尺子还是要带#ib
明天带水彩笔#ib调色盘就不用了#n
班费这周五前交齐#id 已经交了的不用管#e
请假的同学不用参加周日的模考#e
周四大课间跑操取消#c 改成班级拔河#iv
英语周测挪到周三#r
上面说错了 是周二不是周三#m
刚才那条撤回 发错群了#x
后天上午第二节在多媒体教室上物理#in
期中家长会周六下午两点#iv 地点在各班教室#a
数学课代表下课来拿卷子#in
团员明天中午12点半在团委办公室开会#iv
哈哈哈哈你们作业写完没#n
有人知道物理作业是哪几页吗#n
听说下周要换座位#n
如果周六下雨春游就延期#n
我刚交完数学作业#n
周一前交英语作文#ih 不少于120词#a 手写#a
语文：周记一篇#ih⏎数学：课时练P33#ih⏎英语：报纸第二版#ih
明天上午考语文#ie下午考数学#ie
明天上午考语文#ie 下午考数学#ie
今天下午放学后大扫除#iv 值日生留下#a
明天早上升旗仪式#iv 穿校服#a 戴团徽#a
物理作业 课本P56 1-5题#ih
周日晚上六点半前返校#in 记得带下周的生活费#ib
英语老师说明天早读听写#ie 没过的中午重听#a
这周的周记不用交了#c
数学练习册42页到48页#ih 周三收#a
信息课带U盘#ib 把上周的作业拷进去#a
生物小测成绩出来了#n 不及格的周五前订正#ih
运动会报名表周二前交给体委#id 每人最多报两项#a
下周一体检#iv 早上不要吃早饭#a
明天降温#n 大家多穿点#n
今晚8点前在问卷星填健康表#id
明天交政治作业#ih顺便把上次的试卷带来#ib
化学竞赛的同学周六去实验室#iv 其他人正常上课#n
语文作文 周四交 800字以上#ih
明天10点在报告厅听讲座#iv 带笔记本#ib
周五英语演讲比赛#iv 每班两人#a 名单今晚报给我#id
地理作业做完的拍照发群里#ih 没做完的明天补#a
音乐课改在下午第一节#r
今天的作业：数学一张卷#ih 物理一张卷#ih
明天带户口本复印件#ib 交给生活委员#a 没带的后天补交#a
周四下午第二节课后开家长会#iv 学生正常放学#n
英语报纸不用做反面#n
`;
const ROLE = { i: "item", a: "attach", n: "none", c: "cancel", r: "reschedule", x: "retract", m: "amend", e: "exempt" };
const KIND = { h: "homework", e: "exam", d: "deadline", b: "bring", v: "event", n: "notice" };
export const NOW = "2026-11-29T20:00";

/** messages with their units: { id, text, units: [{ text, role, kind?, s, e }] } */
export function boundaryNew() {
  return RAW.trim().split("\n").map((line, k) => {
    const units = [];
    let text = "";
    for (const m of line.matchAll(/([^#]+)#(?:(i)([hedbvn])?|([ancrxme]))/g)) {
      const seg = m[1].replace(/⏎/g, "\n");
      const lead = seg.length - seg.replace(/^[\s，,；;。：:、/+😂]+/u, "").length;
      const body = seg.slice(lead).replace(/[\s，,；;。：:、/+]+$/, "");
      const s = text.length + lead;
      text += seg;
      const tag = m[2] || m[4];
      const u = { text: body, role: ROLE[tag], s, e: s + body.length };
      if (tag === "i" && m[3]) u.kind = KIND[m[3]];
      units.push(u);
    }
    return { id: `N${String(k + 1).padStart(2, "0")}`, text, units };
  });
}
