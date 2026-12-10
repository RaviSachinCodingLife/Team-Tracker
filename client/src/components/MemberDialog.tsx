import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Button, Chip, Dialog, DialogContent, Divider, IconButton, Tab, Tabs, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/CloseRounded";
import { post, put } from "../lib/api";
import { fmtDate, fmtAgo } from "../lib/util";
import type { User } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useData } from "../state/Data";
import { UserAvatar } from "./Common";
import MemberReport from "./MemberReport";
import TaskForm from "./TaskForm";
import UserForm, { CredentialsDialog } from "./UserForm";

export default function MemberDialog({ userId, onClose, initialTab = 0 }: { userId: string; onClose: () => void; initialTab?: number }) {
  const { user: me } = useAuth();
  const { userById, online, invalidate, toast } = useData();
  const nav = useNavigate();
  const u = userById(userId);
  const [tab, setTab] = useState(initialTab);
  const [edit, setEdit] = useState(false), [task, setTask] = useState(false), [creds, setCreds] = useState<{ email: string; password: string } | null>(null);
  const mgr = me?.role === "manager", self = me?._id === userId;
  if (!u) return null;

  const resetPw = async () => {
    if (!confirm(`Reset the password for ${u.name}? They will need the new temporary password to sign in.`)) return;
    try { const r = await post<{ tempPassword: string }>(`/users/${u._id}/reset-password`); setCreds({ email: u.email, password: r.tempPassword }); } catch (e) { toast((e as Error).message, "error"); }
  };
  const toggleActive = async () => {
    if (u.active && !confirm(`Deactivate ${u.name}? They will no longer be able to sign in. Their tasks and history are kept.`)) return;
    try { await put(`/users/${u._id}`, { active: !u.active }); toast(u.active ? "Member deactivated" : "Member reactivated"); invalidate(); } catch (e) { toast((e as Error).message, "error"); }
  };
  const row = (k: string, v?: string) => (v ? <Box sx={{ display: "flex", gap: 1.5, py: 0.8 }}><Typography sx={{ width: 110, color: "text.secondary" }} variant="body2">{k}</Typography><Typography variant="body2" sx={{ fontWeight: 600, wordBreak: "break-word" }}>{v}</Typography></Box> : null);
  const canReport = mgr || self;

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <Box sx={{ p: 3, pb: 2, display: "flex", gap: 2, alignItems: "center", background: "linear-gradient(135deg,#eef0ff,#e6fbff)" }}>
        <UserAvatar user={u} size={72} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h5">{u.name}</Typography>
          <Typography color="text.secondary">{[u.jobTitle, u.department].filter(Boolean).join(" · ")}</Typography>
          <Box sx={{ display: "flex", gap: 0.8, mt: 1, flexWrap: "wrap" }}>
            <Chip size="small" label={u.role === "manager" ? "Manager" : "Team member"} color={u.role === "manager" ? "primary" : "default"} />
            {online.has(u._id) && <Chip size="small" color="success" label="Online" />}
            {!u.active && <Chip size="small" color="error" label="Deactivated" />}
          </Box>
        </Box>
        <IconButton onClick={onClose} aria-label="Close" className="no-print"><CloseIcon /></IconButton>
      </Box>
      {canReport && <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 2, borderBottom: "1px solid #e8ebf3" }} className="no-print"><Tab label="Overview" /><Tab label="Report" /></Tabs>}
      <DialogContent sx={{ minHeight: 320 }}>
        {tab === 0 && (
          <Box>
            {row("Email", u.email)}{row("Phone", u.phone)}{row("Location", u.location)}{row("Joined", u.joinedOn ? fmtDate(u.joinedOn) : undefined)}{row("Last sign-in", u.lastLoginAt ? fmtAgo(u.lastLoginAt) : undefined)}
            {u.skills.length > 0 && <Box sx={{ display: "flex", gap: 0.8, flexWrap: "wrap", mt: 1.5 }}>{u.skills.map((s) => <Chip key={s} size="small" variant="outlined" color="primary" label={s} />)}</Box>}
            <Divider sx={{ my: 2.5 }} />
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              {!self && u.active && <Button variant="contained" onClick={() => nav(`/chat?user=${u._id}`)}>Message</Button>}
              {mgr && u.active && u.role === "employee" && <Button variant="outlined" onClick={() => setTask(true)}>Assign task</Button>}
              {mgr && <Button onClick={() => setEdit(true)}>Edit</Button>}
              {mgr && !self && <Button onClick={resetPw}>Reset password</Button>}
              {mgr && !self && <Button color={u.active ? "error" : "success"} onClick={toggleActive}>{u.active ? "Deactivate" : "Reactivate"}</Button>}
            </Box>
          </Box>
        )}
        {tab === 1 && canReport && <MemberReport userId={u._id} />}
      </DialogContent>
      {edit && <UserForm initial={u} onClose={() => setEdit(false)} />}
      {task && <TaskForm open defaultAssignee={u._id} onClose={() => setTask(false)} />}
      {creds && <CredentialsDialog {...creds} onClose={() => setCreds(null)} />}
    </Dialog>
  );
}
