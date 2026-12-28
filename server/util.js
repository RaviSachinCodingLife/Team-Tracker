// Date/time helpers. Everything is calculated in the company timezone (default Asia/Kolkata).
const TZ = process.env.TIMEZONE || "Asia/Kolkata";
const parseHM = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const WORK_START = parseHM(process.env.WORK_START || "10:00");
const WORK_END = parseHM(process.env.WORK_END || "19:00");
// When people may ADD work-log entries (flexible: any time of day). Office hours above only drive reminders and absence.
const LOG_START = parseHM(process.env.LOG_START || "00:00");
const LOG_END = parseHM(process.env.LOG_END || "23:59");
const WORK_MINUTES = Math.round(Number(process.env.WORK_HOURS || 8) * 60); // expected hours per day
const WORK_DAYS = (process.env.WORK_DAYS || "1,2,3,4,5,6").split(",").map((x) => Number(x.trim()));

const fmtDate = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const fmtTime = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
const dateStr = (d = new Date()) => fmtDate.format(d);
const minutesNow = (d = new Date()) => { const [h, m] = fmtTime.format(d).split(":").map(Number); return (h % 24) * 60 + m; };
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T00:00:00Z"));
const dayNum = (s) => Math.floor(Date.parse(s + "T00:00:00Z") / 864e5);
const addDays = (s, n) => new Date((dayNum(s) + n) * 864e5).toISOString().slice(0, 10);
const dow = (s) => new Date(s + "T00:00:00Z").getUTCDay();
// Company holidays (loaded from the database) are non-working days, like weekends.
let HOLIDAYS = new Map();
const setHolidays = (m) => { HOLIDAYS = m; };
const holidayName = (s) => HOLIDAYS.get(s);
const isHoliday = (s) => HOLIDAYS.has(s);
const isWeekend = (s) => !WORK_DAYS.includes(dow(s));
const isWorkDay = (s) => !isWeekend(s) && !HOLIDAYS.has(s);
const range = (from, to, max = 400) => { const a = []; for (let d = from; d <= to && a.length < max; d = addDays(d, 1)) a.push(d); return a; };
const workingDays = (from, to) => range(from, to).filter(isWorkDay).length;
const hm = (s) => (typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? parseHM(s) : null);
const toHM = (n) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
// Minutes the company timezone is ahead of UTC at a given instant.
function tzOffsetMinutes(date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(date).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - date.getTime()) / 60000);
}
// "2026-12-09" + "09:30" in company time -> real Date
function zoned(dateStr, hmStr) {
  const [y, m, d] = dateStr.split("-").map(Number), mins = parseHM(hmStr);
  const guess = Date.UTC(y, m - 1, d, Math.floor(mins / 60), mins % 60);
  return new Date(guess - tzOffsetMinutes(new Date(guess)) * 60000);
}
const fmtHM = (m) => `${Math.floor(Math.max(0, m) / 60)}h ${String(Math.max(0, m) % 60).padStart(2, "0")}m`;
const round1 = (n) => Math.round(n * 10) / 10;

// Baseline = where the task SHOULD be today if work were spread evenly from start date to expected end.
function taskHealth(t, today) {
  const total = Math.max(1, dayNum(t.expectedEnd) - dayNum(t.startDate) + 1);
  const elapsed = dayNum(today) - dayNum(t.startDate) + 1;
  const baseline = today < t.startDate ? 0 : Math.min(100, Math.round((Math.max(0, elapsed) / total) * 100));
  let health;
  if (t.status === "completed") health = "completed";
  else if (t.status === "in_review") health = "in_review";
  else if (today > t.expectedEnd) health = "delayed";
  else if (today < t.startDate) health = "upcoming";
  else {
    const gap = baseline - (t.progress || 0);
    health = gap <= 10 ? "on_track" : gap <= 30 ? "at_risk" : "delayed";
    if (t.status === "pending" && health === "on_track") health = "at_risk";
  }
  return { baseline, health, overdue: t.status !== "completed" && today > t.expectedEnd };
}

module.exports = { TZ, WORK_START, WORK_END, LOG_START, LOG_END, WORK_DAYS, WORK_MINUTES, setHolidays, holidayName, isHoliday, isWeekend, toHM, fmtHM, tzOffsetMinutes, zoned, dateStr, minutesNow, isDate, dayNum, addDays, dow, isWorkDay, range, workingDays, hm, round1, taskHealth };
