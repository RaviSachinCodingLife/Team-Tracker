import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, IconButton, MenuItem, TextField } from "@mui/material";
import AddIcon from "@mui/icons-material/AddRounded";
import DeleteIcon from "@mui/icons-material/DeleteOutlineRounded";
import type { SxProps, Theme } from "@mui/material/styles";
import { Box, Typography } from "./Common";
import { put } from "../lib/api";
import { fmtMinutes } from "../lib/util";
import type { Rules, Task, WorkLog } from "../lib/types";
import { useApi, useData } from "../state/Data";

interface Row {
  task: string;
  description: string;
  start: string;
  end: string;
  source?: string; // "timer" for entries the start/stop timer wrote
}

interface RowError {
  field: "description" | "time" | null;
  msg: string;
}

const NO_ERROR: RowError = { field: null, msg: "" };

const toMin = (s: string): number | null => {
  const m = /^(\d\d):(\d\d)$/.exec(s);
  return m ? +m[1] * 60 + +m[2] : null;
};
const toHM = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const rowSx: SxProps<Theme> = {
  display: "grid",
  gridTemplateColumns: { xs: "1fr 1fr", md: "1.7fr 2fr 110px 110px 40px" },
  gap: 1,
  mb: 1.2,
  alignItems: "start",
};
const fullOnMobileSx: SxProps<Theme> = { gridColumn: { xs: "1 / -1", md: "auto" } };
const errorTextSx: SxProps<Theme> = { gridColumn: "1 / -1", mt: -0.5 };
const footerSx: SxProps<Theme> = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 2,
  flexWrap: "wrap",
};

