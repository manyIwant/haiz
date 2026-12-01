/**
 * Round 4 · hand-written, clause-labelled training messages in more voices (training only; never a blind set).
 * Written for wording variety, from scenarios chosen without reading blind set 3: parents' groups, terse
 * teacher posts, student slang, voice-to-text with no punctuation, English and pinyin mixed in, emoji,
 * long formal notices, numbered lists, typos, conditions ("如果…就…"), implied things to do ("要用到计算器"),
 * negation and exemptions, and follow-ups that point at an earlier message ("那张表", "上面说的").
 * Tags as in hand3.mjs; an item tag may carry its kind:
 *   #ih homework  #ie exam  #id deadline  #ib bring  #iv event  #in notice  (#i alone: kind from Core's rules)
 *   #a attach  #n none  #r reschedule  #c cancel  #x retract  #m amend  #e exempt
 */
const RAW = `
各位家长晚上好#n，请督促孩子今晚完成数学口算本第20页#ih，明早交给数学老师#a
家长们辛苦了#n，周五下午四点前在小程序上填写寒假安全承诺书#id，没填的明天我会单独提醒#n
麻烦家长周四给孩子准备一件白色T恤#ib，运动会开幕式要用#a
各位家长，本周六上午九点线上家长会#iv，腾讯会议号稍后发#a
孩子们明天春游#iv，早上七点半在学校门口集合#a，自带午餐和水#a
家长您好#n，下周一请带户口本复印件到学校#ib，用于学籍核对#a
请家长签字确认期中成绩单#id，周三带回#a
今天孩子表现都很棒#n，给大家点赞👍#n
有家长问校服什么时候发#n，目前还没到货#n
谢谢老师#n
收到收到#n
好的谢谢老师辛苦了#n
老师请问明天要带饭吗#n
我家孩子今天发烧请假一天#n
数学 P32-33#ih
英语 抄单词 U5 每个三遍#ih
语文 背诵 出师表 明天抽查#ih
物理 卷子#ih 化学 无#n
今晚作业 语文一张卷 数学课时练 英语听力#ih
明天考数学#ie 带尺子#a
周四化学测#ie
交作文#ih
物理笔记周三查#ih
早读改七点#in
今天谁值日#n
兄弟们明天体育课测一千米😭#ie
家人们谁懂啊明天要交三篇周记#ih
救命 化学实验报告明天就要交了#ih
有没有人知道数学作业是哪几页#n
笑死 老班说周五不放学要补课#n
啊啊啊啊月考成绩出了#n
冲鸭#n
明天下雨的话跑操取消吗#n
我也不知道#n
同学们注意一下明天上午第三节课是英语听力考试大家记得带耳机还有考完要把答题卡交给课代表#ie
明天下午两点半在大礼堂开年级大会要求穿校服不要迟到#iv
那个周五之前要把社会实践报告交上来字数不少于一千五#ih
今天晚上回去把第三单元的单词背一下明天早上听写#ih
下周二全年级去科技馆参观大家带好学生证#iv
Please finish the English workbook Unit 6#ih by Friday#a
English quiz on Wednesday#ie, covering Units 3-4#a
明天带 calculator#ib
周三之前交 essay 给 Ms. Wang#ih
PE课换到 gym 上#r
今天的 homework 是 P56 全部#ih
数学 test 改到下周一#r
请大家 check 一下自己的邮箱#n
mingtian dai zhizhang#ib
【教务处通知】根据学校工作安排#n，本学期期末考试定于1月18日至20日举行#ie，请各位同学合理安排复习时间#n
【德育处】为进一步加强校园安全管理#n，自下周一起#n，学生进出校门须佩戴校牌#in，未佩戴者一律登记#a
【团委通知】请各班团支书于本周四中午12:30到团委办公室领取团员证#iv，逾期不候#a
【年级组】经研究决定#n，下周三下午进行高二年级拔河比赛#iv，每班出男女生各十人#a，周一前将名单报给体育老师#id
关于开展垃圾分类主题手抄报评比的通知#n：各班每人完成一份A3手抄报#ih，下周五前交给宣传委员#a，优秀作品将在橱窗展出#n
各位同学#n：为迎接市级督导检查#n，本周四下午第七节全校大扫除#iv，各班按卫生区分工执行#a
【温馨提醒】近期流感高发#n，请同学们勤洗手、多通风#n，如有发热请及时就医并向班主任报备#n
1、周一交政治小论文#ih 2、周二上午第一节生物小测#ie 3、周三下午社团活动照常#n
①带红领巾#ib ②穿运动鞋#ib ③周五下午家长开放日#iv
一、本周五前缴纳校服费#id；二、下周一升旗仪式请穿冬季校服#ib；三、周三晚自习改为班会#in
（1）英语作文#ih（2）数学错题本#ih（3）物理预习第六章#ih
明天要用到圆规和量角器#ib
下节课在实验室上#in
周五的讲座需要做笔记#a
今晚的作业明天第一节课收#a
数学老师说明天可能会抽查#n
后天就期中考了大家抓紧复习#n
数学卷子写在卷子上就行不用抄题#m
如果明天下雨#n，开幕式就改到体育馆举行#r
要是作文写不完#n，周一前交也行#r
下雨的话体育课在教室上自习#n
天气好的话周六去郊游#n
如果有同学需要补考#n，请周三前找教务处报名#id
有意向参加辩论赛的同学周五前报名#id
想去的同学可以找我报名#n
不想参加的同学可以留在教室自习#n
不是明天#n，是后天交#r
不用带水杯了#c
作业不是第五页#m，是第十五页#m
考试不在本班考#m，在302教室#m
别忘了明天交钱#id
不准带手机进考场#a
明天不上课但要到校参加活动#iv
没交的同学抓紧交#n
上周没交实验报告的同学今天放学前补交#id
已经体检过的同学不用再去#e
昨天交过照片的同学不用重新交#e
住校生不用参加这次晚点名#e
有课外班的同学可以不留下来#e
免考的同学周四下午正常上课#e
竞赛队员这周的作业可以晚交#e
初三毕业班不参加本次运动会#e
那张表周五之前交给我#m
上面说的报名表#m，记得写联系电话#m
刚才发的通知里时间写错了#m，应该是下午三点#m
接上条#m，地点在二楼会议室#m
关于明天的考试#m，考试时间延长二十分钟#m
还是那个实践报告#m，要加盖社区公章#m
昨天说的家长会#m，改成线上开#r
大家注意#n，之前说的周三体测推迟到周五#r
运动会因天气原因顺延一周#r
原定本周的家长会延后#r，具体时间另行通知#n
期末考试时间提前一周#r
英语演讲比赛改期#r，时间待定#n
周四的研学因故取消#c
今天下午的社团活动不搞了#c
数学周练这周停一次#c
明天早读不用来了#c
晚自习暂停#c，大家在宿舍自习#n
本周末的补课取消#c，大家好好休息#n
抱歉刚才发错班级群了#x
撤回一条#x
上面那条不算#x
请忽略上一条通知#x
不好意思大家，上一条是给另外一个班的#x
@全体成员 周日晚八点前返校#in
@所有人 明天穿正装#ib
@所有人 收一下周记#ih
@所有人 体检表今天必须交#id
@全体 下周一模拟考#ie
大家好呀#n，明天周三#n，下午最后一节去操场拍毕业照#iv，女生可以化淡妆#n
宝子们明天记得带美术工具#ib，美术课要画水彩#a
明天美术课#n
同学们好#n，本周作业量比较大#n，请合理安排时间#n
又要考试了#n
我们班这次月考年级第二#n，继续加油#n
期中考试的成绩已经发到大家的邮箱#n，请注意查收#n
关于下学期分班的事情#n，学校还没有最终决定#n
据说下周要换座位#n
周一可能要考试#n
考试范围我还没问#n
今天的作业我还没想好#n
晚上我再通知作业#n
数学作业等下发#n
这周没作业哦#n
作业：无#n
今天不留作业#n
明天正常上课#n
周六照常补课#n
课表不变#n
地理作业写练习册第三十五到三十七页#ih，周四交#a
历史第四单元知识点背熟#ih，下周一默写#ie
生物书P78的思考题写在本子上#ih
政治课本第二框题划重点#ih
信息课的作品今天晚上十点前发到老师邮箱#ih
音乐课要带竖笛#ib
美术作业是一幅风景画#ih，下周美术课交#a
劳动课每人带一把小铲子#ib
体育课考跳绳#ie，一分钟一百八及格#a
心理课在心理活动室上#in
各位同学明晚七点在线观看消防安全教育直播#iv，看完截图发群里#a
周日下午三点学校开放日#iv，欢迎家长参观#n
下周一上午第二节全校学生在操场集合进行防震演练#iv
今晚宿舍查寝#n
明天早上六点半起床跑操#in
周五下午三点半放学#in，周日晚上六点前返校#in
寒假从1月25日开始放#in，2月20日返校报到#iv
下周四校园开放日暂停一天课#in
高一新生周三下午在报告厅开入学教育大会#iv
`;
const ROLE = { i: "item", a: "attach", n: "none", c: "cancel", r: "reschedule", x: "retract", m: "amend", e: "exempt" };
const KIND = { h: "homework", e: "exam", d: "deadline", b: "bring", v: "event", n: "notice" };

export function hand4() {
  return RAW.trim().split("\n").map((line, k) => {
    const clauses = [];
    let text = "";
    for (const m of line.matchAll(/([^#]+)#(?:(i)([hedbvn])?|([ancrxme]))/g)) {
      const seg = m[1];
      const lead = seg.length - seg.replace(/^[\s，,；;。：:、]+/, "").length;
      text += seg;
      const tag = m[2] || m[4];
      const c = { text: seg.slice(lead).replace(/[\s，,；;。：:、]+$/, ""), role: ROLE[tag] };
      if (tag === "i" && m[3]) c.kind = KIND[m[3]];
      clauses.push(c);
    }
    return { id: `h4-${k}`, source: "hand4", text, clauses };
  });
}
