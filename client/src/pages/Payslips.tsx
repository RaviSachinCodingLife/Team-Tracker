import { useState } from "react";
import { Chip } from "@mui/material";
import { get } from "../lib/api";
import { fmtMoney, monthLabel } from "../lib/util";
import type { HrInfo, Payslip, User } from "../lib/types";
import { useApi, useData } from "../state/Data";
import PayslipView from "../components/PayslipView";
import { Box, Card, Empty, ErrorBar, Loading, PageHeader, Typography } from "../components/Common";

// Team members see only their own finalized payslips.
export default function Payslips() {
  const { toast } = useData();
  const q = useApi<Payslip[]>("/hr/my/payslips");
  const [open, setOpen] = useState<{ payslip: Payslip; user: User; hr: HrInfo | null } | null>(null);
  const show = async (p: Payslip) => { try { setOpen(await get(`/hr/my/payslips/${p._id}`)); } catch (e) { toast((e as Error).message, "error"); } };
  return (
    <>
      <PageHeader title="My payslips" subtitle="Your monthly payslips appear here once your manager finalizes payroll." />
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !q.data} />
      {q.data && q.data.length === 0 && <Card><Empty title="No payslips yet" text="They show up here after payroll is finalized for a month." /></Card>}
      <Box sx={{ display: "grid", gap: 1.5, maxWidth: 720 }}>
        {(q.data ?? []).map((p) => (
          <Card key={p._id} onClick={() => show(p)} sx={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 2, "&:hover": { boxShadow: "0 12px 28px rgba(79,70,229,.14)" } }}>
            <Box sx={{ flex: 1 }}><Typography sx={{ fontWeight: 800 }}>{monthLabel(p.month)}</Typography><Typography variant="body2" color="text.secondary">{p.presentDays} days present · {p.lopDays} loss of pay</Typography></Box>
            <Typography sx={{ fontWeight: 800, fontSize: 18 }}>{fmtMoney(p.net)}</Typography>
            <Chip size="small" label={p.status} color={p.status === "paid" ? "success" : "default"} sx={{ textTransform: "capitalize" }} />
          </Card>
        ))}
      </Box>
      {open && <PayslipView payslip={open.payslip} user={open.user} hr={open.hr} onClose={() => setOpen(null)} />}
    </>
  );
}
