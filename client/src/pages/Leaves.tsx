import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, Tooltip } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import AddIcon from "@mui/icons-material/AddRounded";
import { Box } from "../components/Box";
import { Card, Empty, ErrorBar, Loading, PageHeader, Typography, UserAvatar } from "../components/Common";
import { post } from "../lib/api";
import { fmtDate, fmtShort, LEAVE_LABEL, workingDaysBetween } from "../lib/util";
import type { BalanceData, Leave, LeaveType } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

const COLORS: Record<Leave["status"], string> = { pending: "#f59e0b", approved: "#10b981", rejected: "#ef4444", cancelled: "#94a3b8" };
const TYPES: LeaveType[] = ["casual", "sick", "earned", "unpaid", "other"];
const TYPE_COLOR: Record<LeaveType, string> = { casual: "#4f46e5", sick: "#ef4444", earned: "#10b981", unpaid: "#64748b", other: "#0ea5e9" };

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const balGridSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 1.5, mb: 3 };
const rowCardSx: SxProps<Theme> = { p: 2, border: "1px solid", borderRadius: 3, bgcolor: "#fff" };

function Balances({ data }: { data: BalanceData }) {
  const shown = TYPES.filter((t) => data.balances[t].quota !== 0);
  return (
    <Box sx={balGridSx}>
      {shown.map((t) => {
        const b = data.balances[t], unlimited = b.quota === null;
        return (
          <Card key={t} sx={{ p: 2, borderTop: `4px solid ${TYPE_COLOR[t]}` }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>{LEAVE_LABEL[t]} leave</Typography>
            <Typography sx={{ fontSize: 26, fontWeight: 800, lineHeight: 1.2 }}>{unlimited ? "Unlimited" : `${b.remaining} left`}</Typography>
            <Typography variant="caption" color="text.secondary">{unlimited ? `${b.used} taken in ${data.year}` : `${b.used} used${b.pending ? `, ${b.pending} pending` : ""} of ${b.quota} (${data.year})`}</Typography>
          </Card>
        );
      })}
    </Box>
  );
}

function ApplyDialog({ onClose, balance }: { onClose: () => void; balance?: BalanceData | null }) {
  const { today, invalidate, toast, holidays, workDays } = useData();
  const offered = TYPES.filter((t) => (balance ? balance.balances[t].quota !== 0 : t !== "earned"));
  const [f, setF] = useState({ type: (offered[0] ?? "casual") as string, from: today, to: today, reason: "" });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const hol = useMemo(() => new Set(holidays.map((h) => h.date)), [holidays]);
  const days = f.to >= f.from ? workingDaysBetween(f.from, f.to, workDays, hol) : 0;
  const bal = balance?.balances[f.type as LeaveType];
  const over = !!bal && bal.remaining !== null && days > bal.remaining;
  const send = async () => {
    if (busy) return;
    setBusy(true); setErr("");
    try { await post("/leaves", { ...f, reason: f.reason.trim() }); toast("Leave request sent to your manager"); invalidate(); onClose(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 800 }}>Apply for leave</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
          <TextField select label="Leave type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            {offered.map((t) => <MenuItem key={t} value={t}>{LEAVE_LABEL[t]}{balance && balance.balances[t].remaining !== null ? ` (${balance.balances[t].remaining} left)` : ""}</MenuItem>)}
          </TextField>
          <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
            <TextField type="date" label="From" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: f.to < e.target.value ? e.target.value : f.to })} InputLabelProps={{ shrink: true }} />
            <TextField type="date" label="To" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} InputLabelProps={{ shrink: true }} inputProps={{ min: f.from }} />
          </Box>
          {f.to >= f.from && <Typography variant="body2" color={over ? "error" : "text.secondary"}>{days > 0 ? `About ${days} working ${days === 1 ? "day" : "days"}` : "Weekends and company holidays only: no leave is needed"} (weekends and holidays are not counted){bal && bal.remaining !== null ? `. You have ${bal.remaining} ${LEAVE_LABEL[f.type].toLowerCase()} day${bal.remaining === 1 ? "" : "s"} left this year.` : ""}</Typography>}
          {over && <Alert severity="warning">This is more than your remaining balance. Choose fewer days or another leave type.</Alert>}
          <TextField label="Reason *" multiline minRows={3} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={busy || over || days === 0 || !f.reason.trim() || !f.from || !f.to || f.to < f.from} onClick={send}>Send request</Button>
      </DialogActions>
    </Dialog>
  );
}

