// Work-from-home, overtime and attendance-correction requests. Approved by the manager, like leaves.
const router = require("express").Router();
const { Request, Attendance } = require("../models");
const { HttpError, bad, h, oid, auth, manager, notify, managerIds } = require("../core");
const U = require("../util");

const LABEL = { wfh: "work from home", overtime: "overtime", correction: "attendance correction" };
router.use(auth);

router.get("/", h(async (req, res) => {
  const q = req.user.role === "manager" ? {} : { user: req.user._id };
  if (req.query.status) q.status = String(req.query.status);
  if (req.query.kind) q.kind = String(req.query.kind);
  res.json(await Request.find(q).sort({ createdAt: -1 }).limit(400));
}));

router.post("/", h(async (req, res) => {
  if (req.user.role === "manager") throw new HttpError(403, "Only team members send requests");
  const b = req.body || {}, today = U.dateStr();
  if (!LABEL[b.kind]) bad("Choose a request type");
  if (!U.isDate(b.date)) bad("Date is required");
  if (!String(b.reason || "").trim()) bad("Please give a reason");
  const doc = { user: req.user._id, kind: b.kind, date: b.date, reason: String(b.reason).trim() };
  if (b.kind === "wfh") {
    const end = b.endDate || b.date;
    if (!U.isDate(end) || end < b.date) bad("The end date cannot be before the start date");
    if (b.date < U.addDays(today, -7)) bad("Work from home can be requested at most 7 days back");
    if (U.dayNum(end) - U.dayNum(b.date) > 30) bad("Work from home can cover at most 31 days");
    doc.endDate = end;
    if (await Request.exists({ user: req.user._id, kind: "wfh", status: { $in: ["pending", "approved"] }, date: { $lte: end }, endDate: { $gte: b.date } })) bad("You already have a work-from-home request for some of these days");
  } else if (b.kind === "overtime") {
    const hours = Number(b.hours);
    if (!(hours >= 0.5 && hours <= 6)) bad("Overtime must be between 0.5 and 6 hours");
    if (b.date < U.addDays(today, -7) || b.date > U.addDays(today, 14)) bad("Choose a date from the last 7 days to the next 14 days");
    doc.hours = hours;
    if (await Request.exists({ user: req.user._id, kind: "overtime", status: { $in: ["pending", "approved"] }, date: b.date })) bad("You already have an overtime request for that day");
  } else {
    if (b.date > today) bad("Corrections are for days that have already passed");
    if (b.date < U.addDays(today, -30)) bad("Corrections can be requested at most 30 days back");
    const inT = U.hm(b.checkIn), outT = b.checkOut ? U.hm(b.checkOut) : null;
    if (inT === null) bad("Check-in time is required");
    if (b.checkOut && (outT === null || outT <= inT)) bad("Check-out must be after check-in");
    doc.checkIn = b.checkIn; doc.checkOut = b.checkOut || undefined;
    if (await Request.exists({ user: req.user._id, kind: "correction", status: "pending", date: b.date })) bad("A correction for that day is already waiting");
  }
  const r = await Request.create(doc);
  const when = r.kind === "wfh" ? `${r.date}${r.endDate !== r.date ? " to " + r.endDate : ""}` : r.kind === "overtime" ? `${r.date} · ${r.hours}h` : `${r.date} · in ${r.checkIn}${r.checkOut ? " out " + r.checkOut : ""}`;
  await notify(await managerIds(), { type: "request", title: `${req.user.name} sent a ${LABEL[r.kind]} request`, body: `${when}: ${r.reason}`, link: `/requests?request=${r._id}` });
  res.status(201).json(r);
}));

router.post("/:id/decision", manager, h(async (req, res) => {
  oid(req.params.id);
  const r = await Request.findById(req.params.id);
  if (!r) throw new HttpError(404, "Request not found");
  if (r.status !== "pending") bad(`This request is already ${r.status}`);
  const { decision, note } = req.body || {};
  if (!["approved", "rejected"].includes(decision)) bad("Decision must be approved or rejected");
  r.status = decision; r.decidedBy = req.user._id; r.decidedAt = new Date(); r.decisionNote = note || ""; await r.save();
  if (decision === "approved" && r.kind === "correction") {
    await Attendance.updateOne({ user: r.user, date: r.date }, { $set: { checkIn: U.zoned(r.date, r.checkIn), checkOut: r.checkOut ? U.zoned(r.date, r.checkOut) : null, corrected: true } }, { upsert: true });
  }
  await notify([r.user], { type: "request_decision", title: `Your ${LABEL[r.kind]} request was ${decision}`, body: `${r.date}${note ? " · " + note : ""}`, link: "/requests" });
  res.json(r);
}));

router.post("/:id/cancel", h(async (req, res) => {
  oid(req.params.id);
  const r = await Request.findById(req.params.id);
  if (!r || String(r.user) !== String(req.user._id)) throw new HttpError(404, "Request not found");
  if (r.status !== "pending") bad("Only a pending request can be cancelled");
  r.status = "cancelled"; await r.save();
  res.json(r);
}));
module.exports = router;
