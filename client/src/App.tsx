import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Slider } from "@mui/material";
import { AnimatePresence, motion } from "framer-motion";
import DashboardIcon from "@mui/icons-material/SpaceDashboardRounded";
import PeopleIcon from "@mui/icons-material/GroupsRounded";
import HelpIcon from "@mui/icons-material/HelpOutlineRounded";
import BoardIcon from "@mui/icons-material/ViewKanbanRounded";
import SearchIcon from "@mui/icons-material/SearchRounded";
import AddIcon from "@mui/icons-material/AddRounded";
import LeftIcon from "@mui/icons-material/ChevronLeftRounded";
import RightIcon from "@mui/icons-material/ChevronRightRounded";
import DeleteIcon from "@mui/icons-material/DeleteOutlineRounded";
import Logo from "./Logo";
import GuidePage from "./GuidePage";
import { Aurora, Av, AvatarRing, CountUp, GlowButton, Marquee, TextReveal, TiltCard } from "./ui";
import { EmployeeForm, Profile, TaskForm } from "./dialogs";
import { api, B } from "./api";
import { Employee, STATUSES, Task } from "./types";

const Hero3D = lazy(() => import("./Hero3D"));
type View = "home" | "team" | "board" | "guide";
const NAV: { key: View; label: string; icon: JSX.Element }[] = [
  { key: "home", label: "Home", icon: <DashboardIcon fontSize="small" /> }, { key: "team", label: "Team", icon: <PeopleIcon fontSize="small" /> }, { key: "board", label: "Board", icon: <BoardIcon fontSize="small" /> },
  { key: "guide", label: "Guide", icon: <HelpIcon fontSize="small" /> },
];
const stagger = (i: number) => ({ initial: { opacity: 0, y: 26, scale: 0.97 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: { delay: i * 0.06, type: "spring" as const, stiffness: 220, damping: 22 } });

export default function App() {
  const [view, setView] = useState<View>("home");
  const [emps, setEmps] = useState<Employee[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("All");
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<string>();
  const [form, setForm] = useState<{ open: boolean; emp?: Employee }>({ open: false });
  const [taskForm, setTaskForm] = useState(false);

  const load = useCallback(async () => {
    try { const [e, t] = await Promise.all([api.employees(), api.tasks()]); setEmps(e); setTasks(t); setErr(""); }
    catch (e) { setErr(`Can't reach the API (${B}). ${(e as Error).message}. If the backend is on Render, wait ~60s for it to wake up and retry; also check VITE_API_URL and CLIENT_URL.`); console.error(e); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const progressOf = (id: string) => { const t = tasks.filter((x) => x.employee === id); return t.length ? Math.round(t.reduce((a, b) => a + b.progress, 0) / t.length) : 0; };
  const byId = useMemo(() => Object.fromEntries(emps.map((e) => [e._id, e])), [emps]);
  const depts = ["All", ...Array.from(new Set(emps.map((e) => e.department).filter(Boolean))) as string[]];
  const shown = emps.filter((e) => (dept === "All" || e.department === dept) && [e.name, e.role, e.department, ...e.skills].join(" ").toLowerCase().includes(q.toLowerCase()));
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await load(); } catch (e) { setErr((e as Error).message); } };
  const avg = tasks.length ? Math.round(tasks.reduce((a, b) => a + b.progress, 0) / tasks.length) : 0;
  const done = tasks.filter((t) => t.status === "done").length;
  const urgent = tasks.filter((t) => t.priority === "high" && t.status !== "done");
  const move = (t: Task, d: number) => {
    const i = STATUSES.findIndex((s) => s.key === t.status), n = STATUSES[Math.min(3, Math.max(0, i + d))].key;
    act(() => api.saveTask({ ...t, status: n, progress: n === "done" ? 100 : t.progress }));
  };
  const stats = [
    { k: "Team members", v: emps.length, s: "", c: "var(--violet)" }, { k: "Open tasks", v: tasks.length - done, s: "", c: "var(--blue)" },
    { k: "Shipped", v: done, s: "", c: "var(--lime)" }, { k: "Avg progress", v: avg, s: "%", c: "var(--pink)" },
  ];

  const empCard = (e: Employee) => (
    <div className="glass mini" key={e._id} onClick={() => setSel(e._id)} style={{ cursor: "pointer" }}>
      <AvatarRing name={e.name} src={e.avatar} value={progressOf(e._id)} size={46} />
      <div><b>{e.name}</b><small>{e.role}</small></div>
    </div>
  );

  return (
    <>
      <Aurora />
      <div className="wrap">
        <header className="glass topbar">
          <Logo />
          <nav className="tabs">{NAV.map((n) => (
            <button key={n.key} className={view === n.key ? "on" : ""} onClick={() => setView(n.key)} aria-label={n.label}>
              {view === n.key && <motion.span layoutId="pill" className="pill" transition={{ type: "spring", stiffness: 380, damping: 30 }} />}
              <span className="l">{n.icon}<span>{n.label}</span></span>
            </button>))}</nav>
          <label className="search"><SearchIcon fontSize="small" /><input placeholder="Search people" aria-label="Search people" value={q} onChange={(e) => { setQ(e.target.value); setView("team"); }} /></label>
          <button className="btn ghost" onClick={() => setTaskForm(true)}><AddIcon fontSize="small" />Task</button>
          <button className="btn" onClick={() => setForm({ open: true })}><AddIcon fontSize="small" />Employee</button>
        </header>

        {err && <div className="err" role="alert">{err}</div>}

        <AnimatePresence mode="wait">
          <motion.main key={view} initial={{ opacity: 0, y: 18, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -12, filter: "blur(6px)" }} transition={{ duration: 0.3 }}>

            {view === "home" && (
              <div className="bento">
                <motion.div className="s4" {...stagger(0)}>
                  <div className="glass card hero">
                    <div className="hero-l">
                      <h1 className="h1"><TextReveal text="Know who's shipping what." /></h1>
                      <p className="sub">Every person and every task in one live view. Move work forward, watch progress fill up, and catch blockers before they bite.</p>
                      <div><GlowButton onClick={() => setView("board")}>Open the board</GlowButton></div>
                    </div>
                    <div className="hero-r">
                      <span className="fbadge a"><i className="dot" />{done} shipped</span>
                      <span className="fbadge b">{avg}% team progress</span>
                      <Suspense fallback={null}><Hero3D /></Suspense>
                    </div>
                  </div>
                </motion.div>

                {loading ? [0, 1, 2, 3].map((i) => <div key={i} className="sk" />) : stats.map((s, i) => (
                  <motion.div key={s.k} {...stagger(i + 1)}><TiltCard className="stat" style={{ ["--c" as string]: s.c }}>
                    <div className="k">{s.k}</div><div className="n"><CountUp to={s.v} suffix={s.s} /></div></TiltCard></motion.div>))}

                {emps.length > 0 && <motion.div className="s4" {...stagger(5)}><Marquee>{emps.map(empCard)}</Marquee></motion.div>}

                <motion.div className="s2" {...stagger(6)}><TiltCard>
                  <h3 className="t">Progress by person</h3>
                  <div className="list">{emps.map((e) => (
                    <div key={e._id} className="row" onClick={() => setSel(e._id)} style={{ cursor: "pointer" }}>
                      <Av name={e.name} src={e.avatar} />
                      <div className="grow"><div className="between"><span>{e.name}</span><span className="lime">{progressOf(e._id)}%</span></div>
                        <div className="bar"><motion.div initial={{ width: 0 }} animate={{ width: `${progressOf(e._id)}%` }} transition={{ duration: 1, delay: 0.3 }} /></div></div>
                    </div>))}</div>
                </TiltCard></motion.div>

                <motion.div className="s2" {...stagger(7)}><TiltCard>
                  <h3 className="t">Needs attention</h3>
                  <div className="list">{urgent.map((t) => (
                    <div key={t._id} className="row"><Av name={byId[t.employee ?? ""]?.name} src={byId[t.employee ?? ""]?.avatar} />
                      <div className="grow"><div className="ell">{t.title}</div><small className="mut">{byId[t.employee ?? ""]?.name}{t.due ? ` · due ${new Date(t.due).toLocaleDateString()}` : ""}</small></div>
                      <span className="chip" data-p="high">{t.progress}%</span></div>))}
                    {urgent.length === 0 && <div className="mut">All clear. No high-priority work is open.</div>}</div>
                </TiltCard></motion.div>
              </div>
            )}

            {view === "team" && (<>
              <div className="filters">{depts.map((d) => <button key={d} className={dept === d ? "on" : ""} onClick={() => setDept(d)}>{d}</button>)}</div>
              <div className="team">
                {loading && [0, 1, 2].map((i) => <div key={i} className="sk" />)}
                {shown.map((e, i) => (
                  <motion.div key={e._id} {...stagger(i)}><TiltCard onClick={() => setSel(e._id)}>
                    <div className="row"><AvatarRing name={e.name} src={e.avatar} value={progressOf(e._id)} size={76} />
                      <div className="grow"><b style={{ fontSize: 18 }} className="ell" >{e.name}</b><div className="mut ell">{e.role}</div><span className="lime">{progressOf(e._id)}% progress</span></div></div>
                    <div className="chips"><span className="chip f">{e.department}</span>{e.skills.slice(0, 3).map((s) => <span key={s} className="chip">{s}</span>)}</div>
                  </TiltCard></motion.div>))}
              </div>
              {!loading && shown.length === 0 && <div className="empty">No one matches that. Try another name, role or skill, or add a new employee.</div>}
            </>)}

            {view === "board" && (
              <div className="cols">{STATUSES.map((s) => (
                <div key={s.key}>
                  <div className="colh" style={{ ["--c" as string]: s.color }}><i />{s.label}<span className="chip">{tasks.filter((t) => t.status === s.key).length}</span></div>
                  <div className="col">{tasks.filter((t) => t.status === s.key).map((t) => (
                    <motion.div key={t._id} layout layoutId={t._id} transition={{ type: "spring", stiffness: 300, damping: 30 }}>
                      <TiltCard className="task">
                        <div className="between" style={{ alignItems: "flex-start" }}><h4>{t.title}</h4>
                          <button className="icon" onClick={() => act(() => api.delTask(t._id))} aria-label="Delete task"><DeleteIcon fontSize="small" /></button></div>
                        <div className="row" style={{ margin: "12px 0 4px" }}><Av name={byId[t.employee ?? ""]?.name} src={byId[t.employee ?? ""]?.avatar} />
                          <span className="mut grow ell" style={{ fontSize: 13 }}>{byId[t.employee ?? ""]?.name}</span><span className="chip" data-p={t.priority}>{t.priority}</span></div>
                        <Slider size="small" value={t.progress} disabled={t.status === "done"} color="secondary" aria-label="Progress"
                          onChange={(_, v) => setTasks((p) => p.map((x) => x._id === t._id ? { ...x, progress: v as number } : x))}
                          onChangeCommitted={(_, v) => act(() => api.saveTask({ ...t, progress: v as number }))} />
                        <div className="between"><small className="mut">{t.progress}%{t.due ? ` · ${new Date(t.due).toLocaleDateString()}` : ""}</small>
                          <span className="row" style={{ gap: 6 }}><button className="icon" disabled={t.status === "todo"} onClick={() => move(t, -1)} aria-label="Move back"><LeftIcon fontSize="small" /></button>
                            <button className="icon" disabled={t.status === "done"} onClick={() => move(t, 1)} aria-label="Move forward"><RightIcon fontSize="small" /></button></span></div>
                      </TiltCard>
                    </motion.div>))}</div>
                </div>))}</div>
            )}
            {view === "guide" && <GuidePage />}
          </motion.main>
        </AnimatePresence>
      </div>

      <Profile emp={sel ? byId[sel] : undefined} tasks={tasks.filter((t) => t.employee === sel)} progress={sel ? progressOf(sel) : 0} onClose={() => setSel(undefined)}
        onEdit={() => { setForm({ open: true, emp: sel ? byId[sel] : undefined }); setSel(undefined); }}
        onDelete={() => { if (sel && confirm("Delete this employee and their tasks?")) { act(() => api.delEmployee(sel)); setSel(undefined); } }} />
      {form.open && <EmployeeForm open initial={form.emp} onClose={() => setForm({ open: false })} onSave={(e) => { act(() => api.saveEmployee(e)); setForm({ open: false }); }} />}
      {taskForm && <TaskForm open employees={emps} onClose={() => setTaskForm(false)} onSave={(t) => { act(() => api.saveTask(t)); setTaskForm(false); }} />}
    </>
  );
}
