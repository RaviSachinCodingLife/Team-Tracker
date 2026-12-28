import { useState } from "react";
import { Alert, Button, Checkbox, Chip, Divider, Drawer, IconButton, Slider, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import CloseIcon from "@mui/icons-material/CloseRounded";
import DeleteIcon from "@mui/icons-material/DeleteOutlineRounded";
import PlayIcon from "@mui/icons-material/PlayCircleRounded";
import StopIcon from "@mui/icons-material/StopCircleRounded";
import LinkIcon from "@mui/icons-material/LinkRounded";
import FileIcon from "@mui/icons-material/InsertDriveFileRounded";
import UploadIcon from "@mui/icons-material/UploadFileRounded";
import { del, downloadFile, post, put, uploadFile } from "../lib/api";
import { fmtAgo, fmtDate, fmtMinutes } from "../lib/util";
import type { Task, TimerState } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";
import { Box, ErrorBar, HealthChip, PriorityChip, StatusChip, Typography, UserAvatar } from "./Common";
import Mentions from "./Mentions";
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
const sectionSx: SxProps<Theme> = { mb: 2.5, p: 2, border: "1px solid #e8ebf3", borderRadius: 3 };
const sectionHeadSx: SxProps<Theme> = { display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 };
const checkRowSx: SxProps<Theme> = { display: "flex", alignItems: "center", gap: 0.5 };
const attRowSx: SxProps<Theme> = { display: "flex", alignItems: "center", gap: 1, py: 0.6 };
const gap1Sx: SxProps<Theme> = { display: "flex", gap: 1, mt: 1, flexWrap: "wrap" };
const timerPanelSx: SxProps<Theme> = { mb: 2, p: 1.5, borderRadius: 3, display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap", background: "linear-gradient(135deg,#ecfdf5,#e0f2fe)", border: "1px solid #a7f3d0" };
const MAX_FILE = 3 * 1024 * 1024;

export default function TaskDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { user } = useAuth();
  const { userById, invalidate, toast, projects } = useData();
  const q = useApi<Task>(`/tasks/${id}`);
  const t = q.data;
  // managers review everything; a team lead reviews the team's tasks but never her own
  const mgr = user?.role === "manager" || (user?.role === "lead" && !!t && t.assignee !== user._id);
  const timerQ = useApi<TimerState>(user?.role === "manager" ? null : "/timer");
  const [newItem, setNewItem] = useState(""), [linkName, setLinkName] = useState(""), [linkUrl, setLinkUrl] = useState("");
  const project = projects.find((p) => p._id === t?.project);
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

  const timer = timerQ.data?.timer ?? null;
  const runningHere = !!timer && timer.task._id === id;
  const startTimer = async () => { if (await run(() => post("/timer/start", { task: id }), "Timer started")) timerQ.reload(); };
  const stopTimer = async () => {
    let msg = "";
    const ok = await run(async () => { const r = await post<{ minutes: number; note?: string }>("/timer/stop"); msg = r.minutes > 0 ? `Timer stopped. ${r.minutes} min added to today's work log.` : r.note || "Timer stopped."; });
    if (ok) { toast(msg); timerQ.reload(); }
  };
  const canEditLists = !!t && (mine || mgr) && t.status !== "completed";
  const addItem = async () => { const text = newItem.trim(); if (text && (await run(() => post(`/tasks/${id}/subtasks`, { text })))) setNewItem(""); };
  const toggleItem = (sid: string, done: boolean) => run(() => put(`/tasks/${id}/subtasks/${sid}`, { done }));
  const removeItem = (sid: string) => run(() => del(`/tasks/${id}/subtasks/${sid}`));
  const addLink = async () => { if (await run(() => post(`/tasks/${id}/attachments`, { name: linkName.trim(), url: linkUrl.trim() }), "Link added")) { setLinkName(""); setLinkUrl(""); } };
  const onFile = async (file?: File) => {
    if (!file) return;
    if (file.size > MAX_FILE) { setErr("Files can be at most 3 MB. Please add a link for bigger files."); return; }
    await run(() => uploadFile(`/tasks/${id}/attachments/file`, file), "File added");
  };
  const removeAttachment = (aid: string) => { if (window.confirm("Remove this attachment?")) run(() => del(`/tasks/${id}/attachments/${aid}`), "Attachment removed"); };
  const download = async (fileId: string, name: string) => { try { await downloadFile(`/files/${fileId}`, name); } catch (e) { setErr((e as Error).message); } };
  const mentionNames = Array.from(new Set([...(t?.comments ?? []).map((c) => userById(c.user)?.name ?? ""), assignee?.name ?? "", user?.name ?? ""]));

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
                {project && <Chip size="small" variant="outlined" label={project.name} avatar={<span className="dot" style={{ background: project.color, marginLeft: 8 }} />} />}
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

            {/* timer: starting it also starts the task, stopping it writes the time into today's work log */}
            {mine && !["completed", "in_review"].includes(t.status) && (
              <Box sx={timerPanelSx}>
                <Box sx={growSx}>
                  <Typography sx={boldSx}>{runningHere ? "Timer running for this task" : "Time this task"}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {runningHere ? "Press stop and the time is added to your daily log automatically." : timer ? `A timer is running on "${timer.task.title}". Starting here stops it and saves its time.` : "Start the timer when you begin. Stop it when you finish."}
                  </Typography>
                </Box>
                {runningHere ? (
                  <Button color="error" variant="contained" startIcon={<StopIcon />} disabled={busy} onClick={stopTimer}>Stop</Button>
                ) : (
                  <Button color="success" variant="contained" startIcon={<PlayIcon />} disabled={busy} onClick={startTimer}>Start timer</Button>
                )}
              </Box>
            )}

            {/* checklist: ticking items moves the progress bar */}
            {(t.subtasks.length > 0 || canEditLists) && (
              <Box sx={sectionSx}>
                <Box sx={sectionHeadSx}>
                  <Typography sx={boldSx}>Checklist</Typography>
                  {t.subtasks.length > 0 && <Typography variant="caption" color="text.secondary">{t.subtasks.filter((x) => x.done).length} of {t.subtasks.length} done</Typography>}
                </Box>
                {t.subtasks.map((x) => (
                  <Box key={x._id} sx={checkRowSx}>
                    <Checkbox size="small" checked={x.done} disabled={busy || !canEditLists} onChange={(e) => toggleItem(x._id, e.target.checked)} inputProps={{ "aria-label": x.text }} />
                    <Typography variant="body2" sx={{ flex: 1, textDecoration: x.done ? "line-through" : "none", color: x.done ? "text.secondary" : "text.primary" }}>{x.text}</Typography>
                    {canEditLists && <IconButton size="small" aria-label="Remove item" disabled={busy} onClick={() => removeItem(x._id)}><DeleteIcon fontSize="small" /></IconButton>}
                  </Box>
                ))}
                {canEditLists && (
                  <Box sx={gap1Sx}>
                    <TextField size="small" placeholder="Add a checklist item" value={newItem} onChange={(e) => setNewItem(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addItem(); } }} sx={growSx} inputProps={{ maxLength: 200 }} />
                    <Button variant="outlined" disabled={busy || !newItem.trim()} onClick={addItem}>Add</Button>
                  </Box>
                )}
              </Box>
            )}

            {/* attachments: links, or files up to 3 MB */}
            {(t.attachments.length > 0 || canEditLists) && (
              <Box sx={sectionSx}>
                <Box sx={sectionHeadSx}><Typography sx={boldSx}>Attachments</Typography></Box>
                {t.attachments.length === 0 && <Typography variant="body2" color="text.secondary">No files or links yet.</Typography>}
                {t.attachments.map((a) => (
                  <Box key={a._id} sx={attRowSx}>
                    {a.kind === "link" ? <LinkIcon fontSize="small" color="primary" /> : <FileIcon fontSize="small" color="primary" />}
                    {a.kind === "link" ? (
                      <a href={a.url} target="_blank" rel="noopener noreferrer" style={{ flex: 1, minWidth: 0, wordBreak: "break-word", fontSize: 14, color: "#4f46e5", fontWeight: 600 }}>{a.name}</a>
                    ) : (
                      <Button size="small" sx={{ flex: 1, justifyContent: "flex-start", textAlign: "left" }} onClick={() => a.fileId && download(a.fileId, a.name)}>{a.name}{a.size ? ` (${Math.max(1, Math.round(a.size / 1024))} KB)` : ""}</Button>
                    )}
                    {(a.by === user?._id || mgr) && <IconButton size="small" aria-label="Remove attachment" disabled={busy} onClick={() => removeAttachment(a._id)}><DeleteIcon fontSize="small" /></IconButton>}
                  </Box>
                ))}
                {canEditLists && (
                  <>
                    <Box sx={gap1Sx}>
                      <TextField size="small" placeholder="Link name (optional)" value={linkName} onChange={(e) => setLinkName(e.target.value)} sx={{ width: 150 }} />
                      <TextField size="small" placeholder="https://..." value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} sx={growSx} />
                      <Button variant="outlined" disabled={busy || !linkUrl.trim()} onClick={addLink}>Add link</Button>
                    </Box>
                    <Button component="label" size="small" startIcon={<UploadIcon />} disabled={busy} sx={{ mt: 1 }}>
                      Upload a file (max 3 MB)
                      <input hidden type="file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; onFile(f); }} />
                    </Button>
                  </>
                )}
              </Box>
            )}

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
                    <Mentions text={c.text} names={mentionNames} />
                  </Typography>
                </Box>
              </Box>
            ))}

            <Box sx={btnRowSx}>
              <TextField
                fullWidth
                size="small"
                placeholder="Write a comment (use @Name to notify someone)"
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