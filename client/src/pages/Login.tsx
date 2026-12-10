import { FormEvent, useState } from "react";
import { Alert, Button, IconButton, InputAdornment, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import VisibilityIcon from "@mui/icons-material/VisibilityRounded";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOffRounded";
import Logo from "../components/Logo";
import { Box, Typography } from "../components/Common";
import { useAuth } from "../state/Auth";

const FEATURES = [
  "Assign tasks with start date, hours and deadline",
  "Daily work logs with time tracking",
  "Gantt reports: baseline vs real progress",
  "Attendance calendar and leave approvals",
  "Team chat and instant notifications",
];

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const artContentSx: SxProps<Theme> = { position: "relative", zIndex: 1 };
const headlineSx: SxProps<Theme> = {
  fontSize: { md: 44, lg: 54 },
  fontWeight: 800,
  lineHeight: 1.08,
  letterSpacing: -1,
};
const featureListSx: SxProps<Theme> = { mt: 4, display: "grid", gap: 1.4 };
const featureRowSx: SxProps<Theme> = { display: "flex", gap: 1.5, alignItems: "center", color: "#e0e7ff" };
const dotSx: SxProps<Theme> = { width: 8, height: 8, borderRadius: 4, bgcolor: "#67e8f9", flex: "none" };
const copyrightSx: SxProps<Theme> = { color: "#a5b4fc" };
const mobileLogoSx: SxProps<Theme> = { display: { md: "none" }, mb: 4 };
const welcomeSx: SxProps<Theme> = { mb: 0.5 };
const introSx: SxProps<Theme> = { mb: 3 };
const submitSx: SxProps<Theme> = {
  py: 1.4,
  background: "linear-gradient(135deg,#4f46e5,#0891b2)",
  "&.Mui-disabled": { color: "#fff", opacity: 0.55 },
};
const hintSx: SxProps<Theme> = { display: "block", mt: 2 };

const formStyle = { width: "100%", maxWidth: 390 } as const;

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErr("");
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const demo = import.meta.env.VITE_DEMO_HINT === "true";

  return (
    <Box className="login">
      <Box className="login-art">
        <Logo light size={46} />
        <Box sx={artContentSx}>
          <Typography sx={headlineSx}>
            One Team.
            <br />
            One Workspace.
            <br />
            <span style={{ color: "#67e8f9" }}>Better Together.</span>
          </Typography>
          <Box sx={featureListSx}>
            {FEATURES.map((f) => (
              <Box key={f} sx={featureRowSx}>
                <Box sx={dotSx} />
                {f}
              </Box>
            ))}
          </Box>
        </Box>
        <Typography variant="body2" sx={copyrightSx}>
          © {new Date().getFullYear()} Takxila
        </Typography>
      </Box>

      <Box className="login-form">
        <form onSubmit={submit} style={formStyle}>
          <Box sx={mobileLogoSx}>
            <Logo size={42} tagline />
          </Box>
          <Typography variant="h5" sx={welcomeSx}>
            Welcome back
          </Typography>
          <Typography color="text.secondary" sx={introSx}>
            Sign in with the account your manager created for you.
          </Typography>

          {err && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {err}
            </Alert>
          )}

          <TextField
            fullWidth
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            autoFocus
            required
            sx={{ mb: 2 }}
          />
          <TextField
            fullWidth
            label="Password"
            type={show ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
            sx={{ mb: 3 }}
            InputProps={{
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton
                    onClick={() => setShow((s) => !s)}
                    edge="end"
                    aria-label={show ? "Hide password" : "Show password"}
                  >
                    {show ? <VisibilityOffIcon /> : <VisibilityIcon />}
                  </IconButton>
                </InputAdornment>
              ),
            }}
          />

          <Button
            type="submit"
            fullWidth
            size="large"
            variant="contained"
            disabled={busy || !email.trim() || !password}
            sx={submitSx}
          >
            {busy ? "Signing in..." : "Sign in"}
          </Button>

          <Typography variant="caption" color="text.secondary" sx={hintSx}>
            If the server was idle, the first sign-in can take up to a minute.
          </Typography>

          {demo && (
            <Alert severity="info" sx={{ mt: 3 }}>
              Demo: <b>takxila.admin@gmail.com</b> / Manager@123
              <br />
              Employee: <b>aarav.mehta@takxila.com</b> / Employee@123
            </Alert>
          )}
        </form>
      </Box>
    </Box>
  );
}