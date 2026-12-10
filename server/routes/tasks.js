const router = require("express").Router();
const { Task, User } = require("../models");
const { HttpError, bad, h, oid, auth, manager, notify, managerIds } = require("../core");
const U = require("../util");

const dec = (t) => { const o = t.toObject ? t.toObject() : t; return { ...o, ...U.taskHealth(o, U.dateStr()), loggedHours: U.round1((o.loggedMinutes || 0) / 60) }; };

function check(t) {
  if (!String(t.title || "").trim()) bad("Task name is required");
  if (!String(t.details || "").trim()) bad("Task details are required");
  if (!t.assignee) bad("Please choose who this task is assigned to");
  if (!U.isDate(t.startDate)) bad("Start date is required");
  if (!U.isDate(t.expectedEnd)) bad("Expected end date is required");
  if (t.expectedEnd < t.startDate) bad("Expected end date cannot be before the start date");
  if (!(Number(t.hoursRequired) > 0)) bad("Hours required must be greater than 0");
  if (t.priority && !["low", "medium", "high"].includes(t.priority)) bad("Invalid priority");
}
const pick = (b) => ({ title: b.title, details: b.details, assignee: b.assignee, priority: b.priority, startDate: b.startDate, expectedEnd: b.expectedEnd, hoursRequired: b.hoursRequired });
async function mustAssignee(id) {
  oid(id, "assignee");
  const u = await User.findById(id);
  if (!u || !u.active) bad("The selected person is not an active team member");
}
async function load(req) {
  oid(req.params.id, "task id");
  const t = await Task.findById(req.params.id);
  if (!t) throw new HttpError(404, "Task not found");
  if (req.user.role !== "manager" && String(t.assignee) !== String(req.user._id)) throw new HttpError(403, "This task is not assigned to you");
  return t;
}
const link = (t) => `/tasks?task=${t._id}`;

router.use(auth);

router.get("/", h(async (req, res) => {
  const q = {};
  if (req.user.role !== "manager") q.assignee = req.user._id;
  else if (req.query.assignee) q.assignee = oid(req.query.assignee, "assignee");
  if (req.query.status) q.status = String(req.query.status);
  res.json((await Task.find(q).sort({ expectedEnd: 1, createdAt: -1 })).map(dec));
}));

router.get("/:id", h(async (req, res) => res.json(dec(await load(req)))));

router.post("/", manager, h(async (req, res) => {
  const b = pick(req.body || {});
  check(b); await mustAssignee(b.assignee);
  const t = await Task.create({ ...b, hoursRequired: Number(b.hoursRequired), createdBy: req.user._id });
  if (String(t.assignee) !== String(req.user._id)) await notify([t.assignee], { type: "task_assigned", title: `New task: ${t.title}`, body: `Starts ${t.startDate} · due ${t.expectedEnd} · ${t.hoursRequired}h`, link: link(t) });
  res.status(201).json(dec(t));
}));

router.put("/:id", manager, h(async (req, res) => {
  const t = await load(req);
  const b = pick(req.body || {}), merged = { ...t.toObject(), ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)) };
  check(merged);
  const reassigned = String(merged.assignee) !== String(t.assignee);
  if (reassigned) await mustAssignee(merged.assignee);
  for (const k of Object.keys(b)) if (b[k] !== undefined) t[k] = k === "hoursRequired" ? Number(b[k]) : b[k];
  await t.save();
  if (reassigned) await notify([t.assignee], { type: "task_assigned", title: `Task assigned to you: ${t.title}`, body: `Due ${t.expectedEnd}`, link: link(t) });
  res.json(dec(t));
}));

router.delete("/:id", manager, h(async (req, res) => { const t = await load(req); await t.deleteOne(); res.json({ ok: true }); }));

router.post("/:id/progress", h(async (req, res) => {
  const t = await load(req);
  const p = Math.round(Number(req.body?.progress));
  if (!(p >= 0 && p <= 100)) bad("Progress must be between 0 and 100");
  if (["completed", "in_review"].includes(t.status)) bad(t.status === "completed" ? "This task is already completed" : "This task is waiting for review");
  if (["assigned", "pending"].includes(t.status) && p > 0) { t.status = "in_progress"; t.startedAt = t.startedAt || new Date(); }
  t.progress = p; await t.save();
  res.json(dec(t));
}));

// Review flow. Employee: start -> submit.  Manager: complete / pending (send back) / reopen.
router.post("/:id/status", h(async (req, res) => {
  const t = await load(req);
  const { action, note } = req.body || {};
  const isMgr = req.user.role === "manager", mine = String(t.assignee) === String(req.user._id);
  const fail = (m) => { throw new HttpError(400, m); };
  if (action === "start") {
    if (!mine && !isMgr) throw new HttpError(403, "Not allowed");
    if (!["assigned", "pending"].includes(t.status)) fail("Only assigned or pending tasks can be started");
    t.status = "in_progress"; t.startedAt = t.startedAt || new Date();
  } else if (action === "submit") {
    if (!mine) throw new HttpError(403, "Only the assignee can submit this task for review");
    if (t.status !== "in_progress") fail(t.status === "assigned" ? "Start the task before submitting it for review" : "Only tasks in progress can be submitted");
    t.status = "in_review"; t.progress = 100; t.submittedAt = new Date(); t.reviewNote = note || undefined;
    await notify(await managerIds(), { type: "task_review", title: `${req.user.name} submitted "${t.title}" for review`, body: note || "Ready for your review", link: link(t) }, { refresh: false });
  } else if (action === "complete") {
    if (!isMgr) throw new HttpError(403, "Only a manager can mark a task complete");
    if (t.status === "completed") fail("Already completed");
    t.status = "completed"; t.progress = 100; t.completedAt = new Date(); t.reviewNote = note || undefined;
    await notify([t.assignee], { type: "task_done", title: `Task completed: ${t.title}`, body: note || "Your manager marked this task complete", link: link(t) });
  } else if (action === "pending") {
    if (!isMgr) throw new HttpError(403, "Only a manager can mark a task pending");
    if (t.status === "completed") fail("Reopen the task first");
    if (!String(note || "").trim()) fail("Please add a note explaining what is pending");
    t.status = "pending"; t.progress = Math.min(t.progress, 90); t.reviewNote = String(note).trim();
    await notify([t.assignee], { type: "task_pending", title: `Marked pending: ${t.title}`, body: t.reviewNote, link: link(t) });
  } else if (action === "reopen") {
    if (!isMgr) throw new HttpError(403, "Only a manager can reopen a task");
    t.status = "in_progress"; t.completedAt = undefined; t.progress = Math.min(t.progress, 90);
    await notify([t.assignee], { type: "task_pending", title: `Task reopened: ${t.title}`, body: note || "", link: link(t) });
  } else fail("Unknown action");
  await t.save();
  res.json(dec(t));
}));

router.post("/:id/comments", h(async (req, res) => {
  const t = await load(req);
  const text = String(req.body?.text || "").trim();
  if (!text) bad("Comment cannot be empty");
  if (text.length > 1000) bad("Comment is too long");
  t.comments.push({ user: req.user._id, text }); await t.save();
  const to = req.user.role === "manager" ? [t.assignee] : await managerIds();
  await notify(to.filter((x) => String(x) !== String(req.user._id)), { type: "task_comment", title: `${req.user.name} commented on "${t.title}"`, body: text.slice(0, 120), link: link(t) });
  res.status(201).json(dec(t));
}));

module.exports = router;
