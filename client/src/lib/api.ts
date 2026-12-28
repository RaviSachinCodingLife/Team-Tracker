// All server calls go through here. VITE_API_URL may be "https://host", "https://host/" or "https://host/api".
const raw = ((import.meta.env.VITE_API_URL as string | undefined) || "").trim().replace(/\/+$/, "");
export const API = !raw ? "/api" : raw.endsWith("/api") ? raw : raw + "/api";
export const SOCKET_URL = raw ? raw.replace(/\/api$/, "") : window.location.origin;

// Some browsers (private mode, blocked cookies) throw when localStorage is touched, so every access is guarded.
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
let token: string | null = store.get("tc_token");
export const getToken = () => token;
export const setToken = (t: string | null) => { token = t; if (t) store.set("tc_token", t); else store.del("tc_token"); };

export class ApiError extends Error {
  status: number; code?: string;
  constructor(message: string, status = 0, code?: string) { super(message); this.status = status; this.code = code; }
}
let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: (() => void) | null) => { onUnauthorized = fn; };

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError("Cannot reach the server. If it was idle, wait about a minute for it to wake up and try again.");
  }
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    const d = data as { error?: string; code?: string } | null;
    if (res.status === 401 && token && !path.startsWith("/auth/login")) onUnauthorized?.();
    throw new ApiError(d?.error || (res.status >= 500 ? "Server error. Please try again." : res.statusText || "Request failed"), res.status, d?.code);
  }
  return data as T;
}
export const get = <T,>(p: string) => api<T>("GET", p);
export const post = <T,>(p: string, b?: unknown) => api<T>("POST", p, b ?? {});
export const put = <T,>(p: string, b?: unknown) => api<T>("PUT", p, b ?? {});
export const del = <T,>(p: string) => api<T>("DELETE", p);

// ---- files: downloads and uploads need the login header, so they go through fetch instead of plain links ----
async function rawFetch(method: string, path: string, body?: BodyInit, contentType?: string): Promise<Response> {
  let res: Response;
  try { res = await fetch(API + path, { method, headers: { ...(contentType ? { "Content-Type": contentType } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body }); }
  catch { throw new ApiError("Cannot reach the server. If it was idle, wait about a minute for it to wake up and try again."); }
  if (!res.ok) {
    let msg = res.statusText || "Request failed";
    try { msg = ((await res.json()) as { error?: string }).error || msg; } catch { /* not json */ }
    if (res.status === 401 && token) onUnauthorized?.();
    throw new ApiError(msg, res.status);
  }
  return res;
}
// Saves a server file (Excel / PDF / CSV / attachment) to the computer.
export async function downloadFile(path: string, fallbackName = "download"): Promise<void> {
  const res = await rawFetch("GET", path);
  const cd = res.headers.get("content-disposition") || "";
  const m = /filename\*=UTF-8''([^;]+)|filename="([^"]+)"/i.exec(cd);
  const name = m ? decodeURIComponent(m[1] || m[2]) : fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export async function uploadFile<T>(path: string, file: File): Promise<T> {
  const res = await rawFetch("POST", `${path}?name=${encodeURIComponent(file.name)}&type=${encodeURIComponent(file.type || "application/octet-stream")}`, file, "application/octet-stream");
  return (await res.json()) as T;
}
