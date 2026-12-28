import { useState } from "react";
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Tab, Table, TableBody, TableCell, TableHead, TableRow, Tabs, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import DeleteIcon from "@mui/icons-material/DeleteOutlineRounded";
import { del, get, post, put } from "../lib/api";
import { fmtDate, fmtMoney, fmtShort, LEAVE_LABEL, monthLabel } from "../lib/util";
import type { HrInfo, Holiday, LeaveType, Payslip, User } from "../lib/types";
import { useApi, useData } from "../state/Data";
import ExportMenu from "../components/ExportMenu";
import PayslipView from "../components/PayslipView";
import { Box, Card, Empty, ErrorBar, Loading, PageHeader, StatCard, Typography, UserAvatar } from "../components/Common";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const toolbarSx: SxProps<Theme> = { display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center", mb: 2 };
const gridSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: 2, mb: 2 };
const twoSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 };
const threeSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: { xs: "1fr 1fr", sm: "1fr 1fr 1fr" }, gap: 1.5 };

// ---------------- Overview ----------------
interface Overview { headcount: number; managers: number; leads: number; employees: number; byDepartment: { department: string; count: number }[]; newJoiners: { _id: string; name: string; joinedOn: string }[]; onLeaveToday: number; pendingApprovals: number; salariesSet: number; lastPayroll: { month: string; count: number; net: number; gross: number } | null }
function OverviewTab() {
  const q = useApi<Overview>("/hr/overview");
  const o = q.data;
  const max = Math.max(1, ...(o?.byDepartment.map((d) => d.count) ?? [1]));
  return (
    <>
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !o} />
      {o && (
        <>
          <Box sx={gridSx}>
            <StatCard label="People" value={o.headcount} color="#4f46e5" hint={`${o.managers} managers · ${o.leads} leads · ${o.employees} members`} />
            <StatCard label="On leave today" value={o.onLeaveToday} color="#3b82f6" />
            <StatCard label="Approvals waiting" value={o.pendingApprovals} color="#f59e0b" />
            <StatCard label="Salaries set up" value={`${o.salariesSet}/${o.headcount}`} color="#10b981" />
            <StatCard label={o.lastPayroll ? `Payroll ${monthLabel(o.lastPayroll.month)}` : "Payroll"} value={o.lastPayroll ? fmtMoney(o.lastPayroll.net) : "-"} color="#8b5cf6" hint={o.lastPayroll ? `${o.lastPayroll.count} payslips, net pay` : "Not run yet"} />
          </Box>
          <Box sx={twoSx}>
            <Card>
              <Typography variant="h6" sx={{ mb: 1.5 }}>People by department</Typography>
              {o.byDepartment.map((d) => (
                <Box key={d.department} sx={{ mb: 1.2 }}>
                  <Box sx={{ display: "flex", justifyContent: "space-between" }}><Typography variant="body2" sx={{ fontWeight: 600 }}>{d.department}</Typography><Typography variant="body2" color="text.secondary">{d.count}</Typography></Box>
                  <Box sx={{ height: 8, borderRadius: 4, bgcolor: "#e8ebf3", overflow: "hidden" }}><Box sx={{ width: `${(d.count / max) * 100}%`, height: "100%", background: "linear-gradient(90deg,#4f46e5,#06b6d4)" }} /></Box>
                </Box>
              ))}
            </Card>
            <Card>
              <Typography variant="h6" sx={{ mb: 1.5 }}>New joiners (last 30 days)</Typography>
              {o.newJoiners.length === 0 && <Typography variant="body2" color="text.secondary">No new joiners recently.</Typography>}
              {o.newJoiners.map((n) => <Box key={n._id} sx={{ display: "flex", justifyContent: "space-between", py: 0.6 }}><Typography variant="body2" sx={{ fontWeight: 600 }}>{n.name}</Typography><Typography variant="body2" color="text.secondary">{fmtShort(n.joinedOn)}</Typography></Box>)}
            </Card>
          </Box>
        </>
      )}
    </>
  );
}

