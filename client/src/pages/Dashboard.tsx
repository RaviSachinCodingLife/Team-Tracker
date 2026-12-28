import { KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Chip } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import AddIcon from "@mui/icons-material/AddRounded";
import EditNoteIcon from "@mui/icons-material/EditNoteRounded";
import {
  AttentionList,
  Box,
  Card,
  Empty,
  ErrorBar,
  HealthChip,
  Loading,
  PageHeader,
  StatCard,
  Typography,
  UserAvatar,
} from "../components/Common";
import { ProgressBar } from "../components/TaskBits";
import { fmtDate, fmtMinutes, fmtShort, fmtTime } from "../lib/util";
import type { DayStatus, EmpDash, LeadDash, MgrDash, TeamDash } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

const ST: Record<DayStatus, { label: string; color: string }> = {
  present: { label: "In", color: "#10b981" },
  not_in: { label: "Not in yet", color: "#f59e0b" },
  absent: { label: "Absent", color: "#ef4444" },
  leave: { label: "On leave", color: "#3b82f6" },
  weekend: { label: "Off", color: "#94a3b8" },
  holiday: { label: "Holiday", color: "#f97316" },
  future: { label: "-", color: "#94a3b8" },
  na: { label: "-", color: "#94a3b8" },
};
const ST_FALLBACK = { label: "-", color: "#94a3b8" };

const greet = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const gridGapSx: SxProps<Theme> = { gap: 2 };
const cardTitleSx: SxProps<Theme> = { mb: 1.5 };
const titleRowSx: SxProps<Theme> = { display: "flex", alignItems: "center", gap: 1, mb: 1.5 };
const listSx: SxProps<Theme> = { display: "grid", gap: 0.5 };
const listLooseSx: SxProps<Theme> = { display: "grid", gap: 1.5 };
const clickRowSx: SxProps<Theme> = {
  display: "flex",
  alignItems: "center",
  gap: 1.5,
  p: 1,
  borderRadius: 2,
  cursor: "pointer",
  "&:hover": { bgcolor: "#f5f6ff" },
};
const growSx: SxProps<Theme> = { flex: 1, minWidth: 0 };
const nameSx: SxProps<Theme> = { fontWeight: 700, fontSize: 14 };
const nameMedSx: SxProps<Theme> = { fontWeight: 600, fontSize: 14 };
const workloadItemSx: SxProps<Theme> = { cursor: "pointer" };
const workloadHeadSx: SxProps<Theme> = { display: "flex", justifyContent: "space-between", gap: 1, mb: 0.5 };
const workloadWhoSx: SxProps<Theme> = { display: "flex", alignItems: "center", gap: 1, minWidth: 0 };
const heroSx: SxProps<Theme> = {
  display: "flex",
  alignItems: "center",
  gap: 2,
  flexWrap: "wrap",
  background: "linear-gradient(135deg,#eef0ff,#e6fbff)",
};
const heroTextSx: SxProps<Theme> = { flex: 1, minWidth: 220 };
const heroTitleSx: SxProps<Theme> = { fontWeight: 800 };
const taskRowSx: SxProps<Theme> = {
  cursor: "pointer",
  p: 1.2,
  borderRadius: 2,
  "&:hover": { bgcolor: "#f5f6ff" },
};
const leadHeadSx: SxProps<Theme> = { display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap", mb: 1.5 };
const leadMineSx: SxProps<Theme> = { mt: 4, mb: 1.5 };
const taskHeadSx: SxProps<Theme> = { display: "flex", justifyContent: "space-between", gap: 1, mb: 0.7 };

// Makes a clickable Box keyboard accessible (Enter or Space).
const clickable = (go: () => void) => ({
  role: "button" as const,
  tabIndex: 0,
  onClick: go,
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      go();
    }
  },
});

