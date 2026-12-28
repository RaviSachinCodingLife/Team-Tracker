import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Alert, Button, Snackbar } from "@mui/material";
import { io, Socket } from "socket.io-client";
import { get, getToken, post, SOCKET_URL } from "../lib/api";
import type { Holiday, Msg, Notif, Project, Rules, User } from "../lib/types";
import { useAuth } from "./Auth";
import { Box, Typography, UserAvatar } from "../components/Common";

// useFetch keeps the LAST GOOD data on screen while it refreshes. An error never wipes the lists.
export function useFetch<T>(path: string | null, rev: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!path) { seq.current++; setData(null); setError(""); setLoading(false); return; } // clear on logout
    const my = ++seq.current;
    try { const d = await get<T>(path); if (my === seq.current) { setData(d); setError(""); } }
    catch (e) { if (my === seq.current) setError((e as Error).message); }
    finally { if (my === seq.current) setLoading(false); }
  }, [path]);
  useEffect(() => { load(); }, [load, rev]);
  return { data, error, loading, reload: load, setData };
}

interface DataCtx {
  rev: number; invalidate: () => void;
  users: User[]; employees: User[]; userById: (id?: string) => User | undefined;
  projects: Project[]; holidays: Holiday[]; workDays: number[]; isManager: boolean; canManage: boolean;
  rules: Rules | null; today: string;
  notifs: Notif[]; unread: number; markRead: (ids?: string[]) => Promise<void>;
  chatUnread: number; online: Set<string>;
  on: (event: string, cb: (payload: any) => void) => () => void;
  toast: (message: string, severity?: "success" | "error" | "info" | "warning") => void;
}
const Ctx = createContext<DataCtx>(null as unknown as DataCtx);
export const useData = () => useContext(Ctx);
export function useApi<T>(path: string | null) { const { rev } = useData(); return useFetch<T>(path, rev); }

