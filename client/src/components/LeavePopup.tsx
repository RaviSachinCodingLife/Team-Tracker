import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { post } from "../lib/api";
import { fmtDate, LEAVE_LABEL } from "../lib/util";
import type { Leave, Req } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useData, useFetch } from "../state/Data";
import { Box, Typography, UserAvatar } from "./Common";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const cardSx: SxProps<Theme> = { p: 2, mb: 1.5, border: "1px solid #e8ebf3", borderRadius: 3 };
const headSx: SxProps<Theme> = { display: "flex", gap: 1.5, alignItems: "center", mb: 1 };
const actionsSx: SxProps<Theme> = { display: "flex", gap: 1, justifyContent: "flex-end" };

const POPUP_KEY = "tc_approvals_popup";
const REQ_LABEL: Record<string, string> = { wfh: "Work from home", overtime: "Overtime", correction: "Attendance correction" };
const reqWhen = (r: Req) => (r.kind === "wfh" ? `${fmtDate(r.date)}${r.endDate && r.endDate !== r.date ? ` to ${fmtDate(r.endDate)}` : ""}` : r.kind === "overtime" ? `${fmtDate(r.date)} · ${r.hours} h` : `${fmtDate(r.date)} · in ${r.checkIn}${r.checkOut ? `, out ${r.checkOut}` : ""}`);

interface Item { key: string; label: string; user: string; title: string; reason: string; run: (decision: "approved" | "rejected", note: string) => Promise<unknown> }

// Manager popup: appears when someone sends a leave, a leave rollback, or a WFH / overtime / correction request (and once after login if some are waiting).
export default function LeavePopup() {
  const { user } = useAuth();
  const { rev, invalidate, on, toast, userById } = useData();
  const isMgr = user?.role === "manager";
  const leavesQ = useFetch<Leave[]>(isMgr ? "/leaves" : null, rev);
  const reqsQ = useFetch<Req[]>(isMgr ? "/requests?status=pending" : null, rev);
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");

  const items: Item[] = useMemo(() => {
    const out: Item[] = [];
    for (const l of leavesQ.data ?? []) {
      if (l.status === "pending") out.push({ key: `l-${l._id}`, label: `${LEAVE_LABEL[l.type] ?? l.type} leave`, user: l.user, title: `${fmtDate(l.from)} to ${fmtDate(l.to)} · ${l.days} working ${l.days === 1 ? "day" : "days"}`, reason: l.reason, run: (decision, note) => post(`/leaves/${l._id}/decision`, { decision, note }) });
      if (l.status === "approved" && l.rollback?.status === "pending") out.push({ key: `rb-${l._id}`, label: "Leave rollback", user: l.user, title: `${fmtDate(l.rollback.from)} to ${fmtDate(l.rollback.to)} (approved leave)`, reason: l.rollback.reason || "", run: (decision, note) => post(`/leaves/${l._id}/rollback/decision`, { decision, note }) });
    }
    for (const r of reqsQ.data ?? []) out.push({ key: `r-${r._id}`, label: REQ_LABEL[r.kind] ?? r.kind, user: r.user, title: reqWhen(r), reason: r.reason, run: (decision, note) => post(`/requests/${r._id}/decision`, { decision, note }) });
    return out;
  }, [leavesQ.data, reqsQ.data]);

  // Show once per browser session when requests are already waiting after login.
  useEffect(() => {
    if (!isMgr || !items.length) return;
    try {
      if (sessionStorage.getItem(POPUP_KEY)) return;
      sessionStorage.setItem(POPUP_KEY, "1");
    } catch {
      /* sessionStorage unavailable (private mode etc.): just open the popup */
    }
    setOpen(true);
  }, [isMgr, items.length]);

  // Open immediately when a new request arrives.
  useEffect(() => {
    if (!isMgr) return undefined;
    return on("notification", (n: { type: string }) => {
      if (["leave_request", "leave_rollback", "request"].includes(n.type)) setOpen(true);
    });
  }, [isMgr, on]);

  // Close automatically once the manager has cleared everything. (Only after items were shown: a live notification can open the
  // popup a moment before the list has refreshed, and it must not close itself in that gap.)
  const hadItems = useRef(false);
  useEffect(() => {
    if (!open) { hadItems.current = false; return; }
    if (items.length > 0) hadItems.current = true;
    else if (hadItems.current && !leavesQ.loading && !reqsQ.loading) setOpen(false);
  }, [open, items.length, leavesQ.loading, reqsQ.loading]);

  if (!isMgr) return null;

  const decide = async (it: Item, decision: "approved" | "rejected") => {
    setBusy(it.key);
    try {
      await it.run(decision, notes[it.key] || "");
      toast(`${it.label}: ${decision}`);
      invalidate();
      await Promise.all([leavesQ.reload(), reqsQ.reload()]);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy("");
    }
  };

  return (
    <Dialog open={open && items.length > 0} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 800 }}>Approvals waiting for you ({items.length})</DialogTitle>
      <DialogContent dividers>
        {items.map((it) => {
          const u = userById(it.user);
          return (
            <Box key={it.key} sx={cardSx}>
              <Box sx={headSx}>
                <UserAvatar user={u} size={42} />
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ fontWeight: 700 }}>{u?.name ?? "Team member"}</Typography>
                  <Typography variant="body2" color="text.secondary">{it.title}</Typography>
                </Box>
                <Chip size="small" label={it.label} />
              </Box>
              <Typography variant="body2" sx={{ mb: 1.2 }}>{it.reason}</Typography>
              <TextField fullWidth label="Note to employee (optional)" value={notes[it.key] || ""} onChange={(e) => setNotes({ ...notes, [it.key]: e.target.value })} sx={{ mb: 1.2 }} />
              <Box sx={actionsSx}>
                <Button color="error" disabled={busy === it.key} onClick={() => decide(it, "rejected")}>Reject</Button>
                <Button variant="contained" color="success" disabled={busy === it.key} onClick={() => decide(it, "approved")}>Approve</Button>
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
