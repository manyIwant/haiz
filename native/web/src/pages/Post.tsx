/**
 * 信箱 · 未来信箱. The page leads with the one letter that needs you (arrived, or waiting for you to
 * confirm its event); otherwise with the next arrival and the days left, rolled. Below, quietly:
 * letters on the road (their future halves developing one step per real day), letters read but not
 * yet reunited, and the album with the reunion pattern drawn from every letter that came back.
 */
import { useEffect, useMemo, useState } from "react";
import { useStore } from "../app/store";
import { go } from "../app/router";
import { now as clockNow } from "../app/time";
import { PageHead } from "../ui/PageHead";
import { Roll } from "../afterword/Roll";
import { Develop } from "../afterword/Develop";
import { Chev } from "../afterword/certainty";
import { LetterStamp } from "../post/StampView";
import { Compose } from "../post/Compose";
import { Workshop, Arrival } from "../post/Ritual";
import { answerCandidate, deleteLetter, type Draft } from "../post/store";
import { takePending } from "../post/clock";
import { developed, dueAt, daysOnRoad, triggerText, DAY, type Letter, type StampSpec } from "../post/model";
import { seriesName } from "../post/engine/compose";
import "./pages.css";
import "../post/post.css";

const md = (iso: string | number) => { const d = new Date(iso); return `${d.getMonth() + 1}月${d.getDate()}日`; };

