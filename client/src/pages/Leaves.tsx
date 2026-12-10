import { Box } from "../components/Box";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from "@mui/material";
import AddIcon from "@mui/icons-material/AddRounded";
import { Card, Empty, ErrorBar, Loading, PageHeader, Typography, UserAvatar } from "../components/Common";
import { post } from "../lib/api";
import { fmtDate, workingDaysBetween } from "../lib/util";
import type { Leave } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

const COLORS: Record<Leave["status"], string> = { pending: "#f59e0b", approved: "#10b981", rejected: "#ef4444", cancelled: "#94a3b8" };
const TYPES = ["casual", "sick", "earned", "unpaid", "other"];

function ApplyDialog({ onClose }: { onClose: () => void }) {
  const { today, invalidate, toast } = useData();
  const [f, setF] = useState({ type: "casual", from: today, to: today, reason: "" });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const days = f.to >= f.from ? workingDaysBetween(f.from, f.to) : 0;
  const send = async () => { if (busy) return; setBusy(true); setErr(""); try { await post("/leaves", { ...f, reason: f.reason.trim() }); toast("Leave request sent to your manager"); invalidate(); onClose(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 800 }}>Apply for leave</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
          <TextField select label="Leave type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{TYPES.map((t) => <MenuItem key={t} value={t} sx={{ textTransform: "capitalize" }}>{t}</MenuItem>)}</TextField>
          <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
            <TextField type="date" label="From" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: f.to < e.target.value ? e.target.value : f.to })} InputLabelProps={{ shrink: true }} />
            <TextField type="date" label="To" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} InputLabelProps={{ shrink: true }} inputProps={{ min: f.from }} />
          </Box>
          {days > 0 && <Typography variant="body2" color="text.secondary">About {days} working {days === 1 ? "day" : "days"}</Typography>}
          <TextField label="Reason *" multiline minRows={3} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}><Button onClick={onClose}>Cancel</Button><Button variant="contained" disabled={busy || !f.reason.trim() || !f.from || !f.to || f.to < f.from} onClick={send}>Send request</Button></DialogActions>
    </Dialog>
  );
}

export default function Leaves() {
  const { user } = useAuth();
  const { userById, invalidate, toast } = useData();
  const mgr = user?.role === "manager";
  const [sp] = useSearchParams();
  const hi = sp.get("leave");
  const q = useApi<Leave[]>("/leaves");
  const [apply, setApply] = useState(false), [notes, setNotes] = useState<Record<string, string>>({}), [busy, setBusy] = useState("");
  const hiRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { hiRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [hi, q.data]);
  const list = q.data ?? [], pending = list.filter((l) => l.status === "pending"), history = list.filter((l) => l.status !== "pending");

  const act = async (l: Leave, path: string, body: object, ok: string) => { setBusy(l._id); try { await post(`/leaves/${l._id}/${path}`, body); toast(ok); invalidate(); await q.reload(); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(""); } };
  // A plain render function (not a component) so rows are not remounted on each keystroke.
  const renderRow = (l: Leave) => {
    const u = userById(l.user);
    return (
      <Box key={l._id} ref={hi === l._id ? hiRef : undefined} sx={{ p: 2, border: "1px solid", borderColor: hi === l._id ? "primary.main" : "#e8ebf3", boxShadow: hi === l._id ? "0 0 0 3px rgba(79,70,229,.2)" : "none", borderRadius: 3, bgcolor: "#fff" }}>
        <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap" }}>
          {mgr && <UserAvatar user={u} size={40} />}
          <Box sx={{ flex: 1, minWidth: 200 }}>
            {mgr && <Typography sx={{ fontWeight: 800 }}>{u?.name ?? "Team member"}</Typography>}
            <Typography sx={{ fontWeight: mgr ? 500 : 800 }}>{fmtDate(l.from)}{l.to !== l.from ? ` to ${fmtDate(l.to)}` : ""} · {l.days} working {l.days === 1 ? "day" : "days"}</Typography>
            <Typography variant="body2" color="text.secondary">{l.reason}</Typography>
            {l.decisionNote && <Typography variant="body2" sx={{ mt: 0.5 }}><b>Manager's note:</b> {l.decisionNote}</Typography>}
          </Box>
          <Chip size="small" label={l.type} sx={{ textTransform: "capitalize" }} />
          <Chip size="small" label={l.status} sx={{ textTransform: "capitalize", bgcolor: COLORS[l.status] + "22", color: COLORS[l.status], fontWeight: 700 }} />
        </Box>
        {mgr && l.status === "pending" && (
          <Box sx={{ display: "flex", gap: 1, mt: 1.5, flexWrap: "wrap" }}>
            <TextField size="small" label="Note (optional)" value={notes[l._id] || ""} onChange={(e) => { const v = e.target.value; setNotes((p) => ({ ...p, [l._id]: v })); }} sx={{ flex: 1, minWidth: 180 }} />
            <Button color="error" disabled={busy === l._id} onClick={() => act(l, "decision", { decision: "rejected", note: (notes[l._id] ?? "").trim() }, "Leave rejected")}>Reject</Button>
            <Button variant="contained" color="success" disabled={busy === l._id} onClick={() => act(l, "decision", { decision: "approved", note: (notes[l._id] ?? "").trim() }, "Leave approved")}>Approve</Button>
          </Box>
        )}
        {!mgr && (l.status === "pending" || l.status === "approved") && <Box sx={{ mt: 1 }}><Button size="small" color="warning" disabled={busy === l._id} onClick={() => { if (window.confirm("Cancel this leave request?")) act(l, "cancel", {}, "Leave cancelled"); }}>Cancel request</Button></Box>}
      </Box>
    );
  };

  return (
    <>
      <PageHeader title={mgr ? "Leave requests" : "My leaves"} subtitle={mgr ? "Approve or reject requests. Approved leave shows on the attendance calendar." : "Apply for leave and follow the decision."}
        actions={!mgr ? <Button variant="contained" startIcon={<AddIcon />} onClick={() => setApply(true)}>Apply for leave</Button> : undefined} />
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !q.data} />
      {q.data && list.length === 0 && <Card><Empty title="No leave requests yet" text={mgr ? "Requests from your team will appear here." : "Use Apply for leave when you need time off."} /></Card>}
      {pending.length > 0 && <><Typography variant="h6" sx={{ mb: 1.2 }}>{mgr ? "Waiting for your decision" : "Pending"} ({pending.length})</Typography><Box sx={{ display: "grid", gap: 1.5, mb: 3 }}>{pending.map(renderRow)}</Box></>}
      {history.length > 0 && <><Typography variant="h6" sx={{ mb: 1.2 }}>History</Typography><Box sx={{ display: "grid", gap: 1.5 }}>{history.map(renderRow)}</Box></>}
      {apply && <ApplyDialog onClose={() => setApply(false)} />}
    </>
  );
}
