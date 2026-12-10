import { ChangeEvent, useEffect, useRef, useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { Box, Typography } from "./Common";
import { post, put } from "../lib/api";
import { workingDaysBetween } from "../lib/util";
import type { Priority, Task } from "../lib/types";
import { useData } from "../state/Data";

interface Form {
  title: string;
  details: string;
  assignee: string;
  priority: Priority;
  startDate: string;
  expectedEnd: string;
  hoursRequired: string;
}

const PRIORITIES: Priority[] = ["low", "medium", "high"];

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const titleSx: SxProps<Theme> = { fontWeight: 800 };
const bodySx: SxProps<Theme> = { display: "grid", gap: 2, pt: 0.5 };
const gridSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 };
const daysBoxSx: SxProps<Theme> = { display: "flex", alignItems: "center" };
const actionsSx: SxProps<Theme> = { p: 2 };
const capitalSx: SxProps<Theme> = { textTransform: "capitalize" };

const buildForm = (today: string, initial?: Task, defaultAssignee?: string): Form => ({
  title: initial?.title ?? "",
  details: initial?.details ?? "",
  assignee: initial?.assignee ?? defaultAssignee ?? "",
  priority: (initial?.priority ?? "medium") as Priority,
  startDate: initial?.startDate ?? today,
  expectedEnd: initial?.expectedEnd ?? "",
  hoursRequired: initial ? String(initial.hoursRequired) : "",
});

// Mandatory fields: task name, details, assignee, start date, hours required, expected end date.
export default function TaskForm({
  open,
  initial,
  defaultAssignee,
  onClose,
}: {
  open: boolean;
  initial?: Task;
  defaultAssignee?: string;
  onClose: (saved?: Task) => void;
}) {
  const { employees, today, invalidate, toast } = useData();
  const [f, setF] = useState<Form>(() => buildForm(today, initial, defaultAssignee));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const wasOpen = useRef(open);

  // Each time the dialog opens, start from the task being edited (or a blank form).
  useEffect(() => {
    if (open && !wasOpen.current) {
      setF(buildForm(today, initial, defaultAssignee));
      setErr("");
      setTouched(false);
    }
    wasOpen.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (k: keyof Form) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const v = e.target.value;
    setF((p) => ({ ...p, [k]: v }));
  };

  const hours = Number(f.hoursRequired);
  const problems = {
    title: !f.title.trim(),
    details: !f.details.trim(),
    assignee: !f.assignee,
    startDate: !f.startDate,
    expectedEnd: !f.expectedEnd || (!!f.startDate && f.expectedEnd < f.startDate),
    hoursRequired: !(hours > 0),
  };
  const invalid = Object.values(problems).some(Boolean);
  const show = (k: keyof typeof problems) => touched && problems[k];
  const days =
    f.startDate && f.expectedEnd && f.expectedEnd >= f.startDate ? workingDaysBetween(f.startDate, f.expectedEnd) : 0;

  const close = () => {
    if (!busy) onClose();
  };

  const save = async () => {
    if (busy) return;
    setTouched(true);
    if (invalid) return;
    setBusy(true);
    setErr("");
    try {
      const body = { ...f, title: f.title.trim(), details: f.details.trim(), hoursRequired: hours };
      const t = initial ? await put<Task>(`/tasks/${initial._id}`, body) : await post<Task>("/tasks", body);
      toast(initial ? "Task updated" : "Task assigned. The team member has been notified.");
      invalidate();
      onClose(t);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const assigneeMissing = !!initial && !employees.some((u) => u._id === initial.assignee);
  // Avoid MUI's "out-of-range value" warning when the chosen assignee is not in the list.
  const assigneeValue = f.assignee && (employees.some((u) => u._id === f.assignee) || f.assignee === initial?.assignee) ? f.assignee : "";

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="sm">
      <DialogTitle sx={titleSx}>{initial ? "Edit task" : "Assign a new task"}</DialogTitle>
      <DialogContent dividers>
        <Box sx={bodySx}>
          <TextField
            label="Task name *"
            value={f.title}
            onChange={set("title")}
            error={show("title")}
            helperText={show("title") ? "Task name is required" : ""}
            autoFocus
            inputProps={{ maxLength: 200 }}
          />
          <TextField
            label="Details *"
            value={f.details}
            onChange={set("details")}
            multiline
            minRows={3}
            error={show("details")}
            helperText={show("details") ? "Please describe the task" : ""}
          />

          <Box sx={gridSx}>
            <TextField
              select
              label="Assign to *"
              value={assigneeValue}
              onChange={set("assignee")}
              error={show("assignee")}
              helperText={show("assignee") ? "Choose a team member" : ""}
            >
              {employees.map((u) => (
                <MenuItem key={u._id} value={u._id}>
                  {u.name}
                  {u.jobTitle ? ` · ${u.jobTitle}` : ""}
                </MenuItem>
              ))}
              {assigneeMissing && initial && <MenuItem value={initial.assignee}>(current assignee)</MenuItem>}
            </TextField>

            <TextField select label="Priority" value={f.priority} onChange={set("priority")}>
              {PRIORITIES.map((p) => (
                <MenuItem key={p} value={p} sx={capitalSx}>
                  {p}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              type="date"
              label="Start date *"
              value={f.startDate}
              onChange={set("startDate")}
              InputLabelProps={{ shrink: true }}
              error={show("startDate")}
              helperText={show("startDate") ? "Choose a start date" : ""}
            />

            <TextField
              type="date"
              label="Expected end date *"
              value={f.expectedEnd}
              onChange={set("expectedEnd")}
              InputLabelProps={{ shrink: true }}
              inputProps={{ min: f.startDate }}
              error={show("expectedEnd")}
              helperText={show("expectedEnd") ? "Choose a date on or after the start date" : ""}
            />

            <TextField
              type="number"
              label="Hours required *"
              value={f.hoursRequired}
              onChange={set("hoursRequired")}
              inputProps={{ min: 0.5, step: 0.5 }}
              error={show("hoursRequired")}
              helperText={show("hoursRequired") ? "Enter the estimated hours" : ""}
            />

            <Box sx={daysBoxSx}>
              {days > 0 && (
                <Typography variant="body2" color="text.secondary">
                  {days} working {days === 1 ? "day" : "days"}
                  {hours > 0 ? ` · about ${(hours / days).toFixed(1)} h/day` : ""}
                </Typography>
              )}
            </Box>
          </Box>

          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={actionsSx}>
        <Button onClick={close} disabled={busy}>
          Cancel
        </Button>
        <Button variant="contained" onClick={save} disabled={busy}>
          {busy ? "Saving..." : initial ? "Save changes" : "Assign task"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}