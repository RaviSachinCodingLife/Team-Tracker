import { useState } from "react";
import { Chip, MenuItem, Table, TableBody, TableCell, TableHead, TableRow, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { Box, Card, Empty, ErrorBar, Loading, PageHeader, StatCard, Typography, UserAvatar } from "../components/Common";
import ExportMenu from "../components/ExportMenu";
import { RangePicker, useRange } from "../components/MemberReport";
import { fmtDate, fmtMinutes } from "../lib/util";
import type { OvertimeData } from "../lib/types";
import { useApi, useData } from "../state/Data";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const toolbarSx: SxProps<Theme> = { display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center", mb: 2 };
const statsSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))", gap: 2, mb: 2 };
const twoSx: SxProps<Theme> = { display: "grid", gridTemplateColumns: { xs: "1fr", lg: "1fr 1.7fr" }, gap: 2, alignItems: "start" };

// Overtime section: managers only. Lists everyone who logged more than the expected hours, by person and by day.
export default function Overtime() {
  const { employees } = useData();
  const range = useRange();
  const [who, setWho] = useState("all");
  const q = useApi<OvertimeData>(`/reports/overtime?from=${range.from}&to=${range.to}${who !== "all" ? `&user=${who}` : ""}`);
  const d = q.data;
  const expected = d ? fmtMinutes(d.workMinutes) : "8h 00m";
  return (
    <>
      <PageHeader title="Overtime" subtitle={`People who logged more than ${expected} in a day. Only managers can see this page.`}
        actions={<ExportMenu path={`/export/overtime?from=${range.from}&to=${range.to}${who !== "all" ? `&user=${who}` : ""}`} label="Export overtime" disabled={!d?.rows.length} />} />
      <Box sx={toolbarSx}>
        <RangePicker preset={range.preset} setPreset={range.setPreset} />
        <TextField select size="small" value={who} onChange={(e) => setWho(e.target.value)} sx={{ minWidth: 200, bgcolor: "#fff", borderRadius: 2 }} aria-label="Employee">
          <MenuItem value="all">Everyone</MenuItem>
          {employees.map((u) => <MenuItem key={u._id} value={u._id}>{u.name}</MenuItem>)}
        </TextField>
      </Box>
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !d} rows={4} />
      {d && (
        <>
          <Box sx={statsSx}>
            <StatCard label="Extra hours" value={fmtMinutes(d.totalExtraMinutes)} color="#f97316" hint={`${fmtDate(d.from)} to ${fmtDate(d.to)}`} />
            <StatCard label="People" value={d.byUser.length} color="#4f46e5" />
            <StatCard label="Overtime days" value={d.rows.length} color="#8b5cf6" />
          </Box>
          {d.rows.length === 0 && <Card><Empty title="No overtime in this period" text={`Nobody logged more than ${expected} in a day.`} /></Card>}
          {d.rows.length > 0 && (
            <Box sx={twoSx}>
              <Card sx={{ p: 0, overflow: "hidden" }}>
                <Box sx={{ p: 2 }}><Typography variant="h6">By person</Typography></Box>
                <Box className="hscroll">
                  <Table size="small">
                    <TableHead><TableRow><TableCell>Employee</TableCell><TableCell align="center">Days</TableCell><TableCell align="right">Extra time</TableCell></TableRow></TableHead>
                    <TableBody>
                      {d.byUser.map((x) => (
                        <TableRow key={x.user._id} hover>
                          <TableCell><Box sx={{ display: "flex", alignItems: "center", gap: 1.2 }}><UserAvatar user={x.user} size={30} /><Box><Typography sx={{ fontWeight: 700, fontSize: 14 }}>{x.user.name}</Typography><Typography variant="caption" color="text.secondary">{x.user.department || x.user.jobTitle}</Typography></Box></Box></TableCell>
                          <TableCell align="center">{x.days}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, color: "#c2410c" }}>{fmtMinutes(x.extraMinutes)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              </Card>
              <Card sx={{ p: 0, overflow: "hidden" }}>
                <Box sx={{ p: 2 }}><Typography variant="h6">Day by day</Typography></Box>
                <Box className="hscroll">
                  <Table size="small">
                    <TableHead><TableRow><TableCell>Employee</TableCell><TableCell>Date</TableCell><TableCell>Worked</TableCell><TableCell align="right">Total</TableCell><TableCell align="right">Extra</TableCell><TableCell>Notes</TableCell></TableRow></TableHead>
                    <TableBody>
                      {d.rows.map((r) => (
                        <TableRow key={r.user._id + r.date} hover>
                          <TableCell sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{r.user.name}</TableCell>
                          <TableCell sx={{ whiteSpace: "nowrap" }}>{fmtDate(r.date)}</TableCell>
                          <TableCell sx={{ whiteSpace: "nowrap" }}>{r.from} to {r.to}</TableCell>
                          <TableCell align="right">{fmtMinutes(r.totalMinutes)}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, color: "#c2410c" }}>+{fmtMinutes(r.extraMinutes)}</TableCell>
                          <TableCell>
                            <Box sx={{ display: "flex", gap: 0.6, flexWrap: "wrap" }}>
                              {r.approvedMinutes > 0 && <Chip size="small" color="success" label={`Approved ${fmtMinutes(r.approvedMinutes)}`} />}
                              {r.approvedMinutes === 0 && <Chip size="small" color="warning" variant="outlined" label="Not requested" />}
                              {r.nonWorkingDay && <Chip size="small" variant="outlined" label="Weekend / holiday" />}
                            </Box>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              </Card>
            </Box>
          )}
        </>
      )}
    </>
  );
}
