/**
 * 我 · who you are this semester, and how the product should behave for you. The settings are
 * real: 动态强度 drives the one global clock (0 lands everything instantly), the theme writes
 * the token set, and the teacher switch changes the accent and the rail.
 */
import { useStore, setState, type Theme } from "../app/store";
import { go } from "../app/router";
import { STUDENT, TEACHER, GROWTH } from "../data/demo";
import { teachingWeek } from "../app/time";
import { PageHead } from "../ui/PageHead";
import { Section } from "../ui/Section";
import { Demo, Segmented, Slider, Switch, Icon } from "../ui/controls";
import { ThemeToggle } from "../ui/ThemeToggle";
import { IdentityPanel } from "../identity/IdentityPanel";
import { HaizNative, isNative } from "../platform/native";
import { useEffect, useState } from "react";
import { HaizUpdater } from "../platform/native";
import "./pages.css";

const WEEKS = 20;
const level = (v: number) => (v < 0.04 ? "静止" : v < 0.45 ? "克制" : v < 0.9 ? "柔和" : "完整");

export function Me({ phone }: { phone: boolean }) {
  const theme = useStore((s) => s.theme);
  const intensity = useStore((s) => s.intensity);
  const notify = useStore((s) => s.notify);
  const role = useStore((s) => s.role);
  const compact = useStore((s) => s.railCompact);
  const tasks = useStore((s) => s.tasks);
  const items = useStore((s) => s.items);
  const keyboard = useStore((s) => s.keyboard);
  const perf = useStore((s) => s.perfPanel);
  const daylight = useStore((s) => s.daylight);
  const sound = useStore((s) => s.sound);
  const [ver, setVer] = useState<string>(__APP_VERSION__);
  useEffect(() => { if (isNative()) HaizUpdater.installed().then((v) => setVer(`${v.versionName}（${v.versionCode}）`)).catch(() => {}); }, []);
  const wk = Math.min(WEEKS, teachingWeek());
  const teacher = role === "teacher";
  return (
    <div className="me">
      <PageHead title={teacher ? TEACHER.name : STUDENT.name}
        sub={<>{teacher ? `${TEACHER.subject} · ${TEACHER.classes.join("、")}` : [STUDENT.cls, STUDENT.no && `学号 ${STUDENT.no}`].filter(Boolean).join(" · ") || "学生"}</>} />

      <div className="me-top" data-rv>
        <SemesterLine week={wk} />
        <p className="me-lede">
          做完 <button type="button" className="me-num" onClick={(e) => go("growth", e.currentTarget)}><b className="t-num">{items.filter((i) => i.status === "done" || i.status === "archived").length}</b> 件事</button>，
          还有 <button type="button" className="me-num" onClick={(e) => go("today", e.currentTarget)}><b className="t-num">{items.filter((i) => i.status === "active" && (i.when?.deadline || i.kind === "homework")).length}</b> 项没做</button>，
          这周专注 <button type="button" className="me-num" onClick={(e) => go("growth", e.currentTarget)}><b className="t-num">{GROWTH.focus.slice(0, (new Date().getDay() + 6) % 7 + 1).reduce((a, b) => a + b, 0)}</b> 分钟</button> <Demo />
        </p>
      </div>

      <Section title="校园身份">
        <IdentityPanel />
      </Section>

      <Section title="设置">
        <div className="set">
          <Row t="明暗" d="浅色或深色">
            <ThemeToggle />
          </Row>
          <Row t="跟随系统" d="随系统的深浅色切换">
            <Switch checked={theme === "system"} onChange={(v) => setState({ theme: v ? "system" : (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") as Theme })} label="跟随系统" />
          </Row>
          <Row t="键盘" d={<>HAIZ 键盘：拼音（RIME 引擎）、英文、数字与符号、语音；也可以换回手机自己的输入法{isNative() ? "，长按键盘上的「中/英」可打开系统输入法列表" : ""}</>}>
            <Segmented<"haiz" | "system"> value={keyboard} onChange={(v) => setState({ keyboard: v })} size="sm" label="键盘"
              options={[{ id: "haiz", label: "HAIZ 键盘" }, { id: "system", label: "系统输入法" }]} />
          </Row>
          <Row t="动态强度" d={<>调到 0 时不播放动效，等同系统的「减少动态效果」。当前：<b>{level(intensity)}</b></>} wide>
            <div className="set-slider"><Slider value={intensity} min={0} max={1} step={0.01} onChange={(v) => setState({ intensity: Math.round(v * 100) / 100 })} format={(v) => level(v)} label="动态强度" /></div>
          </Row>
          <Row t="纸色随日光" d="浅色外观下，纸色按海口此刻的太阳高度变化：清晨偏暖，正午最白，傍晚偏琥珀">
            <Switch checked={daylight} onChange={(v) => setState({ daylight: v })} label="纸色随日光" />
          </Row>
          <Row t="声音与振动" d="完成、确认和寄信时的轻声与短振动">
            <Switch checked={sound} onChange={(v) => setState({ sound: v })} label="声音与振动" />
          </Row>
          <Row t="通知提醒" d="新通知到达时，顶栏的铃摆动一次">
            <Switch checked={notify} onChange={(v) => setState({ notify: v })} label="通知提醒" />
          </Row>
          {!phone && (
            <Row t="紧凑侧栏" d="侧栏只显示图标，悬停时显示名称">
              <Switch checked={compact} onChange={(v) => setState({ railCompact: v })} label="紧凑侧栏" />
            </Row>
          )}
          <Row t="班群通知接入" d="收件：从选定的班群里识别作业、考试、活动与截止，确认后进入待办与日程。默认关闭，只在本机处理">
            <button type="button" className="set-btn" onClick={(e) => go("inbox", e.currentTarget)}>打开收件</button>
          </Row>
          <Row t="班级空间" d="加入老师的班级：发布的通知、作业和调课进入收件，确认后同步到待办与日程；修改和撤回会同步。目前是本机模拟服务器">
            <button type="button" className="set-btn" onClick={(e) => go("class", e.currentTarget)}>打开</button>
          </Row>
          <Row t="智能与资源" d="规则引擎内置；文字识别、轻量理解是可选资源包，看过大小再下载。也可以在这里试一条通知、编辑校园词典、看测评和导出诊断">
            <button type="button" className="set-btn" onClick={(e) => go("intel", e.currentTarget)}>打开</button>
          </Row>
          <Row t="版本与更新" d={__FLAVOR__ === "afterword" ? <>当前 {ver}。这是单独安装的「下文」实验版，数据与正式版 HAIZ 分开，不自动更新；可以用「导出备份 / 导入备份」把身份带过来</> : <>当前 {ver}。新版本从 GitHub Releases 下载，校验签名与 SHA-256 后覆盖安装，身份与数据全部保留</>}>
            <button type="button" className="set-btn" onClick={() => setState({ updateOpen: true })}>检查更新</button>
          </Row>
          <Row t="性能面板" d="开发者用：帧率、帧时、长任务、掉帧、内存与温控，可导出报告">
            <Switch checked={perf} onChange={(v) => setState({ perfPanel: v })} label="性能面板" />
          </Row>
          {isNative() && <Row t="输入法列表" d="打开系统的输入法选择器">
            <button type="button" className="set-btn" onClick={() => void HaizNative.pickInputMethod()}>选择</button>
          </Row>}
          <Row t="教师身份" d="切换后出现教师工作台">
            <Switch checked={teacher} onChange={(v) => { setState({ role: v ? "teacher" : "student" }); if (v) go("teacher"); }} label="教师身份" />
          </Row>
        </div>
      </Section>

      <Section title="关于这个原型">
        <ul className="about">
          <li>
            <a className="about-row" href="https://haiz.space/" target="_blank" rel="noopener">
              <Icon kind="campus" size={20} /><span><b>HAIZ 主站</b><small>校园模型、年轮、入画与实验册的完整版本</small></span><i>↗</i>
            </a>
          </li>
        </ul>
        <div className="credits">
          <p><b>真实的部分</b>校园建筑平面与说明（HAIZ 校园模型，依据海南中学官网资料与实测平面）；校园照片（海南中学官网与 HAIZ 项目实拍，逐张注明）；年轮的逐日天气（ERA5 再分析，经 Open-Meteo，CC BY 4.0）；入画的渲染与绘画（HAIZ painted-lab）。</p>
          <p><b>演示的部分</b>学生与教师身份、课表、待办、通知正文、社团活动、笔记、成长数据。界面中凡是这类内容，都带有 <Demo /> 标记</p>
          <p className="ink-3">HAIZ Native · 基于 Experiment 006 · 非官方作品，与海南中学无隶属关系。拼音引擎 librime（BSD-3）/ jsh_rime（Apache-2.0）。</p>
        </div>
      </Section>
    </div>
  );
}

function Row({ t, d, children, wide }: { t: string; d: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={"set-row" + (wide ? " set-row--wide" : "")}>
      <div className="set-l"><b>{t}</b><span>{d}</span></div>
      <div className="set-c">{children}</div>
    </div>
  );
}

/** the semester as a datum: twenty weeks on an arc, the one lit mark is this week */
/** the semester as a ruler of weeks: where you are on it, and where the mid-term falls */
function SemesterLine({ week }: { week: number }) {
  return (
    <figure className="semline" aria-label={`本学期第 ${week} 周，共 ${WEEKS} 周，期中在第 10 周`}>
      <figcaption><span>第 <b className="t-num">{week}</b> 周</span><small>共 {WEEKS} 周 · 期中第 10 周</small></figcaption>
      <span className="semline-r" aria-hidden="true">
        {Array.from({ length: WEEKS }, (_, i) => <i key={i} className={(i < week ? "is-past" : "") + (i === week - 1 ? " is-now" : "") + (i === 9 ? " is-mid" : "")} />)}
      </span>
    </figure>
  );
}
