import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert, Box, Button, Chip, MenuItem, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from "@mui/material";
import DownloadIcon from "@mui/icons-material/DownloadRounded";
import { Card, Empty, ErrorBar, Loading, PageHeader, UserAvatar } from "../components/Common";
import DailyLogForm from "../components/DailyLogForm";
import { get } from "../lib/api";
import { addDays, csv, download, fmtDate, fmtMinutes, fmtShort, fmtAgo } from "../lib/util";
import type { Task, User, WorkLog } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

export default function Logs() {
  const { user } = useAuth();
  return user?.role === "manager" ? <ManagerLogs /> : <MyLog />;
}

function MyLog() {
  const { today } = useData();
  const [sp, setSp] = useSearchParams();
  const date = sp.get("date") || today;
  const recent = useApi<WorkLog[]>(`/logs?from=${addDays(today, -14)}&to=${today}`);
  return (
    <>
      <PageHeader title="Daily work log" subtitle="Record what you worked on and for how long. This is required before you log out." />
      <Box className="grid" sx={{ gridTemplateColumns: { xs: "1fr", lg: "1fr 330px" }, alignItems: "start" }}>
        <Card>
          <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2, flexWrap: "wrap" }}>
            <Typography variant="h6">{date === today ? "Today" : fmtDate(date)}</Typography>
            <TextField type="date" size="small" label="Date" value={date} onChange={(e) => e.target.value && setSp({ date: e.target.value }, { replace: true })} InputLabelProps={{ shrink: true }} inputProps={{ max: today, min: addDays(today, -7) }} />
            {date !== today && <Button onClick={() => setSp({}, { replace: true })}>Back to today</Button>}
          </Box>
          <DailyLogForm key={date} date={date} />
        </Card>
        <Card>
          <Typography variant="h6" sx={{ mb: 1.5 }}>My recent logs</Typography>
          <ErrorBar error={recent.error} onRetry={recent.reload} />
          {recent.data?.length === 0 && <Empty title="No logs yet" />}
          {(recent.data ?? []).map((l) => (
            <Box key={l._id} onClick={() => setSp({ date: l.date }, { replace: true })} sx={{ display: "flex", justifyContent: "space-between", p: 1.2, borderRadius: 2, cursor: "pointer", bgcolor: l.date === date ? "#eef0ff" : "transparent", "&:hover": { bgcolor: "#f5f6ff" } }}>
              <Box><Typography sx={{ fontWeight: 700, fontSize: 14 }}>{fmtDate(l.date)}</Typography><Typography variant="caption" color="text.secondary">{l.entries.length} entries</Typography></Box>
              <Chip size="small" label={fmtMinutes(l.totalMinutes)} />
            </Box>
          ))}
        </Card>
      </Box>
    </>
  );
}

function ManagerLogs() {
  const { today, employees, userById, toast } = useData();
  const [sp, setSp] = useSearchParams();
  const date = sp.get("date") || today, who = sp.get("user") || "all";
  const set = (u: Record<string, string>) => setSp({ date, ...(who !== "all" ? { user: who } : {}), ...u }, { replace: true });
  const logs = useApi<WorkLog[]>(`/logs?date=${date}${who !== "all" ? `&user=${who}` : ""}`);
  const missing = useApi<{ due: boolean; users: User[] }>(`/logs/missing?date=${date}`);
  const tasks = useApi<Task[]>("/tasks");
  const taskName = useMemo(() => new Map((tasks.data ?? []).map((t) => [t._id, t.title])), [tasks.data]);
  const list = logs.data ?? [];

  const exportMonth = async () => {
    try {
      const m = date.slice(0, 7), from = m + "-01", to = addDays(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 1)).toISOString().slice(0, 10), -1);
      const all = await get<WorkLog[]>(`/logs?from=${from}&to=${to}${who !== "all" ? `&user=${who}` : ""}`);
      const rows: (string | number)[][] = [["Date", "Member", "From", "To", "Minutes", "Task", "Work done"]];
      for (const l of [...all].sort((a, b) => a.date.localeCompare(b.date))) for (const e of l.entries) rows.push([l.date, userById(l.user)?.name ?? "", e.start, e.end, e.minutes ?? 0, e.task ? taskName.get(e.task) ?? "" : "General", e.description]);
      download(`work-logs-${m}.csv`, csv(rows)); toast("Timesheet downloaded");
    } catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <>
      <PageHeader title="Daily work logs" subtitle="What every team member did, and for how long." actions={<Button startIcon={<DownloadIcon />} onClick={exportMonth}>Export month (CSV)</Button>} />
      <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", mb: 2 }}>
        <TextField type="date" label="Date" value={date} onChange={(e) => e.target.value && set({ date: e.target.value })} InputLabelProps={{ shrink: true }} inputProps={{ max: today }} sx={{ bgcolor: "#fff", borderRadius: 2 }} />
        <TextField select label="Member" value={who} onChange={(e) => { const v = e.target.value; setSp({ date, ...(v !== "all" ? { user: v } : {}) }, { replace: true }); }} sx={{ minWidth: 200, bgcolor: "#fff", borderRadius: 2 }}><MenuItem value="all">Everyone</MenuItem>{employees.map((u) => <MenuItem key={u._id} value={u._id}>{u.name}</MenuItem>)}</TextField>
      </Box>
      {missing.data && missing.data.users.length > 0 && (missing.data.due ? (
        <Alert severity="error" sx={{ mb: 2 }}><b>Not filled for {fmtDate(date)}:</b> {missing.data.users.map((u) => u.name).join(", ")}</Alert>
      ) : <Alert severity="info" sx={{ mb: 2 }}>Still to fill today (the day is not over yet): {missing.data.users.map((u) => u.name).join(", ")}</Alert>)}
      <ErrorBar error={logs.error} onRetry={logs.reload} />
      <Loading show={logs.loading && !logs.data} />
      {logs.data && list.length === 0 && <Card><Empty title="No work logs for this selection" text="Logs appear here as soon as a team member submits them." /></Card>}
      <Box sx={{ display: "grid", gap: 2 }}>
        {list.map((l) => (
          <Card key={l._id}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 1.5, flexWrap: "wrap" }}>
              <UserAvatar user={userById(l.user)} size={40} />
              <Box sx={{ flex: 1 }}><Typography sx={{ fontWeight: 800 }}>{userById(l.user)?.name ?? "Team member"}</Typography><Typography variant="caption" color="text.secondary">{fmtShort(l.date)} · submitted {fmtAgo(l.submittedAt)}</Typography></Box>
              <Chip color="primary" label={`Total ${fmtMinutes(l.totalMinutes)}`} />
            </Box>
            <Box className="hscroll">
              <Table size="small">
                <TableHead><TableRow><TableCell>Time</TableCell><TableCell>Task</TableCell><TableCell>Work done</TableCell><TableCell align="right">Duration</TableCell></TableRow></TableHead>
                <TableBody>{[...l.entries].sort((a, b) => a.start.localeCompare(b.start)).map((e, i) => (
                  <TableRow key={i}><TableCell sx={{ whiteSpace: "nowrap" }}>{e.start} to {e.end}</TableCell><TableCell>{e.task ? taskName.get(e.task) ?? "Task" : <Typography variant="body2" color="text.secondary">General</Typography>}</TableCell><TableCell>{e.description}</TableCell><TableCell align="right">{fmtMinutes(e.minutes ?? 0)}</TableCell></TableRow>
                ))}</TableBody>
              </Table>
            </Box>
            {l.note && <Alert severity="info" sx={{ mt: 1.5 }}>{l.note}</Alert>}
          </Card>
        ))}
      </Box>
    </>
  );
}
