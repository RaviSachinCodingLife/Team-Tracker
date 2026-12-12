import { Box } from "../components/Box";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Autocomplete, Avatar, Badge, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, InputAdornment, TextField } from "@mui/material";
import SendIcon from "@mui/icons-material/SendRounded";
import BackIcon from "@mui/icons-material/ArrowBackRounded";
import SearchIcon from "@mui/icons-material/SearchRounded";
import GroupsIcon from "@mui/icons-material/GroupsRounded";
import AddIcon from "@mui/icons-material/AddRounded";
import EditIcon from "@mui/icons-material/EditRounded";
import { Empty, ErrorBar, PageHeader, Typography, UserAvatar } from "../components/Common";
import { del, get, post, put } from "../lib/api";
import { fmtAgo, fmtTime } from "../lib/util";
import type { ChatGroup, Msg, User } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

interface Conv { user: User; last: Msg | null; unread: number; online: boolean }
interface GConv { group: ChatGroup; last: Msg | null; unread: number }

// Create or edit a group chat (for example one per project).
function GroupDialog({ open, group, people, onClose, onDone }: { open: boolean; group: ChatGroup | null; people: User[]; onClose: () => void; onDone: (g: ChatGroup | null) => void }) {
  const { user } = useAuth();
  const { toast } = useData();
  const [name, setName] = useState(""), [picked, setPicked] = useState<User[]>([]), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setName(group?.name ?? ""); setErr("");
    setPicked(group ? people.filter((p) => group.members.includes(p._id)) : []);
  }, [open, group, people]);

  const save = async () => {
    setBusy(true); setErr("");
    try {
      const body = { name: name.trim(), members: picked.map((p) => p._id) };
      const g = group ? await put<ChatGroup>(`/chat/groups/${group._id}`, body) : await post<ChatGroup>("/chat/groups", body);
      toast(group ? "Group updated" : "Group created");
      onDone(g);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!group || !window.confirm(`Delete the group "${group.name}" and all its messages?`)) return;
    setBusy(true); setErr("");
    try { await del(`/chat/groups/${group._id}`); toast("Group deleted"); onDone(null); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 800 }}>{group ? "Edit group" : "New group chat"}</DialogTitle>
      <DialogContent dividers>
        <TextField fullWidth autoFocus label="Group name (for example a project name)" value={name} onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 60 }} sx={{ mb: 2, mt: 0.5 }} />
        <Autocomplete
          multiple
          options={people.filter((p) => p._id !== user?._id)}
          value={picked.filter((p) => p._id !== user?._id)}
          onChange={(_, v) => setPicked(v)}
          getOptionLabel={(p) => p.name}
          isOptionEqualToValue={(a, b) => a._id === b._id}
          renderInput={(params) => <TextField {...params} label="Members" placeholder={picked.length ? "" : "Search and add people"} />}
        />
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>You are added automatically. Everyone in the group can read and send messages.</Typography>
        {err && <Typography color="error" variant="body2" sx={{ mt: 1.5 }}>{err}</Typography>}
      </DialogContent>
      <DialogActions sx={{ justifyContent: "space-between", p: 2 }}>
        <Box>{group && <Button color="error" onClick={remove} disabled={busy}>Delete group</Button>}</Box>
        <Box sx={{ display: "flex", gap: 1 }}>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="contained" onClick={save} disabled={busy || !name.trim() || picked.filter((p) => p._id !== user?._id).length === 0}>{group ? "Save" : "Create group"}</Button>
        </Box>
      </DialogActions>
    </Dialog>
  );
}

