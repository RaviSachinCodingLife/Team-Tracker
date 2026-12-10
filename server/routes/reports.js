const router = require("express").Router();
const { User, Task, WorkLog, Leave, Attendance } = require("../models");
const { HttpError, bad, h, oid, auth, manager } = require("../core");
const { activeEmployees, attendanceMap, missingLogs, maybeCheckMissingLogs } = require("../services");
const U = require("../util");

const dec = (t) => { const o = t.toObject ? t.toObject() : t; return { ...o, ...U.taskHealth(o, U.dateStr()), loggedHours: U.round1((o.loggedMinutes || 0) / 60) }; };
const weekStart = (today) => U.addDays(today, -((U.dow(today) + 6) % 7));
const sev = { high: 0, medium: 1, low: 2 };
router.use(auth);

// Gantt: every task with its baseline (where it should be today) and actual progress.
router.get("/gantt", h(async (req, res) => {
  const q = {};
  if (req.user.role !== "manager") q.assignee = req.user._id;
  else if (req.query.assignee) q.assignee = oid(req.query.assignee, "assignee");
  if (req.query.completed === "0") q.status = { $ne: "completed" };
  const tasks = (await Task.find(q).sort({ startDate: 1, expectedEnd: 1 })).map(dec);
  const summary = tasks.reduce((a, t) => ((a[t.health] = (a[t.health] || 0) + 1), a), {});
  res.json({ today: U.dateStr(), tasks, summary });
}));

async function memberReport(user, from, to) {
  const today = U.dateStr(), upto = to < today ? to : today;
  const tasks = await Task.find({ assignee: user._id, startDate: { $lte: to }, expectedEnd: { $gte: from } });
  const dtasks = tasks.map(dec);
  const done = dtasks.filter((t) => t.status === "completed");
  const onTime = done.filter((t) => t.completedAt && U.dateStr(new Date(t.completedAt)) <= t.expectedEnd).length;
  const count = (s) => dtasks.filter((t) => t.status === s).length;
  const logs = await WorkLog.find({ user: user._id, date: { $gte: from, $lte: to } });
  const loggedMinutes = logs.reduce((a, l) => a + (l.totalMinutes || 0), 0);
  const att = from <= upto ? (await attendanceMap([user], from, upto))[String(user._id)] : {};
  const days = Object.entries(att);
  const present = days.filter(([, v]) => v.s === "present").length, absent = days.filter(([, v]) => v.s === "absent").length, onLeave = days.filter(([, v]) => v.s === "leave").length;
  const dueLogs = days.filter(([d, v]) => v.s === "present" && U.isWorkDay(d) && (d < today || U.minutesNow() >= U.WORK_END)).length;
  const filed = days.filter(([d, v]) => v.s === "present" && U.isWorkDay(d) && v.logged).length;
  const leaves = await Leave.find({ user: user._id, from: { $lte: to }, to: { $gte: from } });
  const approvedDays = leaves.filter((l) => l.status === "approved").reduce((a, l) => a + U.workingDays(l.from < from ? from : l.from, l.to > to ? to : l.to), 0);
  return {
    user, from, to, workdays: U.workingDays(from, upto < from ? from : upto),
    tasks: { total: dtasks.length, completed: done.length, completedOnTime: onTime, inProgress: count("in_progress"), inReview: count("in_review"), pending: count("pending"), assigned: count("assigned"), overdue: dtasks.filter((t) => t.overdue).length, onTimeRate: done.length ? Math.round((onTime / done.length) * 100) : null, health: dtasks.reduce((a, t) => ((a[t.health] = (a[t.health] || 0) + 1), a), {}) },
    hours: { estimated: U.round1(dtasks.reduce((a, t) => a + (t.hoursRequired || 0), 0)), logged: U.round1(loggedMinutes / 60), avgPerDay: present ? U.round1(loggedMinutes / 60 / present) : 0 },
    attendance: { present, absent, leave: onLeave },
    logs: { filed, due: dueLogs, compliance: dueLogs ? Math.min(100, Math.round((filed / dueLogs) * 100)) : 100 },
    leaves: { approvedDays, pending: leaves.filter((l) => l.status === "pending").length },
    recentTasks: dtasks.sort((a, b) => (a.expectedEnd < b.expectedEnd ? 1 : -1)).slice(0, 30),
  };
}

