import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert, Badge, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, InputAdornment, MenuItem, Tab, Tabs, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import SendIcon from "@mui/icons-material/SendRounded";
import BackIcon from "@mui/icons-material/ArrowBackRounded";
import SearchIcon from "@mui/icons-material/SearchRounded";
import GroupAddIcon from "@mui/icons-material/GroupAddRounded";
import SettingsIcon from "@mui/icons-material/SettingsRounded";
import LockIcon from "@mui/icons-material/LockRounded";
import { Box } from "../components/Box";
import { BrandLoader, Empty, ErrorBar, PageHeader, SkeletonList, Typography, UserAvatar } from "../components/Common";
import { del, get, post, put } from "../lib/api";
import { fmtAgo, fmtTime } from "../lib/util";
import type { Conv, Group, GroupConv, Msg, User } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

const MAX = 10;
/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const searchSx: SxProps<Theme> = { p: 1.5 };
const headSx: SxProps<Theme> = { display: "flex", alignItems: "center", gap: 1.5, p: 1.5, borderBottom: "1px solid #e8ebf3" };
const inputRowSx: SxProps<Theme> = { display: "flex", gap: 1, p: 1.5, borderTop: "1px solid #e8ebf3", position: "relative" };
const suggestSx: SxProps<Theme> = { position: "absolute", left: 12, right: 12, bottom: "100%", bgcolor: "#fff", border: "1px solid #e8ebf3", borderRadius: 3, boxShadow: "0 12px 30px rgba(16,24,40,.15)", zIndex: 5, maxHeight: 220, overflowY: "auto" };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Writes "@Full Name" in blue so mentions stand out
function Mentions({ text, names }: { text: string; names: string[] }) {
  if (!names.length) return <>{text}</>;
  const re = new RegExp(`(@(?:${names.map(esc).join("|")}))`, "gi");
  return <>{text.split(re).map((p, i) => (i % 2 ? <span key={i} className="mention">{p}</span> : <span key={i}>{p}</span>))}</>;
}

function GroupDialog({ group, onClose, onDone }: { group?: Group; onClose: () => void; onDone: (g?: Group, removed?: boolean) => void }) {
  const { user } = useAuth();
  const { users, projects, userById, toast, invalidate } = useData();
  const isMgr = user?.role === "manager";
  const creator = !group || group.createdBy === user?._id;
  const people = users.filter((u) => u.active && u._id !== user?._id && (isMgr || u.role !== "manager"));
  const [name, setName] = useState(group?.name ?? "");
  const [project, setProject] = useState(group?.project ?? "");
  const [sel, setSel] = useState<string[]>(group ? group.members.filter((m) => m !== user?._id) : []);
  const [q, setQ] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const shown = people.filter((u) => u.name.toLowerCase().includes(q.toLowerCase()));
  const full = sel.length + 1 >= MAX;
  const toggle = (id: string) => setSel((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length + 1 >= MAX ? p : [...p, id]));
  const save = async () => {
    if (busy) return;
    setBusy(true); setErr("");
    try {
      const g = group ? await put<Group>(`/chat/groups/${group._id}`, { name, members: sel }) : await post<Group>("/chat/groups", { name, members: sel, project: project || undefined });
      toast(group ? "Group updated" : "Group created"); invalidate(); onDone(g);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const leave = async () => {
    if (!group || !window.confirm("Leave this group?")) return;
    try { await post(`/chat/groups/${group._id}/leave`); toast("You left the group"); invalidate(); onDone(undefined, true); } catch (e) { setErr((e as Error).message); }
  };
  const remove = async () => {
    if (!group || !window.confirm("Delete this group and all its messages for everyone?")) return;
    try { await del(`/chat/groups/${group._id}`); toast("Group deleted"); invalidate(); onDone(undefined, true); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 800 }}>{group ? (creator ? "Group settings" : group.name) : "New group"}</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
          {creator ? <TextField label="Group name *" value={name} onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 60 }} autoFocus /> : <Typography variant="body2" color="text.secondary">Members: {group?.members.map((m) => userById(m)?.name ?? "Someone").join(", ")}</Typography>}
          {!group && projects.length > 0 && (
            <TextField select label="Project (optional)" value={project} onChange={(e) => setProject(e.target.value)} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}>
              <MenuItem value="">No project</MenuItem>
              {projects.map((p) => <MenuItem key={p._id} value={p._id}>{p.name}</MenuItem>)}
            </TextField>
          )}
          {creator && (
            <>
              <Box>
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
                  <Typography sx={{ fontWeight: 700 }}>Members</Typography>
                  <Chip size="small" color={full ? "warning" : "default"} label={`${sel.length + 1} / ${MAX} (including you)`} />
                </Box>
                <TextField fullWidth placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} sx={{ mb: 1 }} />
                <Box sx={{ maxHeight: 240, overflowY: "auto", border: "1px solid #e8ebf3", borderRadius: 2, p: 0.5 }}>
                  {shown.map((u) => (
                    <FormControlLabel key={u._id} sx={{ display: "flex", m: 0, px: 1 }} disabled={!sel.includes(u._id) && full}
                      control={<Checkbox checked={sel.includes(u._id)} onChange={() => toggle(u._id)} />}
                      label={<Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.3 }}><UserAvatar user={u} size={26} /><Typography variant="body2">{u.name}</Typography></Box>} />
                  ))}
                  {shown.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>No one found.</Typography>}
                </Box>
                {full && <Typography variant="caption" color="warning.main">A group can have at most {MAX} members.</Typography>}
              </Box>
              {!isMgr && <Alert severity="info" icon={<LockIcon fontSize="small" />}>Groups you create are private to the team. Managers cannot be added and cannot read them.</Alert>}
            </>
          )}
          {err && <Alert severity="error">{err}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2, justifyContent: "space-between" }}>
        <Box>{group && <Button color="warning" onClick={leave}>Leave</Button>}{group && creator && <Button color="error" onClick={remove}>Delete group</Button>}</Box>
        <Box><Button onClick={onClose}>Close</Button>{creator && <Button variant="contained" disabled={busy || !name.trim() || sel.length === 0} onClick={save}>{group ? "Save" : "Create group"}</Button>}</Box>
      </DialogActions>
    </Dialog>
  );
}

