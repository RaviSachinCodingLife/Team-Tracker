import { Box } from "../components/Box";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, Chip, IconButton, MenuItem, Table, TableBody, TableCell, TableHead, TableRow, TextField } from "@mui/material";
import LeftIcon from "@mui/icons-material/ChevronLeftRounded";
import RightIcon from "@mui/icons-material/ChevronRightRounded";
import { Card, ErrorBar, Loading, PageHeader, Typography, UserAvatar } from "../components/Common";
import ExportMenu from "../components/ExportMenu";
import { fmtDate, fmtMinutes, fmtTime, monthLabel, shiftMonth } from "../lib/util";
import type { DayStatus, MonthData, User } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

const ST: Record<DayStatus, { label: string; color: string }> = {
  present: { label: "Present", color: "#10b981" }, absent: { label: "Absent", color: "#ef4444" }, leave: { label: "On leave", color: "#3b82f6" },
  not_in: { label: "Not in yet", color: "#f59e0b" }, holiday: { label: "Holiday", color: "#f97316" }, weekend: { label: "Off", color: "#94a3b8" }, future: { label: "", color: "#94a3b8" }, na: { label: "", color: "#94a3b8" },
};
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function Attendance() {
  const { user } = useAuth();
  const { today, employees, canManage } = useData();
  const mgr = canManage; // managers see everyone; team leads see their team
  const isManager = user?.role === "manager";
  const [sp, setSp] = useSearchParams();
  const month = sp.get("month") || (sp.get("date") || today).slice(0, 7), who = sp.get("user") || "all", sel = sp.get("date") || "";
  const update = (u: Record<string, string | undefined>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(u)) { if (v) n.set(k, v); else n.delete(k); } setSp(n, { replace: true }); };
  const q = useApi<MonthData>(`/attendance/month?month=${month}${mgr && who !== "all" ? `&user=${who}` : ""}`);
  const d = q.data;
  const [teamOpts, setTeamOpts] = useState<User[]>([]); // who the person may look at (a team lead's list is only her team)
  useEffect(() => { if (mgr && who === "all" && d) setTeamOpts(d.users); }, [mgr, who, d]);
  const single = !mgr || who !== "all";
  const offset = d ? (new Date(d.first + "T00:00:00Z").getUTCDay() + 6) % 7 : 0;

  const counts = useMemo(() => {
    const out: Record<string, Record<DayStatus, number>> = {};
    if (!d) return out;
    for (const day of d.days) { const c = { present: 0, absent: 0, leave: 0, not_in: 0, holiday: 0, weekend: 0, future: 0, na: 0 } as Record<DayStatus, number>; for (const u of d.users) { const st = d.cells[u._id]?.[day.date]?.s; if (st) c[st]++; } out[day.date] = c; }
    return out;
  }, [d]);
  const me = d?.users[0]; const sum = me ? d?.summary[me._id] : undefined;

  return (
    <>
      <PageHeader title={mgr ? "Attendance calendar" : "My attendance"} subtitle={mgr ? "See who is present, absent or on leave. Click a day for details." : "Your check-ins, leaves, holidays and logged hours."} actions={isManager ? <ExportMenu path={`/export/attendance?month=${month}${who !== "all" ? `&user=${who}` : ""}`} label="Export attendance" /> : undefined} />
      <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center", mb: 2 }}>
        <Box sx={{ display: "flex", alignItems: "center", bgcolor: "#fff", borderRadius: 2, border: "1px solid #e8ebf3" }}>
          <IconButton onClick={() => update({ month: shiftMonth(month, -1), date: undefined })} aria-label="Previous month"><LeftIcon /></IconButton>
          <Typography sx={{ fontWeight: 800, minWidth: 150, textAlign: "center" }}>{monthLabel(month)}</Typography>
          <IconButton onClick={() => update({ month: shiftMonth(month, 1), date: undefined })} aria-label="Next month"><RightIcon /></IconButton>
        </Box>
        <Button onClick={() => update({ month: today.slice(0, 7), date: today })}>Today</Button>
        {mgr && <TextField select size="small" value={who} onChange={(e) => update({ user: e.target.value === "all" ? undefined : e.target.value })} sx={{ minWidth: 210, bgcolor: "#fff", borderRadius: 2 }}><MenuItem value="all">Whole team</MenuItem>{(isManager ? employees : teamOpts).map((u) => <MenuItem key={u._id} value={u._id}>{u.name}</MenuItem>)}</TextField>}
        <Box sx={{ flex: 1 }} />
        {(["present", "absent", "leave", "not_in", "holiday"] as DayStatus[]).map((s) => <Box key={s} sx={{ display: { xs: "none", md: "flex" }, alignItems: "center", gap: 0.6, fontSize: 12.5 }}><Box sx={{ width: 10, height: 10, borderRadius: 5, bgcolor: ST[s].color }} />{ST[s].label}</Box>)}
      </Box>
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !d} />
      {d && single && sum && (
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 2 }}>
          {mgr && me && <Chip avatar={<UserAvatar user={me} size={24} />} label={me.name} />}
          <Chip label={`Present ${sum.present}`} sx={{ bgcolor: "#10b9811f", color: "#047857", fontWeight: 700 }} /><Chip label={`Absent ${sum.absent}`} sx={{ bgcolor: "#ef44441f", color: "#b91c1c", fontWeight: 700 }} />
          <Chip label={`Leave ${sum.leave}`} sx={{ bgcolor: "#3b82f61f", color: "#1d4ed8", fontWeight: 700 }} />{!!sum.wfh && <Chip label={`WFH ${sum.wfh}`} variant="outlined" />}<Chip label={`Logged ${fmtMinutes(sum.loggedMinutes)}`} />
        </Box>
      )}
      {d && (
        <Box className="grid" sx={{ gridTemplateColumns: { xs: "1fr", lg: single ? "1fr" : "1fr 340px" }, alignItems: "start" }}>
          <Card sx={{ p: 1.5 }}>
            <div className="cal">
              {WD.map((w) => <div key={w} className="cal-h">{w}</div>)}
              {Array.from({ length: offset }).map((_, i) => <div key={"o" + i} className="cal-c out" />)}
              {d.days.map((day) => {
                const num = +day.date.slice(8), c = counts[day.date], cell = single && me ? d.cells[me._id]?.[day.date] ?? null : null;
                return (
                  <div key={day.date} className={"cal-c" + (day.holiday ? " hol" : !day.workday ? " we" : "") + (day.date === d.today ? " td" : "") + (sel === day.date ? " sel" : "")} onClick={() => update({ date: day.date })} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); update({ date: day.date }); } }}>
                    <span className="cal-n">{num}</span>
                    {day.holiday && <span className="cal-sub" style={{ fontSize: 10.5, color: "#c2410c", fontWeight: 700, lineHeight: 1.2 }}>{day.holiday}</span>}
                    {cell && cell.s !== "future" && cell.s !== "na" && cell.s !== "weekend" && cell.s !== "holiday" && <span className="pill pill-dot" title={ST[cell.s].label} style={{ background: ST[cell.s].color + "22", color: ST[cell.s].color }}>{ST[cell.s].label}</span>}
                    {cell && cell.s === "present" && <span className="cal-sub" style={{ fontSize: 11, color: "#64748b" }}>{fmtTime(cell.in)}{cell.mins ? ` · ${(cell.mins / 60).toFixed(1)}h` : ""}{cell.wfh ? " · WFH" : ""}</span>}
                    {cell && cell.s === "weekend" && <span className="cal-sub" style={{ fontSize: 11 }}>Weekend</span>}
                    {!single && c && !day.holiday && <Box sx={{ display: "flex", gap: 0.4, flexWrap: "wrap" }}>
                      {c.present > 0 && <span className="pill" style={{ background: "#10b9811f", color: "#047857" }}>{c.present}P</span>}
                      {c.absent > 0 && <span className="pill" style={{ background: "#ef44441f", color: "#b91c1c" }}>{c.absent}A</span>}
                      {c.not_in > 0 && <span className="pill" style={{ background: "#f59e0b24", color: "#b45309" }}>{c.not_in} not in</span>}
                      {c.leave > 0 && <span className="pill" style={{ background: "#3b82f624", color: "#1d4ed8" }}>{c.leave}L</span>}
                    </Box>}
                  </div>
                );
              })}
            </div>
            {!single && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5, px: 1 }}>P = present, A = absent, L = on leave. Weekends are grey and company holidays are orange.</Typography>}
          </Card>
          {!single && (
            <Card>
              <Typography variant="h6" sx={{ mb: 0.5 }}>{sel ? fmtDate(sel) : "Pick a day"}</Typography>
              {!sel && <Typography variant="body2" color="text.secondary">Click any day on the calendar to see who was in, out or on leave.</Typography>}
              {sel && d.cells[d.users[0]?._id ?? ""]?.[sel] && (
                <Table size="small"><TableHead><TableRow><TableCell>Member</TableCell><TableCell>Status</TableCell><TableCell>In / out</TableCell></TableRow></TableHead>
                  <TableBody>{d.users.map((u) => { const c = d.cells[u._id]?.[sel]; if (!c) return null; return (
                    <TableRow key={u._id}><TableCell><Box sx={{ display: "flex", alignItems: "center", gap: 1 }}><UserAvatar user={u} size={26} /><Typography variant="body2" sx={{ fontWeight: 600 }}>{u.name}</Typography></Box></TableCell>
                      <TableCell>{c.s === "future" || c.s === "na" ? "-" : <Chip size="small" label={ST[c.s].label} sx={{ bgcolor: ST[c.s].color + "22", color: ST[c.s].color, fontWeight: 700 }} />}</TableCell>
                      <TableCell sx={{ fontSize: 12.5 }}>{c.in ? `${fmtTime(c.in)} to ${c.out ? fmtTime(c.out) : "..."}` : "-"}{c.mins ? <><br />{fmtMinutes(c.mins)} logged</> : null}</TableCell></TableRow>); })}</TableBody></Table>
              )}
            </Card>
          )}
        </Box>
      )}
    </>
  );
}
