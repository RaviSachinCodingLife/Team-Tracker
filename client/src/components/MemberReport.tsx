import { ReactNode, useMemo, useState } from "react";
import {
  Button,
  Chip,
  LinearProgress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";
import PrintIcon from "@mui/icons-material/PrintRounded";
import type { SxProps, Theme } from "@mui/material/styles";
import { addDays, fmtDate, fmtShort, monthRange, shiftMonth } from "../lib/util";
import type { MemberReport as R } from "../lib/types";
import { useApi, useData } from "../state/Data";
import { Box, Card, ErrorBar, HealthChip, Loading, StatusChip, Typography } from "./Common";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const toolbarSx: SxProps<Theme> = { display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap", mb: 2 };
const growSx: SxProps<Theme> = { flex: 1 };
const metricsSx: SxProps<Theme> = { mb: 2 };
const cardSx: SxProps<Theme> = { p: 0, overflow: "hidden" };
const progressSx: SxProps<Theme> = { height: 7, borderRadius: 4 };
const taskTitleSx: SxProps<Theme> = { fontWeight: 600 };
const progressCellSx: SxProps<Theme> = { minWidth: 120 };
const emptyCellSx: SxProps<Theme> = { textAlign: "center", color: "text.secondary", py: 3 };
const metricLabelSx: SxProps<Theme> = { fontWeight: 600 };
const metricValueSx: SxProps<Theme> = { fontSize: 24, fontWeight: 800, lineHeight: 1.2 };
const titleSx: SxProps<Theme> = { mb: 0.3 };
const subtitleSx: SxProps<Theme> = { mb: 2 };
const pendingChipSx: SxProps<Theme> = { mt: 1.5 };

const clamp = (n: number) => Math.max(0, Math.min(100, Number(n) || 0));

function Metric({
  label,
  value,
  sub,
  color = "#4f46e5",
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  color?: string;
}) {
  const boxSx: SxProps<Theme> = {
    p: 1.6,
    borderRadius: 3,
    border: "1px solid #e8ebf3",
    borderTop: `4px solid ${color}`,
    bgcolor: "#fff",
  };
  return (
    <Box sx={boxSx}>
      <Typography variant="caption" color="text.secondary" sx={metricLabelSx}>
        {label}
      </Typography>
      <Typography sx={metricValueSx}>{value}</Typography>
      {sub && (
        <Typography variant="caption" color="text.secondary">
          {sub}
        </Typography>
      )}
    </Box>
  );
}

export function useRange() {
  const { today } = useData();
  const [preset, setPreset] = useState("this");

  const range = useMemo(() => {
    const m = today.slice(0, 7);
    if (preset === "this") return { from: m + "-01", to: today };
    if (preset === "last") {
      const x = monthRange(shiftMonth(m, -1));
      return { from: x.first, to: x.last };
    }
    return { from: addDays(today, -29), to: today };
  }, [preset, today]);

  return { preset, setPreset, from: range.from, to: range.to };
}

export const RangePicker = ({ preset, setPreset }: { preset: string; setPreset: (p: string) => void }) => (
  <ToggleButtonGroup
    size="small"
    exclusive
    value={preset}
    onChange={(_, v: string | null) => {
      if (v) setPreset(v);
    }}
    className="no-print"
  >
    <ToggleButton value="this">This month</ToggleButton>
    <ToggleButton value="last">Last month</ToggleButton>
    <ToggleButton value="30">Last 30 days</ToggleButton>
  </ToggleButtonGroup>
);

// A one-page report for a team member: tasks, hours, attendance, work-log discipline. Printable.
export default function MemberReport({ userId }: { userId: string }) {
  const range = useRange();
  const q = useApi<R>(`/reports/member/${userId}?from=${range.from}&to=${range.to}`);
  const r = q.data;
  const recent = r?.recentTasks ?? [];

  return (
    <Box>
      <Box sx={toolbarSx}>
        <RangePicker preset={range.preset} setPreset={range.setPreset} />
        <Box sx={growSx} />
        <Button startIcon={<PrintIcon />} onClick={() => window.print()} className="no-print" disabled={!r}>
          Print / Save PDF
        </Button>
      </Box>

      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !r} />

      {r && (
        <Box className="print-area">
          <Typography variant="h6" sx={titleSx}>
            {r.user.name}: performance report
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={subtitleSx}>
            {fmtDate(r.from)} to {fmtDate(r.to)} · {r.workdays} working days · Takxila Connect
          </Typography>

          <Box className="grid g4" sx={metricsSx}>
            <Metric
              label="Tasks completed"
              value={`${r.tasks.completed}/${r.tasks.total}`}
              sub={`${r.tasks.inProgress} in progress · ${r.tasks.inReview} in review`}
              color="#10b981"
            />
            <Metric
              label="Finished on time"
              value={r.tasks.onTimeRate === null || r.tasks.onTimeRate === undefined ? "-" : `${r.tasks.onTimeRate}%`}
              sub={`${r.tasks.completedOnTime} of ${r.tasks.completed} completed tasks`}
              color="#3b82f6"
            />
            <Metric label="Overdue tasks" value={r.tasks.overdue} color={r.tasks.overdue ? "#ef4444" : "#10b981"} />
            <Metric
              label="Hours logged"
              value={`${r.hours.logged}h`}
              sub={`of ${r.hours.estimated}h planned · ${r.hours.avgPerDay}h/day`}
              color="#06b6d4"
            />
            <Metric
              label="Days present"
              value={r.attendance.present}
              sub={`${r.attendance.absent} absent · ${r.attendance.leave} on leave${r.attendance.wfh ? ` · ${r.attendance.wfh} WFH` : ""}`}
              color="#4f46e5"
            />
            <Metric
              label="Goals"
              value={r.goals && r.goals.total ? `${r.goals.achieved}/${r.goals.total}` : "-"}
              sub={r.goals && r.goals.avgPercent !== null ? `${r.goals.avgPercent}% average progress` : "No goals set"}
              color="#8b5cf6"
            />
            <Metric
              label="Work-log discipline"
              value={`${r.logs.compliance}%`}
              sub={`${r.logs.filed} of ${r.logs.due} days filed`}
              color={r.logs.compliance >= 90 ? "#10b981" : "#f59e0b"}
            />
          </Box>

          <Card sx={cardSx}>
            <Box className="hscroll">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Task</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Health</TableCell>
                    <TableCell>Baseline window</TableCell>
                    <TableCell sx={progressCellSx}>Progress</TableCell>
                    <TableCell>Hours</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {recent.map((t) => (
                    <TableRow key={t._id}>
                      <TableCell sx={taskTitleSx}>{t.title}</TableCell>
                      <TableCell>
                        <StatusChip status={t.status} />
                      </TableCell>
                      <TableCell>
                        <HealthChip health={t.health} />
                      </TableCell>
                      <TableCell>
                        {fmtShort(t.startDate)} to {fmtShort(t.expectedEnd)}
                      </TableCell>
                      <TableCell>
                        <LinearProgress variant="determinate" value={clamp(t.progress)} sx={progressSx} />
                        <Typography variant="caption">
                          {t.progress}% (expected {t.baseline}%)
                        </Typography>
                      </TableCell>
                      <TableCell>
                        {t.loggedHours}/{t.hoursRequired}h
                      </TableCell>
                    </TableRow>
                  ))}
                  {!recent.length && (
                    <TableRow>
                      <TableCell colSpan={6} sx={emptyCellSx}>
                        No tasks in this period.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </Box>
          </Card>

          {r.leaves.pending > 0 && <Chip sx={pendingChipSx} label={`${r.leaves.pending} leave request(s) pending`} />}
        </Box>
      )}
    </Box>
  );
}