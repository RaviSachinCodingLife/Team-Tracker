const { User, Task, WorkLog, Attendance, Leave, Request, Holiday, Setting, Timer, Notification } = require("./models");
const U = require("./util");
const { notify, managerIds, supervisorIds } = require("./core");

const activeStaff = () => User.find({ role: { $ne: "manager" }, active: true }).sort({ name: 1 });

// ---------- holidays & policy ----------
async function refreshHolidays() {
  const hs = await Holiday.find({}).sort({ date: 1 });
  U.setHolidays(new Map(hs.map((h) => [h.date, h.name])));
}
const DEFAULT_POLICY = { casual: 12, sick: 8, earned: 0, unpaid: null, other: null }; // days per year; null = unlimited; 0 = not offered
async function getPolicy() {
  const s = await Setting.findOne({ key: "leavePolicy" });
  return { ...DEFAULT_POLICY, ...(s?.value || {}) };
}
async function leaveBalances(userId, year) {
  const policy = await getPolicy();
  const leaves = await Leave.find({ user: userId, status: { $in: ["pending", "approved"] }, from: { $gte: `${year}-01-01`, $lte: `${year}-12-31` } });
  const out = {};
  for (const type of ["casual", "sick", "earned", "unpaid", "other"]) {
    const mine = leaves.filter((l) => l.type === type);
    const used = mine.filter((l) => l.status === "approved").reduce((a, l) => a + (l.days || 0), 0);
    const pending = mine.filter((l) => l.status === "pending").reduce((a, l) => a + (l.days || 0), 0);
    const quota = policy[type] === undefined ? null : policy[type];
    out[type] = { quota, used, pending, remaining: quota === null ? null : Math.max(0, quota - used - pending) };
  }
  return out;
}

// ---------- attendance ----------
function buildStatus({ joined, date, today, nowMin, att, onLeave }) {
  if (att) return "present"; // a recorded check-in always counts, even before the join date
  if (joined && date < joined) return "na";
  if (U.isHoliday(date)) return "holiday";
  if (U.isWeekend(date)) return "weekend";
  if (onLeave) return "leave";
  if (date > today) return "future";
  if (date === today) return nowMin >= U.WORK_END ? "absent" : "not_in";
  return "absent";
}

// { userId: { 'YYYY-MM-DD': { s: status, in, out, mins, logged, wfh, holiday } } }
async function attendanceMap(users, from, to) {
  const ids = users.map((u) => u._id);
  const [atts, leaves, logs, wfh] = await Promise.all([
    Attendance.find({ user: { $in: ids }, date: { $gte: from, $lte: to } }),
    Leave.find({ user: { $in: ids }, status: "approved", from: { $lte: to }, to: { $gte: from } }),
    WorkLog.find({ user: { $in: ids }, date: { $gte: from, $lte: to } }).select("user date totalMinutes"),
    Request.find({ user: { $in: ids }, kind: "wfh", status: "approved", date: { $lte: to } }),
  ]);
  const today = U.dateStr(), nowMin = U.minutesNow();
  const aKey = new Map(atts.map((a) => [`${a.user}|${a.date}`, a]));
  const lKey = new Map(logs.map((l) => [`${l.user}|${l.date}`, l]));
  const days = U.range(from, to);
  const out = {};
  for (const u of users) {
    const mine = leaves.filter((l) => String(l.user) === String(u._id));
    const myWfh = wfh.filter((r) => String(r.user) === String(u._id) && (r.endDate || r.date) >= from);
    const joined = U.dateStr(u.joinedOn);
    const row = (out[String(u._id)] = {});
    for (const d of days) {
      const att = aKey.get(`${u._id}|${d}`), log = lKey.get(`${u._id}|${d}`);
      const onLeave = mine.some((l) => l.from <= d && d <= l.to);
      row[d] = {
        s: buildStatus({ joined, date: d, today, nowMin, att, onLeave }), in: att?.checkIn || null, out: att?.checkOut || null,
        mins: log?.totalMinutes || 0, logged: !!log, wfh: myWfh.some((r) => r.date <= d && d <= (r.endDate || r.date)), holiday: U.holidayName(d) || null,
      };
    }
  }
  return out;
}

