/**
 * 班级空间 (Native 004, local mock). Student: join with a class code; posts arrive in 收件 and
 * become 事项 after confirming; revisions and withdrawals follow automatically. Teacher: create a
 * class, publish structured posts, revise / withdraw, duty rota, attendance with a fictional roster.
 * Classroom display: a read-only board without any student's private data.
 *
 * Everything here runs against a mock server on this device and says so. A local identity is not a
 * verified teacher; real teacher permissions need a school-verified account on a server.
 */
import { useEffect, useMemo, useState } from "react";
import { useStore, toast } from "../app/store";
import { go } from "../app/router";
import { PageHead } from "../ui/PageHead";
import { Section } from "../ui/Section";
import { Segmented, Demo } from "../ui/controls";
import { classService, attendanceService, parseRoster, syncFromClasses, type Klass, type Post } from "../services/classroom";
import type { AttendanceMark } from "../services/contracts";
import { fmtTime } from "../intel/time";
import { TEACHER, STUDENT } from "../data/demo";
import type { TimeValue } from "../intel/types";
import "./inbox.css";
import "./capture.css";
import "./class.css";

const KIND_NAME: Record<Post["kind"], string> = { notice: "通知", homework: "作业", exam: "考试", activity: "活动", timetable: "调课", duty: "值日", material: "资料" };
const WD = ["周一", "周二", "周三", "周四", "周五"];

function useServer() {
  const [n, setN] = useState(0);
  useEffect(() => classService.subscribe(() => setN((x) => x + 1)), []);
  return n;
}
function useClasses() {
  const mine = useStore((s) => s.classes);
  const tick = useServer();
  return useMemo(() => mine.map((c) => ({ ...c, k: classService.get(c.classId) })).filter((c) => c.k) as { classId: string; role: "student" | "teacher"; k: Klass }[], [mine, tick]);
}

export function ClassPage({ phone, sub }: { phone: boolean; sub: string }) {
  const role = useStore((s) => s.role);
  useEffect(() => { syncFromClasses(); }, []);
  if (sub === "display") return <Display />;
  return (
    <div className="inbox klass">
      <PageHead kicker="Class · 班级空间" title="班级"
        sub={<>老师在班级里发布的通知、作业、考试和调课，会出现在你的收件里，确认后进入待办和日程；老师修改或撤回，你这边会跟着变，并留下记录。你自己的事项、笔记和打卡不会发给班级。</>} />
      <p className="klass-mock"><Demo>模拟</Demo> 班级服务器目前只在这台设备上运行（用于演示完整流程）；本地身份不是经过学校认证的账号，教师权限仅为模拟。正式上线需要学校认证的服务器。</p>
      {role === "teacher" ? <TeacherSide phone={phone} /> : <StudentSide />}
    </div>
  );
}

/* ------------------------------------------------------------ student */
function StudentSide() {
  const cl = useClasses().filter((c) => c.role === "student");
  const [code, setCode] = useState("");
  return (
    <>
      <Section kicker="Join" title="加入班级">
        <div className="ib-add">
          <input value={code} placeholder="老师给的 6 位班级码" maxLength={6} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <button type="button" className="ib-pill ib-pill--pri" disabled={code.length !== 6} onClick={async () => { try { const k = await classService.join(code); setCode(""); toast(`已加入 ${k.name}`, { tone: "lit" }); } catch (e) { toast((e as Error).message); } }}>加入</button>
        </div>
      </Section>
      {cl.map((c) => <StudentClass key={c.classId} k={c.k} />)}
      {!cl.length && <p className="ib-empty">还没有加入班级。在另一个浏览器标签里切换到教师身份创建一个班级，就能看到完整的发布与同步过程。</p>}
    </>
  );
}
function StudentClass({ k }: { k: Klass }) {
  const tick = useServer();
  const [posts, setPosts] = useState<Post[]>([]);
  useEffect(() => { void classService.posts(k.id).then(setPosts); }, [k.id, tick]);
  return (
    <Section kicker={k.school} title={k.name} action={<button type="button" className="link" onClick={() => go("class/display")}>教室屏</button>}>
      <ul className="klass-feed">
        {posts.map((p) => (
          <li key={p.id} className={p.withdrawn ? "is-gone" : ""}>
            <span className="klass-k">{KIND_NAME[p.kind]}</span>
            <b>{p.title}</b>
            <small>{p.withdrawn ? "已撤回" : [p.when && fmtTime(p.when), p.place].filter(Boolean).join(" · ")}{p.version > 1 && !p.withdrawn ? ` · 已修改 ${p.version - 1} 次` : ""}</small>
          </li>
        ))}
        {!posts.length && <li className="ib-empty">老师还没有发布内容。</li>}
      </ul>
      <Duty k={k} />
      <div className="ib-acts"><button type="button" className="ib-act" onClick={() => go("inbox")}>去收件确认</button><button type="button" className="ib-act ib-act--ghost" onClick={() => void classService.leave(k.id)}>退出班级</button></div>
    </Section>
  );
}
function Duty({ k }: { k: Klass }) {
  return <p className="klass-duty">值日：{k.duty.map((d) => <span key={d.day}><em>{WD[d.day]}</em>{d.names.join("、") || "—"}</span>)}</p>;
}

