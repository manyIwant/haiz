/**
 * 灯墙 · the wall-light login and the identity wall (HAIZ Native 003).
 *
 * Native 003 returns to the login the user approved, lamp-preview/demo (on haiz.space): the
 * night-time brick wall photograph with its wall lamp, the frosted card, and the lamp that answers
 * what you do —
 *   nearly dark at first; focusing the first field warms it, the later fields warm it more, a
 *   complete form brings it to full, checking makes the bulb pulse, an error dims it and shakes the
 *   card, success floods the wall and lifts the card's edge light.
 * Those phases, their light levels (--warmth / --bulb) and the wall's brightness are the original
 * numbers. What changed is only what the card holds: the local campus identity (school, name, class,
 * number) instead of an account and a password — nothing is sent anywhere.
 *
 * Kept from Native 001 and folded in: the lamp colour chosen for an identity tints the light, and
 * on the identity wall every identity is a pendant lamp of its own colour hanging under the eave —
 * grab it, swing it, throw it; its pool of light sweeps the bricks; tap it to switch.
 *
 * Cost: the wall is a photograph, the light is a handful of gradient layers moved by transform and
 * opacity only; the pendulums tick on the app clock only while one moves. No WebGL, no per-frame
 * repaint of the wall.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { clock } from "../kernel/motion";
import { createIdentity, listIdentities, type Identity, type LampTone } from "../identity/repo";
import { activate } from "../identity/session";
import "./wall.css";

const TONE_NAMES: Record<LampTone, string> = { amber: "琥珀", ivory: "月白", jade: "青玉", dusk: "暮紫" };
/** the light's colour (r g b) per lamp tone; amber is the photograph's own */
const TONE_RGB: Record<LampTone, string> = { amber: "255 211 139", ivory: "255 232 200", jade: "190 255 214", dusk: "222 202 255" };
const TONE_CSS: Record<LampTone, string> = { amber: "#ffbe7a", ivory: "#ffe3c0", jade: "#b8ffd9", dusk: "#dcc4ff" };
const NEXT_TONE: LampTone[] = ["amber", "jade", "ivory", "dusk"];

/** the original demo's phases (idle · username · password · ready · checking · error · success) */
type Phase = "idle" | "username" | "password" | "ready" | "checking" | "error" | "success";
type Pendant = { key: string; fx: number; len: number; th: number; w: number; grab: boolean; tone: LampTone };

