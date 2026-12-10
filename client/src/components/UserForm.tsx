import { useState } from "react";
import { Alert, Avatar, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, Typography } from "@mui/material";
import { post, put } from "../lib/api";
import { resizeImage } from "../lib/util";
import type { User } from "../lib/types";
import { useData } from "../state/Data";

export default function UserForm({ initial, onClose }: { initial?: User; onClose: (r?: { user: User; tempPassword?: string }) => void }) {
  const { invalidate, toast } = useData();
  const [f, setF] = useState({ name: initial?.name ?? "", email: initial?.email ?? "", role: initial?.role ?? "employee", jobTitle: initial?.jobTitle ?? "", department: initial?.department ?? "", phone: initial?.phone ?? "", location: initial?.location ?? "", skills: (initial?.skills ?? []).join(", "), avatar: initial?.avatar ?? "", password: "" });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const photo = async (file?: File) => { if (!file) return; try { setF({ ...f, avatar: await resizeImage(file) }); } catch (e) { setErr((e as Error).message); } };
  const valid = f.name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email) && (!f.password || f.password.length >= 8);
  const save = async () => {
    setBusy(true); setErr("");
    try {
      const body = { ...f, password: f.password || undefined };
      if (initial) { const u = await put<User>(`/users/${initial._id}`, body); toast("Member updated"); invalidate(); onClose({ user: u }); }
      else { const r = await post<{ user: User; tempPassword: string }>("/users", body); toast("Member added"); invalidate(); onClose(r); }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={() => onClose()} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 800 }}>{initial ? "Edit team member" : "Add team member"}</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
          <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}><Avatar src={f.avatar} sx={{ width: 64, height: 64 }}>{f.name[0]}</Avatar><Button component="label" variant="outlined">Upload photo<input hidden type="file" accept="image/*" onChange={(e) => photo(e.target.files?.[0])} /></Button></Box>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
            <TextField label="Full name *" value={f.name} onChange={set("name")} autoFocus />
            <TextField label="Email (login id) *" type="email" value={f.email} onChange={set("email")} />
            <TextField label="Job title" value={f.jobTitle} onChange={set("jobTitle")} />
            <TextField label="Department" value={f.department} onChange={set("department")} />
            <TextField label="Phone" value={f.phone} onChange={set("phone")} />
            <TextField label="Location" value={f.location} onChange={set("location")} />
            <TextField select label="Role" value={f.role} onChange={set("role")}><MenuItem value="employee">Team member</MenuItem><MenuItem value="manager">Manager</MenuItem></TextField>
            {!initial && <TextField label="Password (optional)" value={f.password} onChange={set("password")} helperText="Leave empty to auto-generate a password" />}
          </Box>
          <TextField label="Skills (comma separated)" value={f.skills} onChange={set("skills")} />
          {!initial && <Typography variant="caption" color="text.secondary">The member signs in with this email and must change the password after the first login.</Typography>}
          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}><Button onClick={() => onClose()}>Cancel</Button><Button variant="contained" onClick={save} disabled={busy || !valid}>{initial ? "Save changes" : "Add member"}</Button></DialogActions>
    </Dialog>
  );
}

export function CredentialsDialog({ email, password, onClose }: { email: string; password: string; onClose: () => void }) {
  const { toast } = useData();
  const text = `Takxila Connect login\nEmail: ${email}\nTemporary password: ${password}`;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 800 }}>Login details</DialogTitle>
      <DialogContent>
        <Alert severity="warning" sx={{ mb: 2 }}>Copy and share these now. The password is shown only once.</Alert>
        <Box sx={{ p: 2, bgcolor: "#f6f7fc", borderRadius: 2, fontFamily: "monospace", fontSize: 14, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>{text}</Box>
      </DialogContent>
      <DialogActions><Button onClick={() => { navigator.clipboard?.writeText(text).then(() => toast("Copied")).catch(() => toast("Could not copy. Please select and copy manually.", "warning")); }}>Copy</Button><Button variant="contained" onClick={onClose}>Done</Button></DialogActions>
    </Dialog>
  );
}
