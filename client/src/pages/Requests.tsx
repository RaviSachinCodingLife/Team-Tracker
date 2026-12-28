import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import AddIcon from "@mui/icons-material/AddRounded";
import { post } from "../lib/api";
import { fmtDate } from "../lib/util";
import type { Req, ReqKind } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";
import { Box, Card, Empty, ErrorBar, Loading, PageHeader, Typography, UserAvatar } from "../components/Common";

const COLORS: Record<Req["status"], string> = { pending: "#f59e0b", approved: "#10b981", rejected: "#ef4444", cancelled: "#94a3b8" };
const KIND_LABEL: Record<ReqKind, string> = { wfh: "Work from home", overtime: "Overtime", correction: "Attendance correction" };
const KIND_HELP: Record<ReqKind, string> = { wfh: "Work from home on the days you choose.", overtime: "Approved overtime lets you log work after the normal closing time on that day.", correction: "Forgot to log in or out? Ask for the right times to be recorded." };
const rowSx: SxProps<Theme> = { p: 2, border: "1px solid", borderRadius: 3, bgcolor: "#fff" };

const when = (r: Req) => (r.kind === "wfh" ? `${fmtDate(r.date)}${r.endDate && r.endDate !== r.date ? ` to ${fmtDate(r.endDate)}` : ""}` : r.kind === "overtime" ? `${fmtDate(r.date)} · ${r.hours} hour${r.hours === 1 ? "" : "s"}` : `${fmtDate(r.date)} · in ${r.checkIn}${r.checkOut ? `, out ${r.checkOut}` : ""}`);

function NewDialog({ onClose }: { onClose: () => void }) {
  const { today, invalidate, toast } = useData();
  const [f, setF] = useState({ kind: "wfh" as ReqKind, date: today, endDate: today, hours: "2", checkIn: "10:00", checkOut: "19:00", reason: "" });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const send = async () => {
    if (busy) return;
    setBusy(true); setErr("");
    try {
      const body: Record<string, unknown> = { kind: f.kind, date: f.date, reason: f.reason.trim() };
      if (f.kind === "wfh") body.endDate = f.endDate;
      if (f.kind === "overtime") body.hours = Number(f.hours);
      if (f.kind === "correction") { body.checkIn = f.checkIn; body.checkOut = f.checkOut || undefined; }
      await post("/requests", body); toast("Request sent to your manager"); invalidate(); onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 800 }}>New request</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
          <TextField select label="Request type" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as ReqKind })} helperText={KIND_HELP[f.kind]}>
            {(Object.keys(KIND_LABEL) as ReqKind[]).map((k) => <MenuItem key={k} value={k}>{KIND_LABEL[k]}</MenuItem>)}
          </TextField>
          {f.kind === "wfh" ? (
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
              <TextField type="date" label="From" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value, endDate: f.endDate < e.target.value ? e.target.value : f.endDate })} InputLabelProps={{ shrink: true }} />
              <TextField type="date" label="To" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} InputLabelProps={{ shrink: true }} inputProps={{ min: f.date }} />
            </Box>
          ) : (
            <TextField type="date" label="Date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} InputLabelProps={{ shrink: true }} inputProps={f.kind === "correction" ? { max: today } : undefined} />
          )}
          {f.kind === "overtime" && <TextField type="number" label="Extra hours" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} inputProps={{ min: 0.5, max: 6, step: 0.5 }} />}
          {f.kind === "correction" && (
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
              <TextField type="time" label="Check-in" value={f.checkIn} onChange={(e) => setF({ ...f, checkIn: e.target.value })} InputLabelProps={{ shrink: true }} />
              <TextField type="time" label="Check-out" value={f.checkOut} onChange={(e) => setF({ ...f, checkOut: e.target.value })} InputLabelProps={{ shrink: true }} />
            </Box>
          )}
          <TextField label="Reason *" multiline minRows={3} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}><Button onClick={onClose}>Cancel</Button><Button variant="contained" disabled={busy || !f.reason.trim() || !f.date} onClick={send}>Send request</Button></DialogActions>
    </Dialog>
  );
}