export default function Dashboard() {
  const { user } = useAuth();
  const nav = useNavigate();
  const q = useApi<MgrDash | LeadDash | EmpDash>("/reports/dashboard");
  const d = q.data;
  const first = (user?.name ?? "").trim().split(" ")[0];
  const title = first ? `${greet()}, ${first}` : greet();

  return (
    <>
      <PageHeader
        title={title}
        subtitle={d ? fmtDate(d.today) : "Loading your workspace"}
        actions={
          d?.role === "manager" || d?.role === "lead" ? (
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => nav("/tasks?new=1")}>
              New task
            </Button>
          ) : undefined
        }
      />
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !d} />
      {d?.role === "manager" && <Manager d={d} />}
      {d?.role === "lead" && (
        <>
          <Box sx={leadHeadSx}>
            <Typography variant="h6">Your team</Typography>
            {d.projects.map((p) => (
              <Chip key={p._id} size="small" variant="outlined" label={p.name} avatar={<span className="dot" style={{ background: p.color, marginLeft: 8 }} />} />
            ))}
          </Box>
          <Manager d={d} lead />
          <Typography variant="h6" sx={leadMineSx}>
            My own work
          </Typography>
          <Employee d={d.mine} />
        </>
      )}
      {d?.role === "employee" && <Employee d={d} />}
    </>
  );
}

