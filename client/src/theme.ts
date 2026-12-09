import { createTheme } from "@mui/material";
export const theme = createTheme({
  palette: { mode: "dark", primary: { main: "#9b6bff" }, secondary: { main: "#c6ff3d" }, error: { main: "#ff5fa2" }, background: { default: "#0a0a12", paper: "#14112a" }, text: { primary: "#f4f3ff", secondary: "#a09cc0" } },
  typography: { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" },
  shape: { borderRadius: 16 },
  components: {
    MuiDialog: { styleOverrides: { paper: { background: "rgba(20,17,42,.82)", backdropFilter: "blur(26px)", border: "1px solid rgba(255,255,255,.14)", borderRadius: 28, backgroundImage: "none" } } },
    MuiButton: { styleOverrides: { root: { textTransform: "none", fontWeight: 700, borderRadius: 999 } } },
  },
});
