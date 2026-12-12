import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Button, Snackbar } from "@mui/material";
import { io, Socket } from "socket.io-client";
import { get, getToken, post, SOCKET_URL } from "../lib/api";
import type { Notif, Rules, User } from "../lib/types";
import { useAuth } from "./Auth";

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
  const [rev, setRev] = useState(0);
  const invalidate = useCallback(() => setRev((r) => r + 1), []);
  const isMgr = user?.role === "manager";
  const usersQ = useFetch<User[]>(user ? (isMgr ? "/users?all=1" : "/users") : null, rev);
  const rulesQ = useFetch<Rules>(user ? "/logs/rules" : null, 0);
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
      // No popup for a chat message when that very chat is already open on screen.
      const viewing = n.type === "chat_message" && !!n.link && document.visibilityState === "visible" && window.location.pathname + window.location.search === n.link;
      if (viewing) markRead([n._id]);
      else setSnack({ msg: n.body ? `${n.title}: ${n.body}` : n.title, severity: "info", link: n.link });
      fire("notification", n);
    });
    s.on("chat:group", (p) => { loadChat(); fire("chat:group", p); });
    s.on("message", (m) => { loadChat(); fire("message", m); });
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
  const employees = useMemo(() => users.filter((u) => u.role === "employee" && u.active), [users]);
  const userById = useCallback((id?: string) => (id ? byId.get(id) : undefined), [byId]);
  const value: DataCtx = {
    rev, invalidate, users, employees, userById,
    rules: rulesQ.data, today: rulesQ.data?.today ?? new Date().toLocaleDateString("en-CA") /* local date, not UTC */,
    notifs, unread, markRead, chatUnread, online, on, toast,
  };
  return (
    <Ctx.Provider value={value}>
      {children}
      <Snackbar open={!!snack} autoHideDuration={5000} onClose={(_, r) => r !== "clickaway" && setSnack(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
        {snack ? <Alert severity={snack.severity} variant="filled" onClose={() => setSnack(null)} action={snack.link ? <Button color="inherit" size="small" onClick={() => { navigate(snack.link!); setSnack(null); }}>View</Button> : undefined} sx={{ boxShadow: 4 }}>{snack.msg}</Alert> : undefined}
      </Snackbar>
    </Ctx.Provider>
  );
}
