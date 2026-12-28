const router = require("express").Router();
const { WorkLog, Task, User } = require("../models");
const { HttpError, bad, h, oid, auth, managerOrLead, scopeOf, inScope } = require("../core");
const { missingLogs, recomputeTaskMinutes, lengthChecks, notifyLogFiled, overtimeMinutes } = require("../services");
const U = require("../util");

router.use(auth);

router.get("/rules", h(async (req, res) => {
  const date = U.isDate(req.query.date) ? req.query.date : U.dateStr();
  const ot = req.user.role === "manager" ? 0 : await overtimeMinutes(req.user._id, date);
  res.json({ start: U.toHM(U.LOG_START), end: U.toHM(Math.min(Math.max(U.LOG_END, U.WORK_END + ot), 1439)), workStart: U.toHM(U.WORK_START), standardEnd: U.toHM(U.WORK_END), overtimeMinutes: ot, workMinutes: U.WORK_MINUTES, workDays: U.WORK_DAYS, today: U.dateStr(), timezone: U.TZ });
}));

router.get("/missing", managerOrLead, h(async (req, res) => {
  const date = U.isDate(req.query.date) ? req.query.date : U.dateStr(), scope = await scopeOf(req.user);
  res.json({ date, due: date < U.dateStr() || U.minutesNow() >= U.WORK_END, users: (await missingLogs(date)).filter((u) => inScope(scope, u._id) && String(u._id) !== String(req.user._id)) });
}));

router.get("/", h(async (req, res) => {
  const q = {}, scope = await scopeOf(req.user);
  if (req.user.role === "employee") q.user = req.user._id;
  else if (req.query.user) { oid(req.query.user, "user"); if (!inScope(scope, req.query.user)) throw new HttpError(403, "That person is not on your team"); q.user = req.query.user; }
  else if (scope) q.user = { $in: [...scope] };
  const { date, from, to } = req.query;
  if (date) { if (!U.isDate(date)) bad("Invalid date"); q.date = date; }
  else if (from || to) { q.date = {}; if (from) q.date.$gte = String(from); if (to) q.date.$lte = String(to); }
  else if (req.user.role !== "employee") q.date = U.dateStr();
  res.json(await WorkLog.find(q).sort({ date: -1, submittedAt: -1 }).limit(500));
}));

router.put("/:date", h(async (req, res) => {
  if (req.user.role === "manager") throw new HttpError(403, "Only team members fill work logs");
  const date = req.params.date, today = U.dateStr(), nowMin = U.minutesNow();
  if (!U.isDate(date)) bad("Invalid date");
  if (date > today) bad("You cannot fill a log for a future date");
  if (date < U.addDays(today, -7)) bad("Logs can only be added or edited for the last 7 days");
  const raw = Array.isArray(req.body?.entries) ? req.body.entries : [];
  if (!raw.length) bad("Add at least one work entry");
  if (raw.length > 40) bad("Too many entries");
  const winEnd = Math.min(Math.max(U.LOG_END, U.WORK_END + (await overtimeMinutes(req.user._id, date))), 1439);
  const myTasks = new Set((await Task.find({ assignee: req.user._id }).select("_id")).map((t) => String(t._id)));
  const entries = raw.map((e, i) => {
    const n = i + 1, s = U.hm(e.start), en = U.hm(e.end);
    if (!String(e.description || "").trim()) bad(`Entry ${n}: describe what you did`);
    if (s === null || en === null) bad(`Entry ${n}: start and end time are required`);
    if (en <= s) bad(`Entry ${n}: end time must be after the start time`);
    if (s < U.LOG_START || en > winEnd) bad(`Entry ${n}: times must be between ${U.toHM(U.LOG_START)} and ${U.toHM(winEnd)}`);
    if (e.task && !myTasks.has(String(e.task))) bad(`Entry ${n}: that task is not assigned to you`);
    return { task: e.task || undefined, description: String(e.description).trim(), start: e.start, end: e.end, minutes: en - s, source: e.source === "timer" ? "timer" : "manual" };
  });
  const sorted = [...entries].sort((a, b) => U.hm(a.start) - U.hm(b.start));
  for (let i = 1; i < sorted.length; i++) if (U.hm(sorted[i].start) < U.hm(sorted[i - 1].end)) bad(`Entries overlap: ${sorted[i - 1].start}-${sorted[i - 1].end} and ${sorted[i].start}-${sorted[i].end}`);
  const totalMinutes = entries.reduce((a, e) => a + e.minutes, 0);
  const prev = await WorkLog.findOne({ user: req.user._id, date });
  const affected = [...(prev?.entries || []).map((e) => e.task), ...entries.map((e) => e.task)];
  const log = await WorkLog.findOneAndUpdate({ user: req.user._id, date }, { $set: { entries, note: req.body?.note || "", totalMinutes, submittedAt: new Date() } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  await recomputeTaskMinutes(affected);
  await notifyLogFiled(req.user, date, totalMinutes, entries.length);
  // 8-hour check: when the day is over, when this is the final log before logging out, or straight away when the log is already over the expected hours
  if (req.body?.final || date < today || nowMin >= U.WORK_END || totalMinutes > U.WORK_MINUTES) await lengthChecks(req.user, date, totalMinutes, { refresh: true });
  res.json(log);
}));

module.exports = router;