// ---------------- People & salary ----------------
interface Row { user: User; hr: HrInfo | null }
function HrDialog({ userId, onClose }: { userId: string; onClose: () => void }) {
  const { toast, invalidate } = useData();
  const q = useApi<Row>(`/hr/employees/${userId}`);
  const [f, setF] = useState<null | { employeeCode: string; designation: string; employmentType: string; basic: string; hra: string; allowances: string; pf: string; tax: string; other: string; bankName: string; account: string; ifsc: string; pan: string; notes: string }>(null);
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const d = q.data;
  if (d && !f) {
    const h = d.hr, s = h?.salary;
    setF({ employeeCode: h?.employeeCode ?? "", designation: h?.designation || d.user.jobTitle || "", employmentType: h?.employmentType ?? "full-time", basic: String(s?.basic ?? 0), hra: String(s?.hra ?? 0), allowances: String(s?.allowances ?? 0), pf: String(s?.pf ?? 0), tax: String(s?.tax ?? 0), other: String(s?.other ?? 0), bankName: h?.bankName ?? "", account: h?.account ?? "", ifsc: h?.ifsc ?? "", pan: h?.pan ?? "", notes: h?.notes ?? "" });
  }
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => (p ? { ...p, [k]: e.target.value } : p));
  const save = async () => {
    if (!f || busy) return;
    setBusy(true); setErr("");
    try {
      await put(`/hr/employees/${userId}`, { employeeCode: f.employeeCode, designation: f.designation, employmentType: f.employmentType, salary: { basic: f.basic, hra: f.hra, allowances: f.allowances, pf: f.pf, tax: f.tax, other: f.other }, bankName: f.bankName, account: f.account, ifsc: f.ifsc, pan: f.pan, notes: f.notes });
      toast("HR details saved"); invalidate(); onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const gross = f ? (Number(f.basic) || 0) + (Number(f.hra) || 0) + (Number(f.allowances) || 0) : 0;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 800 }}>HR details: {d?.user.name ?? "..."}</DialogTitle>
      <DialogContent dividers>
        <ErrorBar error={q.error} onRetry={q.reload} />
        <Loading show={q.loading && !f} rows={4} />
        {f && (
          <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
            <Box sx={twoSx}>
              <TextField label="Employee ID" value={f.employeeCode} onChange={set("employeeCode")} placeholder="TX-001" />
              <TextField label="Designation" value={f.designation} onChange={set("designation")} />
            </Box>
            <TextField select label="Employment type" value={f.employmentType} onChange={set("employmentType")}>{["full-time", "part-time", "contract", "intern"].map((t) => <MenuItem key={t} value={t} sx={{ textTransform: "capitalize" }}>{t}</MenuItem>)}</TextField>
            <Typography sx={{ fontWeight: 800 }}>Monthly salary (₹)</Typography>
            <Box sx={threeSx}>
              <TextField type="number" label="Basic" value={f.basic} onChange={set("basic")} inputProps={{ min: 0 }} />
              <TextField type="number" label="HRA" value={f.hra} onChange={set("hra")} inputProps={{ min: 0 }} />
              <TextField type="number" label="Allowances" value={f.allowances} onChange={set("allowances")} inputProps={{ min: 0 }} />
              <TextField type="number" label="PF (deduction)" value={f.pf} onChange={set("pf")} inputProps={{ min: 0 }} />
              <TextField type="number" label="Tax (deduction)" value={f.tax} onChange={set("tax")} inputProps={{ min: 0 }} />
              <TextField type="number" label="Other deduction" value={f.other} onChange={set("other")} inputProps={{ min: 0 }} />
            </Box>
            <Alert severity="info">Gross monthly salary: <b>{fmtMoney(gross)}</b>. Unpaid leave and absent days reduce it automatically when payroll is generated.</Alert>
            <Typography sx={{ fontWeight: 800 }}>Bank and tax details</Typography>
            <Box sx={twoSx}>
              <TextField label="Bank name" value={f.bankName} onChange={set("bankName")} />
              <TextField label="IFSC" value={f.ifsc} onChange={set("ifsc")} />
              <TextField label="Account number" value={f.account} onChange={set("account")} helperText="Stored encrypted. Shown masked in lists." />
              <TextField label="PAN" value={f.pan} onChange={set("pan")} helperText="Stored encrypted." />
            </Box>
            <TextField label="Notes (private to managers)" multiline minRows={2} value={f.notes} onChange={set("notes")} />
            {err && <Alert severity="error">{err}</Alert>}
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ p: 2 }}><Button onClick={onClose}>Cancel</Button><Button variant="contained" disabled={busy || !f} onClick={save}>Save</Button></DialogActions>
    </Dialog>
  );
}
function PeopleTab() {
  const q = useApi<Row[]>("/hr/employees");
  const [edit, setEdit] = useState<string | null>(null);
  return (
    <>
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !q.data} rows={5} />
      <Card sx={{ p: 0, overflow: "hidden" }}>
        <Box className="hscroll">
          <Table size="small">
            <TableHead><TableRow><TableCell>Person</TableCell><TableCell>ID</TableCell><TableCell>Designation</TableCell><TableCell align="right">Monthly gross</TableCell><TableCell>Account</TableCell><TableCell /></TableRow></TableHead>
            <TableBody>
              {(q.data ?? []).map(({ user: u, hr }) => (
                <TableRow key={u._id} hover>
                  <TableCell><Box sx={{ display: "flex", alignItems: "center", gap: 1.2 }}><UserAvatar user={u} size={30} /><Box><Typography sx={{ fontWeight: 700, fontSize: 14 }}>{u.name}</Typography><Typography variant="caption" color="text.secondary">{u.department || u.email}</Typography></Box></Box></TableCell>
                  <TableCell>{hr?.employeeCode || "-"}</TableCell>
                  <TableCell>{hr?.designation || u.jobTitle || "-"}</TableCell>
                  <TableCell align="right">{hr && hr.gross > 0 ? fmtMoney(hr.gross) : <Chip size="small" color="warning" label="Not set" />}</TableCell>
                  <TableCell>{hr?.account || "-"}</TableCell>
                  <TableCell align="right"><Button size="small" onClick={() => setEdit(u._id)}>Edit</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      </Card>
      {edit && <HrDialog userId={edit} onClose={() => { setEdit(null); q.reload(); }} />}
    </>
  );
}

// ---------------- Payroll ----------------
type Slip = Payslip & { userInfo?: User };
const STATUS_COLOR: Record<string, "default" | "warning" | "success"> = { draft: "warning", finalized: "default", paid: "success" };
function AdjustDialog({ slip, onClose }: { slip: Slip; onClose: () => void }) {
  const { toast, invalidate } = useData();
  const [f, setF] = useState({ bonus: String(slip.bonus || 0), otherDeduction: String(slip.otherDeduction || 0), note: slip.note ?? "" });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); setErr(""); try { await put(`/hr/payslips/${slip._id}`, f); toast("Payslip updated"); invalidate(); onClose(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 800 }}>Adjust payslip: {slip.userInfo?.name}</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
          <TextField type="number" label="Bonus (₹)" value={f.bonus} onChange={(e) => setF({ ...f, bonus: e.target.value })} inputProps={{ min: 0 }} />
          <TextField type="number" label="Extra deduction (₹)" value={f.otherDeduction} onChange={(e) => setF({ ...f, otherDeduction: e.target.value })} inputProps={{ min: 0 }} />
          <TextField label="Note on the payslip" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} inputProps={{ maxLength: 300 }} />
          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}><Button onClick={onClose}>Cancel</Button><Button variant="contained" disabled={busy} onClick={save}>Save</Button></DialogActions>
    </Dialog>
  );
}
function PayrollTab() {
  const { today, toast, invalidate } = useData();
  const [month, setMonth] = useState(today.slice(0, 7));
  const q = useApi<{ month: string; payslips: Slip[]; totals: { gross: number; net: number; count: number } }>(`/hr/payroll?month=${month}`);
  const [busy, setBusy] = useState(""), [skipped, setSkipped] = useState<{ name: string; reason: string }[]>([]);
  const [adjust, setAdjust] = useState<Slip | null>(null), [view, setView] = useState<{ payslip: Payslip; user: User; hr: HrInfo | null } | null>(null);
  const generate = async () => {
    setBusy("gen");
    try { const r = await post<{ generated: number; skipped: { name: string; reason: string }[] }>("/hr/payroll/generate", { month }); setSkipped(r.skipped); toast(`${r.generated} payslip${r.generated === 1 ? "" : "s"} generated`); invalidate(); await q.reload(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(""); }
  };
  const status = async (s: Slip, action: string, msg: string) => {
    if (action === "reopen" && !window.confirm("Reopen this payslip as a draft? The employee will no longer see it.")) return;
    setBusy(s._id);
    try { await post(`/hr/payslips/${s._id}/status`, { action }); toast(msg); invalidate(); await q.reload(); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(""); }
  };
  const open = async (s: Slip) => { try { setView(await get(`/hr/payslips/${s._id}`)); } catch (e) { toast((e as Error).message, "error"); } };
  const data = q.data;
  return (
    <>
      <Box sx={toolbarSx}>
        <TextField type="month" label="Month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: today.slice(0, 7) }} sx={{ bgcolor: "#fff", borderRadius: 2 }} />
        <Button variant="contained" onClick={generate} disabled={busy === "gen"}>{data && data.payslips.length ? "Refresh drafts" : "Generate payroll"}</Button>
        <Box sx={{ flex: 1 }} />
        <ExportMenu path={`/export/payroll?month=${month}`} label="Export payroll" disabled={!data?.payslips.length} />
      </Box>
      <Alert severity="info" sx={{ mb: 2 }}>Pay is worked out from attendance: working days minus holidays, then unpaid leave and absent days are deducted (loss of pay). Check the drafts, add bonuses if any, then finalize so people can see their payslip.</Alert>
      {skipped.length > 0 && <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setSkipped([])}>Skipped: {skipped.map((s) => `${s.name} (${s.reason})`).join(", ")}</Alert>}
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !data} rows={5} />
      {data && data.payslips.length === 0 && <Card><Empty title={`No payslips for ${monthLabel(month)}`} text="Set salaries under People and salary, then press Generate payroll." /></Card>}
      {data && data.payslips.length > 0 && (
        <Card sx={{ p: 0, overflow: "hidden" }}>
          <Box className="hscroll">
            <Table size="small">
              <TableHead><TableRow><TableCell>Employee</TableCell><TableCell align="center">Present / working</TableCell><TableCell align="center">LOP days</TableCell><TableCell align="right">Gross</TableCell><TableCell align="right">Deductions</TableCell><TableCell align="right">Bonus</TableCell><TableCell align="right">Net pay</TableCell><TableCell>Status</TableCell><TableCell /></TableRow></TableHead>
              <TableBody>
                {data.payslips.map((s) => (
                  <TableRow key={s._id} hover>
                    <TableCell><Typography sx={{ fontWeight: 700, fontSize: 14 }}>{s.userInfo?.name ?? "-"}</Typography></TableCell>
                    <TableCell align="center">{s.presentDays + s.paidLeaveDays} / {s.workingDays}</TableCell>
                    <TableCell align="center" sx={{ color: s.lopDays ? "error.main" : undefined, fontWeight: s.lopDays ? 700 : 400 }}>{s.lopDays}</TableCell>
                    <TableCell align="right">{fmtMoney(s.gross)}</TableCell>
                    <TableCell align="right">{fmtMoney(s.lopAmount + s.pf + s.tax + s.otherFixed + (s.otherDeduction || 0))}</TableCell>
                    <TableCell align="right">{s.bonus ? fmtMoney(s.bonus) : "-"}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{fmtMoney(s.net)}</TableCell>
                    <TableCell><Chip size="small" label={s.status} color={STATUS_COLOR[s.status]} sx={{ textTransform: "capitalize" }} /></TableCell>
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      <Button size="small" onClick={() => open(s)}>View</Button>
                      {s.status === "draft" && <><Button size="small" onClick={() => setAdjust(s)}>Adjust</Button><Button size="small" variant="contained" disabled={busy === s._id} onClick={() => status(s, "finalize", "Payslip finalized. The employee was notified.")}>Finalize</Button></>}
                      {s.status === "finalized" && <><Button size="small" variant="contained" color="success" disabled={busy === s._id} onClick={() => status(s, "paid", "Marked as paid")}>Mark paid</Button><Button size="small" onClick={() => status(s, "reopen", "Reopened as draft")}>Reopen</Button></>}
                      {s.status === "paid" && <Button size="small" onClick={() => status(s, "reopen", "Reopened as draft")}>Reopen</Button>}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow><TableCell sx={{ fontWeight: 800 }}>Total ({data.totals.count})</TableCell><TableCell /><TableCell /><TableCell align="right" sx={{ fontWeight: 800 }}>{fmtMoney(data.totals.gross)}</TableCell><TableCell /><TableCell /><TableCell align="right" sx={{ fontWeight: 800 }}>{fmtMoney(data.totals.net)}</TableCell><TableCell /><TableCell /></TableRow>
              </TableBody>
            </Table>
          </Box>
        </Card>
      )}
      {adjust && <AdjustDialog slip={adjust} onClose={() => { setAdjust(null); q.reload(); }} />}
      {view && <PayslipView payslip={view.payslip} user={view.user} hr={view.hr} onClose={() => setView(null)} />}
    </>
  );
}

// ---------------- Leave policy & holidays ----------------
function PolicyTab() {
  const { today, holidays, toast, invalidate } = useData();
  const policyQ = useApi<Record<LeaveType, number | null>>("/settings/policy");
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [h, setH] = useState({ date: "", name: "" }), [busy, setBusy] = useState(false);
  const policy = policyQ.data;
  const value = (t: string) => (draft && t in draft ? draft[t] : policy?.[t as LeaveType] === null || policy?.[t as LeaveType] === undefined ? "" : String(policy?.[t as LeaveType]));
  const saveP = async () => { setBusy(true); try { await put("/settings/policy", Object.fromEntries((["casual", "sick", "earned", "unpaid", "other"] as const).map((t) => [t, value(t)]))); toast("Leave policy saved"); setDraft(null); invalidate(); await policyQ.reload(); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); } };
  const addH = async () => { setBusy(true); try { await post("/settings/holidays", { date: h.date, name: h.name.trim() }); toast("Holiday added"); setH({ date: "", name: "" }); invalidate(); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); } };
  const delH = async (x: Holiday) => { if (!window.confirm(`Remove "${x.name}"?`)) return; try { await del(`/settings/holidays/${x._id}`); toast("Holiday removed"); invalidate(); } catch (e) { toast((e as Error).message, "error"); } };
  const year = today.slice(0, 4);
  return (
    <Box sx={twoSx}>
      <Card>
        <Typography variant="h6" sx={{ mb: 0.5 }}>Leave policy (days per year)</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Everyone gets these days each calendar year. Leave a box empty for unlimited, or 0 if that type is not offered.</Typography>
        <ErrorBar error={policyQ.error} onRetry={policyQ.reload} />
        <Box sx={threeSx}>
          {(["casual", "sick", "earned", "unpaid", "other"] as const).map((t) => <TextField key={t} type="number" label={`${LEAVE_LABEL[t]} leave`} value={value(t)} onChange={(e) => setDraft({ ...(draft ?? {}), [t]: e.target.value })} placeholder="Unlimited" inputProps={{ min: 0, max: 366 }} InputLabelProps={{ shrink: true }} />)}
        </Box>
        <Box sx={{ display: "flex", gap: 1, mt: 2, flexWrap: "wrap" }}>
          <Button variant="contained" onClick={saveP} disabled={busy || !draft}>Save policy</Button>
          <ExportMenu path={`/export/leaves?year=${year}`} label="Export balances" />
        </Box>
      </Card>
      <Card>
        <Typography variant="h6" sx={{ mb: 0.5 }}>Company holidays</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Holidays are not working days: nobody is marked absent and they are not counted as leave.</Typography>
        <Box sx={{ display: "flex", gap: 1, mb: 2, flexWrap: "wrap" }}>
          <TextField type="date" size="small" label="Date" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} InputLabelProps={{ shrink: true }} />
          <TextField size="small" label="Holiday name" value={h.name} onChange={(e) => setH({ ...h, name: e.target.value })} sx={{ flex: 1, minWidth: 150 }} inputProps={{ maxLength: 80 }} />
          <Button variant="contained" disabled={busy || !h.date || !h.name.trim()} onClick={addH}>Add</Button>
        </Box>
        {holidays.length === 0 && <Typography variant="body2" color="text.secondary">No holidays added yet.</Typography>}
        <Box sx={{ maxHeight: 340, overflowY: "auto" }}>
          {holidays.map((x) => (
            <Box key={x._id} sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.6, borderBottom: "1px solid #f1f3f9", opacity: x.date < today ? 0.55 : 1 }}>
              <Typography variant="body2" sx={{ width: 120, fontWeight: 700 }}>{fmtDate(x.date)}</Typography>
              <Typography variant="body2" sx={{ flex: 1 }}>{x.name}</Typography>
              <IconButton size="small" aria-label={`Remove ${x.name}`} onClick={() => delH(x)}><DeleteIcon fontSize="small" /></IconButton>
            </Box>
          ))}
        </Box>
      </Card>
    </Box>
  );
}

export default function Hrms() {
  const [tab, setTab] = useState(0);
  return (
    <>
      <PageHeader title="HRMS and payroll" subtitle="People records, salaries, payroll, leave policy and company holidays. Visible to managers only." />
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }} variant="scrollable" scrollButtons="auto">
        <Tab label="Overview" /><Tab label="People and salary" /><Tab label="Payroll" /><Tab label="Leave policy and holidays" />
      </Tabs>
      {tab === 0 && <OverviewTab />}
      {tab === 1 && <PeopleTab />}
      {tab === 2 && <PayrollTab />}
      {tab === 3 && <PolicyTab />}
    </>
  );
}
