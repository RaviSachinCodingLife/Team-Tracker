import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ApiError, get, getToken, post, setToken, setUnauthorizedHandler } from "../lib/api";
import type { User } from "../lib/types";

interface AuthCtx {
  user: User | null; booting: boolean; logoutPrompt: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: (skipLog?: boolean) => Promise<void>;
  cancelLogout: () => void;
  setUser: (u: User) => void;
}
const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(!!getToken());
  const [logoutPrompt, setLogoutPrompt] = useState(false);

  useEffect(() => {
    setUnauthorizedHandler(() => { setToken(null); setUser(null); setLogoutPrompt(false); });
    if (getToken()) get<User>("/auth/me").then(setUser).catch((e: ApiError) => { if (e.status === 401) setToken(null); }).finally(() => setBooting(false));
    return () => setUnauthorizedHandler(null);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const r = await post<{ token: string; user: User }>("/auth/login", { email, password });
    setToken(r.token); setUser(r.user);
  }, []);

  // Employees must fill today's work log first; the server answers LOG_REQUIRED and we show the log form.
  const logout = useCallback(async (skipLog = false) => {
    try { await post("/auth/logout", { skipLog }); }
    catch (e) { if (e instanceof ApiError && e.code === "LOG_REQUIRED") { setLogoutPrompt(true); return; } }
    setToken(null); setUser(null); setLogoutPrompt(false);
  }, []);

  const value = useMemo(() => ({ user, booting, logoutPrompt, login, logout, cancelLogout: () => setLogoutPrompt(false), setUser }), [user, booting, logoutPrompt, login, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
