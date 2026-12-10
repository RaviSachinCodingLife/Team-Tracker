import { useEffect, useState } from "react";
import { Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { post } from "../lib/api";
import { fmtDate } from "../lib/util";
import type { Leave } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useData, useFetch } from "../state/Data";
import { Box, Typography, UserAvatar } from "./Common";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const cardSx: SxProps<Theme> = { p: 2, mb: 1.5, border: "1px solid #e8ebf3", borderRadius: 3 };
const headSx: SxProps<Theme> = { display: "flex", gap: 1.5, alignItems: "center", mb: 1 };
const actionsSx: SxProps<Theme> = { display: "flex", gap: 1, justifyContent: "flex-end" };

const POPUP_KEY = "tc_leave_popup";

// Manager popup: appears when someone applies for leave (and once after login if requests are waiting).
export default function LeavePopup() {
  const { user } = useAuth();
  const { rev, invalidate, on, toast, userById } = useData();
  const isMgr = user?.role === "manager";
  const q = useFetch<Leave[]>(isMgr ? "/leaves?status=pending" : null, rev);
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const pending = q.data ?? [];

  // Show once per browser session when requests are already waiting after login.
  useEffect(() => {
    if (!isMgr || !pending.length) return;
    try {
      if (sessionStorage.getItem(POPUP_KEY)) return;
      sessionStorage.setItem(POPUP_KEY, "1");
    } catch {
      /* sessionStorage unavailable (private mode etc.): just open the popup */
    }
    setOpen(true);
  }, [isMgr, pending.length]);

  // Open immediately when a new leave request notification arrives.
  useEffect(() => {
    if (!isMgr) return undefined;
    return on("notification", (n: { type: string }) => {
      if (n.type === "leave_request") setOpen(true);
    });
  }, [isMgr, on]);

  // Close automatically when nothing is left to decide.
  useEffect(() => {
    if (open && pending.length === 0 && !q.loading) setOpen(false);
  }, [open, pending.length, q.loading]);

  if (!isMgr) return null;

  const decide = async (l: Leave, decision: "approved" | "rejected") => {
    setBusy(l._id);
    try {
      await post(`/leaves/${l._id}/decision`, { decision, note: notes[l._id] || "" });
      toast(`Leave ${decision}`);
      setNotes((p) => {
        const next = { ...p };
        delete next[l._id];
        return next;
      });
      invalidate();
      await q.reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy("");
    }
  };

  return (
    <Dialog open={open && pending.length > 0} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 800 }}>Leave requests waiting for you ({pending.length})</DialogTitle>
      <DialogContent dividers>
        {pending.map((l) => {
          const u = userById(l.user);
          const isBusy = busy === l._id;
          return (
            <Box key={l._id} sx={cardSx}>
              <Box sx={headSx}>
                <UserAvatar user={u} size={42} />
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ fontWeight: 700 }}>{u?.name ?? "Team member"}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {fmtDate(l.from)} to {fmtDate(l.to)} · {l.days} working {l.days === 1 ? "day" : "days"}
                  </Typography>
                </Box>
                <Chip size="small" label={l.type} sx={{ textTransform: "capitalize" }} />
              </Box>

              <Typography variant="body2" sx={{ mb: 1.2 }}>
                {l.reason}
              </Typography>

              <TextField
                fullWidth
                label="Note to employee (optional)"
                value={notes[l._id] || ""}
                onChange={(e) => setNotes((p) => ({ ...p, [l._id]: e.target.value }))}
                disabled={isBusy}
                sx={{ mb: 1.2 }}
              />

              <Box sx={actionsSx}>
                <Button color="error" disabled={isBusy} onClick={() => decide(l, "rejected")}>
                  Reject
                </Button>
                <Button variant="contained" color="success" disabled={isBusy} onClick={() => decide(l, "approved")}>
                  Approve
                </Button>
              </Box>
            </Box>
          );
        })}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setOpen(false)}>Decide later</Button>
      </DialogActions>
    </Dialog>
  );
}