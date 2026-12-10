import { Box, Button, Chip, Typography } from "@mui/material";
import { useNavigate } from "react-router-dom";
import AddIcon from "@mui/icons-material/AddRounded";
import EditNoteIcon from "@mui/icons-material/EditNoteRounded";
import { AttentionList, Card, Empty, ErrorBar, HealthChip, Loading, PageHeader, StatCard, UserAvatar } from "../components/Common";
import { ProgressBar } from "../components/TaskBits";
import { fmtDate, fmtMinutes, fmtShort, fmtTime } from "../lib/util";
import type { DayStatus, EmpDash, MgrDash } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

const ST: Record<DayStatus, { label: string; color: string }> = {
  present: { label: "In", color: "#10b981" }, not_in: { label: "Not in yet", color: "#f59e0b" }, absent: { label: "Absent", color: "#ef4444" },
  leave: { label: "On leave", color: "#3b82f6" }, weekend: { label: "Off", color: "#94a3b8" }, future: { label: "-", color: "#94a3b8" }, na: { label: "-", color: "#94a3b8" },
};
const greet = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

export default function Dashboard() {
  const { user } = useAuth();
  const nav = useNavigate();
  const q = useApi<MgrDash | EmpDash>("/reports/dashboard");
  const d = q.data;
  const first = user?.name.split(" ")[0];
  return (
    <>
      <PageHeader title={`${greet()}, ${first}`} subtitle={d ? fmtDate(d.today) : "Loading your workspace"}
        actions={d?.role === "manager" ? <Button variant="contained" startIcon={<AddIcon />} onClick={() => nav("/tasks?new=1")}>New task</Button> : undefined} />
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !d} />
      {d?.role === "manager" && <Manager d={d} />}
      {d?.role === "employee" && <Employee d={d} />}
    </>
  );
}

function Manager({ d }: { d: MgrDash }) {
  const nav = useNavigate();
  const s = d.stats;
  return (
    <Box className="grid" sx={{ gap: 2 }}>
      <Box className="grid g4">
        <StatCard label="Present today" value={`${s.present}/${s.team}`} color="#10b981" hint={`${s.notIn} not in · ${s.onLeave} on leave`} onClick={() => nav("/attendance")} />
        <StatCard label="Open tasks" value={s.open} color="#4f46e5" onClick={() => nav("/tasks")} />
        <StatCard label="Waiting for review" value={s.inReview} color="#8b5cf6" onClick={() => nav("/tasks?filter=review")} />
        <StatCard label="Overdue" value={s.overdue} color="#ef4444" onClick={() => nav("/tasks?filter=overdue")} />
        <StatCard label="At risk / delayed" value={s.atRisk} color="#f59e0b" onClick={() => nav("/reports")} />
        <StatCard label="Completed this week" value={s.completedWeek} color="#3b82f6" />
      </Box>
      <Box className="grid g2">
        <Card>
          <Typography variant="h6" sx={{ mb: 1.5 }}>Needs attention {d.attention.length > 0 && <Chip size="small" color="error" label={d.attention.length} sx={{ ml: 1 }} />}</Typography>
          <AttentionList items={d.attention} />
        </Card>
        <Card>
          <Typography variant="h6" sx={{ mb: 1.5 }}>Team today</Typography>
          {d.today_team.length === 0 && <Empty title="No team members yet" text="Add people from the Team page." action={<Button variant="contained" onClick={() => nav("/team")}>Go to Team</Button>} />}
          <Box sx={{ display: "grid", gap: 0.5 }}>
            {d.today_team.map((t) => (
              <Box key={t.user._id} onClick={() => nav(`/team?member=${t.user._id}`)} sx={{ display: "flex", alignItems: "center", gap: 1.5, p: 1, borderRadius: 2, cursor: "pointer", "&:hover": { bgcolor: "#f5f6ff" } }}>
                <UserAvatar user={t.user} size={34} />
                <Box sx={{ flex: 1, minWidth: 0 }}><Typography sx={{ fontWeight: 700, fontSize: 14 }} noWrap>{t.user.name}</Typography><Typography variant="caption" color="text.secondary">{t.status === "present" ? `In since ${fmtTime(t.in)}` : t.user.jobTitle}</Typography></Box>
                <Chip size="small" label={ST[t.status].label} sx={{ bgcolor: ST[t.status].color + "1f", color: ST[t.status].color, fontWeight: 700 }} />
              </Box>
            ))}
          </Box>
        </Card>
      </Box>
      <Box className="grid g2">
        <Card>
          <Typography variant="h6" sx={{ mb: 1.5 }}>Workload and progress</Typography>
          {d.workload.length === 0 && <Empty title="Nothing here yet" />}
          <Box sx={{ display: "grid", gap: 1.5 }}>
            {d.workload.map((w) => (
              <Box key={w.user._id} onClick={() => nav(`/team?member=${w.user._id}`)} sx={{ cursor: "pointer" }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.5 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}><UserAvatar user={w.user} size={26} /><Typography sx={{ fontWeight: 600, fontSize: 14 }}>{w.user.name}</Typography></Box>
                  <Typography variant="body2" color="text.secondary">{w.open} open{w.delayed ? ` · ${w.delayed} behind` : ""} · {w.progress}%</Typography>
                </Box>
                <ProgressBar task={{ progress: w.progress, baseline: 0, health: w.delayed ? "at_risk" : "on_track", status: "in_progress" }} />
              </Box>
            ))}
          </Box>
        </Card>
        <Card>
          <Typography variant="h6" sx={{ mb: 1.5 }}>Recent work logs</Typography>
          {d.recentLogs.length === 0 && <Empty title="No work logs yet" text="They appear here as soon as your team fills them." />}
          {d.recentLogs.map((l) => (
            <Box key={l._id} onClick={() => nav(`/logs?date=${l.date}&user=${l.user}`)} sx={{ display: "flex", alignItems: "center", gap: 1.5, p: 1, borderRadius: 2, cursor: "pointer", "&:hover": { bgcolor: "#f5f6ff" } }}>
              <EditNoteIcon color="primary" />
              <Box sx={{ flex: 1 }}><Typography sx={{ fontWeight: 600, fontSize: 14 }}>{(d.today_team.find((t) => t.user._id === l.user)?.user.name) ?? "Team member"}</Typography><Typography variant="caption" color="text.secondary">{fmtShort(l.date)} · {l.entries.length} entries</Typography></Box>
              <Chip size="small" label={fmtMinutes(l.totalMinutes)} />
            </Box>
          ))}
        </Card>
      </Box>
    </Box>
  );
}

