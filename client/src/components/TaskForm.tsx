import { useState } from "react";
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, Typography } from "@mui/material";
import { post, put } from "../lib/api";
import { workingDaysBetween } from "../lib/util";
import type { Priority, Task } from "../lib/types";
import { useData } from "../state/Data";

// Mandatory fields: task name, details, assignee, start date, hours required, expected end date.
export default function TaskForm({ open, initial, defaultAssignee, onClose }: { open: boolean; initial?: Task; defaultAssignee?: string; onClose: (saved?: Task) => void }) {
  const { employees, today, invalidate, toast } = useData();
  const [f, setF] = useState({
    title: initial?.title ?? "", details: initial?.details ?? "", assignee: initial?.assignee ?? defaultAssignee ?? "",
    priority: (initial?.priority ?? "medium") as Priority, startDate: initial?.startDate ?? today, expectedEnd: initial?.expectedEnd ?? "", hoursRequired: initial ? String(initial.hoursRequired) : "",
  });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false), [touched, setTouched] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const problems = {
    title: !f.title.trim(), details: !f.details.trim(), assignee: !f.assignee, startDate: !f.startDate, expectedEnd: !f.expectedEnd || (!!f.startDate && f.expectedEnd < f.startDate),
    hoursRequired: !(Number(f.hoursRequired) > 0),
  };
  const invalid = Object.values(problems).some(Boolean);
  const show = (k: keyof typeof problems) => touched && problems[k];
  const days = f.startDate && f.expectedEnd && f.expectedEnd >= f.startDate ? workingDaysBetween(f.startDate, f.expectedEnd) : 0;

  const save = async () => {
    setTouched(true); if (invalid) return;
    setBusy(true); setErr("");
    try {
      const body = { ...f, hoursRequired: Number(f.hoursRequired) };
      const t = initial ? await put<Task>(`/tasks/${initial._id}`, body) : await post<Task>("/tasks", body);
      toast(initial ? "Task updated" : "Task assigned. The team member has been notified."); invalidate(); onClose(t);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={() => onClose()} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 800 }}>{initial ? "Edit task" : "Assign a new task"}</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
          <TextField label="Task name *" value={f.title} onChange={set("title")} error={show("title")} helperText={show("title") ? "Task name is required" : ""} autoFocus inputProps={{ maxLength: 200 }} />
          <TextField label="Details *" value={f.details} onChange={set("details")} multiline minRows={3} error={show("details")} helperText={show("details") ? "Please describe the task" : ""} />
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
            <TextField select label="Assign to *" value={f.assignee} onChange={set("assignee")} error={show("assignee")} helperText={show("assignee") ? "Choose a team member" : ""}>
              {employees.map((u) => <MenuItem key={u._id} value={u._id}>{u.name}{u.jobTitle ? ` · ${u.jobTitle}` : ""}</MenuItem>)}
              {initial && !employees.some((e) => e._id === initial.assignee) && <MenuItem value={initial.assignee}>(current assignee)</MenuItem>}
            </TextField>
            <TextField select label="Priority" value={f.priority} onChange={set("priority")}>{["low", "medium", "high"].map((p) => <MenuItem key={p} value={p} sx={{ textTransform: "capitalize" }}>{p}</MenuItem>)}</TextField>
            <TextField type="date" label="Start date *" value={f.startDate} onChange={set("startDate")} InputLabelProps={{ shrink: true }} error={show("startDate")} />
            <TextField type="date" label="Expected end date *" value={f.expectedEnd} onChange={set("expectedEnd")} InputLabelProps={{ shrink: true }} inputProps={{ min: f.startDate }} error={show("expectedEnd")} helperText={show("expectedEnd") ? "Choose a date on or after the start date" : ""} />
            <TextField type="number" label="Hours required *" value={f.hoursRequired} onChange={set("hoursRequired")} inputProps={{ min: 0.5, step: 0.5 }} error={show("hoursRequired")} helperText={show("hoursRequired") ? "Enter the estimated hours" : ""} />
            <Box sx={{ display: "flex", alignItems: "center" }}>{days > 0 && <Typography variant="body2" color="text.secondary">{days} working {days === 1 ? "day" : "days"}{Number(f.hoursRequired) > 0 ? ` · about ${(Number(f.hoursRequired) / days).toFixed(1)} h/day` : ""}</Typography>}</Box>
          </Box>
          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}><Button onClick={() => onClose()}>Cancel</Button><Button variant="contained" onClick={save} disabled={busy}>{initial ? "Save changes" : "Assign task"}</Button></DialogActions>
    </Dialog>
  );
}
