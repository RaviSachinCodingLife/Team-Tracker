import { createTheme } from "@mui/material";
export const theme = createTheme({
  palette: {
    primary: { main: "#4f46e5" }, secondary: { main: "#06b6d4" }, success: { main: "#10b981" }, warning: { main: "#f59e0b" }, error: { main: "#ef4444" },
    background: { default: "#f4f6fb", paper: "#ffffff" }, text: { primary: "#111827", secondary: "#64748b" },
  },
  typography: { fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", h4: { fontWeight: 800 }, h5: { fontWeight: 800 }, h6: { fontWeight: 700 } },
  shape: { borderRadius: 4 }, // sx borderRadius numbers multiply this: 2 = 8px, 3 = 12px, 4 = 16px
  components: {
    MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { textTransform: "none", fontWeight: 700, borderRadius: 10 } } },
    MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 20 } } },
    MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 10 } } },
    MuiAlert: { styleOverrides: { root: { borderRadius: 12 } } },
    MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
    MuiTextField: { defaultProps: { size: "small" } },
    MuiTab: { styleOverrides: { root: { textTransform: "none", fontWeight: 700 } } },
  },
});
