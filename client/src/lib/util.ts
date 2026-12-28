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
export const fmtMinutes = (m: number) => { const n = Math.max(0, Math.round(Number(m) || 0)); return `${Math.floor(n / 60)}h ${String(n % 60).padStart(2, "0")}m`; };
export const fmtTime = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "-");
export const fmtAgo = (iso?: string | null) => {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return "-";
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
};
export const monthOf = (s: string) => s.slice(0, 7);
export const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split("-").map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export const monthLabel = (m: string) => { const [y, mo] = m.split("-").map(Number); return `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][mo - 1]} ${y}`; };
export const monthRange = (m: string) => { const first = m + "-01", last = addDays(shiftMonth(m, 1) + "-01", -1); return { first, last }; };
// Counts working days, skipping the company's non-working weekdays and holidays (only a preview: the server has the final say).
export const workingDaysBetween = (from: string, to: string, workDays = [1, 2, 3, 4, 5, 6], holidays: Set<string> = new Set()) => { let n = 0; for (let d = from, i = 0; d <= to && i < 500; d = addDays(d, 1), i++) if (workDays.includes(new Date(d + "T00:00:00Z").getUTCDay()) && !holidays.has(d)) n++; return n; };
export const fmtMoney = (n?: number | null) => `₹${(Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export const LEAVE_LABEL: Record<string, string> = { casual: "Casual", sick: "Sick", earned: "Earned", unpaid: "Unpaid", other: "Other" };
export const ROLE_LABEL: Record<string, string> = { manager: "Manager", lead: "Team lead", employee: "Team member" };
export const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join("");
export const avatarColor = (s: string) => { let h = 0; for (const c of s || "?") h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 60% 45%)`; };
// Cells that start with = + - @ would run as formulas when opened in Excel, so text cells get a leading apostrophe.
const csvCell = (c: string | number) => { let t = String(c ?? ""); if (typeof c === "string" && /^[=+\-@\t\r]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
export const csv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
export function download(name: string, text: string, type = "text/csv") {
  // The leading BOM makes Excel read UTF-8 names correctly.
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff", text], { type: type + ";charset=utf-8" })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Resize an uploaded photo to a small square so profiles stay light.
export function resizeImage(file: File, size = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = c.height = size;
      const s = Math.min(img.width, img.height), ctx = c.getContext("2d");
      if (!ctx) { URL.revokeObjectURL(url); reject(new Error("Could not process that image")); return; }
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url); resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file is not a valid image")); };
    img.src = url;
  });
}
