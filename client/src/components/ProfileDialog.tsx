import { useState } from "react";
import { Alert, Avatar, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, TextField, Typography } from "@mui/material";
import { post, put } from "../lib/api";
import { resizeImage } from "../lib/util";
import type { User } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useData } from "../state/Data";

export default function ProfileDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, setUser } = useAuth();
  const { toast, invalidate } = useData();
  const [f, setF] = useState({ name: user?.name || "", phone: user?.phone || "", location: user?.location || "", skills: (user?.skills || []).join(", "), avatar: user?.avatar || "" });
  const [pw, setPw] = useState({ current: "", next: "", again: "" });
  const [err, setErr] = useState(""), [pwErr, setPwErr] = useState(""), [busy, setBusy] = useState(false);
  if (!user) return null;

  const photo = async (file?: File) => { if (!file) return; try { setF({ ...f, avatar: await resizeImage(file) }); } catch (e) { setErr((e as Error).message); } };
  const saveProfile = async () => {
    setBusy(true); setErr("");
    try { const u = await put<User>(`/users/${user._id}`, { ...f, skills: f.skills }); setUser(u); invalidate(); toast("Profile updated"); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const changePw = async () => {
    setPwErr("");
    if (pw.next.length < 8) return setPwErr("New password must be at least 8 characters");
    if (pw.next !== pw.again) return setPwErr("The two new passwords do not match");
    setBusy(true);
    try { await post("/auth/password", { current: pw.current, next: pw.next }); setUser({ ...user, mustChangePassword: false }); setPw({ current: "", next: "", again: "" }); toast("Password changed"); }
    catch (e) { setPwErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 800 }}>My profile</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "flex", gap: 2, alignItems: "center", mb: 2 }}>
          <Avatar src={f.avatar} sx={{ width: 72, height: 72 }}>{f.name[0]}</Avatar>
          <Button component="label" variant="outlined">Change photo<input hidden type="file" accept="image/*" onChange={(e) => photo(e.target.files?.[0])} /></Button>
        </Box>
        <Box sx={{ display: "grid", gap: 1.5 }}>
          <TextField label="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
            <TextField label="Phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            <TextField label="Location" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} />
          </Box>
          <TextField label="Skills (comma separated)" value={f.skills} onChange={(e) => setF({ ...f, skills: e.target.value })} />
          <TextField label="Email (ask your manager to change it)" value={user.email} disabled />
          {err && <Alert severity="error">{err}</Alert>}
          <Box><Button variant="contained" onClick={saveProfile} disabled={busy || !f.name.trim()}>Save profile</Button></Box>
        </Box>
        <Divider sx={{ my: 3 }} />
        <Typography sx={{ fontWeight: 700, mb: 1.5 }}>Change password</Typography>
        {user.mustChangePassword && <Alert severity="warning" sx={{ mb: 1.5 }}>You are using a temporary password. Please set your own.</Alert>}
        <Box sx={{ display: "grid", gap: 1.5 }}>
          <TextField type="password" label="Current password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" />
          <TextField type="password" label="New password (min 8 characters)" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" />
          <TextField type="password" label="Repeat new password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} autoComplete="new-password" />
          {pwErr && <Alert severity="error">{pwErr}</Alert>}
          <Box><Button variant="outlined" onClick={changePw} disabled={busy || !pw.current || !pw.next}>Update password</Button></Box>
        </Box>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
    </Dialog>
  );
}
