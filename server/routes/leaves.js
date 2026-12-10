const router = require("express").Router();
const { Leave } = require("../models");
const { HttpError, bad, h, oid, auth, manager, notify, managerIds } = require("../core");
const U = require("../util");

router.use(auth);
router.get("/", h(async (req, res) => {
  const q = req.user.role === "manager" ? {} : { user: req.user._id };
  if (req.query.status) q.status = String(req.query.status);
  res.json(await Leave.find(q).sort({ createdAt: -1 }).limit(300));
}));

router.post("/", h(async (req, res) => {
  if (req.user.role !== "employee") throw new HttpError(403, "Only team members apply for leave");
  const { type, from, to, reason } = req.body || {};
  if (!U.isDate(from) || !U.isDate(to)) bad("From and to dates are required");
  if (to < from) bad("The end date cannot be before the start date");
  if (from < U.addDays(U.dateStr(), -30)) bad("Leave can be applied at most 30 days back");
  if (U.dayNum(to) - U.dayNum(from) > 120) bad("Leave cannot be longer than 120 days");
  if (!String(reason || "").trim()) bad("Please give a reason");
  const days = U.workingDays(from, to);
  if (!days) bad("The selected dates have no working days");
  const clash = await Leave.findOne({ user: req.user._id, status: { $in: ["pending", "approved"] }, from: { $lte: to }, to: { $gte: from } });
  if (clash) bad(`You already have a ${clash.status} leave from ${clash.from} to ${clash.to}`);
  const l = await Leave.create({ user: req.user._id, type: type || "casual", from, to, days, reason: String(reason).trim() });
  await notify(await managerIds(), { type: "leave_request", title: `${req.user.name} applied for leave`, body: `${from} to ${to} · ${days} working ${days === 1 ? "day" : "days"} · ${l.type}`, link: `/leaves?leave=${l._id}` });
  res.status(201).json(l);
}));

router.post("/:id/decision", manager, h(async (req, res) => {
  oid(req.params.id);
  const l = await Leave.findById(req.params.id);
  if (!l) throw new HttpError(404, "Leave request not found");
  if (l.status !== "pending") bad(`This request is already ${l.status}`);
  const { decision, note } = req.body || {};
  if (!["approved", "rejected"].includes(decision)) bad("Decision must be approved or rejected");
  l.status = decision; l.decidedBy = req.user._id; l.decidedAt = new Date(); l.decisionNote = note || ""; await l.save();
  await notify([l.user], { type: "leave_decision", title: `Your leave was ${decision}`, body: `${l.from} to ${l.to}${note ? " · " + note : ""}`, link: "/leaves" });
  res.json(l);
}));

router.post("/:id/cancel", h(async (req, res) => {
  oid(req.params.id);
  const l = await Leave.findById(req.params.id);
  if (!l || String(l.user) !== String(req.user._id)) throw new HttpError(404, "Leave request not found");
  if (!["pending", "approved"].includes(l.status)) bad("This request can no longer be cancelled");
  if (l.status === "approved" && l.from <= U.dateStr()) bad("An approved leave that already started cannot be cancelled");
  l.status = "cancelled"; await l.save();
  res.json(l);
}));
module.exports = router;
