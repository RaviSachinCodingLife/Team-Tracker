import { ReactNode, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Chip, Dialog, DialogContent, Divider, IconButton, Tab, Tabs } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import CloseIcon from "@mui/icons-material/CloseRounded";
import { post, put } from "../lib/api";
import { fmtDate, fmtAgo, ROLE_LABEL } from "../lib/util";
import { useAuth } from "../state/Auth";
import { useData } from "../state/Data";
import { Box, Typography, UserAvatar } from "./Common";
import MemberReport from "./MemberReport";
import TaskForm from "./TaskForm";
import UserForm, { CredentialsDialog } from "./UserForm";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const headerSx: SxProps<Theme> = {
  p: 3,
  pb: 2,
  display: "flex",
  gap: 2,
  alignItems: "center",
  background: "linear-gradient(135deg,#eef0ff,#e6fbff)",
};
const growSx: SxProps<Theme> = { flex: 1, minWidth: 0 };
const chipRowSx: SxProps<Theme> = { display: "flex", gap: 0.8, mt: 1, flexWrap: "wrap" };
const tabsSx: SxProps<Theme> = { px: 2, borderBottom: "1px solid #e8ebf3" };
const contentSx: SxProps<Theme> = { minHeight: 320 };
const skillsSx: SxProps<Theme> = { display: "flex", gap: 0.8, flexWrap: "wrap", mt: 1.5 };
const dividerSx: SxProps<Theme> = { my: 2.5 };
const actionsSx: SxProps<Theme> = { display: "flex", gap: 1, flexWrap: "wrap" };
const rowSx: SxProps<Theme> = { display: "flex", gap: 1.5, py: 0.8 };
const rowKeySx: SxProps<Theme> = { width: 110, color: "text.secondary", flex: "none" };
const rowValSx: SxProps<Theme> = { fontWeight: 600, wordBreak: "break-word" };

function InfoRow({ k, v }: { k: string; v?: ReactNode }) {
  if (!v) return null;
  return (
    <Box sx={rowSx}>
      <Typography sx={rowKeySx} variant="body2">
        {k}
      </Typography>
      <Typography variant="body2" sx={rowValSx}>
        {v}
      </Typography>
    </Box>
  );
}

export default function MemberDialog({
  userId,
  onClose,
  initialTab = 0,
}: {
  userId: string;
  onClose: () => void;
  initialTab?: number;
}) {
  const { user: me } = useAuth();
  const { userById, online, invalidate, toast } = useData();
  const nav = useNavigate();
  const u = userById(userId);
  const [edit, setEdit] = useState(false);
  const [task, setTask] = useState(false);
  const [busy, setBusy] = useState(false);
  const [creds, setCreds] = useState<{ email: string; password: string } | null>(null);
  const { projects } = useData();
  const mgr = me?.role === "manager";
  // a team lead works with the people in the projects she leads
  const inMyTeam = me?.role === "lead" && projects.some((p) => p.lead === me._id && p.members.includes(userId));
  const self = me?._id === userId;
  const canReport = mgr || self || inMyTeam;
  // Employees who can't see the Report tab must never land on it.
  const [tab, setTab] = useState(canReport ? initialTab : 0);

  if (!u) return null;

  const reset2fa = async () => {
    if (!window.confirm(`Turn off two-step login for ${u.name}? Use this if they lost their phone. They can switch it on again in their profile.`)) return;
    setBusy(true);
    try { await post(`/users/${u._id}/reset-2fa`); toast("Two-step login was reset"); invalidate(); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  const resetPw = async () => {
    if (busy) return;
    if (!window.confirm(`Reset the password for ${u.name}? They will need the new temporary password to sign in.`)) return;
    setBusy(true);
    try {
      const r = await post<{ tempPassword: string }>(`/users/${u._id}/reset-password`);
      setCreds({ email: u.email, password: r.tempPassword });
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async () => {
    if (busy) return;
    if (
      u.active &&
      !window.confirm(`Deactivate ${u.name}? They will no longer be able to sign in. Their tasks and history are kept.`)
    )
      return;
    setBusy(true);
    try {
      await put(`/users/${u._id}`, { active: !u.active });
      toast(u.active ? "Member deactivated" : "Member reactivated");
      invalidate();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const skills = u.skills ?? [];

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <Box sx={headerSx}>
        <UserAvatar user={u} size={72} />
        <Box sx={growSx}>
          <Typography variant="h5">{u.name}</Typography>
          <Typography color="text.secondary">{[u.jobTitle, u.department].filter(Boolean).join(" · ")}</Typography>
          <Box sx={chipRowSx}>
            <Chip
              size="small"
              label={ROLE_LABEL[u.role] ?? "Team member"}
              color={u.role === "manager" ? "primary" : u.role === "lead" ? "secondary" : "default"}
            />
            {online.has(u._id) && <Chip size="small" color="success" label="Online" />}
            {!u.active && <Chip size="small" color="error" label="Deactivated" />}
          </Box>
        </Box>
        <IconButton onClick={onClose} aria-label="Close" className="no-print">
          <CloseIcon />
        </IconButton>
      </Box>

      {canReport && (
        <Tabs value={tab} onChange={(_, v: number) => setTab(v)} sx={tabsSx} className="no-print">
          <Tab label="Overview" />
          <Tab label="Report" />
        </Tabs>
      )}

      <DialogContent sx={contentSx}>
        {tab === 0 && (
          <Box>
            <InfoRow k="Email" v={u.email} />
            <InfoRow k="Phone" v={u.phone} />
            <InfoRow k="Location" v={u.location} />
            <InfoRow k="Joined" v={u.joinedOn ? fmtDate(u.joinedOn) : undefined} />
            <InfoRow k="Last sign-in" v={u.lastLoginAt ? fmtAgo(u.lastLoginAt) : undefined} />
            {skills.length > 0 && (
              <Box sx={skillsSx}>
                {skills.map((s) => (
                  <Chip key={s} size="small" variant="outlined" color="primary" label={s} />
                ))}
              </Box>
            )}
            <Divider sx={dividerSx} />
            <Box sx={actionsSx}>
              {!self && u.active && (
                <Button variant="contained" onClick={() => nav(`/chat?user=${u._id}`)}>
                  Message
                </Button>
              )}
              {(mgr || inMyTeam) && u.active && u.role !== "manager" && !self && (
                <Button variant="outlined" onClick={() => setTask(true)}>
                  Assign task
                </Button>
              )}
              {mgr && <Button onClick={() => setEdit(true)}>Edit</Button>}
              {mgr && !self && u.twoFactorEnabled && (
                <Button onClick={reset2fa} disabled={busy}>
                  Reset 2-step login
                </Button>
              )}
              {mgr && !self && (
                <Button onClick={resetPw} disabled={busy}>
                  Reset password
                </Button>
              )}
              {mgr && !self && (
                <Button color={u.active ? "error" : "success"} onClick={toggleActive} disabled={busy}>
                  {u.active ? "Deactivate" : "Reactivate"}
                </Button>
              )}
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