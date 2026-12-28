import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  Chip,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
} from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import DownloadIcon from "@mui/icons-material/DownloadRounded";
import {
  Box,
  Card,
  Empty,
  ErrorBar,
  Loading,
  PageHeader,
  Typography,
  UserAvatar,
} from "../components/Common";
import DailyLogForm from "../components/DailyLogForm";
import { get } from "../lib/api";
import {
  addDays,
  csv,
  download,
  fmtDate,
  fmtMinutes,
  fmtShort,
  fmtAgo,
} from "../lib/util";
import type { Task, User, WorkLog } from "../lib/types";
import ExportMenu from "../components/ExportMenu";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const myGridSx: SxProps<Theme> = {
  gridTemplateColumns: { xs: "1fr", lg: "1fr 330px" },
  alignItems: "start",
};
const dateBarSx: SxProps<Theme> = {
  display: "flex",
  alignItems: "center",
  gap: 2,
  mb: 2,
  flexWrap: "wrap",
};
const recentTitleSx: SxProps<Theme> = { mb: 1.5 };
const recentDateSx: SxProps<Theme> = { fontWeight: 700, fontSize: 14 };
const filterBarSx: SxProps<Theme> = {
  display: "flex",
  gap: 1.5,
  flexWrap: "wrap",
  mb: 2,
};
const dateFieldSx: SxProps<Theme> = { bgcolor: "#fff", borderRadius: 2 };
const memberFieldSx: SxProps<Theme> = {
  minWidth: 200,
  bgcolor: "#fff",
  borderRadius: 2,
};
const alertSx: SxProps<Theme> = { mb: 2 };
const listSx: SxProps<Theme> = { display: "grid", gap: 2 };
const logHeadSx: SxProps<Theme> = {
  display: "flex",
  alignItems: "center",
  gap: 1.5,
  mb: 1.5,
  flexWrap: "wrap",
};
const growSx: SxProps<Theme> = { flex: 1 };
const nameSx: SxProps<Theme> = { fontWeight: 800 };
const noWrapCellSx: SxProps<Theme> = { whiteSpace: "nowrap" };
const noteSx: SxProps<Theme> = { mt: 1.5 };

const HEADERS = [
  "Date",
  "Member",
  "From",
  "To",
  "Minutes",
  "Task",
  "Work done",
];

export default function Logs() {
  const { user } = useAuth();
  return user?.role === "manager" || user?.role === "lead" ? <ManagerLogs /> : <MyLog />;
}

function MyLog() {
  const { today } = useData();
  const [sp, setSp] = useSearchParams();
  const date = sp.get("date") || today;
  const recent = useApi<WorkLog[]>(
    `/logs?from=${addDays(today, -14)}&to=${today}`,
  );

  return (
    <>
      <PageHeader
        title="Daily work log"
        subtitle="Record what you worked on and for how long. This is required before you log out."
      />
      <Box className="grid" sx={myGridSx}>
        <Card>
          <Box sx={dateBarSx}>
            <Typography variant="h6">
              {date === today ? "Today" : fmtDate(date)}
            </Typography>
            <TextField
              type="date"
              size="small"
              label="Date"
              value={date}
              onChange={(e) => {
                if (e.target.value)
                  setSp({ date: e.target.value }, { replace: true });
              }}
              InputLabelProps={{ shrink: true }}
              inputProps={{ max: today, min: addDays(today, -7) }}
            />
            {date !== today && (
              <Button onClick={() => setSp({}, { replace: true })}>
                Back to today
              </Button>
            )}
          </Box>
          <DailyLogForm key={date} date={date} />
        </Card>

        <Card>
          <Typography variant="h6" sx={recentTitleSx}>
            My recent logs
          </Typography>
          <ErrorBar error={recent.error} onRetry={recent.reload} />
          {recent.data?.length === 0 && <Empty title="No logs yet" />}
          {(recent.data ?? []).map((l) => {
            const rowSx: SxProps<Theme> = {
              display: "flex",
              justifyContent: "space-between",
              p: 1.2,
              borderRadius: 2,
              cursor: "pointer",
              bgcolor: l.date === date ? "#eef0ff" : "transparent",
              "&:hover": { bgcolor: "#f5f6ff" },
            };
            const openDay = () => setSp({ date: l.date }, { replace: true });
            return (
              <Box
                key={l._id}
                role="button"
                tabIndex={0}
                onClick={openDay}
                onKeyDown={(e) => {
                  if (e.key === "Enter") openDay();
                }}
                sx={rowSx}
              >
                <Box>
                  <Typography sx={recentDateSx}>{fmtDate(l.date)}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {l.entries.length}{" "}
                    {l.entries.length === 1 ? "entry" : "entries"}
                  </Typography>
                </Box>
                <Chip size="small" label={fmtMinutes(l.totalMinutes)} />
              </Box>
            );
          })}
        </Card>
      </Box>
    </>
  );
}