// ---------- work logs ----------
async function overtimeMinutes(userId, date) {
  const rs = await Request.find({ user: userId, kind: "overtime", status: "approved", date });
  return Math.round(rs.reduce((a, r) => a + (r.hours || 0) * 60, 0));
}
async function missingLogs(date) {
  if (!U.isWorkDay(date)) return [];
  const staff = await activeStaff();
  const ids = staff.map((e) => e._id);
  const [atts, logs] = await Promise.all([Attendance.find({ date, user: { $in: ids } }).select("user"), WorkLog.find({ date, user: { $in: ids } }).select("user")]);
  const present = new Set(atts.map((a) => String(a.user))), filed = new Set(logs.map((l) => String(l.user)));
  return staff.filter((e) => present.has(String(e._id)) && !filed.has(String(e._id)));
}
async function recomputeTaskMinutes(taskIds) {
  for (const id of [...new Set(taskIds.filter(Boolean).map(String))]) {
    const logs = await WorkLog.find({ "entries.task": id }).select("entries");
    let total = 0;
    for (const l of logs) for (const e of l.entries) if (String(e.task) === id) total += e.minutes || 0;
    await Task.updateOne({ _id: id }, { $set: { loggedMinutes: total } });
  }
}

// "You logged less / more than the expected hours": tell the employee AND their manager / team lead.
async function lengthChecks(user, date, total, { refresh = false } = {}) {
  const sup = await supervisorIds(user._id), ot = await overtimeMinutes(user._id, date);
  const kShort = [`short:${user._id}:${date}`, `short-self:${user._id}:${date}`], kOver = [`over:${user._id}:${date}`, `over-self:${user._id}:${date}`];
  const opt = { refresh };
  const link = (self) => `/logs?date=${date}${self ? "" : `&user=${user._id}`}`;
  if (total < U.WORK_MINUTES) {
    const gap = U.WORK_MINUTES - total;
    await notify([user._id], { type: "log_short", title: `Your work log for ${date} is ${U.fmtHM(gap)} short`, body: `You logged ${U.fmtHM(total)}. ${U.fmtHM(U.WORK_MINUTES)} are expected each day.`, link: link(true), key: kShort[1] }, opt);
    await notify(sup, { type: "log_short", title: `${user.name} logged less than ${U.fmtHM(U.WORK_MINUTES)}`, body: `${date}: ${U.fmtHM(total)} logged (${U.fmtHM(gap)} short)`, link: link(false), key: kShort[0] }, opt);
  } else await Notification.deleteMany({ key: { $in: kShort } });
  if (total > U.WORK_MINUTES) {
    const extra = total - U.WORK_MINUTES, tag = ot ? " Overtime was approved." : "";
    await notify([user._id], { type: "log_over", title: `You worked ${U.fmtHM(extra)} extra on ${date}`, body: `You logged ${U.fmtHM(total)}.${tag}`, link: link(true), key: kOver[1] }, opt);
    await notify(sup, { type: "log_over", title: `${user.name} worked ${U.fmtHM(extra)} extra`, body: `${date}: ${U.fmtHM(total)} logged.${tag}`, link: link(false), key: kOver[0] }, opt);
  } else await Notification.deleteMany({ key: { $in: kOver } });
}
async function notifyLogFiled(user, date, total, entryCount) {
  await notify(await supervisorIds(user._id), { type: "log_filed", title: `${user.name} filled the work log`, body: `${date} · ${U.fmtHM(total)} across ${entryCount} ${entryCount === 1 ? "entry" : "entries"}`, link: `/logs?date=${date}&user=${user._id}`, key: `log:${user._id}:${date}` }, { refresh: true });
}

