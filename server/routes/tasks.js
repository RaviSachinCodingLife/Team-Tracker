const router = require("express").Router();
const express = require("express");
const { Task, User, Project, File } = require("../models");
const { HttpError, bad, h, oid, auth, managerOrLead, notify, supervisorIds, teamIds, scopeOf, inScope, parseMentions } = require("../core");
const { loadTask, taskRights } = require("../access");
const U = require("../util");

const dec = (t) => { const o = t.toObject ? t.toObject() : t; return { ...o, ...U.taskHealth(o, U.dateStr()), loggedHours: U.round1((o.loggedMinutes || 0) / 60) }; };
const link = (t) => `/tasks?task=${t._id}`;
const pick = (b) => ({ title: b.title, details: b.details, project: b.project, assignee: b.assignee, priority: b.priority, startDate: b.startDate, expectedEnd: b.expectedEnd, hoursRequired: b.hoursRequired });

function check(t, { needProject }) {
  if (!String(t.title || "").trim()) bad("Task name is required");
  if (!String(t.details || "").trim()) bad("Task details are required");
  if (needProject && !t.project) bad("Please choose a project");
  if (!t.assignee) bad("Please choose who this task is assigned to");
  if (!U.isDate(t.startDate)) bad("Start date is required");
  if (!U.isDate(t.expectedEnd)) bad("Expected end date is required");
  if (t.expectedEnd < t.startDate) bad("Expected end date cannot be before the start date");
  if (!(Number(t.hoursRequired) > 0)) bad("Hours required must be greater than 0");
  if (t.priority && !["low", "medium", "high"].includes(t.priority)) bad("Invalid priority");
}
// the assignee must be an active team member who belongs to the project (a project with no members yet adopts the assignee)
async function checkAssignment(user, t) {
  oid(t.assignee, "assignee");
  const a = await User.findById(t.assignee);
  if (!a || !a.active || a.role === "manager") bad("The selected person is not an active team member");
  if (t.project) {
    oid(t.project, "project");
    const p = await Project.findById(t.project);
    if (!p || !p.active) bad("That project is not available");
    if (user.role === "lead" && String(p.lead) !== String(user._id)) throw new HttpError(403, "You can only assign tasks in projects you lead");
    if (p.members.length && !p.members.some((m) => String(m) === String(a._id))) bad(`${a.name} is not a member of ${p.name}. Add them to the project first.`);
    if (!p.members.length) { p.members.push(a._id); await p.save(); }
  }
  if (user.role === "lead") {
    if (String(a._id) === String(user._id)) throw new HttpError(403, "Team leads cannot assign tasks to themselves");
    if (!(await teamIds(user)).includes(String(a._id))) throw new HttpError(403, "That person is not on your team");
  }
}
const needManage = (r) => { if (!r.manage) throw new HttpError(403, "Only a manager or the team lead can do this"); };
const supervisors = (t) => supervisorIds(t.assignee);

router.use(auth);

router.get("/", h(async (req, res) => {
  const q = {}, u = req.user;
  if (u.role === "manager") { if (req.query.assignee) q.assignee = oid(req.query.assignee, "assignee"); }
  else {
    const scope = await scopeOf(u);
    if (req.query.assignee) { oid(req.query.assignee, "assignee"); if (!inScope(scope, req.query.assignee)) throw new HttpError(403, "Not allowed"); q.assignee = req.query.assignee; }
    else q.assignee = { $in: [...scope] };
  }
  if (req.query.project) q.project = oid(req.query.project, "project");
  if (req.query.status) q.status = String(req.query.status);
  res.json((await Task.find(q).sort({ expectedEnd: 1, createdAt: -1 })).map(dec));
}));

router.get("/:id", h(async (req, res) => res.json(dec((await loadTask(req.user, req.params.id)).t))));

router.post("/", managerOrLead, h(async (req, res) => {
  const b = pick(req.body || {});
  check(b, { needProject: true }); await checkAssignment(req.user, b);
  const t = await Task.create({ ...b, hoursRequired: Number(b.hoursRequired), createdBy: req.user._id });
  if (String(t.assignee) !== String(req.user._id)) await notify([t.assignee], { type: "task_assigned", title: `New task: ${t.title}`, body: `Starts ${t.startDate} · due ${t.expectedEnd} · ${t.hoursRequired}h`, link: link(t) });
  res.status(201).json(dec(t));
}));

