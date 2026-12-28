const router = require("express").Router();
const { Timer, Task } = require("../models");
const { HttpError, bad, h, oid, auth } = require("../core");
const { stopTimer } = require("../services");

const staff = (req) => { if (req.user.role === "manager") throw new HttpError(403, "Timers are for team members"); };
router.use(auth);

router.get("/", h(async (req, res) => {
  const t = await Timer.findOne({ user: req.user._id });
  if (!t) return res.json({ timer: null });
  const task = await Task.findById(t.task).select("title");
  res.json({ timer: { task: { _id: t.task, title: task?.title || "Task" }, startedAt: t.startedAt } });
}));

router.post("/start", h(async (req, res) => {
  staff(req);
  const id = oid(req.body?.task, "task");
  const task = await Task.findById(id);
  if (!task || String(task.assignee) !== String(req.user._id)) throw new HttpError(403, "You can only time your own tasks");
  if (["completed", "in_review"].includes(task.status)) bad(task.status === "completed" ? "This task is completed" : "This task is waiting for review");
  const stopped = await stopTimer(req.user._id); // only one timer at a time
  if (["assigned", "pending"].includes(task.status)) { task.status = "in_progress"; task.startedAt = task.startedAt || new Date(); await task.save(); }
  const t = await Timer.create({ user: req.user._id, task: task._id });
  res.status(201).json({ timer: { task: { _id: task._id, title: task.title }, startedAt: t.startedAt }, stopped });
}));

router.post("/stop", h(async (req, res) => {
  staff(req);
  const r = await stopTimer(req.user._id);
  if (!r) bad("No timer is running");
  res.json(r);
}));
module.exports = router;
