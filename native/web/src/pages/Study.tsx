import {Finder} from '../refraction/Navigation'
import {Segmented} from '../ui/controls'
import {GlassAccordion,GlassAccordionItem,GlassAccordionTrigger,GlassAccordionContent} from '@/components/liquid-glass/glass-accordion'
import { useState } from "react";
import { setState, startFocus } from "../app/store";
import { go } from "../app/router";
import { NOTES, LABS } from "../data/demo";
import { nextCourse } from "../app/time";
import { PageHead } from "../ui/PageHead";
import { Section } from "../ui/Section";
import { Button, Chip, Demo, Icon } from "../ui/controls";
import { Pendulum, MagnetCoil, Lens } from "./labs";
import { StudySlips, useDueSlips } from "./Mistakes";
import { StudyDesk } from "./StudyDesk";
import { useLearning } from "../learning/store";
import "./desk.css";
import "./pages.css";

const SUBJECTS = ["全部", "语文", "数学", "英语", "物理", "化学", "生物", "历史"];

export function Study({ phone }: { phone: boolean }) {
  const [sub, setSub] = useState("全部");
  // a live experiment is a second focal point: it waits until one is picked
  const [lab, setLab] = useState<string | null>(null);
  const notes = NOTES.filter((n) => sub === "全部" || n.subject === sub);
  const n = nextCourse();
  const due = useDueSlips();
  // Substance: when the desk shows this lesson, "上次停在" lives in the desk (one place per topic)
  const hasDesk = useLearning().length > 0;
  const counts = NOTES.reduce<Record<string, number>>((a, m) => ((a[m.subject] = (a[m.subject] ?? 0) + 1), a), {});
  return (
    <div className="study">
      <PageHead title="学习"
        sub={<>{n.now ? "这节" : n.label.startsWith("明天") ? "明天第一节" : "下一节"} <b>{n.course.subject}</b>　{n.course.topic}</>}
        aside={!phone && <Button kind="pri" icon="focus" onClick={() => { startFocus(25, "预习"); go("focus"); }}>预习 25 分钟</Button>} />

      <div className="rf-study"><Finder/></div>{!hasDesk && <div className="study-relay" data-rv>
        <div className="relay-l">
          <span className="relay-k">上次停在</span>
          <b className="relay-t">楞次定律 第 2 页</b>
          <span className="t-meta">昨晚 21:40，“增反减同”的例题 3 <Demo /></span>
        </div>
        <div className="relay-bar" aria-label="进度 2/3"><i style={{ width: "62%" }} /></div>
        <Button kind="sec" icon="relay" onClick={(e) => setState({ inspector: { kind: "note", id: "m1", from: e.currentTarget.getBoundingClientRect() } })}>继续</Button>
      </div>}

      <StudyDesk dueSlips={due} openLab={(sim) => { const l = LABS.find((x) => x.kind === sim); if (l) { setLab(l.id); setTimeout(() => document.querySelector(".labs")?.scrollIntoView({ behavior: "smooth", block: "center" }), 60); } }} />

      <StudySlips />

      <Section title="笔记" action={<span className="t-meta">{notes.length} 篇</span>}>
        <Segmented label="按学科筛选" value={sub} onChange={setSub} options={SUBJECTS.filter(s=>s==="全部"||counts[s]).map(id=>({id,label:id}))}/>
<GlassAccordion variant="tiles">{notes.map(m=><GlassAccordionItem key={m.id} value={m.id}><GlassAccordionTrigger>{m.subject}　{m.title}</GlassAccordionTrigger><GlassAccordionContent><p>{m.excerpt}</p><small>{m.when} · {m.pages} 页</small><Button onClick={e=>setState({inspector:{kind:'note',id:m.id,from:e.currentTarget.getBoundingClientRect()}})}>阅读笔记</Button></GlassAccordionContent></GlassAccordionItem>)}</GlassAccordion>
</Section>

      <Section title="交互实验册" action={<a className="link" href="https://haiz.space/lab/" target="_blank" rel="noopener">主站完整实验册 ↗</a>}>
        <div className={"labs" + (lab ? "" : " is-closed")}>
          <div className="labs-tabs" role="tablist">
            {LABS.map((l) => (
              <button key={l.id} type="button" role="tab" aria-selected={lab === l.id} className={"labs-tab" + (lab === l.id ? " is-on" : "")} onClick={() => setLab(lab === l.id ? null : l.id)}>
                <Icon kind="lab" size={18} active={lab === l.id} />
                <span><b>{l.title}</b><small>{l.desc}</small></span>
              </button>
            ))}
          </div>
          {lab && <div className="labs-stage">
            {lab === "l1" && <Pendulum />}
            {lab === "l2" && <MagnetCoil />}
            {lab === "l3" && <Lens />}
          </div>}
        </div>
      </Section>
    </div>
  );
}
