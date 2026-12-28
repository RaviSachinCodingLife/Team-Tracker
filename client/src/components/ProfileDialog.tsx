import { useEffect, useRef, useState } from "react";
import { Alert, Avatar, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { Box, Typography } from "./Common";
import { post, put } from "../lib/api";
import { resizeImage } from "../lib/util";
import type { User } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useData } from "../state/Data";
import OwnerPanel from "./OwnerPanel";
import TwoFactor from "./TwoFactor";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const photoRowSx: SxProps<Theme> = { display: "flex", gap: 2, alignItems: "center", mb: 2 };
const stackSx: SxProps<Theme> = { display: "grid", gap: 1.5 };
const twoColSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 };

const emptyPw = { current: "", next: "", again: "" };

const buildForm = (user?: User | null) => ({
  name: user?.name || "",
  phone: user?.phone || "",
  location: user?.location || "",
  skills: (user?.skills || []).join(", "),
  avatar: user?.avatar || "",
});

export default function ProfileDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, setUser } = useAuth();
  const { toast, invalidate } = useData();
  const [f, setF] = useState(() => buildForm(user));
  const [pw, setPw] = useState(emptyPw);
  const [err, setErr] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Every time the dialog opens, start from the latest saved profile and clear old messages.
  useEffect(() => {
    if (!open) return;
    setF(buildForm(user));
    setPw(emptyPw);
    setErr("");
    setPwErr("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!user) return null;

  const photo = async (file?: File) => {
    if (!file) return;
    setErr("");
    try {
      const avatar = await resizeImage(file);
      setF((p) => ({ ...p, avatar }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      // allow picking the same file again
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const saveProfile = async () => {
    setBusy(true);
    setErr("");
    try {
      const u = await put<User>(`/users/${user._id}`, { ...f, name: f.name.trim() });
      setUser(u);
      invalidate();
      toast("Profile updated");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const changePw = async () => {
    setPwErr("");
    if (pw.next.length < 8) {
      setPwErr("New password must be at least 8 characters");
      return;
    }
    if (pw.next !== pw.again) {
      setPwErr("The two new passwords do not match");
      return;
    }
    setBusy(true);
    try {
      await post("/auth/password", { current: pw.current, next: pw.next });
      setUser({ ...user, mustChangePassword: false });
      setPw(emptyPw);
      toast("Password changed");
    } catch (e) {
      setPwErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 800 }}>My profile</DialogTitle>
      <DialogContent dividers>
        <Box sx={photoRowSx}>
          <Avatar src={f.avatar || undefined} sx={{ width: 72, height: 72 }}>
            {(f.name.trim()[0] || "?").toUpperCase()}
          </Avatar>
          <Button variant="outlined" onClick={() => fileRef.current?.click()} disabled={busy}>
            Change photo
          </Button>
          <input
            ref={fileRef}
            hidden
            type="file"
            accept="image/*"
            onChange={(e) => photo(e.target.files?.[0])}
          />
        </Box>

        <Box sx={stackSx}>
          <TextField label="Full name" value={f.name} onChange={(e) => setF((p) => ({ ...p, name: e.target.value }))} />
          <Box sx={twoColSx}>
            <TextField label="Phone" value={f.phone} onChange={(e) => setF((p) => ({ ...p, phone: e.target.value }))} />
            <TextField
              label="Location"
              value={f.location}
              onChange={(e) => setF((p) => ({ ...p, location: e.target.value }))}
            />
          </Box>
          <TextField
            label="Skills (comma separated)"
            value={f.skills}
            onChange={(e) => setF((p) => ({ ...p, skills: e.target.value }))}
          />
          <TextField label="Email (ask your manager to change it)" value={user.email} disabled />
          {err && <Alert severity="error">{err}</Alert>}
          <Box>
            <Button variant="contained" onClick={saveProfile} disabled={busy || !f.name.trim()}>
              Save profile
            </Button>
          </Box>
        </Box>

        <Divider sx={{ my: 3 }} />

        <TwoFactor />

        <Divider sx={{ my: 3 }} />

        {user.isOwner && (
          <>
            <OwnerPanel />
            <Divider sx={{ my: 3 }} />
          </>
        )}

        <Typography sx={{ fontWeight: 700, mb: 1.5 }}>Change password</Typography>
        {user.mustChangePassword && (
          <Alert severity="warning" sx={{ mb: 1.5 }}>
            You are using a temporary password. Please set your own.
          </Alert>
        )}
        <Box sx={stackSx}>
          <TextField
            type="password"
            label="Current password"
            value={pw.current}
            onChange={(e) => setPw((p) => ({ ...p, current: e.target.value }))}
            autoComplete="current-password"
          />
          <TextField
            type="password"
            label="New password (min 8 characters)"
            value={pw.next}
            onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))}
            autoComplete="new-password"
          />
          <TextField
            type="password"
            label="Repeat new password"
            value={pw.again}
            onChange={(e) => setPw((p) => ({ ...p, again: e.target.value }))}
            autoComplete="new-password"
          />
          {pwErr && <Alert severity="error">{pwErr}</Alert>}
          <Box>
            <Button variant="outlined" onClick={changePw} disabled={busy || !pw.current || !pw.next}>
              Update password
            </Button>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}