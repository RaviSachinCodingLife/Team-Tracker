import { useState } from "react";
import { Alert, Button, Chip, Divider, Drawer, IconButton, Slider, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import CloseIcon from "@mui/icons-material/CloseRounded";
import { del, post } from "../lib/api";
import { fmtAgo, fmtDate, fmtMinutes } from "../lib/util";
import type { Task } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";
import { Box, ErrorBar, HealthChip, PriorityChip, StatusChip, Typography, UserAvatar } from "./Common";
import { ProgressBar } from "./TaskBits";
import TaskForm from "./TaskForm";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const drawerPaperSx: SxProps<Theme> = { width: { xs: "100%", sm: 500 }, p: 0 };
const headerSx: SxProps<Theme> = { p: 2.5, display: "flex", gap: 1, alignItems: "flex-start" };
const growSx: SxProps<Theme> = { flex: 1 };
const titleSx: SxProps<Theme> = { lineHeight: 1.25 };
const chipRowSx: SxProps<Theme> = { display: "flex", gap: 0.8, mt: 1, flexWrap: "wrap" };
const bodySx: SxProps<Theme> = { p: 2.5, overflowY: "auto", flex: 1 };
const assigneeRowSx: SxProps<Theme> = { display: "flex", alignItems: "center", gap: 1.5, mb: 2 };
const boldSx: SxProps<Theme> = { fontWeight: 700 };
const detailsSx: SxProps<Theme> = { whiteSpace: "pre-wrap", mb: 2 };
const factsGridSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5, mb: 2.5 };
const factSx: SxProps<Theme> = { p: 1.3, bgcolor: "#f6f7fc", borderRadius: 2 };
const progressWrapSx: SxProps<Theme> = { mb: 2.5 };
const progressHeadSx: SxProps<Theme> = { display: "flex", justifyContent: "space-between", mb: 0.8 };
const mb2Sx: SxProps<Theme> = { mb: 2 };
const panelSx: SxProps<Theme> = { mb: 2, p: 2, border: "1px solid #e8ebf3", borderRadius: 3 };
const rowGapSx: SxProps<Theme> = { display: "flex", gap: 1, flexWrap: "wrap" };
const mt2Sx: SxProps<Theme> = { mt: 2 };
const shareBtnSx: SxProps<Theme> = { mt: 1.5, color: "#fff" };
const noteFieldSx: SxProps<Theme> = { mb: 1.2 };
const btnRowSx: SxProps<Theme> = { display: "flex", gap: 1 };
const btnRowMbSx: SxProps<Theme> = { display: "flex", gap: 1, mb: 2 };
const dividerSx: SxProps<Theme> = { my: 2 };
const commentsTitleSx: SxProps<Theme> = { fontWeight: 700, mb: 1 };
const noCommentsSx: SxProps<Theme> = { mb: 1 };
const commentRowSx: SxProps<Theme> = { display: "flex", gap: 1.2, mb: 1.5 };
const commentBubbleSx: SxProps<Theme> = { bgcolor: "#f6f7fc", p: 1.2, borderRadius: 2, flex: 1 };
const commentTextSx: SxProps<Theme> = { whiteSpace: "pre-wrap" };

