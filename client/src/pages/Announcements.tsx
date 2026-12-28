import { useMemo, useState } from "react";
import { Alert, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import AddIcon from "@mui/icons-material/AddRounded";
import PushPinIcon from "@mui/icons-material/PushPinRounded";
import { del, post, put } from "../lib/api";
import { fmtAgo } from "../lib/util";
import type { Announcement } from "../lib/types";
import { useApi, useData } from "../state/Data";
import Mentions from "../components/Mentions";
import { Box, Card, Empty, ErrorBar, Loading, PageHeader, Typography, UserAvatar } from "../components/Common";

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const listSx: SxProps<Theme> = { display: "grid", gap: 2, maxWidth: 820 };
const headSx: SxProps<Theme> = { display: "flex", alignItems: "center", gap: 1.2, mb: 1, flexWrap: "wrap" };

function NewDialog({ onClose }: { onClose: () => void }) {
  const { users, invalidate, toast } = useData();
  const departments = useMemo(() => Array.from(new Set(users.map((u) => u.department).filter((d): d is string => !!d))).sort(), [users]);
  const [f, setF] = useState({ title: "", body: "", audience: "all", department: departments[0] ?? "", pinned: false });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const send = async () => {
    if (busy) return;
    setBusy(true); setErr("");
    try { await post("/announcements", { ...f, title: f.title.trim(), body: f.body.trim() }); toast("Announcement posted. Everyone targeted was notified."); invalidate(); onClose(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 800 }}>New announcement</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
          <TextField label="Title *" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} inputProps={{ maxLength: 150 }} autoFocus />
          <TextField label="Message * (use @Name to mention someone)" multiline minRows={4} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} inputProps={{ maxLength: 4000 }} />
          <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
            <TextField select label="Who sees it" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>
              <MenuItem value="all">Everyone (company-wide)</MenuItem>
              <MenuItem value="department" disabled={!departments.length}>One department</MenuItem>
            </TextField>
            {f.audience === "department" && <TextField select label="Department" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })}>{departments.map((d) => <MenuItem key={d} value={d}>{d}</MenuItem>)}</TextField>}
          </Box>
          <FormControlLabel control={<Checkbox checked={f.pinned} onChange={(e) => setF({ ...f, pinned: e.target.checked })} />} label="Pin to the top" />
          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}><Button onClick={onClose}>Cancel</Button><Button variant="contained" disabled={busy || !f.title.trim() || !f.body.trim() || (f.audience === "department" && !f.department)} onClick={send}>Post</Button></DialogActions>
    </Dialog>
  );
}

export default function Announcements() {
  const { isManager, userById, users, invalidate, toast } = useData();
  const q = useApi<Announcement[]>("/announcements");
  const [open, setOpen] = useState(false);
  const names = useMemo(() => users.map((u) => u.name), [users]);
  const pin = async (a: Announcement) => { try { await put(`/announcements/${a._id}`, { pinned: !a.pinned }); invalidate(); await q.reload(); } catch (e) { toast((e as Error).message, "error"); } };
  const remove = async (a: Announcement) => { if (!window.confirm(`Delete "${a.title}"?`)) return; try { await del(`/announcements/${a._id}`); toast("Announcement deleted"); invalidate(); await q.reload(); } catch (e) { toast((e as Error).message, "error"); } };
  return (
    <>
      <PageHeader title="Announcements" subtitle="Company-wide notices and department updates." actions={isManager ? <Button variant="contained" startIcon={<AddIcon />} onClick={() => setOpen(true)}>New announcement</Button> : undefined} />
      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !q.data} />
      {q.data && q.data.length === 0 && <Card><Empty title="No announcements yet" text={isManager ? "Post a notice to inform everyone at once." : "Notices from your manager will appear here."} /></Card>}
      <Box sx={listSx}>
        {(q.data ?? []).map((a) => {
          const author = userById(a.author);
          return (
            <Card key={a._id} sx={a.pinned ? { borderLeft: "5px solid #4f46e5" } : undefined}>
              <Box sx={headSx}>
                <UserAvatar user={author} size={34} />
                <Box sx={{ flex: 1, minWidth: 0 }}><Typography sx={{ fontWeight: 800 }}>{a.title}</Typography><Typography variant="caption" color="text.secondary">{author?.name ?? "Manager"} · {fmtAgo(a.at)}</Typography></Box>
                {a.pinned && <Chip size="small" color="primary" icon={<PushPinIcon />} label="Pinned" />}
                <Chip size="small" variant="outlined" label={a.audience === "all" ? "Everyone" : a.department} />
              </Box>
              <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}><Mentions text={a.body} names={names} /></Typography>
              {isManager && <Box sx={{ mt: 1.2 }}><Button size="small" onClick={() => pin(a)}>{a.pinned ? "Unpin" : "Pin"}</Button><Button size="small" color="error" onClick={() => remove(a)}>Delete</Button></Box>}
            </Card>
          );
        })}
      </Box>
      {open && <NewDialog onClose={() => { setOpen(false); q.reload(); }} />}
    </>
  );
}
