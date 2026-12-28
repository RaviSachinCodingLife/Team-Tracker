import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { Box, Typography } from "./Common";
import { post, put } from "../lib/api";
import { workingDaysBetween } from "../lib/util";
import type { Priority, Task } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useData } from "../state/Data";

interface Form {
  title: string;
  project: string;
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

const buildForm = (today: string, initial?: Task, defaultAssignee?: string, defaultProject?: string): Form => ({
  title: initial?.title ?? "",
  project: initial?.project ?? defaultProject ?? "",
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
  defaultProject,
  onClose,
}: {
  open: boolean;
  initial?: Task;
  defaultAssignee?: string;
  defaultProject?: string;
  onClose: (saved?: Task) => void;
}) {
  const { user } = useAuth();
  const { employees, projects, holidays, workDays, userById, today, invalidate, toast } = useData();
  const [f, setF] = useState<Form>(() => buildForm(today, initial, defaultAssignee, defaultProject));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const wasOpen = useRef(open);

  // Each time the dialog opens, start from the task being edited (or a blank form).
  useEffect(() => {
    if (open && !wasOpen.current) {
      setF(buildForm(today, initial, defaultAssignee, defaultProject));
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
    project: !f.project && !(initial && !initial.project),
    details: !f.details.trim(),
    assignee: !f.assignee,
    startDate: !f.startDate,
    expectedEnd: !f.expectedEnd || (!!f.startDate && f.expectedEnd < f.startDate),
    hoursRequired: !(hours > 0),
  };
  const invalid = Object.values(problems).some(Boolean);
  const show = (k: keyof typeof problems) => touched && problems[k];
  const hol = useMemo(() => new Set(holidays.map((h) => h.date)), [holidays]);
  const days =
    f.startDate && f.expectedEnd && f.expectedEnd >= f.startDate ? workingDaysBetween(f.startDate, f.expectedEnd, workDays, hol) : 0;

  // Projects the person may assign work in (a team lead: only the projects they lead). The assignee list follows the project's members.
  const isLead = user?.role === "lead";
  const projectOptions = projects.filter((p) => p.active && (!isLead || p.lead === user?._id));
  const proj = projects.find((p) => p._id === f.project);
  const candidates = (proj && proj.members.length ? proj.members.map((m) => userById(m)).filter((u): u is NonNullable<typeof u> => !!u && u.active && u.role !== "manager") : employees).filter((u) => !isLead || u._id !== user?._id);
  const chooseProject = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const id = e.target.value, p = projects.find((x) => x._id === id);
    setF((prev) => ({ ...prev, project: id, assignee: p && p.members.length && !p.members.includes(prev.assignee) ? "" : prev.assignee }));
  };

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

  const assigneeMissing = !!initial && !candidates.some((u) => u._id === initial.assignee);
  // Avoid MUI's "out-of-range value" warning when the chosen assignee is not in the list.
  const assigneeValue = f.assignee && (candidates.some((u) => u._id === f.assignee) || f.assignee === initial?.assignee) ? f.assignee : "";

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
            select
            label="Project *"
            value={projectOptions.some((p) => p._id === f.project) || (initial && f.project === initial.project) ? f.project : ""}
            onChange={chooseProject}
            error={show("project")}
            helperText={show("project") ? "Choose a project" : proj && !proj.members.length ? "This project has no members yet. The person you choose will be added to it." : "Only members of the project can be assigned. Manage members under Projects."}
            SelectProps={{ displayEmpty: true }}
            InputLabelProps={{ shrink: true }}
          >
            <MenuItem value="" disabled>Select a project</MenuItem>
            {projectOptions.map((p) => (
              <MenuItem key={p._id} value={p._id}>
                <span className="dot" style={{ background: p.color, marginRight: 8 }} />
                {p.name}
              </MenuItem>
            ))}
            {initial && initial.project && !projectOptions.some((p) => p._id === initial.project) && <MenuItem value={initial.project}>(current project)</MenuItem>}
          </TextField>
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
              {candidates.map((u) => (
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