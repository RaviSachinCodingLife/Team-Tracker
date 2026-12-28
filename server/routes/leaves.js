const router = require("express").Router();
const { Leave, User } = require("../models");
const { HttpError, bad, h, oid, auth, manager, notify, managerIds, supervisorIds } = require("../core");
const { leaveBalances, getPolicy } = require("../services");
const U = require("../util");

const TYPES = ["casual", "sick", "earned", "unpaid", "other"];
const staffOnly = (req) => { if (req.user.role === "manager") throw new HttpError(403, "Only team members apply for leave"); };
const clone = (l, over) => { const o = l.toObject(); delete o._id; delete o.createdAt; delete o.updatedAt; delete o.__v; return { ...o, ...over }; };

router.use(auth);
router.get("/", h(async (req, res) => {
  const q = req.user.role === "manager" ? {} : { user: req.user._id };
  if (req.query.status) q.status = String(req.query.status);
  res.json(await Leave.find(q).sort({ createdAt: -1 }).limit(400));
}));

router.get("/balance", h(async (req, res) => {
  let uid = req.user._id;
  if (req.query.user && String(req.query.user) !== String(req.user._id)) { if (req.user.role !== "manager") throw new HttpError(403, "Not allowed"); uid = oid(req.query.user, "user"); }
  const year = /^\d{4}$/.test(req.query.year || "") ? req.query.year : U.dateStr().slice(0, 4);
  res.json({ year, balances: await leaveBalances(uid, year), policy: await getPolicy() });
}));

router.post("/", h(async (req, res) => {
  staffOnly(req);
  const { type, from, to, reason } = req.body || {};
  if (!U.isDate(from) || !U.isDate(to)) bad("From and to dates are required");
  if (to < from) bad("The end date cannot be before the start date");
  if (!TYPES.includes(type || "casual")) bad("Invalid leave type");
  if (from < U.addDays(U.dateStr(), -30)) bad("Leave can be applied at most 30 days back");
  if (U.dayNum(to) - U.dayNum(from) > 120) bad("Leave cannot be longer than 120 days");
  if (!String(reason || "").trim()) bad("Please give a reason");
  const days = U.workingDays(from, to);
  if (!days) bad("The selected dates are weekends or company holidays, so no leave is needed");
  const clash = await Leave.findOne({ user: req.user._id, status: { $in: ["pending", "approved"] }, from: { $lte: to }, to: { $gte: from } });
  if (clash) bad(`You already have a ${clash.status} leave from ${clash.from} to ${clash.to}`);
  const t = type || "casual", bal = (await leaveBalances(req.user._id, from.slice(0, 4)))[t];
  if (bal.quota === 0) bad(`${t[0].toUpperCase() + t.slice(1)} leave is not offered. Choose another type.`);
  if (bal.remaining !== null && days > bal.remaining) bad(`You only have ${bal.remaining} ${t} leave day${bal.remaining === 1 ? "" : "s"} left this year, but this request needs ${days}.`);
  const l = await Leave.create({ user: req.user._id, type: t, from, to, days, reason: String(reason).trim() });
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

// Cancel is only possible while the request is still pending. After approval the employee asks for a rollback instead.
router.post("/:id/cancel", h(async (req, res) => {
  oid(req.params.id);
  const l = await Leave.findById(req.params.id);
  if (!l || String(l.user) !== String(req.user._id)) throw new HttpError(404, "Leave request not found");
  if (l.status === "approved") bad("An approved leave cannot be cancelled directly. Use 'Request rollback' and give a reason.");
  if (l.status !== "pending") bad("This request can no longer be cancelled");
  l.status = "cancelled"; await l.save();
  res.json(l);
}));

// Rollback of an approved leave (all of it, or only some days, e.g. "I want to work on this day").
router.post("/:id/rollback", h(async (req, res) => {
  oid(req.params.id);
  const l = await Leave.findById(req.params.id);
  if (!l || String(l.user) !== String(req.user._id)) throw new HttpError(404, "Leave request not found");
  if (l.status !== "approved") bad("Only an approved leave can be rolled back");
  if (l.rollback?.status === "pending") bad("A rollback request is already waiting for the manager");
  const today = U.dateStr();
  const from = req.body?.from || l.from, to = req.body?.to || l.to;
  if (!U.isDate(from) || !U.isDate(to) || to < from) bad("Choose a valid range of days");
  if (from < l.from || to > l.to) bad("The days must be inside the approved leave");
  if (to < today) bad("Those days are already over, so they cannot be rolled back");
  const start = from < today ? today : from;
  if (!U.workingDays(start, to)) bad("There are no working days left in that range");
  if (!String(req.body?.reason || "").trim()) bad("Please give a reason (for example: I want to work on this day)");
  l.rollback = { status: "pending", from: start, to, reason: String(req.body.reason).trim(), requestedAt: new Date() }; await l.save();
  await notify(await managerIds(), { type: "leave_rollback", title: `${req.user.name} wants to roll back an approved leave`, body: `${start} to ${to}: ${l.rollback.reason}`, link: `/leaves?leave=${l._id}` });
  res.json(l);
}));

router.post("/:id/rollback/decision", manager, h(async (req, res) => {
  oid(req.params.id);
  const l = await Leave.findById(req.params.id);
  if (!l || l.rollback?.status !== "pending") throw new HttpError(404, "No rollback request is waiting");
  const { decision, note } = req.body || {};
  if (!["approved", "rejected"].includes(decision)) bad("Decision must be approved or rejected");
  const rb = l.rollback.toObject(); rb.status = decision; rb.decidedAt = new Date(); rb.note = note || "";
  if (decision === "approved") {
    // keep the days before and after the rolled-back range as approved leave
    const segs = [];
    if (rb.from > l.from) segs.push([l.from, U.addDays(rb.from, -1)]);
    if (rb.to < l.to) segs.push([U.addDays(rb.to, 1), l.to]);
    const real = segs.filter(([a, b]) => U.workingDays(a, b) > 0);
    if (!real.length) { l.status = "cancelled"; }
    else { l.from = real[0][0]; l.to = real[0][1]; l.days = U.workingDays(l.from, l.to); }
    for (const [a, b] of real.slice(1)) await Leave.create(clone(l, { from: a, to: b, days: U.workingDays(a, b), rollback: undefined }));
  }
  l.rollback = rb; await l.save();
  await notify([l.user], { type: "leave_decision", title: `Your rollback request was ${decision}`, body: `${rb.from} to ${rb.to}${note ? " · " + note : ""}`, link: "/leaves" });
  res.json(l);
}));
module.exports = router;