export function DataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const here = useRef(location); here.current = location; // where the person is right now (to avoid popping up a chat they are already reading)
  const [rev, setRev] = useState(0);
  const invalidate = useCallback(() => setRev((r) => r + 1), []);
  const isMgr = user?.role === "manager";
  const usersQ = useFetch<User[]>(user ? (isMgr ? "/users?all=1" : "/users") : null, rev);
  const rulesQ = useFetch<Rules>(user ? "/logs/rules" : null, 0);
  const projectsQ = useFetch<Project[]>(user ? "/projects" : null, rev);
  const holidaysQ = useFetch<Holiday[]>(user ? "/settings/holidays" : null, rev);
  const [chatPop, setChatPop] = useState<{ name: string; text: string; link: string; where?: string } | null>(null);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [unread, setUnread] = useState(0);
  const [chatUnread, setChatUnread] = useState(0);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [snack, setSnack] = useState<{ msg: string; severity: "success" | "error" | "info" | "warning"; link?: string } | null>(null);
  const listeners = useRef(new Map<string, Set<(p: any) => void>>());
  const sock = useRef<Socket | null>(null);

  const on = useCallback((ev: string, cb: (p: any) => void) => {
    if (!listeners.current.has(ev)) listeners.current.set(ev, new Set());
    listeners.current.get(ev)!.add(cb);
    return () => { listeners.current.get(ev)?.delete(cb); };
  }, []);
  const fire = (ev: string, p?: unknown) => listeners.current.get(ev)?.forEach((cb) => cb(p));
  const toast = useCallback((msg: string, severity: "success" | "error" | "info" | "warning" = "success") => setSnack({ msg, severity }), []);

  const loadNotifs = useCallback(async () => {
    try { const r = await get<{ items: Notif[]; unread: number }>("/notifications"); setNotifs(r.items); setUnread(r.unread); } catch { /* keep what we have */ }
  }, []);
  const loadChat = useCallback(async () => {
    try { setChatUnread((await get<{ totalUnread: number }>("/chat/conversations")).totalUnread); } catch { /* keep */ }
  }, []);
  const markRead = useCallback(async (ids?: string[]) => {
    setNotifs((p) => p.map((n) => (!ids || ids.includes(n._id) ? { ...n, read: true } : n)));
    setUnread((u) => (ids ? Math.max(0, u - ids.length) : 0));
    try { await post("/notifications/read", ids ? { ids } : {}); } catch { /* ignore */ }
  }, []);

  // live connection (notifications, chat, who is online)
  useEffect(() => {
    if (!user) { setNotifs([]); setUnread(0); setChatUnread(0); setOnline(new Set()); return; }
    loadNotifs(); loadChat();
    const s = io(SOCKET_URL, { auth: { token: getToken() }, transports: ["websocket", "polling"], reconnectionDelayMax: 8000 });
    sock.current = s;
    s.on("notification", (n: Notif) => {
      loadNotifs(); invalidate();
      setSnack({ msg: n.title, severity: "info", link: n.link });
      fire("notification", n);
    });
    s.on("message", (m: Msg) => {
      loadChat(); fire("message", m);
      // chat popup: shows who wrote to you, unless you already have that conversation open
      if (m.from === user._id) return;
      const q = new URLSearchParams(here.current.search), open = here.current.pathname === "/chat" && document.visibilityState === "visible" && (m.group ? q.get("group") === m.group : q.get("user") === m.from);
      if (open) return;
      setChatPop({ name: m.fromName || "Someone", text: m.text, where: m.groupName, link: m.group ? `/chat?group=${m.group}` : `/chat?user=${m.from}` });
    });
    s.on("chat:read", (p) => fire("chat:read", p));
    s.on("presence", (ids: string[]) => setOnline(new Set(ids)));
    s.io.on("reconnect", () => { invalidate(); loadNotifs(); loadChat(); });
    const poll = setInterval(() => { loadNotifs(); loadChat(); }, 60000);
    const onFocus = () => invalidate();
    window.addEventListener("focus", onFocus);
    return () => { s.close(); sock.current = null; clearInterval(poll); window.removeEventListener("focus", onFocus); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?._id]);

  useEffect(() => { if (user) loadChat(); }, [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const users = useMemo(() => usersQ.data ?? [], [usersQ.data]);
  const byId = useMemo(() => new Map(users.map((u) => [u._id, u])), [users]);
  const employees = useMemo(() => users.filter((u) => u.role !== "manager" && u.active), [users]); // team members and team leads
  const userById = useCallback((id?: string) => (id ? byId.get(id) : undefined), [byId]);
  const value: DataCtx = {
    rev, invalidate, users, employees, userById, projects: projectsQ.data ?? [], holidays: holidaysQ.data ?? [],
    workDays: rulesQ.data?.workDays ?? [1, 2, 3, 4, 5, 6], isManager: user?.role === "manager", canManage: user?.role === "manager" || user?.role === "lead",
    rules: rulesQ.data, today: rulesQ.data?.today ?? new Date().toLocaleDateString("en-CA") /* local date, not UTC */,
    notifs, unread, markRead, chatUnread, online, on, toast,
  };
  return (
    <Ctx.Provider value={value}>
      {children}
      <Snackbar open={!!snack} autoHideDuration={5000} onClose={(_, r) => r !== "clickaway" && setSnack(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
        {snack ? <Alert severity={snack.severity} variant="filled" onClose={() => setSnack(null)} action={snack.link ? <Button color="inherit" size="small" onClick={() => { navigate(snack.link!); setSnack(null); }}>View</Button> : undefined} sx={{ boxShadow: 4 }}>{snack.msg}</Alert> : undefined}
      </Snackbar>
      <Snackbar open={!!chatPop} key={chatPop?.text} autoHideDuration={7000} onClose={(_, r) => r !== "clickaway" && setChatPop(null)} anchorOrigin={{ vertical: "top", horizontal: "right" }} sx={{ mt: 7 }}>
        <div>
          {chatPop && (
            <Box role="button" tabIndex={0} className="chat-pop" onClick={() => { navigate(chatPop.link); setChatPop(null); }} onKeyDown={(e: React.KeyboardEvent) => { if (e.key === "Enter") { navigate(chatPop.link); setChatPop(null); } }}>
              <UserAvatar user={{ name: chatPop.name }} size={40} />
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography sx={{ fontWeight: 800, fontSize: 14 }} noWrap>{chatPop.name}{chatPop.where ? ` in ${chatPop.where}` : " sent you a message"}</Typography>
                <Typography variant="body2" color="text.secondary" noWrap>{chatPop.text}</Typography>
              </Box>
              <Button size="small" onClick={(e) => { e.stopPropagation(); setChatPop(null); }}>Close</Button>
            </Box>
          )}
        </div>
      </Snackbar>
    </Ctx.Provider>
  );
}
