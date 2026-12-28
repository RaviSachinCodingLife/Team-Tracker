import { Box } from "../components/Box";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, Chip, FormControlLabel, MenuItem, Switch, Tab, Table, TableBody, TableCell, TableHead, TableRow, Tabs, TextField } from "@mui/material";
import PrintIcon from "@mui/icons-material/PrintRounded";
import { Card, Empty, ErrorBar, Loading, PageHeader, Typography, UserAvatar } from "../components/Common";
import ExportMenu from "../components/ExportMenu";
import Gantt from "../components/Gantt";
import GoalsPanel from "../components/GoalsPanel";
import MemberDialog from "../components/MemberDialog";
import MemberReport, { RangePicker, useRange } from "../components/MemberReport";
import TaskDrawer from "../components/TaskDrawer";
import { HEALTH, fmtDate } from "../lib/util";
import type { Health, MemberReport as R, Task } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

function GanttPanel({ mineOnly }: { mineOnly?: boolean }) {
  const { employees, projects, isManager } = useData();
  const [who, setWho] = useState("all"), [hideDone, setHideDone] = useState(true), [health, setHealth] = useState<Health | "all">("all"), [project, setProject] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const q = useApi<{ today: string; tasks: Task[]; summary: Record<string, number> }>(`/reports/gantt?completed=${hideDone ? 0 : 1}${who !== "all" ? `&assignee=${who}` : ""}${project !== "all" ? `&project=${project}` : ""}`);
  const tasks = useMemo(() => (q.data?.tasks ?? []).filter((t) => health === "all" || t.health === health), [q.data, health]);
  const sum = q.data?.summary ?? {};
  return (
    <>
      <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", mb: 2, alignItems: "center" }}>
        {!mineOnly && <TextField select value={who} onChange={(e) => setWho(e.target.value)} sx={{ minWidth: 200, bgcolor: "#fff", borderRadius: 2 }}><MenuItem value="all">Whole team</MenuItem>{employees.map((u) => <MenuItem key={u._id} value={u._id}>{u.name}</MenuItem>)}</TextField>}
        {projects.length > 0 && <TextField select value={project} onChange={(e) => setProject(e.target.value)} sx={{ minWidth: 190, bgcolor: "#fff", borderRadius: 2 }}><MenuItem value="all">All projects</MenuItem>{projects.map((p) => <MenuItem key={p._id} value={p._id}>{p.name}</MenuItem>)}</TextField>}
        <FormControlLabel control={<Switch checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />} label="Hide completed" />
        <Box sx={{ display: "flex", gap: 0.8, flexWrap: "wrap" }}>
          <Chip label="All" clickable onClick={() => setHealth("all")} color={health === "all" ? "primary" : "default"} variant={health === "all" ? "filled" : "outlined"} />
          {(["on_track", "at_risk", "delayed", "in_review", "upcoming", "completed"] as Health[]).map((h) => sum[h] ? <Chip key={h} clickable onClick={() => setHealth(h)} label={`${HEALTH[h].label} ${sum[h]}`} sx={{ bgcolor: health === h ? HEALTH[h].color : HEALTH[h].color + "22", color: health === h ? "#fff" : HEALTH[h].color }} /> : null)}
        </Box>
        {isManager && <><Box sx={{ flex: 1 }} /><ExportMenu path={`/export/tasks${project !== "all" ? `?project=${project}` : ""}`} label="Export tasks" /></>}
      </Box>
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !q.data} />
      <Card sx={{ p: 2 }}>
        {q.data && tasks.length === 0 && <Empty title="No tasks to show" text="Assign tasks with a start and end date to see them on the chart." />}
        {q.data && tasks.length > 0 && <Gantt tasks={tasks} today={q.data.today} showAssignee={!mineOnly} onOpen={(t) => setOpen(t._id)} />}
        {tasks.length > 0 && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>The outlined bar is the baseline (planned start to expected end). The coloured fill is the real progress. A task is <b>on track</b> when its progress is within 10 points of the black tick, <b>at risk</b> within 30, and <b>delayed</b> beyond that or after its deadline.</Typography>}
      </Card>
      {open && <TaskDrawer id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function TeamReports() {
  const { isManager } = useData();
  const range = useRange();
  const q = useApi<{ from: string; to: string; members: R[] }>(`/reports/team?from=${range.from}&to=${range.to}`);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap", mb: 2 }}>
        <RangePicker preset={range.preset} setPreset={range.setPreset} /><Box sx={{ flex: 1 }} />
        {isManager && <ExportMenu path={`/export/team-report?from=${range.from}&to=${range.to}`} label="Export report" />}
        <Button startIcon={<PrintIcon />} onClick={() => window.print()} className="no-print">Print / Save PDF</Button>
      </Box>
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !q.data} />
      {q.data && (
        <Card sx={{ p: 0, overflow: "hidden" }} className="print-area">
          <Box sx={{ p: 2 }}><Typography variant="h6">Team performance</Typography><Typography variant="body2" color="text.secondary">{fmtDate(q.data.from)} to {fmtDate(q.data.to)}</Typography></Box>
          <Box className="hscroll">
            <Table size="small">
              <TableHead><TableRow><TableCell>Member</TableCell><TableCell align="center">Tasks done</TableCell><TableCell align="center">On time</TableCell><TableCell align="center">Overdue</TableCell><TableCell align="center">Hours logged / planned</TableCell><TableCell align="center">Present</TableCell><TableCell align="center">Absent</TableCell><TableCell align="center">Leave</TableCell><TableCell align="center">Log discipline</TableCell><TableCell align="center">Goals</TableCell></TableRow></TableHead>
              <TableBody>
                {q.data.members.map((m) => (
                  <TableRow key={m.user._id} hover sx={{ cursor: "pointer" }} onClick={() => setOpen(m.user._id)}>
                    <TableCell><Box sx={{ display: "flex", gap: 1.2, alignItems: "center" }}><UserAvatar user={m.user} size={30} /><Box><Typography sx={{ fontWeight: 700, fontSize: 14 }}>{m.user.name}</Typography><Typography variant="caption" color="text.secondary">{m.user.jobTitle}</Typography></Box></Box></TableCell>
                    <TableCell align="center">{m.tasks.completed}/{m.tasks.total}</TableCell>
                    <TableCell align="center">{m.tasks.onTimeRate == null ? "-" : `${m.tasks.onTimeRate}%`}</TableCell>
                    <TableCell align="center" sx={{ color: m.tasks.overdue ? "error.main" : undefined, fontWeight: m.tasks.overdue ? 700 : 400 }}>{m.tasks.overdue}</TableCell>
                    <TableCell align="center">{m.hours.logged}h / {m.hours.estimated}h</TableCell>
                    <TableCell align="center">{m.attendance.present}</TableCell><TableCell align="center">{m.attendance.absent}</TableCell><TableCell align="center">{m.attendance.leave}</TableCell>
                    <TableCell align="center"><Chip size="small" label={`${m.logs.compliance}%`} color={m.logs.compliance >= 90 ? "success" : m.logs.compliance >= 60 ? "warning" : "error"} /></TableCell>
                    <TableCell align="center">{m.goals && m.goals.total ? `${m.goals.achieved}/${m.goals.total}` : "-"}</TableCell>
                  </TableRow>
                ))}
                {q.data.members.length === 0 && <TableRow><TableCell colSpan={10}><Empty title="No team members yet" /></TableCell></TableRow>}
              </TableBody>
            </Table>
          </Box>
        </Card>
      )}
      <Typography variant="caption" color="text.secondary" className="no-print" sx={{ display: "block", mt: 1 }}>Click a member to open their full report.</Typography>
      {open && <MemberDialog userId={open} initialTab={1} onClose={() => setOpen(null)} />}
    </>
  );
}