router.get("/member/:id", h(async (req, res) => {
  oid(req.params.id, "user");
  if (req.user.role !== "manager" && String(req.user._id) !== req.params.id) throw new HttpError(403, "You can only view your own report");
  const user = await User.findById(req.params.id);
  if (!user) throw new HttpError(404, "User not found");
  const today = U.dateStr();
  const from = U.isDate(req.query.from) ? req.query.from : today.slice(0, 8) + "01";
  const to = U.isDate(req.query.to) ? req.query.to : today;
  if (to < from) bad("The 'to' date cannot be before 'from'");
  res.json(await memberReport(user, from, to));
}));

router.get("/team", manager, h(async (req, res) => {
  const today = U.dateStr();
  const from = U.isDate(req.query.from) ? req.query.from : today.slice(0, 8) + "01";
  const to = U.isDate(req.query.to) ? req.query.to : today;
  const out = [];
  for (const u of await activeEmployees()) { const r = await memberReport(u, from, to); delete r.recentTasks; out.push(r); }
  res.json({ from, to, members: out });
}));

router.get("/dashboard", h(async (req, res) => {
  const today = U.dateStr(), nowMin = U.minutesNow();
  const people = await User.find({});
  const byId = Object.fromEntries(people.map((u) => [String(u._id), u]));
  const nm = (id) => byId[String(id)]?.name || "Someone";

  if (req.user.role === "manager") {
    maybeCheckMissingLogs();
    const emps = await activeEmployees();
    const tasks = (await Task.find({})).map(dec);
    const open = tasks.filter((t) => t.status !== "completed");
    const att = (await attendanceMap(emps, today, today));
    const todayRow = emps.map((e) => ({ user: e, ...att[String(e._id)][today] }));
    const attention = [];
    for (const t of open) {
      const who = nm(t.assignee), link = `/tasks?task=${t._id}`;
      if (t.status === "in_review") attention.push({ id: `rev-${t._id}`, kind: "review", severity: "medium", title: t.title, sub: `${who} submitted this for review`, link, user: t.assignee });
      else if (t.overdue) attention.push({ id: `od-${t._id}`, kind: "overdue", severity: "high", title: t.title, sub: `${who} · was due ${t.expectedEnd}`, link, user: t.assignee });
      else if (t.health === "delayed") attention.push({ id: `dl-${t._id}`, kind: "delayed", severity: "medium", title: t.title, sub: `${who} · ${t.progress}% done, should be ${t.baseline}%`, link, user: t.assignee });
      else if (t.health === "at_risk") attention.push({ id: `ar-${t._id}`, kind: "at_risk", severity: "low", title: t.title, sub: `${who} · ${t.progress}% done, should be ${t.baseline}%`, link, user: t.assignee });
    }
    for (const l of await Leave.find({ status: "pending" }).sort({ createdAt: 1 })) attention.push({ id: `lv-${l._id}`, kind: "leave", severity: "medium", title: `${nm(l.user)} requested leave`, sub: `${l.from} to ${l.to} · ${l.days} working days`, link: `/leaves?leave=${l._id}`, user: l.user });
    for (const d of [U.addDays(today, -1), today]) {
      if (d === today && nowMin < U.WORK_END) continue;
      for (const u of await missingLogs(d)) attention.push({ id: `log-${u._id}-${d}`, kind: "log", severity: "high", title: `${u.name} has not filled the work log`, sub: `Log for ${d}`, link: `/logs?date=${d}&user=${u._id}`, user: u._id });
    }
    if (U.isWorkDay(today) && nowMin >= U.WORK_START + 120) for (const r of todayRow) if (r.s === "not_in") attention.push({ id: `ab-${r.user._id}`, kind: "absent", severity: "low", title: `${r.user.name} has not checked in today`, sub: "No leave on record", link: `/attendance?date=${today}`, user: r.user._id });
    attention.sort((a, b) => sev[a.severity] - sev[b.severity]);
    const weekAgo = U.addDays(today, -7);
    res.json({
      role: "manager", today,
      stats: {
        team: emps.length, present: todayRow.filter((r) => r.s === "present").length, onLeave: todayRow.filter((r) => r.s === "leave").length,
        notIn: todayRow.filter((r) => r.s === "not_in" || r.s === "absent").length, open: open.length, inReview: open.filter((t) => t.status === "in_review").length,
        overdue: open.filter((t) => t.overdue).length, atRisk: open.filter((t) => t.health === "at_risk" || t.health === "delayed").length,
        completedWeek: tasks.filter((t) => t.status === "completed" && t.completedAt && U.dateStr(new Date(t.completedAt)) >= weekAgo).length,
      },
      attention,
      today_team: todayRow.map((r) => ({ user: r.user, status: r.s, in: r.in, logged: r.logged })),
      workload: emps.map((e) => { const mine = open.filter((t) => String(t.assignee) === String(e._id)); return { user: e, open: mine.length, progress: mine.length ? Math.round(mine.reduce((a, t) => a + t.progress, 0) / mine.length) : 0, delayed: mine.filter((t) => ["delayed", "at_risk"].includes(t.health)).length }; }),
      recentLogs: await WorkLog.find({}).sort({ submittedAt: -1 }).limit(6),
    });
    return;
  }

  const me = req.user, mine = (await Task.find({ assignee: me._id })).map(dec);
  const open = mine.filter((t) => t.status !== "completed");
  const att = await Attendance.findOne({ user: me._id, date: today });
  const filedToday = !!(await WorkLog.exists({ user: me._id, date: today }));
  const attention = [];
  for (const t of open) {
    const link = `/tasks?task=${t._id}`;
    if (t.status === "pending") attention.push({ id: `pd-${t._id}`, kind: "pending", severity: "high", title: t.title, sub: `Sent back by your manager: ${t.reviewNote || "needs more work"}`, link });
    else if (t.overdue && t.status !== "in_review") attention.push({ id: `od-${t._id}`, kind: "overdue", severity: "high", title: t.title, sub: `Was due ${t.expectedEnd}`, link });
    else if (t.status !== "in_review" && t.expectedEnd <= U.addDays(today, 2)) attention.push({ id: `due-${t._id}`, kind: "due_soon", severity: "medium", title: t.title, sub: `Due ${t.expectedEnd} · ${t.progress}% done`, link });
    else if (t.health === "at_risk" || t.health === "delayed") attention.push({ id: `ar-${t._id}`, kind: "at_risk", severity: "low", title: t.title, sub: `${t.progress}% done, should be ${t.baseline}%`, link });
  }
  const yesterday = U.addDays(today, -1);
  if (U.isWorkDay(yesterday) && (await missingLogs(yesterday)).some((u) => String(u._id) === String(me._id))) attention.push({ id: "log-y", kind: "log", severity: "high", title: "Yesterday's work log is missing", sub: "Please fill it in now", link: `/logs?date=${yesterday}` });
  if (att && !filedToday && U.isWorkDay(today)) attention.push({ id: "log-t", kind: "log", severity: "medium", title: "Fill today's work log", sub: "Required before you log out", link: `/logs?date=${today}` });
  attention.sort((a, b) => sev[a.severity] - sev[b.severity]);
  const wk = weekStart(today);
  const weekLogs = await WorkLog.find({ user: me._id, date: { $gte: wk, $lte: today } });
  const monthAtt = (await attendanceMap([me], today.slice(0, 8) + "01", today))[String(me._id)];
  res.json({
    role: "employee", today,
    stats: {
      open: open.length, inReview: open.filter((t) => t.status === "in_review").length, overdue: open.filter((t) => t.overdue).length,
      hoursWeek: U.round1(weekLogs.reduce((a, l) => a + (l.totalMinutes || 0), 0) / 60),
      presentMonth: Object.values(monthAtt).filter((v) => v.s === "present").length,
      completed: mine.filter((t) => t.status === "completed").length,
    },
    attention, checkedIn: att?.checkIn || null, logFiled: filedToday,
    tasks: open.sort((a, b) => (a.expectedEnd < b.expectedEnd ? -1 : 1)).slice(0, 8),
  });
}));

module.exports = router;
