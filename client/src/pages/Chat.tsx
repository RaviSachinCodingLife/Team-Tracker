import { Box } from "../components/Box";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Badge, Button, IconButton, InputAdornment, TextField } from "@mui/material";
import SendIcon from "@mui/icons-material/SendRounded";
import BackIcon from "@mui/icons-material/ArrowBackRounded";
import SearchIcon from "@mui/icons-material/SearchRounded";
import { Empty, ErrorBar, PageHeader, Typography, UserAvatar } from "../components/Common";
import { get, post } from "../lib/api";
import { fmtAgo, fmtTime } from "../lib/util";
import type { Msg, User } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

interface Conv { user: User; last: Msg | null; unread: number; online: boolean }

export default function Chat() {
  const { user } = useAuth();
  const { on, online, invalidate } = useData();
  const [sp, setSp] = useSearchParams();
  const sel = sp.get("user");
  const conv = useApi<{ conversations: Conv[] }>("/chat/conversations");
  const [msgs, setMsgs] = useState<Msg[]>([]), [text, setText] = useState(""), [err, setErr] = useState(""), [search, setSearch] = useState(""), [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement | null>(null);

  const current = useRef(sel);
  current.current = sel; // lets a slow reply for a previous chat be ignored

  const loadThread = useCallback(async () => {
    if (!sel) return;
    try { const r = await get<Msg[]>(`/chat/${sel}`); if (current.current !== sel) return; setMsgs(r); setErr(""); invalidate(); } catch (e) { if (current.current === sel) setErr((e as Error).message); }
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setMsgs([]); setText(""); loadThread(); }, [loadThread]);
  useEffect(() => on("message", (m: Msg) => {
    if (sel && (m.from === sel || m.to === sel)) { if (m.from === sel) loadThread(); else setMsgs((p) => (p.some((x) => x._id === m._id) ? p : [...p, m])); }
  }), [on, sel, loadThread]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs.length, sel]);

  const list = (conv.data?.conversations ?? []).filter((c) => c.user.name.toLowerCase().includes(search.toLowerCase()));
  const other = conv.data?.conversations.find((c) => c.user._id === sel)?.user;
  const send = async () => {
    const t = text.trim(); if (!t || !sel || sending) return;
    setSending(true);
    try { const m = await post<Msg>(`/chat/${sel}`, { text: t }); if (current.current !== m.to) return; setText(""); setMsgs((p) => (p.some((x) => x._id === m._id) ? p : [...p, m])); } catch (e) { setErr((e as Error).message); } finally { setSending(false); }
  };

  return (
    <>
      <PageHeader title="Chat" subtitle="Message anyone in your team instantly." />
      <ErrorBar error={conv.error || err} onRetry={() => { conv.reload(); loadThread(); }} />
      <div className={"chat" + (sel ? " thread-open" : "")}>
        <div className="chat-list">
          <Box sx={{ p: 1.5 }}><TextField fullWidth placeholder="Search people" value={search} onChange={(e) => setSearch(e.target.value)} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} /></Box>
          {list.map((c) => (
            <div key={c.user._id} className={"chat-item" + (sel === c.user._id ? " on" : "")} role="button" tabIndex={0} onClick={() => setSp({ user: c.user._id }, { replace: true })} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSp({ user: c.user._id }, { replace: true }); } }}>
              <Badge overlap="circular" variant="dot" color="success" invisible={!online.has(c.user._id)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}><UserAvatar user={c.user} size={44} /></Badge>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}><Typography sx={{ fontWeight: c.unread ? 800 : 600 }} noWrap>{c.user.name}</Typography>{c.last && <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>{fmtAgo(c.last.at)}</Typography>}</Box>
                <Typography variant="body2" color="text.secondary" noWrap sx={{ fontWeight: c.unread ? 700 : 400 }}>{c.last ? (c.last.from === user?._id ? "You: " : "") + c.last.text : c.user.jobTitle || "Say hello"}</Typography>
              </Box>
              {c.unread > 0 && <Badge badgeContent={c.unread} color="primary" />}
            </div>
          ))}
          {list.length === 0 && <Empty title="No one found" />}
        </div>
        <div className="chat-thread">
          {!sel || !other ? <Box sx={{ m: "auto", textAlign: "center", color: "text.secondary", p: 3 }}><Typography sx={{ fontWeight: 700, color: "text.primary" }}>Select a person to start chatting</Typography><Typography variant="body2">Messages are delivered instantly.</Typography></Box> : <>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, p: 1.5, borderBottom: "1px solid #e8ebf3" }}>
              <IconButton sx={{ display: { md: "none" } }} onClick={() => setSp({}, { replace: true })} aria-label="Back"><BackIcon /></IconButton>
              <UserAvatar user={other} size={40} />
              <Box><Typography sx={{ fontWeight: 800 }}>{other.name}</Typography><Typography variant="caption" color={online.has(other._id) ? "success.main" : "text.secondary"}>{online.has(other._id) ? "Online" : other.jobTitle || "Offline"}</Typography></Box>
            </Box>
            <div className="chat-msgs">
              {msgs.length === 0 && <Typography color="text.secondary" sx={{ m: "auto" }}>No messages yet. Say hello!</Typography>}
              {msgs.map((m) => <div key={m._id} className={"bub " + (m.from === user?._id ? "me" : "you")}>{m.text}<small>{fmtTime(m.at)}</small></div>)}
              <div ref={end} />
            </div>
            <Box sx={{ display: "flex", gap: 1, p: 1.5, borderTop: "1px solid #e8ebf3" }}>
              <TextField fullWidth multiline maxRows={4} placeholder="Type a message" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} inputProps={{ maxLength: 2000 }} />
              <Button variant="contained" onClick={send} disabled={!text.trim() || sending} endIcon={<SendIcon />}>Send</Button>
            </Box>
          </>}
        </div>
      </div>
    </>
  );
}
