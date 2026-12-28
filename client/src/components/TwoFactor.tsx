import { useState } from "react";
import { Alert, Button, Chip, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import ShieldIcon from "@mui/icons-material/VerifiedUserRounded";
import { post } from "../lib/api";
import type { User } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useData } from "../state/Data";
import { Box, Typography } from "./Common";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const stackSx: SxProps<Theme> = { display: "grid", gap: 1.5 };
const codesSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 0.8, p: 1.5, bgcolor: "#f6f7fc", borderRadius: 2, fontFamily: "monospace", fontSize: 15, fontWeight: 700 };

// Two-step login with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy...).
export default function TwoFactor() {
  const { user, setUser } = useAuth();
  const { toast } = useData();
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [disabling, setDisabling] = useState(false);
  if (!user) return null;
  const on = !!user.twoFactorEnabled;
  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };

  const start = () => run(async () => setSetup(await post<{ secret: string; qr: string }>("/auth/2fa/setup")));
  const enable = () => run(async () => {
    const r = await post<{ backupCodes: string[] }>("/auth/2fa/enable", { code });
    setCodes(r.backupCodes); setSetup(null); setCode(""); setUser({ ...user, twoFactorEnabled: true } as User); toast("Two-step login is on");
  });
  const disable = () => run(async () => {
    await post("/auth/2fa/disable", { password: pw, code });
    setUser({ ...user, twoFactorEnabled: false } as User); setDisabling(false); setPw(""); setCode(""); toast("Two-step login is off", "info");
  });

  return (
    <Box sx={stackSx}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
        <ShieldIcon color={on ? "success" : "disabled"} />
        <Typography sx={{ fontWeight: 700 }}>Two-step login</Typography>
        <Chip size="small" color={on ? "success" : "default"} label={on ? "On" : "Off"} />
      </Box>
      <Typography variant="body2" color="text.secondary">
        {on ? "At sign-in you enter a 6-digit code from your authenticator app after your password." : "Add a second lock: a 6-digit code from an authenticator app on your phone, asked after your password."}
      </Typography>

      {codes && (
        <>
          <Alert severity="warning">Save these backup codes now. Each works once if you lose your phone. They are shown only this time.</Alert>
          <Box sx={codesSx}>{codes.map((c) => <span key={c}>{c}</span>)}</Box>
          <Box><Button onClick={() => { navigator.clipboard?.writeText(codes.join("\n")).then(() => toast("Backup codes copied")).catch(() => toast("Please copy them by hand", "warning")); }}>Copy codes</Button><Button onClick={() => setCodes(null)}>I saved them</Button></Box>
        </>
      )}

      {!on && !setup && !codes && <Box><Button variant="outlined" onClick={start} disabled={busy}>Set up two-step login</Button></Box>}
      {setup && (
        <>
          <Typography variant="body2">1. Open your authenticator app and scan this code (or type the key by hand).</Typography>
          <Box sx={{ display: "flex", gap: 2, alignItems: "center", flexWrap: "wrap" }}>
            <img src={setup.qr} alt="QR code for your authenticator app" width={170} height={170} style={{ borderRadius: 12, border: "1px solid #e8ebf3" }} />
            <Typography variant="body2" sx={{ fontFamily: "monospace", wordBreak: "break-all", maxWidth: 220 }}>{setup.secret}</Typography>
          </Box>
          <Typography variant="body2">2. Enter the 6-digit code the app shows.</Typography>
          <Box sx={{ display: "flex", gap: 1 }}>
            <TextField size="small" label="6-digit code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputProps={{ inputMode: "numeric", autoComplete: "one-time-code" }} />
            <Button variant="contained" onClick={enable} disabled={busy || code.length !== 6}>Turn on</Button>
            <Button onClick={() => { setSetup(null); setCode(""); setErr(""); }}>Cancel</Button>
          </Box>
        </>
      )}
      {on && !disabling && !codes && <Box><Button color="warning" onClick={() => setDisabling(true)}>Turn off two-step login</Button></Box>}
      {on && disabling && (
        <Box sx={stackSx}>
          <TextField size="small" type="password" label="Your password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
          <TextField size="small" label="Code from the app (or a backup code)" value={code} onChange={(e) => setCode(e.target.value)} />
          <Box><Button color="error" variant="contained" onClick={disable} disabled={busy || !pw || !code}>Turn off</Button><Button onClick={() => { setDisabling(false); setErr(""); }}>Cancel</Button></Box>
        </Box>
      )}
      {err && <Alert severity="error">{err}</Alert>}
    </Box>
  );
}