function Manager({ d, lead = false }: { d: TeamDash; lead?: boolean }) {
  const nav = useNavigate();
  const { userById } = useData();
  const s = d.stats;

  return (
    <Box className="grid" sx={gridGapSx}>
      <Box className="grid g4">
        <StatCard
          label="Present today"
          value={`${s.present}/${s.team}`}
          color="#10b981"
          hint={`${s.notIn} not in · ${s.onLeave} on leave`}
          onClick={() => nav("/attendance")}
        />
        <StatCard label="Open tasks" value={s.open} color="#4f46e5" onClick={() => nav("/tasks")} />
        <StatCard label="Waiting for review" value={s.inReview} color="#8b5cf6" onClick={() => nav("/tasks?filter=review")} />
        <StatCard label="Overdue" value={s.overdue} color="#ef4444" onClick={() => nav("/tasks?filter=overdue")} />
        <StatCard label="At risk / delayed" value={s.atRisk} color="#f59e0b" onClick={() => nav("/reports")} />
        <StatCard label="Completed this week" value={s.completedWeek} color="#3b82f6" />
        {!lead && <StatCard label="Overtime (7 days)" value={s.overtimeDays ?? 0} color="#f97316" hint="Days above the expected hours" onClick={() => nav("/overtime")} />}
        {!lead && <StatCard label="Approvals waiting" value={s.pendingApprovals ?? 0} color="#0ea5e9" hint="Leaves, WFH, overtime, corrections" onClick={() => nav("/leaves")} />}
      </Box>

      <Box className="grid g2">
        <Card>
          <Box sx={titleRowSx}>
            <Typography variant="h6">Needs attention</Typography>
            {d.attention.length > 0 && <Chip size="small" color="error" label={d.attention.length} />}
          </Box>
          <AttentionList items={d.attention} />
        </Card>

        <Card>
          <Typography variant="h6" sx={cardTitleSx}>
            {lead ? "Your team today" : "Team today"}
          </Typography>
          {d.today_team.length === 0 && (
            <Empty
              title="No team members yet"
              text="Add people from the Team page."
              action={
                <Button variant="contained" onClick={() => nav("/team")}>
                  Go to Team
                </Button>
              }
            />
          )}
          <Box sx={listSx}>
            {d.today_team.map((t) => {
              const st = ST[t.status] ?? ST_FALLBACK;
              const chipSx: SxProps<Theme> = { bgcolor: st.color + "1f", color: st.color, fontWeight: 700 };
              return (
                <Box key={t.user._id} {...clickable(() => nav(`/team?member=${t.user._id}`))} sx={clickRowSx}>
                  <UserAvatar user={t.user} size={34} />
                  <Box sx={growSx}>
                    <Typography sx={nameSx} noWrap>
                      {t.user.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t.status === "present" && t.in ? `In since ${fmtTime(t.in)}` : t.user.jobTitle}
                    </Typography>
                  </Box>
                  {t.wfh && t.status === "present" && <Chip size="small" label="WFH" variant="outlined" />}
                  <Chip size="small" label={st.label} sx={chipSx} />
                </Box>
              );
            })}
          </Box>
        </Card>
      </Box>

      <Box className="grid g2">
        <Card>
          <Typography variant="h6" sx={cardTitleSx}>
            Workload and progress
          </Typography>
          {d.workload.length === 0 && <Empty title="Nothing here yet" />}
          <Box sx={listLooseSx}>
            {d.workload.map((w) => (
              <Box key={w.user._id} {...clickable(() => nav(`/team?member=${w.user._id}`))} sx={workloadItemSx}>
                <Box sx={workloadHeadSx}>
                  <Box sx={workloadWhoSx}>
                    <UserAvatar user={w.user} size={26} />
                    <Typography sx={nameMedSx} noWrap>
                      {w.user.name}
                    </Typography>
                  </Box>
                  <Typography variant="body2" color="text.secondary">
                    {w.open} open{w.delayed ? ` · ${w.delayed} behind` : ""} · {w.progress}%
                  </Typography>
                </Box>
                <ProgressBar
                  task={{
                    progress: w.progress,
                    baseline: 0,
                    health: w.delayed ? "at_risk" : "on_track",
                    status: "in_progress",
                  }}
                />
              </Box>
            ))}
          </Box>
        </Card>

        <Card>
          <Typography variant="h6" sx={cardTitleSx}>
            Recent work logs
          </Typography>
          {d.recentLogs.length === 0 && (
            <Empty title="No work logs yet" text="They appear here as soon as your team fills them." />
          )}
          {d.recentLogs.map((l) => {
            const name =
              userById(l.user)?.name ?? d.today_team.find((t) => t.user._id === l.user)?.user.name ?? "Team member";
            return (
              <Box
                key={l._id}
                {...clickable(() => nav(`/logs?date=${l.date}&user=${l.user}`))}
                sx={clickRowSx}
              >
                <EditNoteIcon color="primary" />
                <Box sx={growSx}>
                  <Typography sx={nameMedSx}>{name}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {fmtShort(l.date)} · {l.entries.length} {l.entries.length === 1 ? "entry" : "entries"}
                  </Typography>
                </Box>
                <Chip size="small" label={fmtMinutes(l.totalMinutes)} />
              </Box>
            );
          })}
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
    <Box className="grid" sx={gridGapSx}>
      <Card sx={heroSx}>
        <Box sx={heroTextSx}>
          <Typography sx={heroTitleSx}>
            {d.checkedIn ? `You checked in at ${fmtTime(d.checkedIn)}` : "You are not checked in yet"}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {d.logFiled
              ? "Today's work log is filed. Thank you!"
              : "Remember to fill today's work log before you log out."}
          </Typography>
        </Box>
        {!d.logFiled && (
          <Button variant="contained" startIcon={<EditNoteIcon />} onClick={() => nav(`/logs?date=${today}`)}>
            Fill today's log
          </Button>
        )}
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
        <Card>
          <Typography variant="h6" sx={cardTitleSx}>
            Needs attention
          </Typography>
          <AttentionList items={d.attention} empty="All clear. You are on top of everything." />
        </Card>

        <Card>
          <Typography variant="h6" sx={cardTitleSx}>
            My upcoming tasks
          </Typography>
          {d.tasks.length === 0 && <Empty title="No open tasks" text="Your manager will assign work to you here." />}
          <Box sx={listLooseSx}>
            {d.tasks.map((t) => (
              <Box key={t._id} {...clickable(() => nav(`/tasks?task=${t._id}`))} sx={taskRowSx}>
                <Box sx={taskHeadSx}>
                  <Typography sx={nameSx} noWrap>
                    {t.title}
                  </Typography>
                  <HealthChip health={t.health} />
                </Box>
                <ProgressBar task={t} />
                <Typography variant="caption" color="text.secondary">
                  Due {fmtShort(t.expectedEnd)} · {t.progress}% done
                </Typography>
              </Box>
            ))}
          </Box>
        </Card>
      </Box>
    </Box>
  );
}