/* ------------------------------------------------------------ teacher */
function TeacherSide({ phone }: { phone: boolean }) {
  const cl = useClasses().filter((c) => c.role === "teacher");
  const [name, setName] = useState("高二（3）班");
  const [pick, setPick] = useState<string>("");
  const cur = cl.find((c) => c.classId === pick) ?? cl[0];
  const [tab, setTab] = useState<"post" | "att" | "roster">("post");
  return (
    <>
      <Section kicker="Classes" title="我的班级">
        <div className="ib-add">
          <input value={name} placeholder="班级名称" onChange={(e) => setName(e.target.value)} />
          <button type="button" className="ib-pill ib-pill--pri" disabled={!name.trim()} onClick={async () => { const k = await classService.create(name.trim(), "演示中学", TEACHER.name); setPick(k.id); toast(`已创建，班级码 ${k.code}`, { tone: "lit" }); }}>创建班级</button>
        </div>
        {cl.length > 0 && <div className="ib-chips">{cl.map((c) => <button key={c.classId} type="button" className={"ib-pill" + (c.classId === cur?.classId ? " is-on" : "")} onClick={() => setPick(c.classId)}>{c.k.name} · 码 {c.k.code} · {c.k.members} 人加入</button>)}</div>}
      </Section>
      {cur && (
        <>
          <Segmented value={tab} onChange={setTab} size="sm" label="教师功能" options={[{ id: "post", label: "发布" }, { id: "att", label: "考勤" }, { id: "roster", label: "名单与值日" }]} />
          {tab === "post" && <Publish k={cur.k} phone={phone} />}
          {tab === "att" && <Attendance k={cur.k} />}
          {tab === "roster" && <Roster k={cur.k} />}
          <div className="ib-acts"><button type="button" className="ib-act" onClick={() => go("class/display")}>打开教室屏</button></div>
        </>
      )}
    </>
  );
}