export function Post({ phone, sub }: { phone: boolean; sub: string }) {
  const letters = useStore((s) => s.letters);
  const items = useStore((s) => s.items);
  const [preset] = useState(() => takePending());
  const [writing, setWriting] = useState(!!preset);
  const [shop, setShop] = useState<{ d: Draft; spec: StampSpec } | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const now = clockNow().getTime();

  const road = letters.filter((l) => l.state === "sealed");
  const asking = letters.filter((l) => l.state === "candidate");
  const arrived = letters.filter((l) => l.state === "arrived");
  const read = letters.filter((l) => l.state === "opened" || l.state === "replied");
  const album = letters.filter((l) => l.state === "reunited").sort((a, b) => (b.reunitedAt ?? 0) - (a.reunitedAt ?? 0));
  const nextDue = useMemo(() => road.map((l) => ({ l, at: dueAt(l, items) })).filter((x) => x.at).sort((a, b) => a.at! - b.at!)[0], [road, items]);

  const counts = [road.length + asking.length && `${road.length + asking.length} 封在路上`, album.length && `${album.length} 封已重逢`].filter(Boolean).join(" · ");
  const write = <button type="button" className="btn-lamp" onClick={() => setWriting(true)}>写信</button>;

  if (sub === "album") {
    return (
      <div className="post">
        <PageHead title="相册" sub={album.length ? `${album.length} 枚` : undefined} aside={<button type="button" className="btn-sec" onClick={(e) => go("post", e.currentTarget)}>信箱</button>} />
        {album.length ? <Album list={album} big /> : <p className="td-empty">还没有重逢的信</p>}
        {reading && <Arrival id={reading} onClose={() => setReading(null)} />}
      </div>
    );
  }

  return (
    <div className="post">
      <PageHead title="信箱" sub={counts || undefined} aside={write} />

      <Lead arrived={arrived[0]} asking={asking[0]} next={nextDue} now={now} items={items} onOpen={setReading} onWrite={() => setWriting(true)} />

      {(arrived.length ? asking : asking.slice(1)).map((l) => <Ask key={l.id} l={l} items={items} />)}
      {arrived.slice(1).length > 0 && (
        <section className="post-sec" data-rv>
          <h2 className="td-h">到了，还没打开</h2>
          {arrived.slice(1).map((l) => <Row key={l.id} l={l} f={1} meta={`走了 ${daysOnRoad(l, now)} 天`} onClick={() => setReading(l.id)} />)}
        </section>
      )}

      {road.length > 0 && (
        <section className="post-sec" data-rv>
          <h2 className="td-h">在路上<span className="td-h-n t-num">{road.length}</span></h2>
          <ul className="post-road">
            {road.map((l) => {
              const f = developed(l, items, now);
              const due = dueAt(l, items);
              return (
                <li key={l.id}>
                  <LetterStamp letter={l} f={f} className="post-road-st" label={`${l.title}，未来半枚已显影 ${Math.round(f * 100)}%`} />
                  <div className="post-road-m">
                    <b>{l.title}</b>
                    <span>{triggerText(l.trigger, items)}{due ? ` · 还有 ${Math.max(1, Math.ceil((due - now) / DAY))} 天` : ""}</span>
                    <small>{md(l.sentAt)} 寄出 · {seriesName(l.stamp)}{l.print.auto ? "" : " · 亲手印"}{l.history.some((h) => h.op === "rerouted") ? " · 改寄过" : ""}</small>
                    <span className="post-dev" aria-hidden="true"><i style={{ width: `${Math.round(f * 100)}%` }} /></span>
                  </div>
                  <Withdraw l={l} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {read.length > 0 && (
        <section className="post-sec" data-rv>
          <h2 className="td-h">读过，还没拼回</h2>
          {read.map((l) => <Row key={l.id} l={l} f={1} meta={l.reply ? `回信「${l.reply.text}」` : `${md(l.arrivedAt ?? now)} 抵达`} onClick={() => setReading(l.id)} />)}
        </section>
      )}

      {album.length > 0 && (
        <section className="post-sec" data-rv>
          <h2 className="td-h">相册<span className="td-h-n t-num">{album.length}</span><button type="button" className="td-h-a" onClick={(e) => go("post/album", e.currentTarget)}>全部<Chev size={12} /></button></h2>
          <Album list={album.slice(0, phone ? 4 : 8)} />
        </section>
      )}

      {writing && <Compose presetItem={preset ?? undefined} onClose={() => setWriting(false)} onWorkshop={(d, spec) => { setWriting(false); setShop({ d, spec }); }} />}
      {shop && <Workshop draft={shop.d} start={shop.spec} onClose={() => setShop(null)} onPosted={() => setShop(null)} />}
      {reading && <Arrival id={reading} onClose={() => setReading(null)} />}
    </div>
  );
}

/* ---------------- the lead: one letter, one action ---------------- */
function Lead({ arrived, asking, next, now, items, onOpen, onWrite }: { arrived?: Letter; asking?: Letter; next?: { l: Letter; at: number | null }; now: number; items: any[]; onOpen(id: string): void; onWrite(): void }) {
  if (arrived) {
    const days = daysOnRoad(arrived, now);
    return (
      <Develop as="section" className="post-lead" play={arrived.id}>
        <div className="post-lead-st" data-dev="0"><LetterStamp letter={arrived} f={1} /></div>
        <div className="post-lead-m">
          <div className="hero2-k" data-dev="0"><i />一封信到了</div>
          <h2 className="post-lead-t" data-dev="0">{arrived.title}</h2>
          <div className="post-lead-num" data-dev="1"><Roll value={String(days)} className="post-roll" delay={200} label={`走了 ${days} 天`} /><span className="hero2-unit"><span>走了</span><span>天</span></span></div>
          <p className="hero2-m" data-dev="2">{md(arrived.sentAt)} 寄出 · {triggerText(arrived.trigger, items)}</p>
          <div className="hero2-acts" data-dev="3"><button type="button" className="hero2-act" onClick={() => onOpen(arrived.id)}>打开</button></div>
        </div>
      </Develop>
    );
  }
  if (asking) return <Ask l={asking} items={items} lead />;
  if (next?.at) {
    const d = Math.max(1, Math.ceil((next.at - now) / DAY));
    const f = developed(next.l, items, now);
    return (
      <Develop as="section" className="post-lead" play={next.l.id}>
        <div className="post-lead-st" data-dev="0"><LetterStamp letter={next.l} f={f} /></div>
        <div className="post-lead-m">
          <div className="hero2-k" data-dev="0"><i />下一封</div>
          <h2 className="post-lead-t" data-dev="0">{next.l.title}</h2>
          <div className="post-lead-num" data-dev="1"><Roll value={String(d)} className="post-roll" delay={200} label={`${d} 天后抵达`} /><span className="hero2-unit"><span>天后</span><span>{md(next.at)} 抵达</span></span></div>
          <p className="hero2-m" data-dev="2">右边的半枚在路上，已经印了 {Math.round(f * 100)}%</p>
        </div>
      </Develop>
    );
  }
  return (
    <Develop as="section" className="post-lead post-lead--empty" play="empty">
      <h2 className="post-lead-t" data-dev="0">没有在路上的信</h2>
      <p className="hero2-m" data-dev="1">写给某一天，或者某件事发生的时候。邮票会被撕成两半，一半留在这里，一半随信上路</p>
      <div className="hero2-acts" data-dev="2"><button type="button" className="hero2-act" onClick={onWrite}>写信</button></div>
    </Develop>
  );
}

/** an event letter waiting for the student: the guess, why HAIZ guessed it, and two answers */
function Ask({ l, items, lead }: { l: Letter; items: any[]; lead?: boolean }) {
  return (
    <section className={"post-ask" + (lead ? " is-lead" : "")} data-rv>
      <div className="hero2-k"><i />等你确认</div>
      <h2 className={lead ? "post-lead-t" : "post-ask-t"}>{l.title}</h2>
      <p className="hero2-m">寄往{triggerText(l.trigger, items)}</p>
      <p className="post-ask-q"><span className="guess">{l.candidate?.reason}<sup aria-hidden="true">?</sup></span></p>
      <p className="unsure-note">这是 HAIZ 根据日程的推测，不一定对。只有你确认，信才会抵达；选「还没有」，它会继续等，以后不会再拿这件事来问</p>
      <div className="hero2-acts">
        <button type="button" className="hero2-act" onClick={() => answerCandidate(l.id, true)}>已经发生了</button>
        <button type="button" className="hero2-act hero2-act--sec" onClick={() => answerCandidate(l.id, false)}>还没有</button>
      </div>
    </section>
  );
}

/** two taps: the first arms it, the second deletes; it disarms by itself after a few seconds */
function Withdraw({ l }: { l: Letter }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const id = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(id); }, [armed]);
  return <button type="button" className={"post-del" + (armed ? " is-armed" : "")} onClick={() => (armed ? deleteLetter(l.id) : setArmed(true))} aria-label={armed ? `确定撤回「${l.title}」，信会被删除` : `撤回「${l.title}」`}>{armed ? "确定撤回" : "撤回"}</button>;
}

function Row({ l, f, meta, onClick }: { l: Letter; f: number; meta: string; onClick(): void }) {
  return (
    <button type="button" className="post-row" onClick={onClick}>
      <LetterStamp letter={l} f={f} className="post-row-st" />
      <span className="post-row-m"><b>{l.title}</b><small>{meta}</small></span>
      <Chev size={16} />
    </button>
  );
}

/* ---------------- the album and its reunion pattern ---------------- */
function Album({ list, big }: { list: Letter[]; big?: boolean }) {
  return (
    <div className={"album" + (big ? " album--big" : "")}>
      <Rosette list={list} />
      <ul className="album-grid">
        {list.map((l) => (
          <li key={l.id}>
            <LetterStamp letter={l} f={1} className="album-st" />
            <b>{l.title}</b>
            <small className="t-num">{md(l.sentAt)} → {md(l.arrivedAt ?? l.reunitedAt ?? Date.now())} · {daysOnRoad(l, Date.now())} 天</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * 重逢纹 · one petal per reunited letter: its angle is the day of the year it was posted, its length
 * the days it travelled (log), its weight how hard the reply was pressed. Nothing in it is decoration
 * without a letter behind it.
 */
function Rosette({ list }: { list: Letter[] }) {
  const R = 64;
  const petals = list.map((l) => {
    const s = new Date(l.sentAt);
    const doy = (s.getTime() - new Date(s.getFullYear(), 0, 1).getTime()) / DAY;
    const a = (doy / 365) * Math.PI * 2 - Math.PI / 2;
    const days = Math.max(1, daysOnRoad(l, Date.now()));
    const r = 18 + Math.min(1, Math.log10(days + 1) / 2.6) * (R - 18);
    const w = l.reply ? 0.8 + (l.reply.weight / 760) * 1.8 : 0.8;
    const x = Math.cos(a) * r, y = Math.sin(a) * r, cx = Math.cos(a + 0.35) * r * 0.55, cy = Math.sin(a + 0.35) * r * 0.55, cx2 = Math.cos(a - 0.35) * r * 0.55, cy2 = Math.sin(a - 0.35) * r * 0.55;
    return <path key={l.id} d={`M0 0 Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)} Q${cx2.toFixed(1)} ${cy2.toFixed(1)} 0 0`} strokeWidth={w} />;
  });
  return (
    <figure className="rosette" aria-label={`重逢纹：${list.length} 封信，按寄出的日子排成一圈，越长走得越久`}>
      <svg viewBox="-72 -72 144 144" width="144" height="144" aria-hidden="true">
        <circle r={R} className="rosette-ring" />
        {[0, 1, 2, 3].map((q) => <line key={q} x1="0" y1={-R - 4} x2="0" y2={-R + 2} transform={`rotate(${q * 90})`} className="rosette-tick" />)}
        <g className="rosette-p">{petals}</g>
        <circle r="2.2" className="rosette-c" />
      </svg>
      <figcaption>按寄出日排成一年，越长走得越久</figcaption>
    </figure>
  );
}
