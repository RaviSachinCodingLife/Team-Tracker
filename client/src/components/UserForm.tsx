import { ChangeEvent, useRef, useState } from "react";
import { Alert, Avatar, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { Box, Typography } from "./Common";
import { post, put } from "../lib/api";
import { resizeImage } from "../lib/util";
import type { User } from "../lib/types";
import { useData } from "../state/Data";

interface Form {
  name: string;
  email: string;
  role: User["role"];
  jobTitle: string;
  department: string;
  phone: string;
  location: string;
  skills: string;
  avatar: string;
  password: string;
}

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const titleSx: SxProps<Theme> = { fontWeight: 800 };
const bodySx: SxProps<Theme> = { display: "grid", gap: 2, pt: 0.5 };
const photoRowSx: SxProps<Theme> = { display: "flex", gap: 2, alignItems: "center" };
const gridSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 };
const avatarSx: SxProps<Theme> = { width: 64, height: 64 };
const actionsSx: SxProps<Theme> = { p: 2 };
const warnSx: SxProps<Theme> = { mb: 2 };
const credBoxSx: SxProps<Theme> = {
  p: 2,
  bgcolor: "#f6f7fc",
  borderRadius: 2,
  fontFamily: "monospace",
  fontSize: 14,
  whiteSpace: "pre-wrap",
  wordBreak: "break-all",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const buildForm = (initial?: User): Form => ({
  name: initial?.name ?? "",
  email: initial?.email ?? "",
  role: initial?.role ?? "employee",
  jobTitle: initial?.jobTitle ?? "",
  department: initial?.department ?? "",
  phone: initial?.phone ?? "",
  location: initial?.location ?? "",
  skills: (initial?.skills ?? []).join(", "),
  avatar: initial?.avatar ?? "",
  password: "",
});

export default function UserForm({
  initial,
  onClose,
}: {
  initial?: User;
  onClose: (r?: { user: User; tempPassword?: string }) => void;
}) {
  const { invalidate, toast } = useData();
  const [f, setF] = useState<Form>(() => buildForm(initial));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (k: keyof Form) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const v = e.target.value;
    setF((p) => ({ ...p, [k]: v }) as Form);
  };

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

  const valid = !!f.name.trim() && EMAIL_RE.test(f.email.trim()) && (!f.password || f.password.length >= 8);

  const close = () => {
    if (!busy) onClose();
  };

  const save = async () => {
    if (busy || !valid) return;
    setBusy(true);
    setErr("");
    try {
      const body = { ...f, name: f.name.trim(), email: f.email.trim(), password: f.password || undefined };
      if (initial) {
        const u = await put<User>(`/users/${initial._id}`, body);
        toast("Member updated");
        invalidate();
        onClose({ user: u });
      } else {
        const r = await post<{ user: User; tempPassword: string }>("/users", body);
        toast("Member added");
        invalidate();
        onClose(r);
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={close} fullWidth maxWidth="sm">
      <DialogTitle sx={titleSx}>{initial ? "Edit team member" : "Add team member"}</DialogTitle>
      <DialogContent dividers>
        <Box sx={bodySx}>
          <Box sx={photoRowSx}>
            <Avatar src={f.avatar || undefined} sx={avatarSx}>
              {(f.name.trim()[0] || "?").toUpperCase()}
            </Avatar>
            <Button variant="outlined" onClick={() => fileRef.current?.click()} disabled={busy}>
              Upload photo
            </Button>
            <input
              ref={fileRef}
              hidden
              type="file"
              accept="image/*"
              onChange={(e) => photo(e.target.files?.[0])}
            />
          </Box>

          <Box sx={gridSx}>
            <TextField label="Full name *" value={f.name} onChange={set("name")} autoFocus />
            <TextField label="Email (login id) *" type="email" value={f.email} onChange={set("email")} />
            <TextField label="Job title" value={f.jobTitle} onChange={set("jobTitle")} />
            <TextField label="Department" value={f.department} onChange={set("department")} />
            <TextField label="Phone" value={f.phone} onChange={set("phone")} />
            <TextField label="Location" value={f.location} onChange={set("location")} />
            <TextField select label="Role" value={f.role} onChange={set("role")}>
              <MenuItem value="employee">Team member</MenuItem>
              <MenuItem value="lead">Team lead (limited manager rights)</MenuItem>
              <MenuItem value="manager">Manager (full access)</MenuItem>
            </TextField>
            {!initial && (
              <TextField
                label="Password (optional)"
                value={f.password}
                onChange={set("password")}
                error={!!f.password && f.password.length < 8}
                helperText={
                  f.password && f.password.length < 8
                    ? "Use at least 8 characters, or leave empty to auto-generate"
                    : "Leave empty to auto-generate a password"
                }
              />
            )}
          </Box>

          <TextField label="Skills (comma separated)" value={f.skills} onChange={set("skills")} />

          {!initial && (
            <Typography variant="caption" color="text.secondary">
              The member signs in with this email and must change the password after the first login.
            </Typography>
          )}
          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={actionsSx}>
        <Button onClick={close} disabled={busy}>
          Cancel
        </Button>
        <Button variant="contained" onClick={save} disabled={busy || !valid}>
          {busy ? "Saving..." : initial ? "Save changes" : "Add member"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function CredentialsDialog({ email, password, onClose }: { email: string; password: string; onClose: () => void }) {
  const { toast } = useData();
  const text = `Takxila Connect login\nEmail: ${email}\nTemporary password: ${password}`;

  const copy = async () => {
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(text);
      toast("Copied");
    } catch {
      toast("Could not copy. Please select and copy manually.", "warning");
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={titleSx}>Login details</DialogTitle>
      <DialogContent>
        <Alert severity="warning" sx={warnSx}>
          Copy and share these now. The password is shown only once.
        </Alert>
        <Box sx={credBoxSx}>{text}</Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={copy}>Copy</Button>
        <Button variant="contained" onClick={onClose}>
          Done
        </Button>
      </DialogActions>
    </Dialog>
  );
}