import {GlassButton} from '@/components/liquid-glass'
/**
 * 我 · who you are this semester, and how the product should behave for you. The settings are
 * real: 动态强度 drives the one global clock (0 lands everything instantly), the theme writes
 * the token set, and the teacher switch changes the accent and the rail.
 */
import { useStore, setState, type Theme } from "../app/store";
import { go } from "../app/router";
import { STUDENT, TEACHER, weekSoFar } from "../data/demo";
import { doneToday } from "../domain/ops";
import { teachingWeek, now as clockNow } from "../app/time";
import { WEEKS, midtermWeek } from "../afterword/YearDial";
import { PageHead } from "../ui/PageHead";
import { Section } from "../ui/Section";
import { Demo, Segmented, Slider, Switch, Icon } from "../ui/controls";
import { ThemeToggle } from "../ui/ThemeToggle";
import { IdentityPanel } from "../identity/IdentityPanel";
import { HaizNative, isNative } from "../platform/native";
import { useEffect, useState } from "react";
import { HaizUpdater } from "../platform/native";
import "./pages.css";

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
        <SemesterLine week={wk} mid={midtermWeek(items)} />
        <ul className="facts me-facts">
          <li><button type="button" className="fact" onClick={(e) => go("growth", e.currentTarget)}><span className="fact-l">做完</span><span className="fact-v"><b className="t-num">{items.filter((i) => i.status === "done" || i.status === "archived").length}</b> 件</span></button></li>
          <li><button type="button" className="fact" onClick={(e) => go("today", e.currentTarget)}><span className="fact-l">还没做</span><span className="fact-v"><b className="t-num">{items.filter((i) => i.status === "active" && (i.when?.deadline || i.kind === "homework")).length}</b> 项</span></button></li>
          <li><button type="button" className="fact" onClick={(e) => go("growth", e.currentTarget)}><span className="fact-l">这周专注 <Demo /></span><span className="fact-v"><b className="t-num">{weekSoFar("focus", clockNow(), doneToday(items, clockNow())).reduce<number>((a, b) => a + (b ?? 0), 0)}</b> 分钟</span></button></li>
        </ul>
      </div>

      <Section title="校园身份">
        <IdentityPanel />
      </Section>

      <Section title="设置">
        <div className="set">
          <Row t="明暗">
            <ThemeToggle />
          </Row>
          <Row t="跟随系统">
            <Switch checked={theme === "system"} onChange={(v) => setState({ theme: v ? "system" : (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") as Theme })} label="跟随系统" />
          </Row>
          <Row t="键盘" d={isNative() ? "长按「中/英」可打开系统输入法列表" : undefined}>
            <Segmented<"haiz" | "system"> value={keyboard} onChange={(v) => setState({ keyboard: v })} size="sm" label="键盘"
              options={[{ id: "haiz", label: "HAIZ 键盘" }, { id: "system", label: "系统输入法" }]} />
          </Row>
          <Row t="动态强度" d="调到 0 等同系统的「减少动态效果」" wide>
            <div className="set-slider"><Slider value={intensity} min={0} max={1} step={0.01} onChange={(v) => setState({ intensity: Math.round(v * 100) / 100 })} format={(v) => level(v)} label="动态强度" /></div>
          </Row>
          <Row t="纸色随日光" d="清晨偏暖，正午最白，傍晚偏琥珀">
            <Switch checked={daylight} onChange={(v) => setState({ daylight: v })} label="纸色随日光" />
          </Row>
          <Row t="声音与振动">
            <Switch checked={sound} onChange={(v) => setState({ sound: v })} label="声音与振动" />
          </Row>
          <Row t="通知提醒" d="新通知到达时，铃摆动一次">
            <Switch checked={notify} onChange={(v) => setState({ notify: v })} label="通知提醒" />
          </Row>
          {!phone && (
            <Row t="紧凑侧栏">
              <Switch checked={compact} onChange={(v) => setState({ railCompact: v })} label="紧凑侧栏" />
            </Row>
          )}
        </div>
      </Section>

      <Section title="接入">
        <div className="set">
          <Row t="班群通知接入" d="默认关闭，只在本机处理">
            <GlassButton size="sm" onClick={(e) => go("inbox", e.currentTarget)}>打开收件</GlassButton>
          </Row>
          <Row t="班级空间" d="老师发布的内容进入收件，确认后才加入。目前是本机模拟服务器">
            <GlassButton size="sm" onClick={(e) => go("class", e.currentTarget)}>打开</GlassButton>
          </Row>
        </div>
      </Section>

      <details className="me-adv">
      <summary>高级与关于</summary>
      <Section title="高级">
        <div className="set">
          <Row t="智能与资源" d="识别引擎、资源包、校园词典与诊断">
            <GlassButton size="sm" onClick={(e) => go("intel", e.currentTarget)}>打开</GlassButton>
          </Row>
          <Row t="折光 · 组件试验台" d="拖动、折射、波前与帧率"><GlassButton size="sm" onClick={()=>location.assign("./glass.html")}>打开</GlassButton></Row>
          {__FLAVOR__ === "refraction" && <Row t="设计实验室" d="玻璃三档、日程捏合、可抛掷面板、展开与收回">
            <GlassButton size="sm" onClick={(e) => go("lab", e.currentTarget)}>打开</GlassButton>
          </Row>}
          <Row t="版本与更新" d={__FLAVOR__ === "refraction" ? <>{ver} · 实验版，数据与正式版分开，不自动更新</> : <>{ver}</>}>
            <GlassButton size="sm" onClick={() => setState({ updateOpen: true })}>检查更新</GlassButton>
          </Row>
          <Row t="性能面板" d="帧率、长任务与内存">
            <Switch checked={perf} onChange={(v) => setState({ perfPanel: v })} label="性能面板" />
          </Row>
          {isNative() && <Row t="输入法列表">
            <GlassButton size="sm" onClick={() => void HaizNative.pickInputMethod()}>选择</GlassButton>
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
      </details>
    </div>
  );
}

function Row({ t, d, children, wide }: { t: string; d?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={"set-row" + (wide ? " set-row--wide" : "")}>
      <div className="set-l"><b>{t}</b><span>{d}</span></div>
      <div className="set-c">{children}</div>
    </div>
  );
}

/** the semester as a ruler of weeks: where you are on it, and where the mid-term falls */
function SemesterLine({ week, mid }: { week: number; mid: number | null }) {
  return (
    <figure className="semline" aria-label={`本学期第 ${week} 周，共 ${WEEKS} 周${mid ? `，期中在第 ${mid} 周` : ""}`}>
      <figcaption><span>第 <b className="t-num">{week}</b> 周</span><small>共 {WEEKS} 周{mid ? `，期中在第 ${mid} 周` : ""}</small></figcaption>
      <span className="semline-r" aria-hidden="true">
        {Array.from({ length: WEEKS }, (_, i) => <i key={i} className={(i < week ? "is-past" : "") + (i === week - 1 ? " is-now" : "") + (mid && i === mid - 1 ? " is-mid" : "")} />)}
      </span>
    </figure>
  );
}
