import { useState } from "react";
import { Box, Button, Chip, LinearProgress, Table, TableBody, TableCell, TableHead, TableRow, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import PrintIcon from "@mui/icons-material/PrintRounded";
import { addDays, fmtDate, fmtShort, monthRange, shiftMonth } from "../lib/util";
import type { MemberReport as R } from "../lib/types";
import { useApi, useData } from "../state/Data";
import { Card, ErrorBar, HealthChip, Loading, StatusChip } from "./Common";

function Metric({ label, value, sub, color = "#4f46e5" }: { label: string; value: React.ReactNode; sub?: string; color?: string }) {
  return <Box sx={{ p: 1.6, borderRadius: 3, border: "1px solid #e8ebf3", borderTop: `4px solid ${color}`, bgcolor: "#fff" }}><Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>{label}</Typography><Typography sx={{ fontSize: 24, fontWeight: 800, lineHeight: 1.2 }}>{value}</Typography>{sub && <Typography variant="caption" color="text.secondary">{sub}</Typography>}</Box>;
}

export function useRange() {
  const { today } = useData();
  const [preset, setPreset] = useState("this");
  const m = today.slice(0, 7);
  const r = preset === "this" ? { from: m + "-01", to: today } : preset === "last" ? (() => { const x = monthRange(shiftMonth(m, -1)); return { from: x.first, to: x.last }; })() : { from: addDays(today, -29), to: today };
  return { preset, setPreset, ...r };
}
export const RangePicker = ({ preset, setPreset }: { preset: string; setPreset: (p: string) => void }) => (
  <ToggleButtonGroup size="small" exclusive value={preset} onChange={(_, v) => v && setPreset(v)} className="no-print">
    <ToggleButton value="this">This month</ToggleButton><ToggleButton value="last">Last month</ToggleButton><ToggleButton value="30">Last 30 days</ToggleButton>
  </ToggleButtonGroup>
);

// A one-page report for a team member: tasks, hours, attendance, work-log discipline. Printable.
export default function MemberReport({ userId }: { userId: string }) {
  const range = useRange();
  const q = useApi<R>(`/reports/member/${userId}?from=${range.from}&to=${range.to}`);
  const r = q.data;
  return (
    <Box>
      <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap", mb: 2 }}>
        <RangePicker preset={range.preset} setPreset={range.setPreset} />
        <Box sx={{ flex: 1 }} />
        <Button startIcon={<PrintIcon />} onClick={() => window.print()} className="no-print" disabled={!r}>Print / Save PDF</Button>
      </Box>
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !r} />
      {r && (
        <Box className="print-area">
          <Typography variant="h6" sx={{ mb: 0.3 }}>{r.user.name}: performance report</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{fmtDate(r.from)} to {fmtDate(r.to)} · {r.workdays} working days · Takxila Connect</Typography>
          <Box className="grid g4" sx={{ mb: 2 }}>
            <Metric label="Tasks completed" value={`${r.tasks.completed}/${r.tasks.total}`} sub={`${r.tasks.inProgress} in progress · ${r.tasks.inReview} in review`} color="#10b981" />
            <Metric label="Finished on time" value={r.tasks.onTimeRate === null ? "-" : `${r.tasks.onTimeRate}%`} sub={`${r.tasks.completedOnTime} of ${r.tasks.completed} completed tasks`} color="#3b82f6" />
            <Metric label="Overdue tasks" value={r.tasks.overdue} color={r.tasks.overdue ? "#ef4444" : "#10b981"} />
            <Metric label="Hours logged" value={`${r.hours.logged}h`} sub={`of ${r.hours.estimated}h planned · ${r.hours.avgPerDay}h/day`} color="#06b6d4" />
            <Metric label="Days present" value={r.attendance.present} sub={`${r.attendance.absent} absent · ${r.attendance.leave} on leave`} color="#4f46e5" />
            <Metric label="Work-log discipline" value={`${r.logs.compliance}%`} sub={`${r.logs.filed} of ${r.logs.due} days filed`} color={r.logs.compliance >= 90 ? "#10b981" : "#f59e0b"} />
          </Box>
          <Card sx={{ p: 0, overflow: "hidden" }}>
            <Box className="hscroll">
              <Table size="small">
                <TableHead><TableRow><TableCell>Task</TableCell><TableCell>Status</TableCell><TableCell>Health</TableCell><TableCell>Baseline window</TableCell><TableCell sx={{ minWidth: 120 }}>Progress</TableCell><TableCell>Hours</TableCell></TableRow></TableHead>
                <TableBody>
                  {(r.recentTasks ?? []).map((t) => (
                    <TableRow key={t._id}><TableCell sx={{ fontWeight: 600 }}>{t.title}</TableCell><TableCell><StatusChip status={t.status} /></TableCell><TableCell><HealthChip health={t.health} /></TableCell>
                      <TableCell>{fmtShort(t.startDate)} to {fmtShort(t.expectedEnd)}</TableCell>
                      <TableCell><LinearProgress variant="determinate" value={t.progress} sx={{ height: 7, borderRadius: 4 }} /><Typography variant="caption">{t.progress}% (expected {t.baseline}%)</Typography></TableCell>
                      <TableCell>{t.loggedHours}/{t.hoursRequired}h</TableCell></TableRow>
                  ))}
                  {!(r.recentTasks ?? []).length && <TableRow><TableCell colSpan={6} sx={{ textAlign: "center", color: "text.secondary", py: 3 }}>No tasks in this period.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </Box>
          </Card>
          {r.leaves.pending > 0 && <Chip sx={{ mt: 1.5 }} label={`${r.leaves.pending} leave request(s) pending`} />}
        </Box>
      )}
    </Box>
  );
}
