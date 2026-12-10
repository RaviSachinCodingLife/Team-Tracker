const { User, Task, WorkLog, Attendance, Leave } = require("./models");
const U = require("./util");
const { notify, managerIds } = require("./core");

const activeEmployees = () => User.find({ role: "employee", active: true }).sort({ name: 1 });

function buildStatus({ joined, date, today, nowMin, att, onLeave }) {
  if (joined && date < joined) return "na";
  if (att) return "present";
  if (!U.isWorkDay(date)) return "weekend";
  if (onLeave) return "leave";
  if (date > today) return "future";
  if (date === today) return nowMin >= U.WORK_END ? "absent" : "not_in";
  return "absent";
}

// { userId: { 'YYYY-MM-DD': { s: status, in, out, mins, logged } } }
async function attendanceMap(users, from, to) {
  const ids = users.map((u) => u._id);
  const [atts, leaves, logs] = await Promise.all([
    Attendance.find({ user: { $in: ids }, date: { $gte: from, $lte: to } }),
    Leave.find({ user: { $in: ids }, status: "approved", from: { $lte: to }, to: { $gte: from } }),
    WorkLog.find({ user: { $in: ids }, date: { $gte: from, $lte: to } }).select("user date totalMinutes"),
  ]);
  const today = U.dateStr(), nowMin = U.minutesNow();
  const aKey = new Map(atts.map((a) => [`${a.user}|${a.date}`, a]));
  const lKey = new Map(logs.map((l) => [`${l.user}|${l.date}`, l]));
  const days = U.range(from, to);
  const out = {};
  for (const u of users) {
    const mine = leaves.filter((l) => String(l.user) === String(u._id));
    const joined = U.dateStr(u.joinedOn);
    const row = (out[String(u._id)] = {});
    for (const d of days) {
      const att = aKey.get(`${u._id}|${d}`), log = lKey.get(`${u._id}|${d}`);
      const onLeave = mine.some((l) => l.from <= d && d <= l.to);
      row[d] = { s: buildStatus({ joined, date: d, today, nowMin, att, onLeave }), in: att?.checkIn || null, out: att?.checkOut || null, mins: log?.totalMinutes || 0, logged: !!log };
    }
  }
  return out;
}

// Employees who were present on `date` but have not filed a work log.
async function missingLogs(date) {
  if (!U.isWorkDay(date)) return [];
  const emps = await activeEmployees();
  const ids = emps.map((e) => e._id);
  const [atts, logs] = await Promise.all([Attendance.find({ date, user: { $in: ids } }).select("user"), WorkLog.find({ date, user: { $in: ids } }).select("user")]);
  const present = new Set(atts.map((a) => String(a.user))), filed = new Set(logs.map((l) => String(l.user)));
  return emps.filter((e) => present.has(String(e._id)) && !filed.has(String(e._id)));
}

async function recomputeTaskMinutes(taskIds) {
  for (const id of [...new Set(taskIds.filter(Boolean).map(String))]) {
    const logs = await WorkLog.find({ "entries.task": id }).select("entries");
    let total = 0;
    for (const l of logs) for (const e of l.entries) if (String(e.task) === id) total += e.minutes || 0;
    await Task.updateOne({ _id: id }, { $set: { loggedMinutes: total } });
  }
}

// Missing-log reminders. Runs on a timer AND whenever a manager opens the dashboard (so it also works when a free host was asleep).
async function checkMissingLogs() {
  const today = U.dateStr(), now = U.minutesNow();
  const days = [U.addDays(today, -1)];
  if (now >= U.WORK_END + 15) days.push(today);
  const mgrs = await managerIds();
  for (const d of days) {
    for (const u of await missingLogs(d)) {
      await notify(mgrs, { type: "log_missing", title: `${u.name} has not filled the work log`, body: `Work log for ${d} is missing`, link: `/logs?date=${d}&user=${u._id}`, key: `missing:${u._id}:${d}` });
      await notify([u._id], { type: "log_reminder", title: "Please fill your work log", body: `Your log for ${d} is still missing`, link: `/logs?date=${d}`, key: `missing-self:${u._id}:${d}` });
    }
  }
}
let lastCheck = 0;
async function maybeCheckMissingLogs() {
  if (Date.now() - lastCheck < 120000) return;
  lastCheck = Date.now();
  try { await checkMissingLogs(); } catch (e) { console.error("missing-log check failed:", e.message); }
}

module.exports = { activeEmployees, attendanceMap, missingLogs, recomputeTaskMinutes, checkMissingLogs, maybeCheckMissingLogs };