router.put("/:id", managerOrLead, h(async (req, res) => {
  const { t, ...r } = await loadTask(req.user, req.params.id); needManage(r);
  const b = pick(req.body || {}), merged = { ...t.toObject(), ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)) };
  check(merged, { needProject: !!t.project || b.project !== undefined });
  const reassigned = String(merged.assignee) !== String(t.assignee);
  if (reassigned || (b.project && String(b.project) !== String(t.project))) await checkAssignment(req.user, merged);
  for (const k of Object.keys(b)) if (b[k] !== undefined) t[k] = k === "hoursRequired" ? Number(b[k]) : b[k];
  await t.save();
  if (reassigned) await notify([t.assignee], { type: "task_assigned", title: `Task assigned to you: ${t.title}`, body: `Due ${t.expectedEnd}`, link: link(t) });
  res.json(dec(t));
}));

router.delete("/:id", managerOrLead, h(async (req, res) => {
  const { t, ...r } = await loadTask(req.user, req.params.id); needManage(r);
  await File.deleteMany({ task: t._id }); await t.deleteOne(); res.json({ ok: true });
}));

router.post("/:id/progress", h(async (req, res) => {
  const { t, ...r } = await loadTask(req.user, req.params.id);
  if (!r.mine && !r.manage) throw new HttpError(403, "Not allowed");
  const p = Math.round(Number(req.body?.progress));
  if (!(p >= 0 && p <= 100)) bad("Progress must be between 0 and 100");
  if (["completed", "in_review"].includes(t.status)) bad(t.status === "completed" ? "This task is already completed" : "This task is waiting for review");
  if (["assigned", "pending"].includes(t.status) && p > 0) { t.status = "in_progress"; t.startedAt = t.startedAt || new Date(); }
  t.progress = p; await t.save();
  res.json(dec(t));
}));

// Review flow. Assignee: start -> submit.  Manager or team lead: complete / pending (send back) / reopen.
router.post("/:id/status", h(async (req, res) => {
  const { t, ...r } = await loadTask(req.user, req.params.id);
  const { action, note } = req.body || {};
  const fail = (m) => { throw new HttpError(400, m); };
  if (action === "start") {
    if (!r.mine && !r.manage) throw new HttpError(403, "Not allowed");
    if (!["assigned", "pending"].includes(t.status)) fail("Only assigned or pending tasks can be started");
    t.status = "in_progress"; t.startedAt = t.startedAt || new Date();
  } else if (action === "submit") {
    if (!r.mine) throw new HttpError(403, "Only the assignee can submit this task for review");
    if (t.status !== "in_progress") fail(t.status === "assigned" ? "Start the task before submitting it for review" : "Only tasks in progress can be submitted");
    t.status = "in_review"; t.progress = 100; t.submittedAt = new Date(); t.reviewNote = note || undefined;
    await notify(await supervisors(t), { type: "task_review", title: `${req.user.name} submitted "${t.title}" for review`, body: note || "Ready for your review", link: link(t) });
  } else if (action === "complete") {
    needManage(r);
    if (t.status === "completed") fail("Already completed");
    t.status = "completed"; t.progress = 100; t.completedAt = new Date(); t.reviewNote = note || undefined;
    await notify([t.assignee], { type: "task_done", title: `Task completed: ${t.title}`, body: note || "Your task was marked complete", link: link(t) });
  } else if (action === "pending") {
    needManage(r);
    if (t.status === "completed") fail("Reopen the task first");
    if (!String(note || "").trim()) fail("Please add a note explaining what is pending");
    t.status = "pending"; t.progress = Math.min(t.progress, 90); t.reviewNote = String(note).trim();
    await notify([t.assignee], { type: "task_pending", title: `Marked pending: ${t.title}`, body: t.reviewNote, link: link(t) });
  } else if (action === "reopen") {
    needManage(r);
    t.status = "in_progress"; t.completedAt = undefined; t.progress = Math.min(t.progress, 90);
    await notify([t.assignee], { type: "task_pending", title: `Task reopened: ${t.title}`, body: note || "", link: link(t) });
  } else fail("Unknown action");
  await t.save();
  res.json(dec(t));
}));

router.post("/:id/comments", h(async (req, res) => {
  const { t, mine } = await loadTask(req.user, req.params.id);
  const text = String(req.body?.text || "").trim();
  if (!text) bad("Comment cannot be empty");
  if (text.length > 1000) bad("Comment is too long");
  t.comments.push({ user: req.user._id, text }); await t.save();
  const to = mine ? await supervisors(t) : [t.assignee];
  const mentioned = parseMentions(text, await User.find({ active: true, _id: { $ne: req.user._id } }));
  await notify(mentioned, { type: "mention", title: `${req.user.name} mentioned you on "${t.title}"`, body: text.slice(0, 120), link: link(t) });
  await notify(to.filter((x) => String(x) !== String(req.user._id) && !mentioned.includes(String(x))), { type: "task_comment", title: `${req.user.name} commented on "${t.title}"`, body: text.slice(0, 120), link: link(t) });
  res.status(201).json(dec(t));
}));

