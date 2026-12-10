import { useState } from "react";
import { Alert, Box, Button, Chip, Divider, Drawer, IconButton, Slider, TextField, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/CloseRounded";
import { del, post } from "../lib/api";
import { fmtAgo, fmtDate, fmtMinutes } from "../lib/util";
import type { Task } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";
import { Empty, ErrorBar, HealthChip, PriorityChip, StatusChip, UserAvatar } from "./Common";
import { ProgressBar } from "./TaskBits";
import TaskForm from "./TaskForm";

export default function TaskDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { user } = useAuth();
  const { userById, invalidate, toast } = useData();
  const q = useApi<Task>(`/tasks/${id}`);
  const t = q.data;
  const mgr = user?.role === "manager";
  const [note, setNote] = useState(""), [comment, setComment] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [edit, setEdit] = useState(false);
  const [prog, setProg] = useState<number | null>(null);
  const assignee = userById(t?.assignee);
  const mine = t && user && t.assignee === user._id;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true); setErr("");
    try { await fn(); if (ok) toast(ok); setNote(""); setProg(null); invalidate(); await q.reload(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const act = (action: string, okMsg: string) => run(() => post(`/tasks/${id}/status`, { action, note }), okMsg);

  return (
    <Drawer anchor="right" open onClose={onClose} PaperProps={{ sx: { width: { xs: "100%", sm: 500 }, p: 0 } }}>
      <Box sx={{ p: 2.5, display: "flex", gap: 1, alignItems: "flex-start" }}>
        <Box sx={{ flex: 1 }}>{t ? <><Typography variant="h6" sx={{ lineHeight: 1.25 }}>{t.title}</Typography><Box sx={{ display: "flex", gap: 0.8, mt: 1, flexWrap: "wrap" }}><StatusChip status={t.status} /><HealthChip health={t.health} /><PriorityChip p={t.priority} />{t.overdue && <Chip size="small" color="error" label="Overdue" />}</Box></> : <Typography>Loading...</Typography>}</Box>
        <IconButton onClick={onClose} aria-label="Close"><CloseIcon /></IconButton>
      </Box>
      <Divider />
      <Box sx={{ p: 2.5, overflowY: "auto", flex: 1 }}>
        <ErrorBar error={q.error} onRetry={q.reload} />
        {!t && !q.error && <Typography color="text.secondary">Loading task...</Typography>}
        {t && <>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 2 }}>
            <UserAvatar user={assignee} size={40} />
            <Box><Typography sx={{ fontWeight: 700 }}>{assignee?.name ?? "Unassigned"}</Typography><Typography variant="caption" color="text.secondary">{assignee?.jobTitle}</Typography></Box>
          </Box>
          <Typography sx={{ whiteSpace: "pre-wrap", mb: 2 }}>{t.details}</Typography>
          <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5, mb: 2.5 }}>
            {[["Start date", fmtDate(t.startDate)], ["Expected end", fmtDate(t.expectedEnd)], ["Hours required", `${t.hoursRequired} h`], ["Hours logged", fmtMinutes(t.loggedMinutes)]].map(([k, v]) => (
              <Box key={k} sx={{ p: 1.3, bgcolor: "#f6f7fc", borderRadius: 2 }}><Typography variant="caption" color="text.secondary">{k}</Typography><Typography sx={{ fontWeight: 700 }}>{v}</Typography></Box>
            ))}
          </Box>
          <Box sx={{ mb: 2.5 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.8 }}><Typography sx={{ fontWeight: 700 }}>Progress {t.progress}%</Typography><Typography variant="body2" color="text.secondary">Expected today: {t.baseline}%</Typography></Box>
            <ProgressBar task={t} height={10} />
          </Box>
          {t.reviewNote && <Alert severity={t.status === "pending" ? "warning" : "info"} sx={{ mb: 2 }}><b>{t.status === "pending" ? "Sent back: " : "Note: "}</b>{t.reviewNote}</Alert>}
          {err && <Alert severity="error" sx={{ mb: 2 }}>{err}</Alert>}

          {/* team member actions */}
          {mine && (t.status === "assigned" || t.status === "pending") && <Button fullWidth variant="contained" disabled={busy} onClick={() => act("start", "Task started")} sx={{ mb: 2 }}>{t.status === "pending" ? "Resume work" : "Start task"}</Button>}
          {mine && t.status === "in_progress" && (
            <Box sx={{ mb: 2, p: 2, border: "1px solid #e8ebf3", borderRadius: 3 }}>
              <Typography sx={{ fontWeight: 700 }}>Update my progress: {prog ?? t.progress}%</Typography>
              <Slider value={prog ?? t.progress} onChange={(_, v) => setProg(v as number)} step={5} marks min={0} max={100} valueLabelDisplay="auto" />
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <Button variant="outlined" disabled={busy || prog === null} onClick={() => run(() => post(`/tasks/${id}/progress`, { progress: prog }), "Progress saved")}>Save progress</Button>
              </Box>
              <TextField fullWidth multiline minRows={2} label="Message for your manager (optional)" value={note} onChange={(e) => setNote(e.target.value)} sx={{ mt: 2 }} />
              <Button fullWidth variant="contained" color="secondary" disabled={busy} onClick={() => act("submit", "Shared with your manager for review")} sx={{ mt: 1.5, color: "#fff" }}>Share for review</Button>
            </Box>
          )}
          {mine && t.status === "in_review" && <Alert severity="info" sx={{ mb: 2 }}>Waiting for your manager to review this task.</Alert>}

          {/* manager actions */}
          {mgr && t.status !== "completed" && (
            <Box sx={{ mb: 2, p: 2, border: "1px solid #e8ebf3", borderRadius: 3, bgcolor: t.status === "in_review" ? "#f5f3ff" : "transparent" }}>
              <Typography sx={{ fontWeight: 700, mb: 1 }}>{t.status === "in_review" ? "Review this work" : "Manager actions"}</Typography>
              <TextField fullWidth multiline minRows={2} label="Note to the team member" value={note} onChange={(e) => setNote(e.target.value)} sx={{ mb: 1.2 }} helperText="Required when marking as pending" />
              <Box sx={{ display: "flex", gap: 1 }}>
                <Button fullWidth variant="contained" color="success" disabled={busy} onClick={() => act("complete", "Marked complete")}>Mark complete</Button>
                <Button fullWidth variant="outlined" color="warning" disabled={busy || !note.trim()} onClick={() => act("pending", "Marked pending and sent back")}>Mark pending</Button>
              </Box>
            </Box>
          )}
          {mgr && t.status === "completed" && <Button fullWidth variant="outlined" disabled={busy} onClick={() => act("reopen", "Task reopened")} sx={{ mb: 2 }}>Reopen task</Button>}
          {mgr && (
            <Box sx={{ display: "flex", gap: 1, mb: 2 }}>
              <Button onClick={() => setEdit(true)}>Edit task</Button>
              <Button color="error" disabled={busy} onClick={() => { if (confirm("Delete this task? This cannot be undone.")) run(async () => { await del(`/tasks/${id}`); onClose(); }, "Task deleted"); }}>Delete</Button>
            </Box>
          )}

          <Divider sx={{ my: 2 }} />
          <Typography sx={{ fontWeight: 700, mb: 1 }}>Comments</Typography>
          {t.comments.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>No comments yet.</Typography>}
          {t.comments.map((c, i) => (
            <Box key={c._id ?? i} sx={{ display: "flex", gap: 1.2, mb: 1.5 }}>
              <UserAvatar user={userById(c.user)} size={30} />
              <Box sx={{ bgcolor: "#f6f7fc", p: 1.2, borderRadius: 2, flex: 1 }}><Typography variant="caption" color="text.secondary"><b>{userById(c.user)?.name ?? "Someone"}</b> · {fmtAgo(c.at)}</Typography><Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{c.text}</Typography></Box>
            </Box>
          ))}
          <Box sx={{ display: "flex", gap: 1 }}>
            <TextField fullWidth size="small" placeholder="Write a comment" value={comment} onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && comment.trim()) { e.preventDefault(); run(async () => { await post(`/tasks/${id}/comments`, { text: comment }); setComment(""); }); } }} />
            <Button variant="outlined" disabled={busy || !comment.trim()} onClick={() => run(async () => { await post(`/tasks/${id}/comments`, { text: comment }); setComment(""); })}>Send</Button>
          </Box>
          {!t.comments.length && !mgr && !mine && <Empty title="" />}
        </>}
      </Box>
      {edit && t && <TaskForm open initial={t} onClose={() => { setEdit(false); q.reload(); }} />}
    </Drawer>
  );
}
