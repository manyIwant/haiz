/**
 * Substance · 学习页的「这节课」工作台.
 *
 * Organised by what is being learnt (a topic), not by feature: one lesson's notes, the ideas taken from
 * them, the slips to redo, the questions to practise and the experiment to try sit in one place, in
 * the order a student lives them. Each step is a fact (count + one word); an empty step says what is
 * missing instead of hiding. Ideas HAIZ only inferred are drawn as guesses (dashed, ?) and say where
 * they came from; the student keeps or puts them away, and nothing inferred counts until kept.
 */
import { useEffect, useState } from "react";
import { setState } from "../app/store";
import { go } from "../app/router";
import { NOTES } from "../data/demo";
import { Demo } from "../ui/controls";
import { SealMark, type Seal } from "../afterword/certainty";
import { desks, LOOP, type ConceptObject, type LearningObject } from "../learning/contract";
import { receive, keep, putAway, sourceOf, useLearning } from "../learning/store";
import { DEMO_LEARNING, DEMO_SOURCES } from "../learning/demo";

const SEAL: Record<LearningObject["origin"], Seal> = { teacher: "师", me: "我", inferred: "转" };
let seeded = false;

export function StudyDesk({ dueSlips, openLab }: { dueSlips: number; openLab: (sim: string) => void }) {
  useEffect(() => {
    // the sample identity gets the sample lesson; a real one waits for Intelligence
    if (!seeded && NOTES.some((n) => n.id === "m1")) { seeded = true; receive(DEMO_LEARNING, DEMO_SOURCES); }
  }, []);
  const all = useLearning();
  const [why, setWhy] = useState<string | null>(null);
  const d = desks(all)[0];
  if (!d) return null;
  const of = (k: string) => d.objs.filter((o) => o.kind === k);
  const concepts = of("concept") as ConceptObject[];
  const n = (k: string) => (k === "slip" ? dueSlips : of(k).length);
  const unit: Record<string, string> = { note: "篇", concept: "点", slip: "道", practice: "道", courseware: "个" };
  const empty: Record<string, string> = { note: "拍一张笔记", concept: "还没整理", slip: "没有要回看的", practice: "还没有题", courseware: "这节没有" };
  const act = (k: string, el: HTMLElement) => {
    if (k === "note") { const nt = of("note")[0]; if (nt) setState({ inspector: { kind: "note", id: "m1", from: el.getBoundingClientRect() } }); return; }
    if (k === "slip") { go("mistakes", el); return; }
    if (k === "courseware") { const w = of("courseware")[0] as { sim: string } | undefined; if (w) openLab(w.sim); return; }
    document.getElementById("desk-" + k)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const demo = d.objs.some((o) => o.demo);
  return (
    <section className="desk" data-rv aria-label={`${d.subject} ${d.topic}`}>
      <div className="desk-h">
        <span className="desk-k">这节课{demo && <Demo />}</span>
        <h2>{d.subject} · {d.topic}</h2>
        {d.pending > 0 && <span className="desk-pend">{d.pending} 处待你确认</span>}
        {of("note")[0] && <button type="button" className="link desk-cont" onClick={(e) => setState({ inspector: { kind: "note", id: "m1", from: e.currentTarget.getBoundingClientRect() } })}>上次停在第 2 页，接着读</button>}
      </div>
      <ol className="desk-loop">
        {LOOP.map((s, i) => {
          const c = n(s.kind);
          return (
            <li key={s.kind}>
              <button type="button" className={"desk-step" + (c ? "" : " is-empty") + (s.kind === "slip" && c ? " is-due" : "")} onClick={(e) => act(s.kind, e.currentTarget)}>
                <span className="desk-step-l"><i className="t-num">{i + 1}</i>{s.label}</span>
                <span className="desk-step-v">{c ? <><b className="t-num">{c}</b>{unit[s.kind]}</> : empty[s.kind]}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {concepts.length > 0 && (
        <ul className="desk-ideas" id="desk-concept">
          {concepts.map((c) => {
            const guess = c.origin === "inferred" && !c.confirmed;
            const src = c.evidence[0] && sourceOf(c.evidence[0].source);
            const quote = src?.text && c.evidence[0].span ? src.text.slice(c.evidence[0].span[0], c.evidence[0].span[1]) : "";
            return (
              <li key={c.id} className={"idea" + (guess ? " is-guess" : "")}>
                <div className="idea-m">
                  <b>{c.title}{guess && <i className="idea-q" aria-hidden="true">?</i>}</b>
                  <p>{c.statement}</p>
                  {guess && quote && <small>从你的笔记「{quote}」整理，{c.confidence === "unsure" ? "拿不准" : "可能"}，请核对</small>}
                </div>
                {guess ? (
                  <span className="idea-a">
                    <button type="button" className="link" onClick={() => keep(c.id)}>留下</button>
                    <button type="button" className="link idea-x" onClick={() => { putAway(c.id); setWhy(`「${c.title}」已拿掉`); }}>不对</button>
                  </span>
                ) : <SealMark seal={SEAL[c.origin]} />}
              </li>
            );
          })}
        </ul>
      )}
      {of("practice").length > 0 && (
        <div className="desk-prac" id="desk-practice">
          {of("practice").map((p) => <Practice key={p.id} p={p as never} />)}
        </div>
      )}
      {why && <p className="desk-why" role="status">{why}</p>}
    </section>
  );
}

function Practice({ p }: { p: { id: string; title: string; prompt: string; answer?: string } }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="prac">
      <span className="prac-k">{p.title}</span>
      <p>{p.prompt}</p>
      {p.answer && (shown ? <p className="prac-a">答案：{p.answer}</p> : <button type="button" className="link" onClick={() => setShown(true)}>先自己想，再看答案</button>)}
    </div>
  );
}