const G = 2400;          // px/s² — a heavy shade on a long cord
const DAMP = 0.55;
const MOTION_OFF = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function WallLogin({ mode, onDone, onCancel }: { mode: "first" | "switch"; onDone(id: Identity): void; onCancel?(): void }) {
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const [ids, setIds] = useState<Identity[]>([]);
  const [form, setForm] = useState(mode === "first");
  const [phase, setPhase] = useState<Phase>("idle");
  const [focus, setFocus] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [f, setF] = useState({ school: "海南中学", name: "", cls: "", no: "", role: "student" as "student" | "teacher", lamp: "amber" as LampTone, start: "sample" as "sample" | "blank" });
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const latched = useRef(false);   // an error holds its dim light until the next keystroke

  useEffect(() => { listIdentities().then((l) => { setIds(l.sort((a, b) => a.seq - b.seq)); if (!l.length) setForm(true); }).catch(() => {}); }, []);

  /* ---------------------------------------------------------- phase from what the user does */
  const nameOk = f.name.trim().length > 0, schoolOk = f.school.trim().length > 0;
  useEffect(() => {
    if (!form || latched.current || phase === "checking" || phase === "success") return;
    // as the original: the first field warms the lamp, the later ones warm it more, a complete form is full
    const next: Phase = focus === "school" || focus === "name" ? (nameOk && schoolOk && focus === "name" ? "ready" : "username")
      : focus === "cls" || focus === "no" ? (nameOk && schoolOk ? "ready" : "password")
      : nameOk && schoolOk ? "ready" : f.name.trim() ? "username" : "idle";
    if (next !== phase) setPhase(next);
  }, [focus, f.name, f.school, form, phase, nameOk, schoolOk]);

  const shake = () => {
    if (MOTION_OFF || !panel.current) return;
    panel.current.classList.remove("shake"); void panel.current.offsetWidth; panel.current.classList.add("shake");
  };
  const deny = (text: string) => { latched.current = true; setPhase("error"); setMsg({ text, error: true }); shake(); };
  const edit = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { latched.current = false; setMsg(null); setF({ ...f, [k]: e.target.value }); };

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (phase === "checking" || phase === "success") return;
    if (!schoolOk) { deny("请写下学校。"); return; }
    if (!nameOk) { deny("请写下你的名字。"); return; }
    latched.current = false;
    setPhase("checking");
    setMsg({ text: "正在点灯 · 身份只写进这台设备…" });
    try {
      const wait = new Promise((r) => setTimeout(r, MOTION_OFF ? 60 : 900));
      const idn = await createIdentity({ school: f.school.trim(), name: f.name.trim(), cls: f.cls.trim(), no: f.no.trim(), role: f.role, lamp: f.lamp, startFrom: f.start });
      await activate(idn.id);
      await wait;
      setPhase("success");
      setMsg({ text: `灯亮了，${idn.name}。` });
      for (const p of pendants.current) p.w += 1.6;
      clock.wake();
      window.setTimeout(() => leave(idn), MOTION_OFF ? 150 : 1300);
    } catch (x) {
      console.warn(x);
      deny("没能写入这台设备的身份库，请再试一次。");
    }
  }
  function leave(idn: Identity) {
    setLeaving(true);
    window.setTimeout(() => onDone(idn), MOTION_OFF ? 50 : 560);
  }

  /* ---------------------------------------------------------- the identity wall */
  async function pick(id: string) {
    if (phase === "success" || phase === "checking") return;
    setPicked(id);
    const p = pendants.current.find((x) => x.key === id);
    if (p) { p.w += 2.4 * (p.th >= 0 ? 1 : -1) || 2.4; clock.wake(); }
    setPhase("checking");
    try {
      const got = await activate(id);
      if (!got) throw new Error("missing");
      setPhase("success");
      window.setTimeout(() => leave(got), MOTION_OFF ? 120 : 900);
    } catch { setPicked(null); deny("这个身份打不开了。"); }
  }
  const newIdentity = () => {
    const used = new Set(ids.map((i) => i.lamp));
    setF((x) => ({ ...x, name: "", cls: "", no: "", lamp: NEXT_TONE.find((t) => !used.has(t)) ?? "amber" }));
    latched.current = false; setMsg(null); setPicked(null);
    setForm(true); setPhase("idle");
  };

  /* ---------------------------------------------------------- pendants (identity wall only) */
  const pendants = useRef<Pendant[]>([]);
  const fixEls = useRef<(SVGGElement | null)[]>([]);
  const poolEls = useRef<(HTMLDivElement | null)[]>([]);
  const list = form ? [] : ids.slice(0, 4);
  useEffect(() => {
    const prev = new Map(pendants.current.map((p) => [p.key, p]));
    const H = root.current?.clientHeight ?? 800;
    const n = list.length;
    pendants.current = list.map((x, i) => {
      const p = prev.get(x.id);
      // under the eave on either side of the wall lamp, never in front of it
      const fx = [0.15, 0.85, 0.3, 0.7][i];
      const len = H * (0.11 + ((i * 37) % 3) * 0.025);
      void n;
      return p ? { ...p, fx, len, tone: x.lamp } : { key: x.id, fx, len, th: (i % 2 ? -1 : 1) * 0.2, w: 0, grab: false, tone: x.lamp };
    });
    draw(); run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, form]);
  function draw() {
    const W = root.current?.clientWidth ?? 360;
    pendants.current.forEach((p, i) => {
      const g = fixEls.current[i], pool = poolEls.current[i];
      if (g) g.setAttribute("transform", `translate(${(p.fx * W).toFixed(1)} 0) rotate(${(-p.th * 180 / Math.PI).toFixed(2)})`);
      if (pool) {
        // the pool lands on the bricks below the shade, along the cord's line
        const x = p.fx * W + Math.sin(p.th) * (p.len + 120), y = Math.cos(p.th) * (p.len + 120);
        pool.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${(-p.th * 57.3 * 0.6).toFixed(1)}deg)`;
      }
    });
  }
  const ticking = useRef<null | (() => void)>(null);
  function run() {
    if (ticking.current || !pendants.current.length) return;
    ticking.current = clock.add((dt) => {
      let moving = false;
      for (const p of pendants.current) {
        if (p.grab) { moving = true; continue; }
        const a = -(G / p.len) * Math.sin(p.th) - DAMP * p.w;   // θ'' = -(g/L) sin θ - c θ'
        p.w += a * dt; p.th += p.w * dt;
        if (Math.abs(p.w) > 0.002 || Math.abs(p.th) > 0.002) moving = true; else { p.w = 0; }
      }
      draw();
      if (!moving) { ticking.current?.(); ticking.current = null; }
      return moving;
    });
  }
  useEffect(() => () => { ticking.current?.(); }, []);
  const drag = useRef<{ i: number; hist: { th: number; t: number }[]; x0: number; y0: number; moved: boolean } | null>(null);
  const angleAt = (p: Pendant, e: React.PointerEvent) => {
    const r = root.current!.getBoundingClientRect();
    const dx = e.clientX - r.left - p.fx * r.width, dy = Math.max(30, e.clientY - r.top);
    return Math.max(-1.2, Math.min(1.2, Math.atan2(dx, dy)));
  };
  const onDown = (i: number) => (e: React.PointerEvent) => {
    const p = pendants.current[i];
    if (!p) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    p.grab = true; p.w = 0;
    drag.current = { i, hist: [{ th: p.th, t: performance.now() }], x0: e.clientX, y0: e.clientY, moved: false };
    run();
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = pendants.current[d.i];
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 6) d.moved = true;
    p.th = angleAt(p, e);
    d.hist.push({ th: p.th, t: performance.now() }); while (d.hist.length > 5) d.hist.shift();
    draw();
  };
  const onUp = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const p = pendants.current[d.i];
    p.grab = false;
    const a = d.hist[0], b = d.hist[d.hist.length - 1];
    p.w = b.t > a.t ? Math.max(-9, Math.min(9, (b.th - a.th) / ((b.t - a.t) / 1000))) : 0;
    run();
    if (!d.moved) void pick(p.key);
  };
  useLayoutEffect(() => { const ro = new ResizeObserver(() => draw()); if (root.current) ro.observe(root.current); return () => ro.disconnect(); });

  /* ---------------------------------------------------------- render */
  const tone: LampTone = form ? f.lamp : (ids.find((i) => i.id === picked)?.lamp ?? "amber");
  const busy = phase === "checking" || phase === "success";
  return (
    <div ref={root} className={`lw lw--${mode}${form ? " is-form" : " is-pick"}${leaving ? " is-leaving" : ""}${phase === "success" ? " success" : ""}`} data-phase={phase}
      style={{ ["--lamp" as any]: TONE_RGB[tone], ["--lamp-css" as any]: TONE_CSS[tone] }}
      onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <div className="lw-wall" aria-hidden="true" style={{ backgroundImage: "url(img/login/wall-photo.webp)" }} />
      <div className="lw-illum" aria-hidden="true" />
      <div className="lw-lens" aria-hidden="true" />
      <div className="lw-haze" aria-hidden="true" />
      <div className="lw-glow" aria-hidden="true" />
      {list.map((x, i) => (
        <div key={x.id} ref={(el) => { poolEls.current[i] = el; }} className={"lw-pool" + (picked === x.id ? " is-picked" : "")} style={{ ["--c" as any]: TONE_RGB[x.lamp] }} aria-hidden="true" />
      ))}
      {list.length > 0 && (
        <svg className="lw-fix" aria-hidden="true">
          {list.map((x, i) => (
            <g key={x.id} ref={(el) => { fixEls.current[i] = el; }} onPointerDown={onDown(i)} style={{ color: TONE_CSS[x.lamp] }} className={picked === x.id ? "is-picked" : ""}>
              <Fixture len={pendants.current[i]?.len ?? 60} />
            </g>
          ))}
        </svg>
      )}

      <section ref={panel} className="lw-panel" aria-labelledby="lw-title" onAnimationEnd={(e) => { if (e.animationName === "lw-shake") panel.current?.classList.remove("shake"); }}>
        <div className="lw-brand"><i aria-hidden="true" /> HAIZ</div>
        <h1 id="lw-title">{form ? (ids.length ? "新的校园身份" : "点亮你的灯") : "选择一盏灯"}</h1>

        {form ? (
          <form onSubmit={submit} noValidate>
            <label className="lw-label" htmlFor="lw-school">学校</label>
            <div className="lw-field"><input id="lw-school" value={f.school} placeholder="你的学校" autoComplete="organization" enterKeyHint="next" onFocus={() => setFocus("school")} onBlur={() => setFocus(null)} onChange={edit("school")} /><span className="lw-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 9.5 12 5l9 4.5-9 4.5z" /><path d="M7 11.6V16c1.4 1.3 3 2 5 2s3.6-.7 5-2v-4.4" /></svg></span></div>
            <label className="lw-label" htmlFor="lw-name">姓名</label>
            <div className="lw-field"><input id="lw-name" value={f.name} placeholder="写下你的名字" autoComplete="name" enterKeyHint="next" onFocus={() => setFocus("name")} onBlur={() => setFocus(null)} onChange={edit("name")} /><span className="lw-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.3" /><path d="M4.5 20c.5-4.1 3.4-6.1 7.5-6.1s7 2 7.5 6.1" /></svg></span></div>
            <div className="lw-row">
              <div><label className="lw-label" htmlFor="lw-cls">班级</label><div className="lw-field"><input id="lw-cls" value={f.cls} placeholder="高二（3）班" enterKeyHint="next" onFocus={() => setFocus("cls")} onBlur={() => setFocus(null)} onChange={edit("cls")} /></div></div>
              <div><label className="lw-label" htmlFor="lw-no">学号</label><div className="lw-field"><input id="lw-no" value={f.no} placeholder="选填" inputMode="numeric" enterKeyHint="done" onFocus={() => setFocus("no")} onBlur={() => setFocus(null)} onChange={edit("no")} /></div></div>
            </div>
            <div className="lw-meta">
              <label className="lw-check"><input type="checkbox" checked={f.start === "sample"} onChange={(e) => setF({ ...f, start: e.target.checked ? "sample" : "blank" })} /> 带示例课表与任务</label>
              <div className="lw-seg" role="radiogroup" aria-label="身份">
                {(["student", "teacher"] as const).map((r) => <button key={r} type="button" role="radio" aria-checked={f.role === r} className={f.role === r ? "is-on" : ""} onClick={() => setF({ ...f, role: r })}>{r === "student" ? "学生" : "教师"}</button>)}
              </div>
            </div>
            <div className="lw-meta lw-meta--tones">
              <span>灯色</span>
              <div className="lw-tones" role="radiogroup" aria-label="灯色">
                {(Object.keys(TONE_NAMES) as LampTone[]).map((t) => <button key={t} type="button" role="radio" aria-checked={f.lamp === t} aria-label={TONE_NAMES[t]} title={TONE_NAMES[t]} className={f.lamp === t ? "is-on" : ""} style={{ ["--c" as any]: TONE_CSS[t] }} onClick={() => setF({ ...f, lamp: t })} />)}
              </div>
            </div>
            <button className="lw-action" type="submit" disabled={busy}>
              {phase === "checking" ? <span className="lw-busy" aria-label="正在点灯" /> : <span>{phase === "success" ? "欢迎" : "点 亮"}</span>}
            </button>
          </form>
        ) : (
          <div className="lw-list">
            {ids.map((i) => (
              <button key={i.id} type="button" className={"lw-id" + (picked === i.id ? " is-picked" : "")} style={{ ["--c" as any]: TONE_CSS[i.lamp] }} onClick={() => pick(i.id)} disabled={busy}>
                <i aria-hidden="true" /><b>{i.name}</b><small>{i.school}{i.cls ? " · " + i.cls : ""}</small>
              </button>
            ))}
            <div className="lw-list-a">
              <button type="button" className="lw-action lw-action--ghost" onClick={newIdentity} disabled={busy}>添一盏灯</button>
              {onCancel && <button type="button" className="lw-action lw-action--ghost" onClick={onCancel} disabled={busy}>返回</button>}
            </div>
          </div>
        )}
        <p className={"lw-status" + (msg ? " visible" : "") + (msg?.error ? " error" : "")} role="status" aria-live="polite">{msg?.text}</p>
        <div className="lw-progress" aria-hidden="true"><span /></div>
        <p className="lw-bottom">
          {form && ids.length > 0 ? <>已有身份？ <a href="#" onClick={(e) => { e.preventDefault(); setForm(false); setPhase("idle"); setMsg(null); latched.current = false; }}>回到灯墙</a></>
            : !form ? "拖动吊灯可以摇晃 · 点一盏灯切换" : "身份只保存在这台设备上，不连接任何服务器。"}
        </p>
      </section>
    </div>
  );
}

/** a pendant lamp hanging from the eave at (0,0), drawn downward along +y */
function Fixture({ len }: { len: number }) {
  const y = len;
  return (
    <>
      <line x1="0" y1="-20" x2="0" y2={y - 14} className="lw-cord" />
      <path d={`M -5 ${y - 16} h 10 v 4 h -10 z`} className="lw-cap" />
      <path d={`M -6 ${y - 12} C -8 ${y - 5}, -19 ${y - 2}, -22 ${y + 5} L 22 ${y + 5} C 19 ${y - 2}, 8 ${y - 5}, 6 ${y - 12} Z`} className="lw-shade" />
      <circle cx="0" cy={y + 6} r="6" className="lw-bulb" />
      <circle cx="0" cy={y} r="36" className="lw-hit" />
    </>
  );
}