// ---- checklist (sub-tasks): ticking items moves the progress bar ----
function syncProgress(t) {
  if (!t.subtasks.length || ["completed", "in_review"].includes(t.status)) return;
  t.progress = Math.round((t.subtasks.filter((s) => s.done).length / t.subtasks.length) * 100);
  if (["assigned", "pending"].includes(t.status) && t.progress > 0) { t.status = "in_progress"; t.startedAt = t.startedAt || new Date(); }
}
const canEdit = (r) => { if (!r.mine && !r.manage) throw new HttpError(403, "Not allowed"); };
router.post("/:id/subtasks", h(async (req, res) => {
  const { t, ...r } = await loadTask(req.user, req.params.id); canEdit(r);
  const text = String(req.body?.text || "").trim();
  if (!text) bad("Checklist item cannot be empty");
  if (t.subtasks.length >= 40) bad("A task can have at most 40 checklist items");
  t.subtasks.push({ text: text.slice(0, 200) }); syncProgress(t); await t.save();
  res.status(201).json(dec(t));
}));
router.put("/:id/subtasks/:sid", h(async (req, res) => {
  const { t, ...r } = await loadTask(req.user, req.params.id); canEdit(r);
  const s = t.subtasks.id(req.params.sid);
  if (!s) throw new HttpError(404, "Checklist item not found");
  if (["completed"].includes(t.status)) bad("This task is already completed");
  if (req.body?.done !== undefined) { s.done = !!req.body.done; s.by = req.user._id; s.at = new Date(); }
  if (req.body?.text !== undefined) { const x = String(req.body.text).trim(); if (!x) bad("Checklist item cannot be empty"); s.text = x.slice(0, 200); }
  syncProgress(t); await t.save();
  res.json(dec(t));
}));
router.delete("/:id/subtasks/:sid", h(async (req, res) => {
  const { t, ...r } = await loadTask(req.user, req.params.id); canEdit(r);
  const s = t.subtasks.id(req.params.sid);
  if (!s) throw new HttpError(404, "Checklist item not found");
  s.deleteOne(); syncProgress(t); await t.save();
  res.json(dec(t));
}));

// ---- attachments: links, or small files stored in the database (3 MB each) ----
const MAX_FILE = 3 * 1024 * 1024;
router.post("/:id/attachments", h(async (req, res) => {
  const { t, ...r } = await loadTask(req.user, req.params.id); canEdit(r);
  const url = String(req.body?.url || "").trim();
  if (!/^https?:\/\/[^\s]+$/i.test(url)) bad("Please enter a valid link starting with http:// or https://");
  if (t.attachments.length >= 15) bad("A task can have at most 15 attachments");
  let name = String(req.body?.name || "").trim(); if (!name) { try { name = new URL(url).hostname; } catch { name = "Link"; } }
  t.attachments.push({ kind: "link", name: name.slice(0, 120), url, by: req.user._id }); await t.save();
  res.status(201).json(dec(t));
}));
router.post("/:id/attachments/file", express.raw({ type: () => true, limit: MAX_FILE }), h(async (req, res) => {
  const { t, ...r } = await loadTask(req.user, req.params.id); canEdit(r);
  if (!Buffer.isBuffer(req.body) || !req.body.length) bad("No file received");
  if (req.body.length > MAX_FILE) bad("Files can be at most 3 MB");
  if (t.attachments.length >= 15) bad("A task can have at most 15 attachments");
  const name = String(req.query.name || "file").replace(/[\\/\r\n]/g, "_").slice(0, 120) || "file";
  const f = await File.create({ name, mime: String(req.query.type || "application/octet-stream").slice(0, 100), size: req.body.length, data: req.body, task: t._id, uploadedBy: req.user._id });
  t.attachments.push({ kind: "file", name, fileId: f._id, size: f.size, by: req.user._id }); await t.save();
  res.status(201).json(dec(t));
}));
router.delete("/:id/attachments/:aid", h(async (req, res) => {
  const { t, ...r } = await loadTask(req.user, req.params.id);
  const a = t.attachments.id(req.params.aid);
  if (!a) throw new HttpError(404, "Attachment not found");
  if (String(a.by) !== String(req.user._id) && !r.manage) throw new HttpError(403, "Only the person who added it, or a manager, can remove it");
  if (a.fileId) await File.deleteOne({ _id: a.fileId });
  a.deleteOne(); await t.save();
  res.json(dec(t));
}));

module.exports = router;
