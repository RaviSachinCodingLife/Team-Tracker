// Downloads for managers: attendance, work logs, tasks, team report, leave balances and payroll (Excel, CSV or PDF).
const router = require("express").Router();
const { User, Task, WorkLog, Leave, Payslip, Project } = require("../models");
const { bad, h, auth, manager } = require("../core");
const { activeStaff, leaveBalances } = require("../services");
const { monthData } = require("./attendance");
const { memberReport, overtimeData } = require("./reports");
const { sendTable } = require("../exporter");
const U = require("../util");

router.use(auth, manager);
const names = async () => new Map((await User.find({})).map((u) => [String(u._id), u]));
const code = { present: "P", absent: "A", leave: "L", holiday: "H", weekend: "-", future: "", not_in: "", na: "" };
const range = (q) => { const t = U.dateStr(); return { from: U.isDate(q.from) ? q.from : t.slice(0, 8) + "01", to: U.isDate(q.to) ? q.to : t }; };

router.get("/attendance", h(async (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || "") ? req.query.month : U.dateStr().slice(0, 7);
  const d = await monthData(req.user, month, req.query.user);
  const columns = [{ header: "Employee", key: "name", width: 22 }, { header: "Department", key: "dept", width: 16 }, ...d.days.map((x) => ({ header: String(+x.date.slice(8)), key: x.date, width: 3.2 })),
    { header: "Present", key: "p", width: 7 }, { header: "WFH", key: "w", width: 6 }, { header: "Absent", key: "a", width: 7 }, { header: "Leave", key: "l", width: 6 }, { header: "Hours", key: "h", width: 7 }];
  const rows = d.users.map((u) => { const cells = d.cells[String(u._id)], s = d.summary[String(u._id)], r = { name: u.name, dept: u.department || "", p: s.present, w: s.wfh, a: s.absent, l: s.leave, h: U.round1(s.loggedMinutes / 60) }; for (const day of d.days) { const c = cells[day.date]; r[day.date] = c.s === "present" ? (c.wfh ? "W" : "P") : code[c.s] ?? ""; } return r; });
  await sendTable(res, { format: req.query.format, title: `Attendance ${month}`, subtitle: "P = present, W = work from home, A = absent, L = leave, H = holiday, - = weekend", columns, rows, filename: `attendance-${month}` });
}));

router.get("/logs", h(async (req, res) => {
  const { from, to } = range(req.query), q = { date: { $gte: from, $lte: to } };
  if (req.query.user) q.user = req.query.user;
  const um = await names(), tasks = new Map((await Task.find({}).select("title")).map((t) => [String(t._id), t.title]));
  const rows = [];
  for (const l of (await WorkLog.find(q).sort({ date: 1 }))) for (const e of [...l.entries].sort((a, b) => a.start.localeCompare(b.start))) rows.push({ date: l.date, who: um.get(String(l.user))?.name || "", start: e.start, end: e.end, mins: e.minutes || 0, task: e.task ? tasks.get(String(e.task)) || "" : "General / other work", what: e.description, src: e.source === "timer" ? "Timer" : "Manual" });
  await sendTable(res, { format: req.query.format, title: "Daily work logs", subtitle: `${from} to ${to}`, columns: [{ header: "Date", key: "date", width: 11 }, { header: "Employee", key: "who", width: 18 }, { header: "From", key: "start", width: 7 }, { header: "To", key: "end", width: 7 }, { header: "Minutes", key: "mins", width: 8 }, { header: "Task", key: "task", width: 26 }, { header: "Work done", key: "what", width: 40 }, { header: "Source", key: "src", width: 8 }], rows, filename: `work-logs-${from}-to-${to}` });
}));

router.get("/tasks", h(async (req, res) => {
  const q = {}; if (req.query.project) q.project = req.query.project;
  const um = await names(), pm = new Map((await Project.find({})).map((p) => [String(p._id), p.name]));
  const rows = (await Task.find(q).sort({ expectedEnd: 1 })).map((t) => { const o = { ...t.toObject(), ...U.taskHealth(t.toObject(), U.dateStr()) }; return { project: pm.get(String(t.project)) || "", title: t.title, who: um.get(String(t.assignee))?.name || "", status: t.status.replace("_", " "), health: o.health.replace("_", " "), start: t.startDate, end: t.expectedEnd, progress: t.progress, expected: o.baseline, req: t.hoursRequired, logged: U.round1((t.loggedMinutes || 0) / 60) }; });
  await sendTable(res, { format: req.query.format, title: "Tasks", subtitle: `Generated ${U.dateStr()}`, columns: [{ header: "Project", key: "project", width: 16 }, { header: "Task", key: "title", width: 28 }, { header: "Assignee", key: "who", width: 18 }, { header: "Status", key: "status", width: 12 }, { header: "Health", key: "health", width: 11 }, { header: "Start", key: "start", width: 11 }, { header: "Due", key: "end", width: 11 }, { header: "Progress %", key: "progress", width: 9 }, { header: "Expected %", key: "expected", width: 9 }, { header: "Hours planned", key: "req", width: 9 }, { header: "Hours logged", key: "logged", width: 9 }], rows, filename: `tasks-${U.dateStr()}` });
}));

