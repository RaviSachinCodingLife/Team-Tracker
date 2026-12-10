import type { Health, TaskStatus } from "./types";

export const HEALTH: Record<Health, { label: string; color: string }> = {
  on_track: { label: "On track", color: "#10b981" }, at_risk: { label: "At risk", color: "#f59e0b" }, delayed: { label: "Delayed", color: "#ef4444" },
  in_review: { label: "In review", color: "#8b5cf6" }, completed: { label: "Completed", color: "#3b82f6" }, upcoming: { label: "Not started", color: "#94a3b8" },
};
export const STATUS: Record<TaskStatus, { label: string; color: string }> = {
  assigned: { label: "Assigned", color: "#64748b" }, in_progress: { label: "In progress", color: "#06b6d4" }, in_review: { label: "In review", color: "#8b5cf6" },
  pending: { label: "Pending", color: "#f59e0b" }, completed: { label: "Completed", color: "#10b981" },
};
export const STATUS_ORDER: TaskStatus[] = ["assigned", "in_progress", "in_review", "pending", "completed"];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayNum = (s: string) => Math.floor(Date.parse(s + "T00:00:00Z") / 864e5);
export const addDays = (s: string, n: number) => new Date((dayNum(s) + n) * 864e5).toISOString().slice(0, 10);
export const fmtDate = (s?: string | null) => { if (!s) return "-"; const [y, m, d] = s.slice(0, 10).split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
export const fmtShort = (s?: string | null) => { if (!s) return "-"; const [, m, d] = s.slice(0, 10).split("-").map(Number); return `${d} ${MONTHS[m - 1]}`; };
export const fmtMinutes = (m: number) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
export const fmtTime = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "-");
export const fmtAgo = (iso: string) => {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
};
export const monthOf = (s: string) => s.slice(0, 7);
export const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split("-").map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export const monthLabel = (m: string) => { const [y, mo] = m.split("-").map(Number); return `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][mo - 1]} ${y}`; };
export const monthRange = (m: string) => { const first = m + "-01", last = addDays(shiftMonth(m, 1) + "-01", -1); return { first, last }; };
export const workingDaysBetween = (from: string, to: string, workDays = [1, 2, 3, 4, 5]) => { let n = 0; for (let d = from; d <= to && n < 500; d = addDays(d, 1)) if (workDays.includes(new Date(d + "T00:00:00Z").getUTCDay())) n++; return n; };
export const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join("");
export const avatarColor = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 60% 45%)`; };
export const csv = (rows: (string | number)[][]) => rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
export function download(name: string, text: string, type = "text/csv") { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
// Resize an uploaded photo to a small square so profiles stay light.
export function resizeImage(file: File, size = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = c.height = size;
      const s = Math.min(img.width, img.height), ctx = c.getContext("2d")!;
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url); resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => reject(new Error("That file is not a valid image"));
    img.src = url;
  });
}