const toTV = (dt: string, deadline: boolean): TimeValue | null => (dt ? { start: dt, end: null, deadline, precision: dt.length > 10 ? "minute" : "day", label: "" } : null);
function Publish({ k }: { k: Klass; phone: boolean }) {
  const tick = useServer();
  const [posts, setPosts] = useState<Post[]>([]);
  useEffect(() => { void classService.posts(k.id).then(setPosts); }, [k.id, tick]);
  const [kind, setKind] = useState<Post["kind"]>("homework");
  const [title, setTitle] = useState(""), [body, setBody] = useState(""), [dt, setDt] = useState(""), [place, setPlace] = useState(""), [mat, setMat] = useState("");
  const [editing, setEditing] = useState<Post | null>(null);
  const reset = () => { setTitle(""); setBody(""); setDt(""); setPlace(""); setMat(""); setEditing(null); };
  const send = async () => {
    const data = { kind, title: title.trim(), body: body.trim(), when: toTV(dt, kind === "homework"), place: place.trim() || undefined, materials: mat.split(/[、,，\s]+/).filter(Boolean) };
    try {
      if (editing) { await classService.revise(editing.id, data); toast("已修改，学生端会同步更新"); }
      else { await classService.publish({ ...data, classId: k.id, author: TEACHER.name }); toast(`已发布到 ${k.name}`, { tone: "lit" }); }
      reset();
    } catch (e) { toast((e as Error).message); }
  };
  return (
    <Section kicker="Publish" title={editing ? "修改发布" : "发布"}>
      <div className="klass-form">
        <Segmented value={kind} onChange={setKind} size="sm" label="类型" options={(["homework", "exam", "activity", "notice", "timetable"] as const).map((x) => ({ id: x, label: KIND_NAME[x] }))} />
        <input value={title} placeholder={kind === "homework" ? "例如：导数练习 P58 第 1–8 题" : kind === "timetable" ? "例如：周三第 3 节 数学 与 物理 对调" : "标题"} onChange={(e) => setTitle(e.target.value)} />
        <textarea rows={2} value={body} placeholder="说明（可选）" onChange={(e) => setBody(e.target.value)} />
        <label>{kind === "homework" ? "截止" : "时间"}<input type="datetime-local" value={dt} onChange={(e) => setDt(e.target.value)} /></label>
        {kind !== "homework" && <label>地点<input value={place} placeholder="例如：报告厅" onChange={(e) => setPlace(e.target.value)} /></label>}
        <label>携带<input value={mat} placeholder="用顿号分开，例如：计算器、草稿纸" onChange={(e) => setMat(e.target.value)} /></label>
        <div className="ib-acts">
          <button type="button" className="ib-act ib-act--pri" disabled={!title.trim()} onClick={() => void send()}>{editing ? "保存修改" : "发布"}</button>
          {editing && <button type="button" className="ib-act ib-act--ghost" onClick={reset}>取消</button>}
        </div>
      </div>
      <ul className="klass-feed">
        {posts.map((p) => (
          <li key={p.id} className={p.withdrawn ? "is-gone" : ""}>
            <span className="klass-k">{KIND_NAME[p.kind]}</span><b>{p.title}</b>
            <small>{p.withdrawn ? "已撤回" : [p.when && fmtTime(p.when), p.place, `v${p.version}`].filter(Boolean).join(" · ")}</small>
            {!p.withdrawn && <span className="klass-acts">
              <button type="button" className="link" onClick={() => { setEditing(p); setKind(p.kind); setTitle(p.title); setBody(p.body); setDt(p.when?.start ?? ""); setPlace(p.place ?? ""); setMat((p.materials ?? []).join("、")); }}>修改</button>
              <button type="button" className="link" onClick={() => void classService.withdraw(p.id).then(() => toast("已撤回，学生端的事项会标为取消"))}>撤回</button>
            </span>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

const MARK: { id: AttendanceMark; label: string }[] = [{ id: "present", label: "到" }, { id: "absent", label: "缺" }, { id: "late", label: "迟" }, { id: "leave", label: "假" }];
function Attendance({ k }: { k: Klass }) {
  // reverse roll call: everyone starts as present, the teacher marks only the exceptions
  const [marks, setMarks] = useState<Record<string, AttendanceMark>>({});
  const [note, setNote] = useState("");
  const [hist, setHist] = useState<{ at: number; marks: Record<string, AttendanceMark> }[]>([]);
  useEffect(() => { void attendanceService.history(k.id).then(setHist); }, [k.id]);
  const cycle = (id: string) => setMarks((m) => { const i = MARK.findIndex((x) => x.id === (m[id] ?? "present")); const n = MARK[(i + 1) % MARK.length].id; const c = { ...m }; if (n === "present") delete c[id]; else c[id] = n; return c; });
  const ex = Object.entries(marks);
  const count = (t: AttendanceMark) => ex.filter(([, v]) => v === t).length;
  return (
    <Section kicker="Attendance" title="考勤（反向点名）">
      <p className="ib-hint">默认全部到场，只点有变化的同学：点一下改为缺勤，再点改为迟到、请假。名单为虚构。不使用人脸或任何生物识别，不记录位置。</p>
      <div className="seat-map" style={{ ["--cols" as any]: 8 }}>
        {k.roster.map((r) => <button key={r.id} type="button" className={"seat seat--" + (marks[r.id] ?? "present")} onClick={() => cycle(r.id)} title={r.seat}><small>{r.seat}</small>{r.name}<em>{MARK.find((m) => m.id === (marks[r.id] ?? "present"))!.label}</em></button>)}
      </div>
      <p className="klass-sum">应到 {k.roster.length} · 实到 {k.roster.length - count("absent") - count("leave")} · 缺勤 {count("absent")} · 迟到 {count("late")} · 请假 {count("leave")}</p>
      <div className="ib-add"><input value={note} placeholder="备注（可选），例如：张同学病假已批" onChange={(e) => setNote(e.target.value)} />
        <button type="button" className="ib-pill ib-pill--pri" onClick={async () => { await attendanceService.save(k.id, { at: Date.now(), marks, note: note.trim() || undefined }); setHist(await attendanceService.history(k.id)); setMarks({}); setNote(""); toast("已保存这次考勤（仅本机模拟服务器）"); }}>保存</button></div>
      <p className="pk-meta">读卡器 / NFC 终端：未连接。接口已预留（AttendanceService.readers），需学校授权的设备，不需要你购买硬件。</p>
      {hist.length > 0 && <ul className="klass-feed">{hist.slice(0, 5).map((h) => <li key={h.at}><b>{new Date(h.at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</b><small>例外 {Object.keys(h.marks).length} 人：{Object.entries(h.marks).map(([id, m]) => `${k.roster.find((r) => r.id === id)?.name ?? id}${MARK.find((x) => x.id === m)?.label}`).join("、") || "无"}</small></li>)}</ul>}
    </Section>
  );
}

function Roster({ k }: { k: Klass }) {
  const [txt, setTxt] = useState("");
  const prev = txt.trim() ? parseRoster(txt) : null;
  return (
    <Section kicker="Roster" title="名单与值日">
      <p className="ib-hint">粘贴名单（每行「姓名,座位」，座位可省略）或从表格复制两列。先预览，确认后才替换。请只导入学校允许你使用的名单。</p>
      <textarea className="klass-ta" rows={4} value={txt} placeholder={"姓名,座位\n林知夏,A1\n陈子墨,A2"} onChange={(e) => setTxt(e.target.value)} />
      {prev && <p className="pk-meta">将导入 {prev.rows.length} 人{prev.skipped.length ? `，跳过 ${prev.skipped.length} 行（看起来不是姓名）` : ""}：{prev.rows.slice(0, 8).map((r) => r.name).join("、")}{prev.rows.length > 8 ? "…" : ""}</p>}
      {prev && prev.rows.length > 0 && <div className="ib-acts"><button type="button" className="ib-act ib-act--pri" onClick={async () => { await classService.setRoster(k.id, prev.rows); setTxt(""); toast(`名单已更新：${prev.rows.length} 人`); }}>确认导入</button></div>}
      <Duty k={k} />
      <div className="ib-acts"><button type="button" className="ib-act" onClick={async () => { const names = k.roster.map((r) => r.name); const rot = k.duty.map((d, i) => ({ day: d.day, names: names.slice(((i + 1) * 4) % names.length, ((i + 1) * 4) % names.length + 4) })); await classService.setDuty(k.id, rot); toast("值日已轮换一组"); }}>值日轮换到下一组</button></div>
    </Section>
  );
}

/* ------------------------------------------------------------ classroom display */
function Display() {
  const cl = useClasses();
  const k = cl[0]?.k;
  const tick = useServer();
  const [posts, setPosts] = useState<Post[]>([]);
  useEffect(() => { if (k) void classService.posts(k.id).then((p) => setPosts(p.filter((x) => !x.withdrawn))); }, [k?.id, tick]);
  const [t, setT] = useState(new Date());
  useEffect(() => { const i = setInterval(() => setT(new Date()), 15000); return () => clearInterval(i); }, []);
  if (!k) return <div className="klass-board"><p>还没有班级。先在「班级」里加入或创建一个。</p><button type="button" className="link" onClick={() => go("class")}>返回</button></div>;
  const today = (t.getDay() + 6) % 7;
  return (
    <div className="klass-board" onDoubleClick={() => go("class")}>
      <header><b>{k.name}</b><span className="t-num">{String(t.getHours()).padStart(2, "0")}:{String(t.getMinutes()).padStart(2, "0")}</span></header>
      <section><h2>今天值日</h2><p>{k.duty.find((d) => d.day === today)?.names.join("　") || "—"}</p></section>
      <section><h2>班级发布</h2><ul>{posts.slice(0, 6).map((p) => <li key={p.id}><em>{KIND_NAME[p.kind]}</em>{p.title}<small>{[p.when && fmtTime(p.when), p.place].filter(Boolean).join(" · ")}</small></li>)}</ul></section>
      <footer>教室屏只显示班级公开内容，不显示任何学生的个人事项。双击返回 · 模拟 · {STUDENT.name ? "演示数据" : ""}</footer>
    </div>
  );
}
export default ClassPage;