export default function Chat() {
  const { user } = useAuth();
  const { on, online, invalidate, userById, toast } = useData();
  const [sp, setSp] = useSearchParams();
  const selUser = sp.get("user"), selGroup = sp.get("group");
  const sel = selGroup || selUser; // the open conversation (a group id or a person id)
  const conv = useApi<{ conversations: Conv[]; groups: GConv[] }>("/chat/conversations");
  const [msgs, setMsgs] = useState<Msg[]>([]), [text, setText] = useState(""), [err, setErr] = useState(""), [search, setSearch] = useState(""), [sending, setSending] = useState(false);
  const [dlg, setDlg] = useState<{ open: boolean; group: ChatGroup | null }>({ open: false, group: null });
  const end = useRef<HTMLDivElement | null>(null);

  const current = useRef(sel);
  current.current = sel; // lets a slow reply for a previous chat be ignored
  const threadPath = selGroup ? `/chat/groups/${selGroup}/messages` : selUser ? `/chat/${selUser}` : null;

  const loadThread = useCallback(async () => {
    if (!sel || !threadPath) return;
    try { const r = await get<Msg[]>(threadPath); if (current.current !== sel) return; setMsgs(r); setErr(""); invalidate(); } catch (e) { if (current.current === sel) setErr((e as Error).message); }
  }, [sel, threadPath]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setMsgs([]); setText(""); loadThread(); }, [loadThread]);
  useEffect(() => on("message", (m: Msg) => {
    if (!sel) return;
    const mine = selGroup ? m.group === selGroup : !m.group && (m.from === sel || m.to === sel);
    if (!mine) return;
    if (m.from !== user?._id) loadThread(); else setMsgs((p) => (p.some((x) => x._id === m._id) ? p : [...p, m]));
  }), [on, sel, selGroup, loadThread, user?._id]);
  // group created, renamed, changed or deleted by someone: refresh the list (and leave a group that no longer exists)
  useEffect(() => on("chat:group", (p: { id: string; deleted?: boolean }) => {
    conv.reload();
    if (p.deleted && p.id === current.current) setSp({}, { replace: true });
  }), [on]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs.length, sel]);

  const q = search.toLowerCase();
  const list = (conv.data?.conversations ?? []).filter((c) => c.user.name.toLowerCase().includes(q));
  const groups = (conv.data?.groups ?? []).filter((g) => g.group.name.toLowerCase().includes(q));
  const people = (conv.data?.conversations ?? []).map((c) => c.user);
  const other = conv.data?.conversations.find((c) => c.user._id === selUser)?.user;
  const grp = conv.data?.groups.find((g) => g.group._id === selGroup)?.group;
  const canManage = !!grp && (user?.role === "manager" || grp.createdBy === user?._id);
  const nameOf = (id: string) => (id === user?._id ? "You" : userById(id)?.name ?? people.find((p) => p._id === id)?.name ?? "Someone");

  const send = async () => {
    const t = text.trim(); if (!t || !sel || sending) return;
    setSending(true);
    try {
      const m = await post<Msg>(selGroup ? `/chat/groups/${selGroup}/messages` : `/chat/${selUser}`, { text: t });
      if (current.current !== (m.group || m.to)) return;
      setText(""); setMsgs((p) => (p.some((x) => x._id === m._id) ? p : [...p, m]));
    } catch (e) { setErr((e as Error).message); } finally { setSending(false); }
  };
  const leave = async () => {
    if (!grp || !window.confirm(`Leave the group "${grp.name}"?`)) return;
    try { await post(`/chat/groups/${grp._id}/leave`); toast("You left the group"); setSp({}, { replace: true }); conv.reload(); invalidate(); } catch (e) { setErr((e as Error).message); }
  };
  const open = (key: "user" | "group", id: string) => setSp({ [key]: id }, { replace: true });
  const keyOpen = (key: "user" | "group", id: string) => (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(key, id); } };
  const hasThread = !!(selGroup ? grp : other);

  return (
    <>
      <PageHeader title="Chat" subtitle="Message anyone in your team instantly, or start a group chat for a project." />
      <ErrorBar error={conv.error || err} onRetry={() => { conv.reload(); loadThread(); }} />
      <div className={"chat" + (sel ? " thread-open" : "")}>
        <div className="chat-list">
          <Box sx={{ p: 1.5, display: "flex", gap: 1 }}>
            <TextField fullWidth placeholder="Search chats" value={search} onChange={(e) => setSearch(e.target.value)} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} />
            <Button variant="outlined" onClick={() => setDlg({ open: true, group: null })} startIcon={<AddIcon />} sx={{ whiteSpace: "nowrap", flex: "none" }} aria-label="New group">Group</Button>
          </Box>
          {groups.length > 0 && <Typography variant="caption" color="text.secondary" sx={{ px: 2, py: 0.5, display: "block", fontWeight: 700 }}>GROUPS</Typography>}
          {groups.map((g) => (
            <div key={g.group._id} className={"chat-item" + (selGroup === g.group._id ? " on" : "")} role="button" tabIndex={0} onClick={() => open("group", g.group._id)} onKeyDown={keyOpen("group", g.group._id)}>
              <Avatar sx={{ width: 44, height: 44, bgcolor: "#4f46e5" }}><GroupsIcon /></Avatar>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}><Typography sx={{ fontWeight: g.unread ? 800 : 600 }} noWrap>{g.group.name}</Typography>{g.last && <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>{fmtAgo(g.last.at)}</Typography>}</Box>
                <Typography variant="body2" color="text.secondary" noWrap sx={{ fontWeight: g.unread ? 700 : 400 }}>{g.last ? nameOf(g.last.from).split(" ")[0] + ": " + g.last.text : `${g.group.members.length} members`}</Typography>
              </Box>
              {g.unread > 0 && <Badge badgeContent={g.unread} color="primary" />}
            </div>
          ))}
          {groups.length > 0 && list.length > 0 && <Typography variant="caption" color="text.secondary" sx={{ px: 2, py: 0.5, display: "block", fontWeight: 700 }}>PEOPLE</Typography>}
          {list.map((c) => (
            <div key={c.user._id} className={"chat-item" + (selUser === c.user._id ? " on" : "")} role="button" tabIndex={0} onClick={() => open("user", c.user._id)} onKeyDown={keyOpen("user", c.user._id)}>
              <Badge overlap="circular" variant="dot" color="success" invisible={!online.has(c.user._id)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}><UserAvatar user={c.user} size={44} /></Badge>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}><Typography sx={{ fontWeight: c.unread ? 800 : 600 }} noWrap>{c.user.name}</Typography>{c.last && <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>{fmtAgo(c.last.at)}</Typography>}</Box>
                <Typography variant="body2" color="text.secondary" noWrap sx={{ fontWeight: c.unread ? 700 : 400 }}>{c.last ? (c.last.from === user?._id ? "You: " : "") + c.last.text : c.user.jobTitle || "Say hello"}</Typography>
              </Box>
              {c.unread > 0 && <Badge badgeContent={c.unread} color="primary" />}
            </div>
          ))}
          {list.length === 0 && groups.length === 0 && <Empty title="No chats found" />}
        </div>
        <div className="chat-thread">
          {!sel || !hasThread ? <Box sx={{ m: "auto", textAlign: "center", color: "text.secondary", p: 3 }}><Typography sx={{ fontWeight: 700, color: "text.primary" }}>Select a person or group to start chatting</Typography><Typography variant="body2">Messages are delivered instantly. Use the Group button to create a project chat.</Typography></Box> : <>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, p: 1.5, borderBottom: "1px solid #e8ebf3" }}>
              <IconButton sx={{ display: { md: "none" } }} onClick={() => setSp({}, { replace: true })} aria-label="Back"><BackIcon /></IconButton>
              {grp ? <>
                <Avatar sx={{ width: 40, height: 40, bgcolor: "#4f46e5" }}><GroupsIcon /></Avatar>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography sx={{ fontWeight: 800 }} noWrap>{grp.name}</Typography>
                  <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>{grp.members.map(nameOf).join(", ")}</Typography>
                </Box>
                {canManage && <IconButton aria-label="Edit group" onClick={() => setDlg({ open: true, group: grp })}><EditIcon /></IconButton>}
                {grp.createdBy !== user?._id && <Button size="small" color="warning" onClick={leave}>Leave</Button>}
              </> : other && <>
                <UserAvatar user={other} size={40} />
                <Box><Typography sx={{ fontWeight: 800 }}>{other.name}</Typography><Typography variant="caption" color={online.has(other._id) ? "success.main" : "text.secondary"}>{online.has(other._id) ? "Online" : other.jobTitle || "Offline"}</Typography></Box>
              </>}
            </Box>
            <div className="chat-msgs">
              {msgs.length === 0 && <Typography color="text.secondary" sx={{ m: "auto" }}>No messages yet. Say hello!</Typography>}
              {msgs.map((m) => {
                const mine = m.from === user?._id;
                return <div key={m._id} className={"bub " + (mine ? "me" : "you")}>{grp && !mine && <b style={{ display: "block", fontSize: 12, marginBottom: 2, color: "#4f46e5" }}>{nameOf(m.from)}</b>}{m.text}<small>{fmtTime(m.at)}</small></div>;
              })}
              <div ref={end} />
            </div>
            <Box sx={{ display: "flex", gap: 1, p: 1.5, borderTop: "1px solid #e8ebf3" }}>
              <TextField fullWidth multiline maxRows={4} placeholder="Type a message" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} inputProps={{ maxLength: 2000 }} />
              <Button variant="contained" onClick={send} disabled={!text.trim() || sending} endIcon={<SendIcon />}>Send</Button>
            </Box>
          </>}
        </div>
      </div>
      <GroupDialog open={dlg.open} group={dlg.group} people={people} onClose={() => setDlg({ open: false, group: null })} onDone={(g) => {
        setDlg({ open: false, group: null }); conv.reload(); invalidate();
        if (g && !dlg.group) open("group", g._id);
        if (!g) setSp({}, { replace: true });
      }} />
    </>
  );
}
