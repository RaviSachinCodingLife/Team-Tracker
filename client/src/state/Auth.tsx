import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ApiError, get, getToken, post, setToken, setUnauthorizedHandler } from "../lib/api";
import type { User } from "../lib/types";

interface AuthCtx {
  user: User | null; booting: boolean; logoutPrompt: boolean; needs2fa: boolean;
  login: (email: string, password: string) => Promise<void>;
  verify2fa: (code: string) => Promise<void>;
  cancel2fa: () => void;
  logout: (skipLog?: boolean) => Promise<void>;
  cancelLogout: () => void;
  setUser: (u: User) => void;
}
const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
export const useAuth = () => useContext(Ctx);
type LoginResult = { token: string; user: User } | { twoFactor: true; ticket: string };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(!!getToken());
  const [logoutPrompt, setLogoutPrompt] = useState(false);
  const [ticket, setTicket] = useState<string | null>(null); // set while we wait for the authenticator code

  useEffect(() => {
    setUnauthorizedHandler(() => { setToken(null); setUser(null); setLogoutPrompt(false); });
    if (getToken()) get<User>("/auth/me").then(setUser).catch((e: ApiError) => { if (e.status === 401) setToken(null); }).finally(() => setBooting(false));
    return () => setUnauthorizedHandler(null);
  }, []);

  const finish = (r: { token: string; user: User }) => { setToken(r.token); setUser(r.user); setTicket(null); };
  const login = useCallback(async (email: string, password: string) => {
    const r = await post<LoginResult>("/auth/login", { email, password });
    if ("twoFactor" in r) setTicket(r.ticket); else finish(r);
  }, []);
  const verify2fa = useCallback(async (code: string) => {
    if (!ticket) throw new ApiError("Your sign-in timed out. Please start again.");
    try { finish(await post<{ token: string; user: User }>("/auth/login/2fa", { ticket, code })); }
    catch (e) { if (e instanceof ApiError && /timed out/i.test(e.message)) setTicket(null); throw e; }
  }, [ticket]);

  // Team members must fill today's work log first; the server answers LOG_REQUIRED and we show the log form.
  const logout = useCallback(async (skipLog = false) => {
    try { await post("/auth/logout", { skipLog }); }
    catch (e) { if (e instanceof ApiError && e.code === "LOG_REQUIRED") { setLogoutPrompt(true); return; } }
    setToken(null); setUser(null); setLogoutPrompt(false);
  }, []);

  const value = useMemo(() => ({ user, booting, logoutPrompt, needs2fa: !!ticket, login, verify2fa, cancel2fa: () => setTicket(null), logout, cancelLogout: () => setLogoutPrompt(false), setUser }), [user, booting, logoutPrompt, ticket, login, verify2fa, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