export default function Chat() {
  const { user } = useAuth();
  const { on, online, invalidate, userById } = useData();
  const [sp, setSp] = useSearchParams();
  const selUser = sp.get("user"), selGroup = sp.get("group"), sel = selGroup || selUser;
  const conv = useApi<{ conversations: Conv[]; groups: GroupConv[] }>("/chat/conversations");
  const [tab, setTab] = useState(selGroup ? 1 : 0);
  const [msgs, setMsgs] = useState<Msg[]>([]), [group, setGroup] = useState<Group | null>(null), [threadLoading, setThreadLoading] = useState(false);
  const [text, setText] = useState(""), [err, setErr] = useState(""), [search, setSearch] = useState(""), [sending, setSending] = useState(false);
  const [dlg, setDlg] = useState<"new" | "edit" | null>(null);
  const end = useRef<HTMLDivElement | null>(null);
  const current = useRef(sel);
  current.current = sel; // lets a slow reply for a previous chat be ignored
  const isMgr = user?.role === "manager";

  const loadThread = useCallback(async (quiet = false) => {
    if (!sel) return;
    if (!quiet) setThreadLoading(true);
    try {
      if (selGroup) { const r = await get<{ group: Group; messages: Msg[] }>(`/chat/groups/${selGroup}`); if (current.current !== sel) return; setMsgs(r.messages); setGroup(r.group); }
      else { const r = await get<Msg[]>(`/chat/${selUser}`); if (current.current !== sel) return; setMsgs(r); setGroup(null); }
      setErr(""); invalidate();
    } catch (e) { if (current.current === sel) setErr((e as Error).message); }
    finally { if (current.current === sel) setThreadLoading(false); }
  }, [sel, selGroup, selUser]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setMsgs([]); setGroup(null); setText(""); loadThread(); }, [loadThread]);
  useEffect(() => on("message", (m: Msg) => {
    conv.reload();
    if (!sel) return;
    const mine = selGroup ? m.group === selGroup : !m.group && (m.from === selUser || m.to === selUser);
    if (!mine) return;
    if (m.from !== user?._id) loadThread(true); else setMsgs((p) => (p.some((x) => x._id === m._id) ? p : [...p, m]));
  }), [on, sel, selGroup, selUser, loadThread, user?._id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs.length, sel]);

  const people = (conv.data?.conversations ?? []).filter((c) => c.user.name.toLowerCase().includes(search.toLowerCase()));
  const groups = (conv.data?.groups ?? []).filter((g) => g.group.name.toLowerCase().includes(search.toLowerCase()));
  const otherUser = conv.data?.conversations.find((c) => c.user._id === selUser)?.user;
  const memberUsers: User[] = useMemo(() => (group ? group.members.map((m) => userById(m)).filter((u): u is User => !!u) : otherUser ? [otherUser] : []), [group, otherUser, userById]);
  const mentionable = memberUsers.filter((u) => u._id !== user?._id);
  const allNames = memberUsers.map((u) => u.name);
  const peopleUnread = (conv.data?.conversations ?? []).reduce((a, c) => a + c.unread, 0), groupUnread = (conv.data?.groups ?? []).reduce((a, g) => a + g.unread, 0);

  // @mention suggestions
  const m = /@([^@\n]{0,30})$/.exec(text);
  const suggestions = m ? mentionable.filter((u) => u.name.toLowerCase().includes(m[1].toLowerCase())).slice(0, 6) : [];
  const insert = (u: User) => setText(text.replace(/@([^@\n]{0,30})$/, `@${u.name} `));

  const send = async () => {
    const t = text.trim(); if (!t || !sel || sending) return;
    setSending(true);
    try {
      const r = selGroup ? await post<Msg>(`/chat/groups/${selGroup}/messages`, { text: t }) : await post<Msg>(`/chat/${selUser}`, { text: t });
      if (current.current !== sel) return;
      setText(""); setMsgs((p) => (p.some((x) => x._id === r._id) ? p : [...p, r])); conv.reload();
    } catch (e) { setErr((e as Error).message); } finally { setSending(false); }
  };
  const title = selGroup ? group?.name ?? "Group" : otherUser?.name ?? "";
  const open = (k: "user" | "group", id: string) => setSp({ [k]: id }, { replace: true });

  return (
    <>
      <PageHeader title="Chat" subtitle="Message anyone, or make a group of up to 10 people." />
      {!isMgr && (
        <Alert severity="info" icon={<LockIcon fontSize="small" />} sx={{ mb: 1.5 }}>
          Your chats with colleagues and your groups are private. Managers cannot read them. Only managers can see messages sent directly to them.
        </Alert>
      )}
      <ErrorBar error={conv.error || err} onRetry={() => { conv.reload(); loadThread(); }} />
      <div className={"chat" + (sel ? " thread-open" : "")}>
        <div className="chat-list">
          <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="fullWidth">
            <Tab label={<Badge color="primary" badgeContent={peopleUnread} max={99}>People</Badge>} />
            <Tab label={<Badge color="primary" badgeContent={groupUnread} max={99}>Groups</Badge>} />
          </Tabs>
          <Box sx={searchSx}><TextField fullWidth placeholder={tab === 0 ? "Search people" : "Search groups"} value={search} onChange={(e) => setSearch(e.target.value)} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} /></Box>
          {tab === 1 && <Box sx={{ px: 1.5, pb: 1 }}><Button fullWidth variant="outlined" startIcon={<GroupAddIcon />} onClick={() => setDlg("new")}>New group</Button></Box>}
          {conv.loading && !conv.data && <Box sx={{ p: 1.5 }}><SkeletonList rows={6} height={56} /></Box>}
          {tab === 0 && people.map((c) => (
            <div key={c.user._id} className={"chat-item" + (selUser === c.user._id ? " on" : "")} onClick={() => open("user", c.user._id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && open("user", c.user._id)}>
              <Badge overlap="circular" variant="dot" color="success" invisible={!online.has(c.user._id)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}><UserAvatar user={c.user} size={44} /></Badge>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}><Typography sx={{ fontWeight: c.unread ? 800 : 600 }} noWrap>{c.user.name}</Typography>{c.last && <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>{fmtAgo(c.last.at)}</Typography>}</Box>
                <Typography variant="body2" color="text.secondary" noWrap sx={{ fontWeight: c.unread ? 700 : 400 }}>{c.last ? (c.last.from === user?._id ? "You: " : "") + c.last.text : c.user.jobTitle || "Say hello"}</Typography>
              </Box>
              {c.unread > 0 && <Badge badgeContent={c.unread} color="primary" />}
            </div>
          ))}
          {tab === 1 && groups.map((g) => (
            <div key={g.group._id} className={"chat-item" + (selGroup === g.group._id ? " on" : "")} onClick={() => open("group", g.group._id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && open("group", g.group._id)}>
              <Box sx={{ width: 44, height: 44, borderRadius: "50%", bgcolor: "#e0e7ff", color: "#4338ca", display: "grid", placeItems: "center", fontWeight: 800, flex: "none" }}>{g.group.name.slice(0, 2).toUpperCase()}</Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}><Typography sx={{ fontWeight: g.unread ? 800 : 600 }} noWrap>{g.group.name}</Typography>{g.last && <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>{fmtAgo(g.last.at)}</Typography>}</Box>
                <Typography variant="body2" color="text.secondary" noWrap sx={{ fontWeight: g.unread ? 700 : 400 }}>{g.last ? `${g.last.from === user?._id ? "You" : userById(g.last.from)?.name?.split(" ")[0] ?? "Someone"}: ${g.last.text}` : `${g.group.members.length} members`}</Typography>
              </Box>
              {g.unread > 0 && <Badge badgeContent={g.unread} color="primary" />}
            </div>
          ))}
          {tab === 0 && conv.data && people.length === 0 && <Empty title="No one found" />}
          {tab === 1 && conv.data && groups.length === 0 && <Empty title="No groups yet" text="Create a group for a project or a team (up to 10 people)." />}
        </div>

        <div className="chat-thread">
          {!sel || (!otherUser && !selGroup) ? (
            <Box sx={{ m: "auto", textAlign: "center", color: "text.secondary", p: 3 }}>
              <Typography sx={{ fontWeight: 700, color: "text.primary" }}>Select a person or group to start chatting</Typography>
              <Typography variant="body2">Messages are delivered instantly. Type @ to mention someone.</Typography>
            </Box>
          ) : (
            <>
              <Box sx={headSx}>
                <IconButton sx={{ display: { md: "none" } }} onClick={() => setSp({}, { replace: true })} aria-label="Back"><BackIcon /></IconButton>
                {selGroup ? <Box sx={{ width: 40, height: 40, borderRadius: "50%", bgcolor: "#e0e7ff", color: "#4338ca", display: "grid", placeItems: "center", fontWeight: 800 }}>{title.slice(0, 2).toUpperCase()}</Box> : <UserAvatar user={otherUser} size={40} />}
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 800 }} noWrap>{title}</Typography>
                  <Typography variant="caption" color={!selGroup && otherUser && online.has(otherUser._id) ? "success.main" : "text.secondary"} noWrap sx={{ display: "block" }}>
                    {selGroup ? memberUsers.map((u) => u.name).join(", ") : otherUser && online.has(otherUser._id) ? "Online" : otherUser?.jobTitle || "Offline"}
                  </Typography>
                </Box>
                {selGroup && group && <IconButton aria-label="Group settings" onClick={() => setDlg("edit")}><SettingsIcon /></IconButton>}
              </Box>
              <div className="chat-msgs">
                {threadLoading && msgs.length === 0 && <Box sx={{ m: "auto" }}><BrandLoader label="Loading messages..." /></Box>}
                {!threadLoading && msgs.length === 0 && <Typography color="text.secondary" sx={{ m: "auto" }}>No messages yet. Say hello!</Typography>}
                {msgs.map((x) => {
                  const mine = x.from === user?._id;
                  return (
                    <div key={x._id} className={"bub " + (mine ? "me" : "you")}>
                      {selGroup && !mine && <b style={{ display: "block", fontSize: 12, color: "#4338ca", marginBottom: 2 }}>{userById(x.from)?.name ?? x.fromName ?? "Someone"}</b>}
                      <Mentions text={x.text} names={allNames} />
                      <small>{fmtTime(x.at)}</small>
                    </div>
                  );
                })}
                <div ref={end} />
              </div>
              <Box sx={inputRowSx}>
                {suggestions.length > 0 && (
                  <Box sx={suggestSx} role="listbox" aria-label="Mention someone">
                    {suggestions.map((u) => (
                      <Box key={u._id} role="option" aria-selected="false" tabIndex={0} onClick={() => insert(u)} onKeyDown={(e: React.KeyboardEvent) => e.key === "Enter" && insert(u)} sx={{ display: "flex", alignItems: "center", gap: 1, p: 1, cursor: "pointer", "&:hover": { bgcolor: "#f5f6ff" } }}>
                        <UserAvatar user={u} size={26} /><Typography variant="body2" sx={{ fontWeight: 600 }}>{u.name}</Typography>
                      </Box>
                    ))}
                  </Box>
                )}
                <TextField fullWidth multiline maxRows={4} placeholder={selGroup ? "Type a message. Use @ to mention" : "Type a message"} value={text} onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (suggestions.length) insert(suggestions[0]); else send(); } }} inputProps={{ maxLength: 2000 }} />
                <Button variant="contained" onClick={send} disabled={!text.trim() || sending} endIcon={<SendIcon />}>Send</Button>
              </Box>
            </>
          )}
        </div>
      </div>
      {dlg === "new" && <GroupDialog onClose={() => setDlg(null)} onDone={(g) => { setDlg(null); conv.reload(); if (g) { setTab(1); open("group", g._id); } }} />}
      {dlg === "edit" && group && <GroupDialog group={group} onClose={() => setDlg(null)} onDone={(g, removed) => { setDlg(null); conv.reload(); if (removed) setSp({}, { replace: true }); else if (g) loadThread(true); }} />}
    </>
  );
}