function Employee({ d }: { d: EmpDash }) {
  const nav = useNavigate();
  const { today } = useData();
  const s = d.stats;
  return (
    <Box className="grid" sx={{ gap: 2 }}>
      <Card sx={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap", background: "linear-gradient(135deg,#eef0ff,#e6fbff)" }}>
        <Box sx={{ flex: 1, minWidth: 220 }}>
          <Typography sx={{ fontWeight: 800 }}>{d.checkedIn ? `You checked in at ${fmtTime(d.checkedIn)}` : "You are not checked in yet"}</Typography>
          <Typography variant="body2" color="text.secondary">{d.logFiled ? "Today's work log is filed. Thank you!" : "Remember to fill today's work log before you log out."}</Typography>
        </Box>
        {!d.logFiled && <Button variant="contained" startIcon={<EditNoteIcon />} onClick={() => nav(`/logs?date=${today}`)}>Fill today's log</Button>}
      </Card>
      <Box className="grid g4">
        <StatCard label="Open tasks" value={s.open} color="#4f46e5" onClick={() => nav("/tasks")} />
        <StatCard label="In review" value={s.inReview} color="#8b5cf6" />
        <StatCard label="Overdue" value={s.overdue} color="#ef4444" />
        <StatCard label="Hours this week" value={s.hoursWeek} color="#06b6d4" onClick={() => nav("/logs")} />
        <StatCard label="Days present (month)" value={s.presentMonth} color="#10b981" onClick={() => nav("/attendance")} />
        <StatCard label="Completed" value={s.completed} color="#3b82f6" />
      </Box>
      <Box className="grid g2">
        <Card><Typography variant="h6" sx={{ mb: 1.5 }}>Needs attention</Typography><AttentionList items={d.attention} empty="All clear. You are on top of everything." /></Card>
        <Card>
          <Typography variant="h6" sx={{ mb: 1.5 }}>My upcoming tasks</Typography>
          {d.tasks.length === 0 && <Empty title="No open tasks" text="Your manager will assign work to you here." />}
          <Box sx={{ display: "grid", gap: 1.5 }}>
            {d.tasks.map((t) => (
              <Box key={t._id} onClick={() => nav(`/tasks?task=${t._id}`)} sx={{ cursor: "pointer", p: 1.2, borderRadius: 2, "&:hover": { bgcolor: "#f5f6ff" } }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, mb: 0.7 }}><Typography sx={{ fontWeight: 700, fontSize: 14 }} noWrap>{t.title}</Typography><HealthChip health={t.health} /></Box>
                <ProgressBar task={t} />
                <Typography variant="caption" color="text.secondary">Due {fmtShort(t.expectedEnd)} · {t.progress}% done</Typography>
              </Box>
            ))}
          </Box>
        </Card>
      </Box>
    </Box>
  );
}