function ManagerLogs() {
  const { today, employees, projects, userById, toast, isManager } = useData();
  const { user: me } = useAuth();
  const [sp, setSp] = useSearchParams();
  const [exporting, setExporting] = useState(false);
  // a team lead can only pick people from the projects she leads
  const people = isManager ? employees : Array.from(new Set(projects.filter((p) => p.lead === me?._id).flatMap((p) => p.members))).map((id) => userById(id)).filter((u): u is User => !!u && u._id !== me?._id);
  const date = sp.get("date") || today;
  const who = sp.get("user") || "all";
  const monthEnd = addDays(new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7), 1)).toISOString().slice(0, 10), -1); // last day of the month

  const update = (next: { date?: string; user?: string }) => {
    const d = next.date ?? date;
    const u = next.user ?? who;
    setSp({ date: d, ...(u !== "all" ? { user: u } : {}) }, { replace: true });
  };

  const userQuery = who !== "all" ? `&user=${who}` : "";
  const logs = useApi<WorkLog[]>(`/logs?date=${date}${userQuery}`);
  const missing = useApi<{ due: boolean; users: User[] }>(
    `/logs/missing?date=${date}`,
  );
  const tasks = useApi<Task[]>("/tasks");
  const taskName = useMemo(() => {
    const m = new Map<string, string>();
    (tasks.data ?? []).forEach((t) => m.set(t._id, t.title));
    return m;
  }, [tasks.data]);
  const list = logs.data ?? [];
  const missingUsers = missing.data?.users ?? [];

  const exportMonth = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const m = date.slice(0, 7);
      const from = m + "-01";
      // first day of next month, minus one day = last day of this month
      const nextMonthFirst = new Date(
        Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 1),
      )
        .toISOString()
        .slice(0, 10);
      const to = addDays(nextMonthFirst, -1);
      const all = await get<WorkLog[]>(
        `/logs?from=${from}&to=${to}${userQuery}`,
      );
      const rows: (string | number)[][] = [HEADERS];
      for (const l of [...all].sort((a, b) => a.date.localeCompare(b.date))) {
        for (const e of l.entries) {
          rows.push([
            l.date,
            userById(l.user)?.name ?? "",
            e.start,
            e.end,
            e.minutes ?? 0,
            e.task ? (taskName.get(e.task) ?? "") : "General",
            e.description,
          ]);
        }
      }
      download(`work-logs-${m}.csv`, csv(rows));
      toast("Timesheet downloaded");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Daily work logs"
        subtitle="What every team member did, and for how long."
        actions={
          isManager ? (
            <ExportMenu path={`/export/logs?from=${date.slice(0, 7)}-01&to=${monthEnd}${userQuery}`} label="Export month" />
          ) : (
            <Button startIcon={<DownloadIcon />} onClick={exportMonth} disabled={exporting}>
              {exporting ? "Preparing..." : "Export month (CSV)"}
            </Button>
          )
        }
      />

      <Box sx={filterBarSx}>
        <TextField
          type="date"
          label="Date"
          value={date}
          onChange={(e) => {
            if (e.target.value) update({ date: e.target.value });
          }}
          InputLabelProps={{ shrink: true }}
          inputProps={{ max: today }}
          sx={dateFieldSx}
        />
        <TextField
          select
          label="Member"
          value={who}
          onChange={(e) => update({ user: e.target.value })}
          sx={memberFieldSx}
        >
          <MenuItem value="all">Everyone</MenuItem>
          {people.map((u) => (
            <MenuItem key={u._id} value={u._id}>
              {u.name}
            </MenuItem>
          ))}
        </TextField>
      </Box>

      {missingUsers.length > 0 &&
        (missing.data?.due ? (
          <Alert severity="error" sx={alertSx}>
            <b>Not filled for {fmtDate(date)}:</b>{" "}
            {missingUsers.map((u) => u.name).join(", ")}
          </Alert>
        ) : (
          <Alert severity="info" sx={alertSx}>
            Still to fill today (the day is not over yet):{" "}
            {missingUsers.map((u) => u.name).join(", ")}
          </Alert>
        ))}

      <ErrorBar error={logs.error} onRetry={logs.reload} />
      <Loading show={logs.loading && !logs.data} />

      {logs.data && list.length === 0 && (
        <Card>
          <Empty
            title="No work logs for this selection"
            text="Logs appear here as soon as a team member submits them."
          />
        </Card>
      )}

      <Box sx={listSx}>
        {list.map((l) => {
          const member = userById(l.user);
          const entries = [...l.entries].sort((a, b) =>
            a.start.localeCompare(b.start),
          );
          return (
            <Card key={l._id}>
              <Box sx={logHeadSx}>
                <UserAvatar user={member} size={40} />
                <Box sx={growSx}>
                  <Typography sx={nameSx}>
                    {member?.name ?? "Team member"}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {fmtShort(l.date)} · submitted {fmtAgo(l.submittedAt)}
                  </Typography>
                </Box>
                <Chip
                  color="primary"
                  label={`Total ${fmtMinutes(l.totalMinutes)}`}
                />
              </Box>

              <Box className="hscroll">
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Time</TableCell>
                      <TableCell>Task</TableCell>
                      <TableCell>Work done</TableCell>
                      <TableCell align="right">Duration</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {entries.map((e, i) => (
                      <TableRow key={`${l._id}-${i}`}>
                        <TableCell sx={noWrapCellSx}>
                          {e.start} to {e.end}
                        </TableCell>
                        <TableCell>
                          {e.task ? (
                            (taskName.get(e.task) ?? "Task")
                          ) : (
                            <Typography variant="body2" color="text.secondary">
                              General
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>{e.description}</TableCell>
                        <TableCell align="right">
                          {fmtMinutes(e.minutes ?? 0)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>

              {l.note && (
                <Alert severity="info" sx={noteSx}>
                  {l.note}
                </Alert>
              )}
            </Card>
          );
        })}
      </Box>
    </>
  );
}