// The daily work log: what you did, on which task, from what time to what time (inside working hours).
export default function DailyLogForm({ date, onSaved, final = false }: { date: string; onSaved?: () => void; final?: boolean }) {
  const { rules: globalRules, invalidate, toast } = useData();
  const rulesQ = useApi<Rules>(`/logs/rules?date=${date}`); // the window grows when overtime was approved for that day
  const rules = rulesQ.data ?? globalRules;
  const logQ = useApi<WorkLog[]>(`/logs?date=${date}`);
  const tasksQ = useApi<Task[]>("/tasks");
  const [rows, setRows] = useState<Row[]>([]);
  const [note, setNote] = useState("");
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const initFor = useRef("");

  const start = rules?.start ?? "00:00";
  const end = rules?.end ?? "23:59";
  const startMin = toMin(start) ?? 0;
  const endMin = toMin(end) ?? 23 * 60 + 59;
  const workMin = rules?.workMinutes ?? 480;
  const existing = logQ.data?.[0];

  useEffect(() => {
    if (!logQ.data || !rules) return;
    const key = date + ":" + (existing?._id ?? "new");
    if (initFor.current === key) return;
    initFor.current = key;
    setShowErrors(false);
    if (existing) {
      setRows(
        existing.entries.map((e) => ({
          task: e.task || "",
          description: e.description,
          start: e.start,
          end: e.end,
          source: e.source,
        }))
      );
      setNote(existing.note || "");
    } else {
      const s = toMin(rules.workStart ?? rules.start) ?? startMin; // suggest the usual start time, but any time is allowed
      const e = toMin(rules.end) ?? endMin;
      setRows([{ task: "", description: "", start: toHM(s), end: toHM(Math.min(s + 60, e)) }]);
      setNote("");
    }
  }, [logQ.data, existing, date, rules, startMin, endMin]);

  const errors: RowError[] = useMemo(
    () =>
      rows.map((r, i) => {
        const s = toMin(r.start);
        const e = toMin(r.end);
        if (!r.description.trim()) return { field: "description", msg: "Describe what you did" };
        if (s === null || e === null) return { field: "time", msg: "Start and end time are required" };
        if (e <= s) return { field: "time", msg: "End must be after start" };
        if (s < startMin || e > endMin) return { field: "time", msg: `Keep times between ${start} and ${end}` };
        for (let j = 0; j < rows.length; j++) {
          if (j === i) continue;
          const s2 = toMin(rows[j].start);
          const e2 = toMin(rows[j].end);
          if (s2 !== null && e2 !== null && s < e2 && s2 < e) return { field: "time", msg: "Overlaps another entry" };
        }
        return NO_ERROR;
      }),
    [rows, start, end, startMin, endMin]
  );

  const hasErrors = errors.some((x) => x.field !== null);

  const total = rows.reduce((a, r) => {
    const s = toMin(r.start);
    const e = toMin(r.end);
    return a + (s !== null && e !== null && e > s ? e - s : 0);
  }, 0);

  const set = (i: number, k: keyof Row, v: string) =>
    setRows((p) => p.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  const add = () =>
    setRows((p) => {
      const last = p[p.length - 1];
      const lastEnd = last ? toMin(last.end) : null;
      const s = Math.max(startMin, Math.min(lastEnd ?? startMin, endMin - 15));
      return [...p, { task: "", description: "", start: toHM(s), end: toHM(Math.min(s + 60, endMin)) }];
    });

  const myTasks = [...(tasksQ.data ?? [])].sort(
    (a, b) => Number(a.status === "completed") - Number(b.status === "completed")
  );

  const save = async () => {
    if (hasErrors) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    setServerError("");
    try {
      await put(`/logs/${date}`, {
        entries: rows.map((r) => ({ ...r, description: r.description.trim(), task: r.task || undefined })),
        note,
        final,
      });
      setShowErrors(false);
      toast(total === workMin ? "Work log saved. Your manager has been notified." : total < workMin ? `Work log saved. You are ${fmtMinutes(workMin - total)} short of ${fmtMinutes(workMin)}, so your manager is told.` : `Work log saved. ${fmtMinutes(total - workMin)} extra, so your manager is told.`, total === workMin ? "success" : "warning");
      invalidate();
      onSaved?.();
    } catch (e) {
      setServerError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Alert severity="info" sx={{ mb: 2 }}>
        You can add log entries at <b>any time of the day</b> ({start} to {end}). Add every task you worked on with the time spent. You should log{" "}
        <b>{fmtMinutes(workMin)}</b> a day. Your manager sees this log.
      </Alert>

      {rows.map((r, i) => {
        const err = errors[i] ?? NO_ERROR;
        const descError = showErrors && err.field === "description";
        const timeError = err.field === "time";
        const showMsg = err.field !== null && (timeError || showErrors);
        const taskValue = tasksQ.data && myTasks.some((t) => t._id === r.task) ? r.task : "";

        return (
          <Box key={i} sx={rowSx}>
            <TextField
              select
              label="Task or work type"
              value={taskValue}
              onChange={(e) => set(i, "task", e.target.value)}
              sx={fullOnMobileSx}
              SelectProps={{ displayEmpty: true }}
              InputLabelProps={{ shrink: true }}
            >
              <MenuItem value="">General / other work (no task)</MenuItem>
              {myTasks.map((t) => (
                <MenuItem key={t._id} value={t._id}>
                  {t.title}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              label="What did you do?"
              value={r.description}
              onChange={(e) => set(i, "description", e.target.value)}
              error={descError}
              sx={fullOnMobileSx}
            />

            <TextField
              type="time"
              label="From"
              value={r.start}
              onChange={(e) => set(i, "start", e.target.value)}
              InputLabelProps={{ shrink: true }}
              inputProps={{ min: start, max: end, step: 300 }}
              error={timeError}
            />

            <TextField
              type="time"
              label="To"
              value={r.end}
              onChange={(e) => set(i, "end", e.target.value)}
              InputLabelProps={{ shrink: true }}
              inputProps={{ min: start, max: end, step: 300 }}
              error={timeError}
            />

            <IconButton
              aria-label="Remove entry"
              disabled={rows.length === 1}
              onClick={() => setRows((p) => p.filter((_, j) => j !== i))}
            >
              <DeleteIcon />
            </IconButton>

            {r.source === "timer" && (
              <Typography variant="caption" color="text.secondary" sx={errorTextSx}>
                Added automatically by your timer
              </Typography>
            )}
            {showMsg && (
              <Typography variant="caption" color="error" sx={errorTextSx}>
                {err.msg}
              </Typography>
            )}
          </Box>
        );
      })}

      <Button startIcon={<AddIcon />} onClick={add} sx={{ mb: 2 }}>
        Add another entry
      </Button>

      <TextField
        fullWidth
        multiline
        minRows={2}
        label="Anything else to tell your manager? (optional)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        sx={{ mb: 2 }}
      />

      {serverError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {serverError}
        </Alert>
      )}

      <Alert severity={total === workMin ? "success" : total < workMin ? "warning" : "info"} sx={{ mb: 2 }}>
        {total === workMin ? `Perfect: ${fmtMinutes(workMin)} logged.` : total < workMin ? `${fmtMinutes(workMin - total)} short of the ${fmtMinutes(workMin)} expected. Your manager is notified when you save.` : `${fmtMinutes(total - workMin)} more than ${fmtMinutes(workMin)}. Your manager is notified when you save.`}
      </Alert>

      <Box sx={footerSx}>
        <Typography sx={{ fontWeight: 700 }}>Total: {fmtMinutes(total)}</Typography>
        <Button variant="contained" size="large" onClick={save} disabled={saving || !rows.length}>
          {existing ? "Update work log" : "Submit work log"}
        </Button>
      </Box>
    </Box>
  );
}