router.get("/team-report", h(async (req, res) => {
  const { from, to } = range(req.query), rows = [];
  for (const u of await activeStaff()) { const r = await memberReport(u, from, to); rows.push({ who: u.name, role: u.jobTitle || "", done: `${r.tasks.completed}/${r.tasks.total}`, ontime: r.tasks.onTimeRate === null ? "" : r.tasks.onTimeRate, overdue: r.tasks.overdue, hours: r.hours.logged, planned: r.hours.estimated, present: r.attendance.present, absent: r.attendance.absent, leave: r.attendance.leave, comp: r.logs.compliance, goals: r.goals.avgPercent === null ? "" : r.goals.avgPercent }); }
  await sendTable(res, { format: req.query.format, title: "Team performance report", subtitle: `${from} to ${to}`, columns: [{ header: "Employee", key: "who", width: 20 }, { header: "Role", key: "role", width: 18 }, { header: "Tasks done", key: "done", width: 10 }, { header: "On time %", key: "ontime", width: 9 }, { header: "Overdue", key: "overdue", width: 8 }, { header: "Hours logged", key: "hours", width: 10 }, { header: "Hours planned", key: "planned", width: 10 }, { header: "Present", key: "present", width: 8 }, { header: "Absent", key: "absent", width: 8 }, { header: "Leave", key: "leave", width: 8 }, { header: "Log discipline %", key: "comp", width: 10 }, { header: "Goals avg %", key: "goals", width: 10 }], rows, filename: `team-report-${from}-to-${to}` });
}));

router.get("/overtime", h(async (req, res) => {
  const { from, to } = range(req.query), d = await overtimeData(from, to, req.query.user || undefined);
  const rows = d.rows.map((r) => ({ who: r.user.name, dept: r.user.department || "", date: r.date, kind: r.nonWorkingDay ? "Weekend / holiday" : "Working day", from: r.from || "", to: r.to || "", total: U.round1(r.totalMinutes / 60), extra: U.round1(r.extraMinutes / 60), approved: U.round1(r.approvedMinutes / 60) }));
  await sendTable(res, { format: req.query.format, title: "Overtime", subtitle: `${from} to ${to}. Hours above ${U.round1(d.workMinutes / 60)} per day.`, columns: [{ header: "Employee", key: "who", width: 20 }, { header: "Department", key: "dept", width: 14 }, { header: "Date", key: "date", width: 11 }, { header: "Day", key: "kind", width: 16 }, { header: "From", key: "from", width: 7 }, { header: "To", key: "to", width: 7 }, { header: "Hours logged", key: "total", width: 11 }, { header: "Extra hours", key: "extra", width: 10 }, { header: "Approved OT (h)", key: "approved", width: 12 }], rows, filename: `overtime-${from}-to-${to}` });
}));

router.get("/leaves", h(async (req, res) => {
  const year = /^\d{4}$/.test(req.query.year || "") ? req.query.year : U.dateStr().slice(0, 4), rows = [];
  for (const u of await activeStaff()) { const b = await leaveBalances(u._id, year); const f = (t) => (b[t].quota === null ? `${b[t].used} used` : `${b[t].used}/${b[t].quota}`); rows.push({ who: u.name, dept: u.department || "", casual: f("casual"), sick: f("sick"), earned: f("earned"), unpaid: f("unpaid"), other: f("other"), left: b.casual.remaining === null ? "" : b.casual.remaining, left2: b.sick.remaining === null ? "" : b.sick.remaining }); }
  await sendTable(res, { format: req.query.format, title: `Leave balances ${year}`, subtitle: "Used / yearly quota", columns: [{ header: "Employee", key: "who", width: 20 }, { header: "Department", key: "dept", width: 16 }, { header: "Casual", key: "casual", width: 10 }, { header: "Sick", key: "sick", width: 10 }, { header: "Earned", key: "earned", width: 10 }, { header: "Unpaid", key: "unpaid", width: 10 }, { header: "Other", key: "other", width: 10 }, { header: "Casual left", key: "left", width: 10 }, { header: "Sick left", key: "left2", width: 10 }], rows, filename: `leave-balances-${year}` });
}));

router.get("/payroll", h(async (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || "") ? req.query.month : bad("Choose a month");
  const um = await names();
  const rows = (await Payslip.find({ month }).sort({ createdAt: 1 })).map((p) => ({ who: um.get(String(p.user))?.name || "", wd: p.workingDays, pd: p.presentDays, ld: p.paidLeaveDays, lop: p.lopDays, gross: p.gross, lopAmt: p.lopAmount, ded: p.pf + p.tax + p.otherFixed + (p.otherDeduction || 0), bonus: p.bonus || 0, net: p.net, status: p.status }));
  await sendTable(res, { format: req.query.format, title: `Payroll ${month}`, subtitle: "Amounts in INR", columns: [{ header: "Employee", key: "who", width: 20 }, { header: "Working days", key: "wd", width: 9 }, { header: "Present", key: "pd", width: 8 }, { header: "Paid leave", key: "ld", width: 8 }, { header: "LOP days", key: "lop", width: 8 }, { header: "Gross", key: "gross", width: 11 }, { header: "LOP amount", key: "lopAmt", width: 11 }, { header: "Deductions", key: "ded", width: 11 }, { header: "Bonus", key: "bonus", width: 10 }, { header: "Net pay", key: "net", width: 11 }, { header: "Status", key: "status", width: 10 }], rows, filename: `payroll-${month}` });
}));
module.exports = router;
