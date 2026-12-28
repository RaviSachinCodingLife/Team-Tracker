import { Box } from "../components/Box";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, Chip, FormControlLabel, InputAdornment, Switch, TextField } from "@mui/material";
import AddIcon from "@mui/icons-material/AddRounded";
import SearchIcon from "@mui/icons-material/SearchRounded";
import { Card, Empty, PageHeader, Typography, UserAvatar } from "../components/Common";
import MemberDialog from "../components/MemberDialog";
import UserForm, { CredentialsDialog } from "../components/UserForm";
import { ROLE_LABEL } from "../lib/util";
import { useAuth } from "../state/Auth";
import { useData } from "../state/Data";

export default function Team() {
  const { user } = useAuth();
  const { users, online } = useData();
  const mgr = user?.role === "manager";
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(""), [dept, setDept] = useState("All"), [inactive, setInactive] = useState(false);
  const [adding, setAdding] = useState(false), [creds, setCreds] = useState<{ email: string; password: string } | null>(null);
  const member = sp.get("member");

  const visible = useMemo(() => users.filter((u) => inactive || u.active), [users, inactive]);
  const depts = useMemo(() => ["All", ...(Array.from(new Set(visible.map((u) => u.department).filter(Boolean))) as string[])], [visible]);
  // If the chosen department disappears (e.g. "Show deactivated" turned off), fall back to All instead of showing nothing.
  const activeDept = depts.includes(dept) ? dept : "All";
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return visible.filter((u) => (activeDept === "All" || u.department === activeDept) && [u.name, u.jobTitle, u.department, u.email, ...(u.skills ?? [])].filter(Boolean).join(" ").toLowerCase().includes(s));
  }, [visible, activeDept, q]);

  return (
    <>
      <PageHeader title={mgr ? "Team" : "Team directory"} subtitle={`${visible.filter((u) => u.active).length} people${mgr ? ". Click a person to see their profile, report and actions." : ""}`}
        actions={mgr ? <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAdding(true)}>Add member</Button> : undefined} />
      <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", mb: 2, alignItems: "center" }}>
        <TextField placeholder="Search by name, role, skill" value={q} onChange={(e) => setQ(e.target.value)} sx={{ minWidth: 260, bgcolor: "#fff", borderRadius: 2 }} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} />
        <Box sx={{ display: "flex", gap: 0.8, flexWrap: "wrap" }}>{depts.map((d) => <Chip key={d} label={d} clickable onClick={() => setDept(d)} color={activeDept === d ? "primary" : "default"} variant={activeDept === d ? "filled" : "outlined"} />)}</Box>
        {mgr && <FormControlLabel control={<Switch checked={inactive} onChange={(e) => setInactive(e.target.checked)} />} label="Show deactivated" />}
      </Box>
      {users.length === 0 && <Empty title="Loading team..." />}
      <Box className="grid g3">
        {shown.map((u) => (
          <Card key={u._id} onClick={() => setSp({ member: u._id }, { replace: true })} sx={{ cursor: "pointer", opacity: u.active ? 1 : 0.6, transition: "transform .15s, box-shadow .15s", "&:hover": { transform: "translateY(-3px)", boxShadow: "0 14px 30px rgba(79,70,229,.15)" } }}>
            <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}>
              <Box sx={{ position: "relative" }}><UserAvatar user={u} size={58} />{online.has(u._id) && <Box sx={{ position: "absolute", right: 0, bottom: 0, width: 14, height: 14, borderRadius: 7, bgcolor: "#10b981", border: "2px solid #fff" }} />}</Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 800 }} noWrap>{u.name}</Typography>
                <Typography variant="body2" color="text.secondary" noWrap>{u.jobTitle || ROLE_LABEL[u.role]}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>{[u.department, u.location].filter(Boolean).join(" · ")}</Typography>
              </Box>
            </Box>
            {(u.skills ?? []).length > 0 && <Box sx={{ display: "flex", gap: 0.6, flexWrap: "wrap", mt: 1.5 }}>{(u.skills ?? []).slice(0, 4).map((s) => <Chip key={s} size="small" label={s} variant="outlined" />)}</Box>}
            {!u.active && <Chip size="small" color="error" label="Deactivated" sx={{ mt: 1 }} />}
          </Card>
        ))}
      </Box>
      {users.length > 0 && shown.length === 0 && <Empty title="No one matches that search" />}
      {member && <MemberDialog userId={member} onClose={() => setSp({}, { replace: true })} />}
      {adding && <UserForm onClose={(r) => { setAdding(false); if (r?.tempPassword) setCreds({ email: r.user.email, password: r.tempPassword }); }} />}
      {creds && <CredentialsDialog {...creds} onClose={() => setCreds(null)} />}
    </>
  );
}