export default function Reports() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const canManage = user?.role === "manager" || user?.role === "lead";
  const tabs = canManage ? ["gantt", "members", "goals"] : ["report", "goals", "gantt"];
  const tab = Math.max(0, tabs.indexOf(sp.get("tab") || tabs[0]));
  const setTab = (i: number) => setSp({ tab: tabs[i] }, { replace: true });
  return (
    <>
      <PageHeader title={canManage ? "Reports and goals" : "My report and goals"} subtitle={canManage ? "Check progress against the baseline, see how each person is doing and track goals." : "Your tasks, hours, attendance, work-log record and goals."} />
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }} className="no-print" variant="scrollable" scrollButtons="auto">
        {canManage ? [<Tab key="g" label="Gantt chart" />, <Tab key="m" label="Member reports" />, <Tab key="o" label="Goals" />] : [<Tab key="r" label="My report" />, <Tab key="o" label="My goals" />, <Tab key="g" label="My Gantt chart" />]}
      </Tabs>
      {canManage ? (tab === 0 ? <GanttPanel /> : tab === 1 ? <TeamReports /> : <GoalsPanel />) : tab === 0 ? (user ? <MemberReport userId={user._id} /> : null) : tab === 1 ? <GoalsPanel /> : <GanttPanel mineOnly />}
    </>
  );
}
