import { useState } from "react";
import { Alert, Button } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { post } from "../lib/api";
import { useAuth } from "../state/Auth";
import { useData } from "../state/Data";
import { Box, Typography, UserAvatar } from "./Common";
import { CredentialsDialog } from "./UserForm";

const rowSx: SxProps<Theme> = { display: "flex", alignItems: "center", gap: 1.2, py: 0.8 };

// Only the owner (OWNER_EMAIL) sees this in their profile. Passwords can never be read, but the owner can issue a new temporary one.
export default function OwnerPanel() {
  const { user } = useAuth();
  const { users, toast } = useData();
  const [creds, setCreds] = useState<{ email: string; password: string } | null>(null);
  const [busy, setBusy] = useState("");
  if (!user?.isOwner) return null;
  const managers = users.filter((u) => u.role === "manager" && u.active && u._id !== user._id);
  const reset = async (id: string, name: string, email: string) => {
    if (!window.confirm(`Create a new temporary password for ${name}? Their current password stops working and they must choose a new one at next sign-in.`)) return;
    setBusy(id);
    try { const r = await post<{ tempPassword: string }>(`/users/${id}/reset-password`); setCreds({ email, password: r.tempPassword }); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(""); }
  };
  return (
    <Box>
      <Typography sx={{ fontWeight: 700, mb: 0.5 }}>Manager accounts (owner)</Typography>
      <Alert severity="info" sx={{ mb: 1 }}>Passwords are stored in a form nobody can read, not even you. If a manager forgets theirs, create a new temporary password here.</Alert>
      {managers.length === 0 && <Typography variant="body2" color="text.secondary">There are no other managers.</Typography>}
      {managers.map((m) => (
        <Box key={m._id} sx={rowSx}>
          <UserAvatar user={m} size={32} />
          <Box sx={{ flex: 1, minWidth: 0 }}><Typography sx={{ fontWeight: 700, fontSize: 14 }} noWrap>{m.name}</Typography><Typography variant="caption" color="text.secondary" noWrap>{m.email}</Typography></Box>
          <Button size="small" variant="outlined" disabled={busy === m._id} onClick={() => reset(m._id, m.name, m.email)}>Reset password</Button>
        </Box>
      ))}
      {creds && <CredentialsDialog email={creds.email} password={creds.password} onClose={() => setCreds(null)} />}
    </Box>
  );
}
