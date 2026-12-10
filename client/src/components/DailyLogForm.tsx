import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, IconButton, MenuItem, TextField, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/AddRounded";
import DeleteIcon from "@mui/icons-material/DeleteOutlineRounded";
import { put } from "../lib/api";
import { fmtMinutes } from "../lib/util";
import type { Task, WorkLog } from "../lib/types";
import { useApi, useData } from "../state/Data";

interface Row { task: string; description: string; start: string; end: string }
const toMin = (s: string) => { const m = /^(\d\d):(\d\d)$/.exec(s); return m ? +m[1] * 60 + +m[2] : null; };
const toHM = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

// The daily work log: what you did, on which task, from what time to what time (inside working hours).
export default function DailyLogForm({ date, onSaved }: { date: string; onSaved?: () => void }) {
  const { rules, invalidate, toast } = useData();
  const logQ = useApi<WorkLog[]>(`/logs?date=${date}`);
  const tasksQ = useApi<Task[]>("/tasks");
  const [rows, setRows] = useState<Row[]>([]);
  const [note, setNote] = useState("");
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);
  const initFor = useRef("");
  const start = rules?.start ?? "08:10", end = rules?.end ?? "19:00";
  const existing = logQ.data?.[0];

  useEffect(() => {
    if (!logQ.data || !rules) return;
    const key = date + ":" + (existing?._id ?? "new");
    if (initFor.current === key) return;
    initFor.current = key;
    if (existing) { setRows(existing.entries.map((e) => ({ task: e.task || "", description: e.description, start: e.start, end: e.end }))); setNote(existing.note || ""); }
    else { setRows([{ task: "", description: "", start: rules.start, end: toHM(Math.min(toMin(rules.start)! + 60, toMin(rules.end)!)) }]); setNote(""); }
  }, [logQ.data, existing, date, rules]);

  const errors = useMemo(() => rows.map((r, i) => {
    const s = toMin(r.start), e = toMin(r.end);
    if (!r.description.trim()) return "Describe what you did";
    if (s === null || e === null) return "Start and end time are required";
    if (e <= s) return "End must be after start";
    if (s < toMin(start)! || e > toMin(end)!) return `Keep times between ${start} and ${end}`;
    for (let j = 0; j < rows.length; j++) { if (j === i) continue; const s2 = toMin(rows[j].start), e2 = toMin(rows[j].end); if (s2 !== null && e2 !== null && s < e2 && s2 < e) return "Overlaps another entry"; }
    return "";
  }), [rows, start, end]);
  const total = rows.reduce((a, r) => { const s = toMin(r.start), e = toMin(r.end); return a + (s !== null && e !== null && e > s ? e - s : 0); }, 0);
  const set = (i: number, k: keyof Row, v: string) => setRows((p) => p.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const add = () => setRows((p) => { const last = p[p.length - 1]; const s = last ? toMin(last.end) ?? toMin(start)! : toMin(start)!; const s2 = Math.min(s, toMin(end)! - 15); return [...p, { task: "", description: "", start: toHM(s2), end: toHM(Math.min(s2 + 60, toMin(end)!)) }]; });
  const myTasks = [...(tasksQ.data ?? [])].sort((a, b) => Number(a.status === "completed") - Number(b.status === "completed"));

  const save = async () => {
    setSaving(true); setServerError("");
    try {
      await put(`/logs/${date}`, { entries: rows.map((r) => ({ ...r, task: r.task || undefined })), note });
      toast("Work log saved. Your manager has been notified."); invalidate(); onSaved?.();
    } catch (e) { setServerError((e as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <Box>
      <Alert severity="info" sx={{ mb: 2 }}>Working hours are <b>{start} to {end}</b>. Add every task you worked on with the time spent. Your manager sees this log.</Alert>
      {rows.map((r, i) => (
        <Box key={i} sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", md: "1.3fr 2fr 110px 110px 40px" }, gap: 1, mb: 1.2, alignItems: "start" }}>
          <TextField select label="Task (optional)" value={r.task} onChange={(e) => set(i, "task", e.target.value)} sx={{ gridColumn: { xs: "1 / -1", md: "auto" } }}>
            <MenuItem value="">General / other work</MenuItem>
            {myTasks.map((t) => <MenuItem key={t._id} value={t._id}>{t.title}</MenuItem>)}
          </TextField>
          <TextField label="What did you do?" value={r.description} onChange={(e) => set(i, "description", e.target.value)} error={!!errors[i] && r.description === ""} sx={{ gridColumn: { xs: "1 / -1", md: "auto" } }} />
          <TextField type="time" label="From" value={r.start} onChange={(e) => set(i, "start", e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ min: start, max: end, step: 300 }} error={!!errors[i] && /time|Overlap|Keep|End/.test(errors[i])} />
          <TextField type="time" label="To" value={r.end} onChange={(e) => set(i, "end", e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ min: start, max: end, step: 300 }} error={!!errors[i] && /time|Overlap|Keep|End/.test(errors[i])} />
          <IconButton aria-label="Remove entry" disabled={rows.length === 1} onClick={() => setRows((p) => p.filter((_, j) => j !== i))}><DeleteIcon /></IconButton>
          {errors[i] && r.description !== "" && <Typography variant="caption" color="error" sx={{ gridColumn: "1 / -1", mt: -0.5 }}>{errors[i]}</Typography>}
        </Box>
      ))}
      <Button startIcon={<AddIcon />} onClick={add} sx={{ mb: 2 }}>Add another entry</Button>
      <TextField fullWidth multiline minRows={2} label="Anything else to tell your manager? (optional)" value={note} onChange={(e) => setNote(e.target.value)} sx={{ mb: 2 }} />
      {serverError && <Alert severity="error" sx={{ mb: 2 }}>{serverError}</Alert>}
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
        <Typography sx={{ fontWeight: 700 }}>Total: {fmtMinutes(total)}</Typography>
        <Button variant="contained" size="large" onClick={save} disabled={saving || errors.some(Boolean) || !rows.length}>{existing ? "Update work log" : "Submit work log"}</Button>
      </Box>
    </Box>
  );
}
