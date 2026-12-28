import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Switch, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import AddIcon from "@mui/icons-material/AddRounded";
import { del, post, put } from "../lib/api";
import type { Project, Task, User } from "../lib/types";
import { useApi, useData } from "../state/Data";
import { Box, Card, Empty, ErrorBar, Loading, PageHeader, Typography, UserAvatar } from "../components/Common";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const gridSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 320px), 1fr))", gap: 2 };
const swatchRowSx: SxProps<Theme> = { display: "flex", gap: 1, flexWrap: "wrap" };
const COLORS = ["#4f46e5", "#06b6d4", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#0ea5e9"];

function ProjectDialog({ project, onClose }: { project?: Project; onClose: () => void }) {
  const { employees, userById, invalidate, toast } = useData();
  const [f, setF] = useState({ name: project?.name ?? "", description: project?.description ?? "", color: project?.color ?? COLORS[0], lead: project?.lead ?? "" });
  const [members, setMembers] = useState<string[]>(project?.members ?? []);
  const [q, setQ] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const shown = employees.filter((u) => u.name.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => setMembers((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const save = async () => {
    if (busy) return;
    setBusy(true); setErr("");
    try {
      const all = f.lead && !members.includes(f.lead) ? [...members, f.lead] : members;
      const body = { name: f.name.trim(), description: f.description.trim(), color: f.color, lead: f.lead || null, members: all };
      if (project) await put(`/projects/${project._id}`, body); else await post("/projects", body);
      toast(project ? "Project updated" : "Project created"); invalidate(); onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const lead = userById(f.lead);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 800 }}>{project ? "Edit project" : "New project"}</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
          <TextField label="Project name *" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} inputProps={{ maxLength: 80 }} autoFocus />
          <TextField label="Description" multiline minRows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} inputProps={{ maxLength: 500 }} />
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.8 }}>Colour</Typography>
            <Box sx={swatchRowSx}>
              {COLORS.map((c) => <Box key={c} role="button" tabIndex={0} aria-label={`Colour ${c}`} onClick={() => setF({ ...f, color: c })} onKeyDown={(e: React.KeyboardEvent) => e.key === "Enter" && setF({ ...f, color: c })} sx={{ width: 28, height: 28, borderRadius: "50%", bgcolor: c, cursor: "pointer", outline: f.color === c ? "3px solid #111827" : "none", outlineOffset: 2 }} />)}
            </Box>
          </Box>
          <TextField select label="Project manager (team lead)" value={f.lead} onChange={(e) => setF({ ...f, lead: e.target.value })} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}
            helperText={lead && lead.role === "employee" ? `${lead.name} will become a team lead (limited manager rights over this project's members).` : "A team lead assigns and reviews tasks for the project's members."}>
            <MenuItem value="">No project manager</MenuItem>
            {employees.map((u) => <MenuItem key={u._id} value={u._id}>{u.name}{u.role === "lead" ? " (team lead)" : ""}</MenuItem>)}
          </TextField>
          <Box>
            <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.8 }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>Who works on this project?</Typography>
              <Chip size="small" label={`${new Set([...members, ...(f.lead ? [f.lead] : [])]).size} selected`} />
            </Box>
            <TextField fullWidth size="small" placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} sx={{ mb: 1 }} />
            <Box sx={{ maxHeight: 220, overflowY: "auto", border: "1px solid #e8ebf3", borderRadius: 2, p: 0.5 }}>
              {shown.map((u: User) => (
                <FormControlLabel key={u._id} sx={{ display: "flex", m: 0, px: 1 }} control={<Checkbox checked={members.includes(u._id) || f.lead === u._id} disabled={f.lead === u._id} onChange={() => toggle(u._id)} />}
                  label={<Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.3 }}><UserAvatar user={u} size={26} /><Typography variant="body2">{u.name}</Typography><Typography variant="caption" color="text.secondary">{u.jobTitle}</Typography></Box>} />
              ))}
              {shown.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>No one found.</Typography>}
            </Box>
          </Box>
          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}><Button onClick={onClose}>Cancel</Button><Button variant="contained" disabled={busy || !f.name.trim()} onClick={save}>{project ? "Save changes" : "Create project"}</Button></DialogActions>
    </Dialog>
  );
}