export default function Requests() {
  const { user } = useAuth();
  const { userById, invalidate, toast } = useData();
  const mgr = user?.role === "manager";
  const [sp] = useSearchParams();
  const hi = sp.get("request");
  const q = useApi<Req[]>("/requests");
  const [open, setOpen] = useState(false), [kind, setKind] = useState<ReqKind | "all">("all");
  const [notes, setNotes] = useState<Record<string, string>>({}), [busy, setBusy] = useState("");
  const hiRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { hiRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [hi, q.data]);
  const list = (q.data ?? []).filter((r) => kind === "all" || r.kind === kind);
  const pending = list.filter((r) => r.status === "pending"), history = list.filter((r) => r.status !== "pending");

  const act = async (r: Req, path: string, body: object, ok: string) => {
    setBusy(r._id);
    try { await post(`/requests/${r._id}/${path}`, body); toast(ok); invalidate(); await q.reload(); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(""); }
  };
  const renderRow = (r: Req) => {
    const u = userById(r.user), sx: SxProps<Theme> = { ...rowSx, borderColor: hi === r._id ? "primary.main" : "#e8ebf3", boxShadow: hi === r._id ? "0 0 0 3px rgba(79,70,229,.2)" : "none" };
    return (
      <Box key={r._id} ref={hi === r._id ? hiRef : undefined} sx={sx}>
        <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap" }}>
          {mgr && <UserAvatar user={u} size={40} />}
          <Box sx={{ flex: 1, minWidth: 200 }}>
            {mgr && <Typography sx={{ fontWeight: 800 }}>{u?.name ?? "Team member"}</Typography>}
            <Typography sx={{ fontWeight: mgr ? 500 : 800 }}>{KIND_LABEL[r.kind]} · {when(r)}</Typography>
            <Typography variant="body2" color="text.secondary">{r.reason}</Typography>
            {r.decisionNote && <Typography variant="body2" sx={{ mt: 0.5 }}><b>Manager's note:</b> {r.decisionNote}</Typography>}
          </Box>
          <Chip size="small" label={r.status} sx={{ textTransform: "capitalize", bgcolor: COLORS[r.status] + "22", color: COLORS[r.status], fontWeight: 700 }} />
        </Box>
        {mgr && r.status === "pending" && (
          <Box sx={{ display: "flex", gap: 1, mt: 1.5, flexWrap: "wrap" }}>
            <TextField size="small" label="Note (optional)" value={notes[r._id] || ""} onChange={(e) => { const v = e.target.value; setNotes((p) => ({ ...p, [r._id]: v })); }} sx={{ flex: 1, minWidth: 180 }} />
            <Button color="error" disabled={busy === r._id} onClick={() => act(r, "decision", { decision: "rejected", note: (notes[r._id] ?? "").trim() }, "Request rejected")}>Reject</Button>
            <Button variant="contained" color="success" disabled={busy === r._id} onClick={() => act(r, "decision", { decision: "approved", note: (notes[r._id] ?? "").trim() }, "Request approved")}>Approve</Button>
          </Box>
        )}
        {!mgr && r.status === "pending" && <Box sx={{ mt: 1 }}><Button size="small" color="warning" disabled={busy === r._id} onClick={() => { if (window.confirm("Cancel this request?")) act(r, "cancel", {}, "Request cancelled"); }}>Cancel request</Button></Box>}
      </Box>
    );
  };

  return (
    <>
      <PageHeader title="WFH, overtime and corrections" subtitle={mgr ? "Approve or reject requests from the team." : "Ask for work from home, approved overtime, or a fix to your attendance."} actions={!mgr ? <Button variant="contained" startIcon={<AddIcon />} onClick={() => setOpen(true)}>New request</Button> : undefined} />
      <Box sx={{ display: "flex", gap: 0.8, flexWrap: "wrap", mb: 2 }}>
        {(["all", "wfh", "overtime", "correction"] as const).map((k) => <Chip key={k} clickable label={k === "all" ? "All" : KIND_LABEL[k]} color={kind === k ? "primary" : "default"} variant={kind === k ? "filled" : "outlined"} onClick={() => setKind(k)} />)}
      </Box>
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !q.data} />
      {q.data && list.length === 0 && <Card><Empty title="No requests yet" text={mgr ? "Requests from your team will appear here." : "Use New request when you need one."} /></Card>}
      {pending.length > 0 && <><Typography variant="h6" sx={{ mb: 1.2 }}>{mgr ? "Waiting for your decision" : "Waiting"} ({pending.length})</Typography><Box sx={{ display: "grid", gap: 1.5, mb: 3 }}>{pending.map(renderRow)}</Box></>}
      {history.length > 0 && <><Typography variant="h6" sx={{ mb: 1.2 }}>History</Typography><Box sx={{ display: "grid", gap: 1.5 }}>{history.map(renderRow)}</Box></>}
      {open && <NewDialog onClose={() => setOpen(false)} />}
    </>
  );
}
