const router = require("express").Router();
const { WorkLog, Task, User } = require("../models");
const { HttpError, bad, h, oid, auth, manager, notify, managerIds } = require("../core");
const { missingLogs, recomputeTaskMinutes } = require("../services");
const U = require("../util");

const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
router.use(auth);

router.get("/rules", (_req, res) => res.json({ start: fmt(U.WORK_START), end: fmt(U.WORK_END), today: U.dateStr(), timezone: U.TZ }));

router.get("/missing", manager, h(async (req, res) => {
  const date = U.isDate(req.query.date) ? req.query.date : U.dateStr();
  res.json({ date, due: date < U.dateStr() || U.minutesNow() >= U.WORK_END, users: await missingLogs(date) });
}));

router.get("/", h(async (req, res) => {
  const q = {};
  if (req.user.role !== "manager") q.user = req.user._id;
  else if (req.query.user) q.user = oid(req.query.user, "user");
  const { date, from, to } = req.query;
  if (date) { if (!U.isDate(date)) bad("Invalid date"); q.date = date; }
  else if (from || to) { q.date = {}; if (from) q.date.$gte = String(from); if (to) q.date.$lte = String(to); }
  else if (req.user.role === "manager") q.date = U.dateStr();
  res.json(await WorkLog.find(q).sort({ date: -1, submittedAt: -1 }).limit(300));
}));

router.put("/:date", h(async (req, res) => {
  if (req.user.role !== "employee") throw new HttpError(403, "Only team members fill work logs");
  const date = req.params.date, today = U.dateStr();
  if (!U.isDate(date)) bad("Invalid date");
  if (date > today) bad("You cannot fill a log for a future date");
  if (date < U.addDays(today, -7)) bad("Logs can only be added or edited for the last 7 days");
  const raw = Array.isArray(req.body?.entries) ? req.body.entries : [];
  if (!raw.length) bad("Add at least one work entry");
  if (raw.length > 30) bad("Too many entries");
  const myTasks = new Set((await Task.find({ assignee: req.user._id }).select("_id")).map((t) => String(t._id)));
  const entries = raw.map((e, i) => {
    const n = i + 1, s = U.hm(e.start), en = U.hm(e.end);
    if (!String(e.description || "").trim()) bad(`Entry ${n}: describe what you did`);
    if (s === null || en === null) bad(`Entry ${n}: start and end time are required`);
    if (en <= s) bad(`Entry ${n}: end time must be after the start time`);
    if (s < U.WORK_START || en > U.WORK_END) bad(`Entry ${n}: times must be between ${fmt(U.WORK_START)} and ${fmt(U.WORK_END)}`);
    if (e.task && !myTasks.has(String(e.task))) bad(`Entry ${n}: that task is not assigned to you`);
    return { task: e.task || undefined, description: String(e.description).trim(), start: e.start, end: e.end, minutes: en - s };
  });
  const sorted = [...entries].sort((a, b) => U.hm(a.start) - U.hm(b.start));
  for (let i = 1; i < sorted.length; i++) if (U.hm(sorted[i].start) < U.hm(sorted[i - 1].end)) bad(`Entries overlap: ${sorted[i - 1].start}-${sorted[i - 1].end} and ${sorted[i].start}-${sorted[i].end}`);
  const totalMinutes = entries.reduce((a, e) => a + e.minutes, 0);
  const prev = await WorkLog.findOne({ user: req.user._id, date });
  const affected = [...(prev?.entries || []).map((e) => e.task), ...entries.map((e) => e.task)];
  const log = await WorkLog.findOneAndUpdate({ user: req.user._id, date }, { $set: { entries, note: req.body?.note || "", totalMinutes, submittedAt: new Date() } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  await recomputeTaskMinutes(affected);
  await notify(await managerIds(), { type: "log_filed", title: `${req.user.name} filled the work log`, body: `${date} · ${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m across ${entries.length} ${entries.length === 1 ? "entry" : "entries"}`, link: `/logs?date=${date}&user=${req.user._id}`, key: `log:${req.user._id}:${date}` }, { refresh: true });
  res.json(log);
}));

module.exports = router;