// After approval a leave cannot be cancelled directly. The employee asks the manager to roll back all of it, or only some days.
function RollbackDialog({ leave, onClose }: { leave: Leave; onClose: () => void }) {
  const { today, invalidate, toast } = useData();
  const first = leave.from < today ? today : leave.from;
  const [f, setF] = useState({ from: first, to: leave.to, reason: "" });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const send = async () => {
    if (busy) return;
    setBusy(true); setErr("");
    try { await post(`/leaves/${leave._id}/rollback`, { ...f, reason: f.reason.trim() }); toast("Rollback request sent to your manager"); invalidate(); onClose(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 800 }}>Request a rollback</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
          <Alert severity="info">Your leave ({fmtShort(leave.from)} to {fmtShort(leave.to)}) is approved. Choose the days you want to give back, for example to work on a leave day. Your manager must approve this.</Alert>
          <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
            <TextField type="date" label="From" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: f.to < e.target.value ? e.target.value : f.to })} InputLabelProps={{ shrink: true }} inputProps={{ min: first, max: leave.to }} />
            <TextField type="date" label="To" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} InputLabelProps={{ shrink: true }} inputProps={{ min: f.from, max: leave.to }} />
          </Box>
          <TextField label="Reason *" multiline minRows={3} placeholder="For example: I want to work on this day" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose}>Close</Button>
        <Button variant="contained" disabled={busy || !f.reason.trim() || f.to < f.from} onClick={send}>Send rollback request</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function Leaves() {
  const { user } = useAuth();
  const { userById, invalidate, toast, today, holidays } = useData();
  const mgr = user?.role === "manager";
  const [sp] = useSearchParams();
  const hi = sp.get("leave");
  const q = useApi<Leave[]>("/leaves");
  const balQ = useApi<BalanceData>(mgr ? null : "/leaves/balance");
  const [apply, setApply] = useState(false), [rollback, setRollback] = useState<Leave | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({}), [busy, setBusy] = useState("");
  const hiRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { hiRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [hi, q.data]);
  const list = q.data ?? [];
  const waiting = list.filter((l) => l.status === "pending" || l.rollback?.status === "pending");
  const history = list.filter((l) => !waiting.includes(l));
  const upcomingHolidays = holidays.filter((h) => h.date >= today).slice(0, 6);

  const act = async (l: Leave, path: string, body: object, ok: string) => {
    setBusy(l._id);
    try { await post(`/leaves/${l._id}/${path}`, body); toast(ok); invalidate(); await q.reload(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(""); }
  };
  const note = (l: Leave) => (notes[l._id] ?? "").trim();
  // A plain render function (not a component) so rows are not remounted on each keystroke.
  const renderRow = (l: Leave) => {
    const u = userById(l.user), rb = l.rollback, rbPending = rb?.status === "pending";
    const canRollback = l.status === "approved" && l.to >= today && !rbPending;
    const rowSx: SxProps<Theme> = { ...rowCardSx, borderColor: hi === l._id ? "primary.main" : "#e8ebf3", boxShadow: hi === l._id ? "0 0 0 3px rgba(79,70,229,.2)" : "none" };
    return (
      <Box key={l._id} ref={hi === l._id ? hiRef : undefined} sx={rowSx}>
        <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap" }}>
          {mgr && <UserAvatar user={u} size={40} />}
          <Box sx={{ flex: 1, minWidth: 200 }}>
            {mgr && <Typography sx={{ fontWeight: 800 }}>{u?.name ?? "Team member"}</Typography>}
            <Typography sx={{ fontWeight: mgr ? 500 : 800 }}>{fmtDate(l.from)}{l.to !== l.from ? ` to ${fmtDate(l.to)}` : ""} · {l.days} working {l.days === 1 ? "day" : "days"}</Typography>
            <Typography variant="body2" color="text.secondary">{l.reason}</Typography>
            {l.decisionNote && <Typography variant="body2" sx={{ mt: 0.5 }}><b>Manager's note:</b> {l.decisionNote}</Typography>}
            {rb?.status && (
              <Alert severity={rb.status === "pending" ? "warning" : rb.status === "approved" ? "success" : "info"} sx={{ mt: 1 }}>
                Rollback {rb.status}: {fmtShort(rb.from)} to {fmtShort(rb.to)}. “{rb.reason}”{rb.note ? ` Manager: ${rb.note}` : ""}
              </Alert>
            )}
          </Box>
          <Chip size="small" label={LEAVE_LABEL[l.type] ?? l.type} />
          <Chip size="small" label={l.status} sx={{ textTransform: "capitalize", bgcolor: COLORS[l.status] + "22", color: COLORS[l.status], fontWeight: 700 }} />
        </Box>

        {mgr && (l.status === "pending" || rbPending) && (
          <Box sx={{ display: "flex", gap: 1, mt: 1.5, flexWrap: "wrap" }}>
            <TextField size="small" label="Note (optional)" value={notes[l._id] || ""} onChange={(e) => { const v = e.target.value; setNotes((p) => ({ ...p, [l._id]: v })); }} sx={{ flex: 1, minWidth: 180 }} />
            <Button color="error" disabled={busy === l._id} onClick={() => act(l, rbPending ? "rollback/decision" : "decision", { decision: "rejected", note: note(l) }, rbPending ? "Rollback rejected" : "Leave rejected")}>Reject</Button>
            <Button variant="contained" color="success" disabled={busy === l._id} onClick={() => act(l, rbPending ? "rollback/decision" : "decision", { decision: "approved", note: note(l) }, rbPending ? "Rollback approved" : "Leave approved")}>Approve</Button>
          </Box>
        )}

        {!mgr && (l.status === "pending" || l.status === "approved") && (
          <Box sx={{ mt: 1, display: "flex", gap: 1, flexWrap: "wrap" }}>
            {/* Cancel works while the request is pending, and is switched off once the leave is approved */}
            <Tooltip title={l.status === "approved" ? "An approved leave cannot be cancelled. Use 'Request rollback' instead." : "Cancel this request"}>
              <span>
                <Button size="small" color="warning" disabled={l.status !== "pending" || busy === l._id} onClick={() => { if (window.confirm("Cancel this leave request?")) act(l, "cancel", {}, "Leave cancelled"); }}>Cancel request</Button>
              </span>
            </Tooltip>
            {l.status === "approved" && (
              <Tooltip title={rbPending ? "Your rollback request is waiting for the manager" : l.to < today ? "This leave is already over" : "Give back all or some of the days, for example to work on a leave day"}>
                <span><Button size="small" variant="outlined" disabled={!canRollback} onClick={() => setRollback(l)}>{rbPending ? "Rollback pending" : "Request rollback"}</Button></span>
              </Tooltip>
            )}
          </Box>
        )}
      </Box>
    );
  };

  return (
    <>
      <PageHeader title={mgr ? "Leave requests" : "My leaves"} subtitle={mgr ? "Approve or reject requests and rollbacks. Approved leave shows on the attendance calendar." : "Apply for leave and follow the decision."}
        actions={!mgr ? <Button variant="contained" startIcon={<AddIcon />} onClick={() => setApply(true)}>Apply for leave</Button> : undefined} />
      <ErrorBar error={q.error || balQ.error} onRetry={() => { q.reload(); balQ.reload(); }} />
      {!mgr && balQ.data && <Balances data={balQ.data} />}
      {!mgr && balQ.loading && !balQ.data && <Loading show rows={1} />}
      <Loading show={q.loading && !q.data} />
      {q.data && list.length === 0 && <Card><Empty title="No leave requests yet" text={mgr ? "Requests from your team will appear here." : "Use Apply for leave when you need time off."} /></Card>}
      {waiting.length > 0 && <><Typography variant="h6" sx={{ mb: 1.2 }}>{mgr ? "Waiting for your decision" : "Waiting for a decision"} ({waiting.length})</Typography><Box sx={{ display: "grid", gap: 1.5, mb: 3 }}>{waiting.map(renderRow)}</Box></>}
      {history.length > 0 && <><Typography variant="h6" sx={{ mb: 1.2 }}>History</Typography><Box sx={{ display: "grid", gap: 1.5, mb: 3 }}>{history.map(renderRow)}</Box></>}
      {upcomingHolidays.length > 0 && (
        <Card>
          <Typography variant="h6" sx={{ mb: 1 }}>Upcoming company holidays</Typography>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>{upcomingHolidays.map((h) => <Chip key={h._id} label={`${fmtShort(h.date)} · ${h.name}`} sx={{ bgcolor: "#fff7ed", color: "#c2410c", fontWeight: 700 }} />)}</Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>Holidays are not counted as leave days.</Typography>
        </Card>
      )}
      {apply && <ApplyDialog onClose={() => setApply(false)} balance={balQ.data} />}
      {rollback && <RollbackDialog leave={rollback} onClose={() => setRollback(null)} />}
    </>
  );
}