// ---------- start/stop timer -> daily log ----------
function subtract([s, e], used) {
  let free = [[s, e]];
  for (const [us, ue] of used) free = free.flatMap(([a, b]) => (ue <= a || us >= b ? [[a, b]] : [[a, Math.min(b, us)], [Math.max(a, ue), b]].filter(([x, y]) => y > x)));
  return free;
}
// Stops the running timer and writes the time into that day's work log (inside working hours, never overlapping other entries).
async function stopTimer(userId, now = new Date()) {
  const t = await Timer.findOneAndDelete({ user: userId });
  if (!t) return null;
  const user = await User.findById(userId), task = await Task.findById(t.task);
  const date = U.dateStr(t.startedAt), ot = await overtimeMinutes(userId, date);
  const winEnd = Math.min(Math.max(U.LOG_END, U.WORK_END + ot), 24 * 60 - 1);
  const s = Math.max(U.minutesNow(t.startedAt), U.LOG_START), e = Math.min(U.dateStr(now) === date ? U.minutesNow(now) : winEnd, winEnd);
  const base = { task: t.task, title: task?.title || "Task", seconds: Math.round((now - t.startedAt) / 1000) };
  if (e - s < 1) return { ...base, minutes: 0, note: "Less than a minute, or outside working hours, so nothing was added to the log." };
  const log = (await WorkLog.findOne({ user: userId, date })) || new WorkLog({ user: userId, date, entries: [] });
  const used = log.entries.map((x) => [U.hm(x.start), U.hm(x.end)]).filter(([a, b]) => a !== null && b !== null);
  const free = subtract([s, e], used).filter(([a, b]) => b - a >= 1);
  if (!free.length) return { ...base, minutes: 0, note: "That time already has other entries in your log, so nothing was added." };
  for (const [a, b] of free) log.entries.push({ task: t.task, description: `Timer: ${task?.title || "task"}`, start: U.toHM(a), end: U.toHM(b), minutes: b - a, source: "timer" });
  log.totalMinutes = log.entries.reduce((x, y) => x + (y.minutes || 0), 0); log.submittedAt = new Date();
  await log.save();
  await recomputeTaskMinutes([t.task]);
  if (user) await notifyLogFiled(user, date, log.totalMinutes, log.entries.length);
  return { ...base, minutes: free.reduce((a, [x, y]) => a + (y - x), 0), date, totalMinutes: log.totalMinutes };
}

// ---------- reminders ----------
async function checkMissingLogs() {
  const today = U.dateStr(), now = U.minutesNow();
  const days = [U.addDays(today, -1)];
  if (now >= U.WORK_END + 15) days.push(today);
  const mgrs = await managerIds();
  for (const d of days) {
    for (const u of await missingLogs(d)) {
      const to = [...new Set([...mgrs.map(String), ...(await supervisorIds(u._id))])];
      await notify(to, { type: "log_missing", title: `${u.name} has not filled the work log`, body: `Work log for ${d} is missing`, link: `/logs?date=${d}&user=${u._id}`, key: `missing:${u._id}:${d}` });
      await notify([u._id], { type: "log_reminder", title: "Please fill your work log", body: `Your log for ${d} is still missing`, link: `/logs?date=${d}`, key: `missing-self:${u._id}:${d}` });
    }
    // logs that were filed but not 8 hours (created once, so nobody is nagged repeatedly)
    if (U.isWorkDay(d)) for (const l of await WorkLog.find({ date: d })) { const u = await User.findById(l.user); if (u && u.active && u.role !== "manager") await lengthChecks(u, d, l.totalMinutes || 0); }
  }
}
let lastCheck = 0;
async function maybeCheckMissingLogs() {
  if (Date.now() - lastCheck < 120000) return;
  lastCheck = Date.now();
  try { await checkMissingLogs(); } catch (e) { console.error("missing-log check failed:", e.message); }
}

module.exports = { activeStaff, refreshHolidays, getPolicy, leaveBalances, attendanceMap, overtimeMinutes, missingLogs, recomputeTaskMinutes, lengthChecks, notifyLogFiled, stopTimer, checkMissingLogs, maybeCheckMissingLogs, DEFAULT_POLICY };
