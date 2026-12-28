import { useState } from "react";
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, MenuItem, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import AddIcon from "@mui/icons-material/AddRounded";
import { del, post, put } from "../lib/api";
import { fmtDate } from "../lib/util";
import type { Goal, GoalStatus, User } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";
import { Box, Card, Empty, ErrorBar, Loading, Typography, UserAvatar } from "./Common";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const toolbarSx: SxProps<Theme> = { display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center", mb: 2 };
const gridSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 320px), 1fr))", gap: 2 };
const headSx: SxProps<Theme> = { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 1, mb: 1 };
const rowSx: SxProps<Theme> = { display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap", mt: 1.5 };
const COLOR: Record<GoalStatus, string> = { active: "#4f46e5", achieved: "#10b981", missed: "#ef4444" };
const LABEL: Record<GoalStatus, string> = { active: "In progress", achieved: "Achieved", missed: "Missed" };

function GoalDialog({ goal, members, selfOnly, onClose }: { goal?: Goal; members: User[]; selfOnly: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const { today, invalidate, toast } = useData();
  const [f, setF] = useState({ user: goal?.user ?? (selfOnly ? user?._id ?? "" : members[0]?._id ?? ""), title: goal?.title ?? "", description: goal?.description ?? "", target: goal ? String(goal.target) : "", current: goal ? String(goal.current) : "0", unit: goal?.unit ?? "%", dueDate: goal?.dueDate ?? "" });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const bad = !f.title.trim() || !(Number(f.target) > 0) || !f.dueDate || !(Number(f.current) >= 0);
  const save = async () => {
    if (busy) return;
    setBusy(true); setErr("");
    try {
      const body = { ...f, title: f.title.trim(), target: Number(f.target), current: Number(f.current) };
      if (goal) await put(`/goals/${goal._id}`, body); else await post("/goals", body);
      toast(goal ? "Goal updated" : "Goal created"); invalidate(); onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 800 }}>{goal ? "Edit goal" : "New goal"}</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
          {!selfOnly && !goal && (
            <TextField select label="For *" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })}>{members.map((u) => <MenuItem key={u._id} value={u._id}>{u.name}</MenuItem>)}</TextField>
          )}
          <TextField label="Goal *" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} inputProps={{ maxLength: 150 }} autoFocus />
          <TextField label="Description" multiline minRows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 1.5 }}>
            <TextField type="number" label="Target *" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} inputProps={{ min: 0, step: "any" }} />
            <TextField type="number" label="Done so far" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} inputProps={{ min: 0, step: "any" }} />
            <TextField label="Unit" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="%, tasks, hours" inputProps={{ maxLength: 20 }} />
          </Box>
          <TextField type="date" label="Due date *" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} InputLabelProps={{ shrink: true }} inputProps={{ min: goal ? undefined : today }} />
          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}><Button onClick={onClose}>Cancel</Button><Button variant="contained" disabled={busy || bad} onClick={save}>{goal ? "Save" : "Create goal"}</Button></DialogActions>
    </Dialog>
  );
}

