import { useState, ChangeEvent } from "react";
import { Avatar, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { AvatarRing } from "./ui";
import type { Employee, Task } from "./types";
import { STATUSES } from "./types";

export function EmployeeForm({ open, initial, onClose, onSave }: { open: boolean; initial?: Employee; onClose: () => void; onSave: (e: Partial<Employee>) => void }) {
  const [f, setF] = useState<Partial<Employee>>(initial ?? { skills: [] });
  const [skills, setSkills] = useState((initial?.skills ?? []).join(", "));
  const set = (k: keyof Employee) => (e: ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const photo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    if (file.size > 1_000_000) return alert("Please choose a photo under 1 MB.");
    const r = new FileReader(); r.onload = () => setF({ ...f, avatar: String(r.result) }); r.readAsDataURL(file);
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{initial ? "Edit employee" : "Add employee"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
            <Avatar src={f.avatar} sx={{ width: 72, height: 72 }}>{f.name?.[0]}</Avatar>
            <Button component="label" variant="outlined">Upload photo<input hidden type="file" accept="image/*" onChange={photo} /></Button>
          </Stack>
          <TextField label="Full name" required value={f.name ?? ""} onChange={set("name")} />
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <TextField fullWidth label="Role" value={f.role ?? ""} onChange={set("role")} />
            <TextField fullWidth label="Department" value={f.department ?? ""} onChange={set("department")} />
          </Stack>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <TextField fullWidth label="Email" value={f.email ?? ""} onChange={set("email")} />
            <TextField fullWidth label="Phone" value={f.phone ?? ""} onChange={set("phone")} />
          </Stack>
          <TextField label="Location" value={f.location ?? ""} onChange={set("location")} />
          <TextField label="Skills (comma separated)" value={skills} onChange={(e) => setSkills(e.target.value)} />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!f.name?.trim()} onClick={() => onSave({ ...f, skills: skills.split(",").map((s) => s.trim()).filter(Boolean) })}>Save employee</Button>
      </DialogActions>
    </Dialog>
  );
}

export function Profile({ emp, tasks, progress, onClose, onEdit, onDelete }: { emp?: Employee; tasks: Task[]; progress: number; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  if (!emp) return null;
  const row = (k: string, v?: string) => v ? <Typography variant="body2"><span style={{ opacity: 0.65 }}>{k}: </span>{v}</Typography> : null;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogContent>
        <Stack direction="row" spacing={3} sx={{ mb: 2, alignItems: "center" }}>
          <AvatarRing name={emp.name} src={emp.avatar} value={progress} size={104} />
          <div><Typography variant="h5" sx={{ fontWeight: 700 }}>{emp.name}</Typography><Typography sx={{ color: "text.secondary" }}>{emp.role} · {emp.department}</Typography>
            <Typography sx={{ color: "secondary.main", fontWeight: 600 }}>{progress}% average progress</Typography></div>
        </Stack>
        <Stack spacing={0.5} sx={{ mb: 2 }}>{row("Email", emp.email)}{row("Phone", emp.phone)}{row("Location", emp.location)}{row("Joined", emp.joinedOn ? new Date(emp.joinedOn).toLocaleDateString() : undefined)}</Stack>
        <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap", mb: 2 }}>{emp.skills.map((s) => <Chip key={s} label={s} size="small" color="primary" variant="outlined" />)}</Stack>
        <Typography sx={{ fontWeight: 600, mb: 1 }}>Assigned work ({tasks.length})</Typography>
        {tasks.length === 0 && <Typography sx={{ color: "text.secondary" }}>No tasks yet. Add one with New task.</Typography>}
        <Stack spacing={1.5}>{tasks.map((t) => (
          <div key={t._id}><Stack direction="row" sx={{ justifyContent: "space-between" }}><Typography variant="body2">{t.title}</Typography>
            <Chip size="small" label={STATUSES.find((s) => s.key === t.status)?.label} /></Stack>
            <LinearProgress variant="determinate" value={t.progress} color="secondary" sx={{ mt: 0.5, height: 6, borderRadius: 3 }} /></div>))}</Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}><Button color="error" onClick={onDelete}>Delete</Button><span style={{ flex: 1 }} /><Button onClick={onClose}>Close</Button><Button variant="contained" onClick={onEdit}>Edit</Button></DialogActions>
    </Dialog>
  );
}

export function TaskForm({ open, employees, onClose, onSave }: { open: boolean; employees: Employee[]; onClose: () => void; onSave: (t: Partial<Task>) => void }) {
  const [t, setT] = useState<Partial<Task>>({ priority: "medium", status: "todo", progress: 0 });
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>New task</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
        <TextField label="Task title" value={t.title ?? ""} onChange={(e) => setT({ ...t, title: e.target.value })} />
        <TextField select label="Assign to" value={t.employee ?? ""} onChange={(e) => setT({ ...t, employee: e.target.value })}>{employees.map((e) => <MenuItem key={e._id} value={e._id}>{e.name}</MenuItem>)}</TextField>
        <TextField select label="Priority" value={t.priority} onChange={(e) => setT({ ...t, priority: e.target.value as Task["priority"] })}>{["low", "medium", "high"].map((p) => <MenuItem key={p} value={p}>{p}</MenuItem>)}</TextField>
        <TextField type="date" label="Due date" InputLabelProps={{ shrink: true }} onChange={(e) => setT({ ...t, due: e.target.value })} />
      </Stack></DialogContent>
      <DialogActions sx={{ p: 2 }}><Button onClick={onClose}>Cancel</Button><Button variant="contained" disabled={!t.title?.trim() || !t.employee} onClick={() => onSave(t)}>Create task</Button></DialogActions>
    </Dialog>
  );
}
