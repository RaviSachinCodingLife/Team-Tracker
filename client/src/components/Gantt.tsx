import { Box } from "./Box";
import { useMemo } from "react";
import { Typography } from "@mui/material";
import { HEALTH, addDays, dayNum, fmtShort } from "../lib/util";
import type { Health, Task } from "../lib/types";
import { UserAvatar } from "./Common";
import { useData } from "../state/Data";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LABEL = 250;

// Gantt: the outlined bar is the BASELINE (planned start to expected end). The coloured fill is ACTUAL progress.
// The black tick shows where the task should be today. Hatched red = time past the deadline.
export default function Gantt({ tasks, today, onOpen, showAssignee = true }: { tasks: Task[]; today: string; onOpen: (t: Task) => void; showAssignee?: boolean }) {
  const { userById } = useData();
  const { from, days, dw } = useMemo(() => {
    if (!tasks.length) return { from: today, days: [] as string[], dw: 28 };
    let min = tasks.reduce((a, t) => (t.startDate < a ? t.startDate : a), tasks[0].startDate);
    let max = tasks.reduce((a, t) => (t.expectedEnd > a ? t.expectedEnd : a), tasks[0].expectedEnd);
    if (today < min) min = today; if (today > max && tasks.some((t) => t.overdue)) max = today;
    min = addDays(min, -2); max = addDays(max, 3);
    const span = dayNum(max) - dayNum(min) + 1;
    const list: string[] = []; for (let i = 0; i < Math.min(span, 400); i++) list.push(addDays(min, i));
    return { from: min, days: list, dw: span > 120 ? 14 : span > 60 ? 20 : 28 };
  }, [tasks, today]);
  if (!tasks.length) return null;
  const x = (d: string) => (dayNum(d) - dayNum(from)) * dw;
  const width = days.length * dw;
  const months: { label: string; w: number }[] = [];
  days.forEach((d) => { const l = `${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`; const last = months[months.length - 1]; if (last && last.label === l) last.w += dw; else months.push({ label: l, w: dw }); });
  const todayX = x(today) + dw / 2;

  return (
    <Box>
      <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mb: 1.5, alignItems: "center" }}>
        {(["on_track", "at_risk", "delayed", "in_review", "completed", "upcoming"] as Health[]).map((h) => <Box key={h} sx={{ display: "flex", alignItems: "center", gap: 0.7, fontSize: 12.5 }}><Box sx={{ width: 14, height: 10, borderRadius: 1, bgcolor: HEALTH[h].color }} />{HEALTH[h].label}</Box>)}
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.7, fontSize: 12.5 }}><Box sx={{ width: 3, height: 14, bgcolor: "#0f172a" }} />Where it should be today</Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.7, fontSize: 12.5 }}><Box sx={{ width: 3, height: 14, bgcolor: "#ef4444" }} />Today</Box>
      </Box>
      <div className="gantt">
        <div style={{ width: LABEL + width, position: "relative" }}>
          <div className="g-row g-head">
            <div className="g-label">Task</div>
            <div style={{ width }}>
              <div style={{ display: "flex" }}>{months.map((m, i) => <div key={i} className="g-month" style={{ width: m.w }}>{m.label}</div>)}</div>
              <div className="g-days">{days.map((d) => { const wd = new Date(d + "T00:00:00Z").getUTCDay(); return <div key={d} className={"g-day" + (wd === 0 || wd === 6 ? " we" : "") + (d === today ? " td" : "")} style={{ width: dw }}>{dw >= 20 ? +d.slice(8) : +d.slice(8) % 5 === 0 ? +d.slice(8) : ""}</div>; })}</div>
            </div>
          </div>
          {tasks.map((t) => {
            const color = HEALTH[t.health].color, left = x(t.startDate), w = Math.max(dw, (dayNum(t.expectedEnd) - dayNum(t.startDate) + 1) * dw);
            const u = userById(t.assignee);
            const tip = `${t.title}\nBaseline: ${fmtShort(t.startDate)} to ${fmtShort(t.expectedEnd)}\nActual progress: ${t.progress}%  |  Expected today: ${t.baseline}%\nStatus: ${HEALTH[t.health].label}`;
            return (
              <div key={t._id} className="g-row">
                <div className="g-label" onClick={() => onOpen(t)} title={tip}>
                  {showAssignee && <UserAvatar user={u} size={26} />}
                  <Box sx={{ minWidth: 0 }}><Typography noWrap sx={{ fontSize: 13, fontWeight: 700 }}>{t.title}</Typography>{showAssignee && <Typography noWrap variant="caption" color="text.secondary">{u?.name}</Typography>}</Box>
                </div>
                <div className="g-track g-grid" style={{ width, ["--dw" as string]: dw + "px" }}>
                  <div className="g-bar" style={{ left, width: w, borderColor: color }} title={tip} onClick={() => onOpen(t)}>
                    <div className="g-fill" style={{ width: `${t.progress}%`, background: color }} />
                    <span>{t.progress}%</span>
                  </div>
                  {t.overdue && today > t.expectedEnd && <div className="g-over" style={{ left: left + w, width: Math.max(0, x(today) + dw - (left + w)) }} />}
                  {!["completed", "upcoming"].includes(t.health) && <div className="g-tick" style={{ left: left + (w * t.baseline) / 100 - 1 }} title={`Expected today: ${t.baseline}%`} />}
                </div>
              </div>
            );
          })}
          <div className="g-today" style={{ left: LABEL + todayX }} />
        </div>
      </div>
    </Box>
  );
}