export default function TaskDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { user } = useAuth();
  const { userById, invalidate, toast } = useData();
  const q = useApi<Task>(`/tasks/${id}`);
  const t = q.data;
  const mgr = user?.role === "manager";
  const [note, setNote] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState(false);
  const [prog, setProg] = useState<number | null>(null);
  const assignee = userById(t?.assignee);
  const mine = !!t && !!user && t.assignee === user._id;

  // Runs an action; returns true on success so callers can clear only their own fields.
  const run = async (fn: () => Promise<unknown>, ok?: string, reload = true): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setErr("");
    try {
      await fn();
      if (ok) toast(ok);
      invalidate();
      if (reload) await q.reload();
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const act = async (action: string, okMsg: string) => {
    if (await run(() => post(`/tasks/${id}/status`, { action, note: note.trim() }), okMsg)) setNote("");
  };

  const saveProgress = async () => {
    if (prog === null) return;
    if (await run(() => post(`/tasks/${id}/progress`, { progress: prog }), "Progress saved")) setProg(null);
  };

  const sendComment = async () => {
    const text = comment.trim();
    if (!text) return;
    if (await run(() => post(`/tasks/${id}/comments`, { text }))) setComment("");
  };

  const remove = async () => {
    if (!window.confirm("Delete this task? This cannot be undone.")) return;
    // No reload after deleting: the task no longer exists.
    if (await run(() => del(`/tasks/${id}`), "Task deleted", false)) onClose();
  };

  const facts: { k: string; v: string }[] = t
    ? [
        { k: "Start date", v: fmtDate(t.startDate) },
        { k: "Expected end", v: fmtDate(t.expectedEnd) },
        { k: "Hours required", v: `${t.hoursRequired} h` },
        { k: "Hours logged", v: fmtMinutes(t.loggedMinutes) },
      ]
    : [];

  const managerPanelSx: SxProps<Theme> = {
    mb: 2,
    p: 2,
    border: "1px solid #e8ebf3",
    borderRadius: 3,
    bgcolor: t?.status === "in_review" ? "#f5f3ff" : "transparent",
  };

  return (
    <Drawer anchor="right" open onClose={onClose} PaperProps={{ sx: drawerPaperSx }}>
      <Box sx={headerSx}>
        <Box sx={growSx}>
          {t ? (
            <>
              <Typography variant="h6" sx={titleSx}>
                {t.title}
              </Typography>
              <Box sx={chipRowSx}>
                <StatusChip status={t.status} />
                <HealthChip health={t.health} />
                <PriorityChip p={t.priority} />
                {t.overdue && <Chip size="small" color="error" label="Overdue" />}
              </Box>
            </>
          ) : (
            <Typography>Loading...</Typography>
          )}
        </Box>
        <IconButton onClick={onClose} aria-label="Close">
          <CloseIcon />
        </IconButton>
      </Box>
      <Divider />

      <Box sx={bodySx}>
        <ErrorBar error={q.error} onRetry={q.reload} />
        {!t && !q.error && <Typography color="text.secondary">Loading task...</Typography>}

        {t && (
          <>
            <Box sx={assigneeRowSx}>
              <UserAvatar user={assignee} size={40} />
              <Box>
                <Typography sx={boldSx}>{assignee?.name ?? "Unassigned"}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {assignee?.jobTitle}
                </Typography>
              </Box>
            </Box>

            <Typography sx={detailsSx}>{t.details}</Typography>

            <Box sx={factsGridSx}>
              {facts.map((f) => (
                <Box key={f.k} sx={factSx}>
                  <Typography variant="caption" color="text.secondary">
                    {f.k}
                  </Typography>
                  <Typography sx={boldSx}>{f.v}</Typography>
                </Box>
              ))}
            </Box>

            <Box sx={progressWrapSx}>
              <Box sx={progressHeadSx}>
                <Typography sx={boldSx}>Progress {t.progress}%</Typography>
                <Typography variant="body2" color="text.secondary">
                  Expected today: {t.baseline}%
                </Typography>
              </Box>
              <ProgressBar task={t} height={10} />
            </Box>

            {t.reviewNote && (
              <Alert severity={t.status === "pending" ? "warning" : "info"} sx={mb2Sx}>
                <b>{t.status === "pending" ? "Sent back: " : "Note: "}</b>
                {t.reviewNote}
              </Alert>
            )}
            {err && (
              <Alert severity="error" sx={mb2Sx}>
                {err}
              </Alert>
            )}

            {/* team member actions */}
            {mine && (t.status === "assigned" || t.status === "pending") && (
              <Button
                fullWidth
                variant="contained"
                disabled={busy}
                onClick={() => act("start", "Task started")}
                sx={mb2Sx}
              >
                {t.status === "pending" ? "Resume work" : "Start task"}
              </Button>
            )}

            {mine && t.status === "in_progress" && (
              <Box sx={panelSx}>
                <Typography sx={boldSx}>Update my progress: {prog ?? t.progress}%</Typography>
                <Slider
                  value={prog ?? t.progress}
                  onChange={(_, v) => setProg(Array.isArray(v) ? v[0] : v)}
                  step={5}
                  marks
                  min={0}
                  max={100}
                  valueLabelDisplay="auto"
                />
                <Box sx={rowGapSx}>
                  <Button variant="outlined" disabled={busy || prog === null} onClick={saveProgress}>
                    Save progress
                  </Button>
                </Box>
                <TextField
                  fullWidth
                  multiline
                  minRows={2}
                  label="Message for your manager (optional)"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  sx={mt2Sx}
                />
                <Button
                  fullWidth
                  variant="contained"
                  color="secondary"
                  disabled={busy}
                  onClick={() => act("submit", "Shared with your manager for review")}
                  sx={shareBtnSx}
                >
                  Share for review
                </Button>
              </Box>
            )}

            {mine && t.status === "in_review" && (
              <Alert severity="info" sx={mb2Sx}>
                Waiting for your manager to review this task.
              </Alert>
            )}

            {/* manager actions */}
            {mgr && t.status !== "completed" && (
              <Box sx={managerPanelSx}>
                <Typography sx={commentsTitleSx}>
                  {t.status === "in_review" ? "Review this work" : "Manager actions"}
                </Typography>
                <TextField
                  fullWidth
                  multiline
                  minRows={2}
                  label="Note to the team member"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  sx={noteFieldSx}
                  helperText="Required when marking as pending"
                />
                <Box sx={btnRowSx}>
                  <Button
                    fullWidth
                    variant="contained"
                    color="success"
                    disabled={busy}
                    onClick={() => act("complete", "Marked complete")}
                  >
                    Mark complete
                  </Button>
                  <Button
                    fullWidth
                    variant="outlined"
                    color="warning"
                    disabled={busy || !note.trim()}
                    onClick={() => act("pending", "Marked pending and sent back")}
                  >
                    Mark pending
                  </Button>
                </Box>
              </Box>
            )}

            {mgr && t.status === "completed" && (
              <Button fullWidth variant="outlined" disabled={busy} onClick={() => act("reopen", "Task reopened")} sx={mb2Sx}>
                Reopen task
              </Button>
            )}

            {mgr && (
              <Box sx={btnRowMbSx}>
                <Button onClick={() => setEdit(true)} disabled={busy}>
                  Edit task
                </Button>
                <Button color="error" disabled={busy} onClick={remove}>
                  Delete
                </Button>
              </Box>
            )}

            <Divider sx={dividerSx} />
            <Typography sx={commentsTitleSx}>Comments</Typography>
            {t.comments.length === 0 && (
              <Typography variant="body2" color="text.secondary" sx={noCommentsSx}>
                No comments yet.
              </Typography>
            )}
            {t.comments.map((c, i) => (
              <Box key={c._id ?? i} sx={commentRowSx}>
                <UserAvatar user={userById(c.user)} size={30} />
                <Box sx={commentBubbleSx}>
                  <Typography variant="caption" color="text.secondary">
                    <b>{userById(c.user)?.name ?? "Someone"}</b> · {fmtAgo(c.at)}
                  </Typography>
                  <Typography variant="body2" sx={commentTextSx}>
                    {c.text}
                  </Typography>
                </Box>
              </Box>
            ))}

            <Box sx={btnRowSx}>
              <TextField
                fullWidth
                size="small"
                placeholder="Write a comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && comment.trim()) {
                    e.preventDefault();
                    sendComment();
                  }
                }}
              />
              <Button variant="outlined" disabled={busy || !comment.trim()} onClick={sendComment}>
                Send
              </Button>
            </Box>
          </>
        )}
      </Box>

      {edit && t && (
        <TaskForm
          open
          initial={t}
          onClose={() => {
            setEdit(false);
            q.reload();
          }}
        />
      )}
    </Drawer>
  );
}