// Goals: managers and team leads set them for the team; people report their own progress.
export default function GoalsPanel() {
  const { user } = useAuth();
  const { employees, userById, invalidate, toast } = useData();
  const isManager = user?.role === "manager", isLead = user?.role === "lead", canSet = isManager || isLead;
  const [who, setWho] = useState("all"), [status, setStatus] = useState<GoalStatus | "all">("all");
  const [dlg, setDlg] = useState<{ goal?: Goal } | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const q = useApi<Goal[]>(`/goals${who !== "all" ? `?user=${who}` : ""}`);
  const goals = (q.data ?? []).filter((g) => status === "all" || g.status === status);
  const owners = Array.from(new Map((q.data ?? []).map((g) => [g.user, userById(g.user)])).values()).filter((u): u is User => !!u);
  const settable = isManager ? employees : employees.filter((u) => owners.some((o) => o._id === u._id) || u._id !== user?._id);

  const saveProgress = async (g: Goal) => {
    const cur = Number(draft[g._id]);
    if (!(cur >= 0)) { toast("Enter a number of 0 or more", "warning"); return; }
    try { await put(`/goals/${g._id}`, { current: cur }); toast(cur >= g.target ? "Goal achieved. Well done!" : "Progress saved"); setDraft((p) => { const n = { ...p }; delete n[g._id]; return n; }); invalidate(); await q.reload(); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const remove = async (g: Goal) => {
    if (!window.confirm(`Delete the goal "${g.title}"?`)) return;
    try { await del(`/goals/${g._id}`); toast("Goal deleted"); invalidate(); await q.reload(); } catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <>
      <Box sx={toolbarSx}>
        {canSet && (
          <TextField select size="small" value={who} onChange={(e) => setWho(e.target.value)} sx={{ minWidth: 200, bgcolor: "#fff", borderRadius: 2 }}>
            <MenuItem value="all">Everyone</MenuItem>
            {employees.map((u) => <MenuItem key={u._id} value={u._id}>{u.name}</MenuItem>)}
          </TextField>
        )}
        <Box sx={{ display: "flex", gap: 0.8, flexWrap: "wrap" }}>
          {(["all", "active", "achieved", "missed"] as const).map((s) => <Chip key={s} clickable label={s === "all" ? "All" : LABEL[s]} color={status === s ? "primary" : "default"} variant={status === s ? "filled" : "outlined"} onClick={() => setStatus(s)} />)}
        </Box>
        <Box sx={{ flex: 1 }} />
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDlg({})}>{canSet ? "Set a goal" : "Add my goal"}</Button>
      </Box>
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !q.data} />
      {q.data && goals.length === 0 && <Card><Empty title="No goals here yet" text={canSet ? "Set goals for your team to keep everyone aiming at the same targets." : "Add a goal for yourself, or wait for your manager to set one."} /></Card>}
      <Box sx={gridSx}>
        {goals.map((g) => {
          const owner = userById(g.user), mine = g.user === user?._id, color = COLOR[g.status];
          const manageable = isManager || (isLead && !mine) || g.createdBy === user?._id;
          return (
            <Card key={g._id} sx={{ borderTop: `4px solid ${color}` }}>
              <Box sx={headSx}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 800 }}>{g.title}</Typography>
                  {canSet && owner && <Box sx={{ display: "flex", alignItems: "center", gap: 0.8, mt: 0.5 }}><UserAvatar user={owner} size={20} /><Typography variant="caption" color="text.secondary">{owner.name}</Typography></Box>}
                </Box>
                <Chip size="small" label={LABEL[g.status]} sx={{ bgcolor: color + "1f", color, fontWeight: 700 }} />
              </Box>
              {g.description && <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{g.description}</Typography>}
              <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.5 }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>{g.current} / {g.target} {g.unit}</Typography>
                <Typography variant="body2" color="text.secondary">{g.percent}%</Typography>
              </Box>
              <LinearProgress variant="determinate" value={g.percent} sx={{ height: 9, borderRadius: 5, bgcolor: "#e8ebf3", "& .MuiLinearProgress-bar": { bgcolor: color } }} />
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.8 }}>Due {fmtDate(g.dueDate)}</Typography>
              <Box sx={rowSx}>
                {(mine || manageable) && g.status !== "achieved" && (
                  <>
                    <TextField size="small" type="number" label="Done so far" value={draft[g._id] ?? String(g.current)} onChange={(e) => setDraft({ ...draft, [g._id]: e.target.value })} sx={{ width: 120 }} inputProps={{ min: 0, step: "any" }} />
                    <Button size="small" variant="outlined" disabled={draft[g._id] === undefined} onClick={() => saveProgress(g)}>Update</Button>
                  </>
                )}
                {manageable && <Button size="small" onClick={() => setDlg({ goal: g })}>Edit</Button>}
                {manageable && <Button size="small" color="error" onClick={() => remove(g)}>Delete</Button>}
              </Box>
            </Card>
          );
        })}
      </Box>
      {dlg && <GoalDialog goal={dlg.goal} members={settable} selfOnly={!canSet} onClose={() => { setDlg(null); q.reload(); }} />}
    </>
  );
}