export default function Projects() {
  const nav = useNavigate();
  const { isManager, userById, invalidate, toast, projects: activeProjects } = useData();
  const [all, setAll] = useState(false);
  const q = useApi<Project[]>(all && isManager ? "/projects?all=1" : "/projects");
  const tasksQ = useApi<Task[]>("/tasks");
  const [dlg, setDlg] = useState<{ project?: Project } | null>(null);
  const stats = useMemo(() => {
    const m = new Map<string, { open: number; total: number; review: number; overdue: number }>();
    for (const t of tasksQ.data ?? []) { if (!t.project) continue; const x = m.get(t.project) ?? { open: 0, total: 0, review: 0, overdue: 0 }; x.total++; if (t.status !== "completed") x.open++; if (t.status === "in_review") x.review++; if (t.overdue) x.overdue++; m.set(t.project, x); }
    return m;
  }, [tasksQ.data]);
  const list = q.data ?? activeProjects;

  const archive = async (p: Project) => {
    const msg = p.active ? `Archive "${p.name}"? Projects that have tasks are archived (history is kept); empty projects are deleted.` : `Restore "${p.name}"?`;
    if (!window.confirm(msg)) return;
    try {
      if (p.active) { const r = await del<{ archived?: boolean; deleted?: boolean }>(`/projects/${p._id}`); toast(r.deleted ? "Project deleted" : "Project archived"); }
      else { await put(`/projects/${p._id}`, { active: true }); toast("Project restored"); }
      invalidate(); await q.reload();
    } catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <>
      <PageHeader title="Projects" subtitle={isManager ? "Decide who belongs to which project and who manages it. Tasks are assigned inside a project." : "The projects you work on."}
        actions={isManager ? <><FormControlLabel control={<Switch checked={all} onChange={(e) => setAll(e.target.checked)} />} label="Show archived" /><Button variant="contained" startIcon={<AddIcon />} onClick={() => setDlg({})}>New project</Button></> : undefined} />
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !q.data && !activeProjects.length} />
      {list.length === 0 && !q.loading && <Card><Empty title={isManager ? "No projects yet" : "You are not in any project yet"} text={isManager ? "Create a project, then add its members and a project manager." : "Your manager will add you to a project."} action={isManager ? <Button variant="contained" onClick={() => setDlg({})}>Create a project</Button> : undefined} /></Card>}
      <Box sx={gridSx}>
        {list.map((p) => {
          const lead = userById(p.lead), st = stats.get(p._id);
          return (
            <Card key={p._id} sx={{ borderTop: `5px solid ${p.color}`, opacity: p.active ? 1 : 0.6 }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, mb: 0.5 }}>
                <Typography variant="h6">{p.name}</Typography>
                {!p.active && <Chip size="small" label="Archived" />}
              </Box>
              {p.description && <Typography variant="body2" color="text.secondary" sx={{ mb: 1.2 }}>{p.description}</Typography>}
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.2 }}>
                {lead ? <><UserAvatar user={lead} size={28} /><Box><Typography variant="caption" color="text.secondary" sx={{ display: "block", lineHeight: 1.1 }}>Project manager</Typography><Typography variant="body2" sx={{ fontWeight: 700 }}>{lead.name}</Typography></Box></> : <Typography variant="body2" color="text.secondary">No project manager yet</Typography>}
              </Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, flexWrap: "wrap", mb: 1.5 }}>
                {p.members.slice(0, 8).map((m) => <UserAvatar key={m} user={userById(m)} size={28} />)}
                {p.members.length > 8 && <Chip size="small" label={`+${p.members.length - 8}`} />}
                {p.members.length === 0 && <Typography variant="body2" color="text.secondary">No members yet</Typography>}
              </Box>
              {st && <Box sx={{ display: "flex", gap: 0.8, flexWrap: "wrap", mb: 1.2 }}><Chip size="small" label={`${st.open} open tasks`} />{st.review > 0 && <Chip size="small" color="secondary" label={`${st.review} in review`} />}{st.overdue > 0 && <Chip size="small" color="error" label={`${st.overdue} overdue`} />}</Box>}
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <Button size="small" variant="outlined" onClick={() => nav(`/tasks?project=${p._id}`)}>View tasks</Button>
                {isManager && <Button size="small" onClick={() => setDlg({ project: p })}>Edit</Button>}
                {isManager && <Button size="small" color={p.active ? "warning" : "success"} onClick={() => archive(p)}>{p.active ? "Archive" : "Restore"}</Button>}
              </Box>
            </Card>
          );
        })}
      </Box>
      {dlg && <ProjectDialog project={dlg.project} onClose={() => { setDlg(null); q.reload(); }} />}
    </>
  );
}
