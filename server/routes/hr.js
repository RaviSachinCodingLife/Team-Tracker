// HRMS: employee records, salary structure, monthly payroll and payslips. Managers only (employees can read their own finalized payslips).
const router = require("express").Router();
const { User, HrProfile, Payslip, Leave, Request } = require("../models");
const { HttpError, bad, h, oid, auth, manager, notify } = require("../core");
const { activeStaff, attendanceMap } = require("../services");
const S = require("../secure");
const U = require("../util");

const PAID = ["casual", "sick", "earned"];
const num = (v, what) => { const n = v === undefined || v === "" || v === null ? 0 : Number(v); if (!(n >= 0) || n > 1e8) bad(`${what} must be a number of 0 or more`); return Math.round(n * 100) / 100; };
const monthRange = (m) => { const first = m + "-01", d = new Date(Date.parse(first + "T00:00:00Z")); d.setUTCMonth(d.getUTCMonth() + 1); return { first, last: U.addDays(d.toISOString().slice(0, 10), -1) }; };
const checkMonth = (m) => { if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m || "")) bad("Choose a month like 2026-12"); if (m > U.dateStr().slice(0, 7)) bad("Payroll cannot be run for a future month"); return m; };
const gross = (s) => (s.basic || 0) + (s.hra || 0) + (s.allowances || 0);

const hrOut = (p, full = false) => !p ? null : ({
  employeeCode: p.employeeCode || "", designation: p.designation || "", employmentType: p.employmentType, salary: p.salary, gross: gross(p.salary), bankName: p.bankName || "", ifsc: p.ifsc || "", notes: p.notes || "",
  account: full ? S.decrypt(p.accountEnc) : S.mask(S.decrypt(p.accountEnc)), pan: full ? S.decrypt(p.panEnc) : S.mask(S.decrypt(p.panEnc)),
});

async function compute(user, hr, month) {
  const { first, last } = monthRange(month), today = U.dateStr(), joined = U.dateStr(user.joinedOn);
  const workDays = U.range(first, last).filter((d) => U.isWorkDay(d) && d >= joined);
  const elapsed = workDays.filter((d) => d <= today);
  // managers do not check in, so they are counted present on every working day
  const att = elapsed.length && user.role !== "manager" ? (await attendanceMap([user], first, elapsed[elapsed.length - 1]))[String(user._id)] : {};
  const leaves = await Leave.find({ user: user._id, status: "approved", from: { $lte: last }, to: { $gte: first } });
  let present = 0, paidLeave = 0, unpaidLeave = 0, absent = 0;
  for (const d of elapsed) {
    if (user.role === "manager") { present++; continue; }
    const c = att[d]; if (!c) continue;
    if (c.s === "present") present++;
    else if (c.s === "leave") { const l = leaves.find((x) => x.from <= d && d <= x.to); if (l && !PAID.includes(l.type)) unpaidLeave++; else paidLeave++; }
    else if (c.s === "absent") absent++;
  }
  const lop = unpaidLeave + absent, s = hr.salary, g = gross(s), perDay = workDays.length ? g / workDays.length : 0;
  return { workingDays: workDays.length, presentDays: present, paidLeaveDays: paidLeave, lopDays: lop, basic: s.basic, hra: s.hra, allowances: s.allowances, gross: g, lopAmount: Math.round(perDay * lop * 100) / 100, pf: s.pf, tax: s.tax, otherFixed: s.other };
}
const netOf = (p) => Math.max(0, Math.round((p.gross - p.lopAmount - p.pf - p.tax - p.otherFixed + (p.bonus || 0) - (p.otherDeduction || 0)) * 100) / 100);

router.use(auth);

// ---- employee side: own finalized payslips ----
router.get("/my/payslips", h(async (req, res) => res.json(await Payslip.find({ user: req.user._id, status: { $in: ["finalized", "paid"] } }).sort({ month: -1 }))));
router.get("/my/payslips/:id", h(async (req, res) => {
  oid(req.params.id);
  const p = await Payslip.findById(req.params.id);
  if (!p || String(p.user) !== String(req.user._id) || p.status === "draft") throw new HttpError(404, "Payslip not found");
  res.json({ payslip: p, user: req.user, hr: hrOut(await HrProfile.findOne({ user: req.user._id })) });
}));

router.use(manager);
router.get("/overview", h(async (_req, res) => {
  const users = await User.find({ active: true }), today = U.dateStr();
  const byDept = {}; users.forEach((u) => { const d = u.department || "Unassigned"; byDept[d] = (byDept[d] || 0) + 1; });
  const last = await Payslip.findOne({ status: { $in: ["finalized", "paid"] } }).sort({ month: -1 });
  let payroll = null;
  if (last) { const ps = await Payslip.find({ month: last.month, status: { $in: ["finalized", "paid"] } }); payroll = { month: last.month, count: ps.length, net: Math.round(ps.reduce((a, p) => a + p.net, 0)), gross: Math.round(ps.reduce((a, p) => a + p.gross, 0)) }; }
  const profiles = await HrProfile.countDocuments({ "salary.basic": { $gt: 0 } });
  res.json({
    headcount: users.length, managers: users.filter((u) => u.role === "manager").length, leads: users.filter((u) => u.role === "lead").length, employees: users.filter((u) => u.role === "employee").length,
    byDepartment: Object.entries(byDept).map(([department, count]) => ({ department, count })).sort((a, b) => b.count - a.count),
    newJoiners: users.filter((u) => U.dateStr(u.joinedOn) >= U.addDays(today, -30)).map((u) => ({ _id: u._id, name: u.name, joinedOn: u.joinedOn })),
    onLeaveToday: await Leave.countDocuments({ status: "approved", from: { $lte: today }, to: { $gte: today } }),
    pendingApprovals: (await Leave.countDocuments({ status: "pending" })) + (await Leave.countDocuments({ "rollback.status": "pending" })) + (await Request.countDocuments({ status: "pending" })),
    salariesSet: profiles, lastPayroll: payroll,
  });
}));

router.get("/employees", h(async (req, res) => {
  const users = await User.find(req.query.all === "1" ? {} : { active: true }).sort({ name: 1 });
  const hrs = new Map((await HrProfile.find({ user: { $in: users.map((u) => u._id) } })).map((p) => [String(p.user), p]));
  res.json(users.map((u) => ({ user: u, hr: hrOut(hrs.get(String(u._id))) })));
}));
router.get("/employees/:id", h(async (req, res) => {
  oid(req.params.id);
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, "User not found");
  res.json({ user: u, hr: hrOut(await HrProfile.findOne({ user: u._id }), true) });
}));
router.put("/employees/:id", h(async (req, res) => {
  oid(req.params.id);
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, "User not found");
  const b = req.body || {}, s = b.salary || {};
  const set = { user: u._id, employeeCode: String(b.employeeCode || "").trim().slice(0, 30), designation: String(b.designation || "").trim().slice(0, 80), employmentType: ["full-time", "part-time", "contract", "intern"].includes(b.employmentType) ? b.employmentType : "full-time",
    salary: { basic: num(s.basic, "Basic"), hra: num(s.hra, "HRA"), allowances: num(s.allowances, "Allowances"), pf: num(s.pf, "PF"), tax: num(s.tax, "Tax"), other: num(s.other, "Other deduction") },
    bankName: String(b.bankName || "").trim().slice(0, 80), ifsc: String(b.ifsc || "").trim().toUpperCase().slice(0, 20), notes: String(b.notes || "").trim().slice(0, 500) };
  if (b.employeeCode) { const dup = await HrProfile.findOne({ employeeCode: set.employeeCode, user: { $ne: u._id } }); if (dup) bad("That employee code is already used"); }
  const prev = await HrProfile.findOne({ user: u._id });
  // account number / PAN: a masked value (bullets) means "unchanged"
  const keep = (v, enc) => (String(v || "").includes("•") ? enc : S.encrypt(String(v || "").trim().toUpperCase().slice(0, 40)));
  set.accountEnc = keep(b.account, prev?.accountEnc); set.panEnc = keep(b.pan, prev?.panEnc);
  const p = await HrProfile.findOneAndUpdate({ user: u._id }, { $set: set }, { upsert: true, new: true });
  res.json({ user: u, hr: hrOut(p) });
}));

// ---- payroll ----
router.get("/payroll", h(async (req, res) => {
  const month = checkMonth(req.query.month || U.dateStr().slice(0, 7));
  const slips = await Payslip.find({ month }).sort({ createdAt: 1 });
  const users = new Map((await User.find({ _id: { $in: slips.map((p) => p.user) } })).map((u) => [String(u._id), u]));
  res.json({ month, payslips: slips.map((p) => ({ ...p.toObject(), userInfo: users.get(String(p.user)) })), totals: { gross: Math.round(slips.reduce((a, p) => a + p.gross, 0)), net: Math.round(slips.reduce((a, p) => a + p.net, 0)), count: slips.length } });
}));
router.post("/payroll/generate", h(async (req, res) => {
  const month = checkMonth(req.body?.month);
  const staff = await User.find({ active: true });
  const made = [], skipped = [];
  for (const u of staff) {
    const hr = await HrProfile.findOne({ user: u._id });
    if (!hr || gross(hr.salary) <= 0) { skipped.push({ name: u.name, reason: "No salary set" }); continue; }
    const ex = await Payslip.findOne({ user: u._id, month });
    if (ex && ex.status !== "draft") { skipped.push({ name: u.name, reason: `Already ${ex.status}` }); continue; }
    const c = await compute(u, hr, month);
    const doc = { ...c, user: u._id, month, bonus: ex?.bonus || 0, otherDeduction: ex?.otherDeduction || 0, note: ex?.note, status: "draft", generatedAt: new Date() };
    doc.net = netOf(doc);
    made.push(await Payslip.findOneAndUpdate({ user: u._id, month }, { $set: doc }, { upsert: true, new: true }));
  }
  res.json({ month, generated: made.length, skipped });
}));
router.put("/payslips/:id", h(async (req, res) => {
  oid(req.params.id);
  const p = await Payslip.findById(req.params.id);
  if (!p) throw new HttpError(404, "Payslip not found");
  if (p.status !== "draft") bad("Only a draft payslip can be edited. Reopen it first.");
  if (req.body?.bonus !== undefined) p.bonus = num(req.body.bonus, "Bonus");
  if (req.body?.otherDeduction !== undefined) p.otherDeduction = num(req.body.otherDeduction, "Deduction");
  if (req.body?.note !== undefined) p.note = String(req.body.note).slice(0, 300);
  p.net = netOf(p); await p.save(); res.json(p);
}));
router.post("/payslips/:id/status", h(async (req, res) => {
  oid(req.params.id);
  const p = await Payslip.findById(req.params.id);
  if (!p) throw new HttpError(404, "Payslip not found");
  const a = req.body?.action;
  if (a === "finalize") { if (p.status !== "draft") bad("Only a draft can be finalized"); p.status = "finalized"; p.finalizedAt = new Date(); await notify([p.user], { type: "payslip", title: `Your payslip for ${p.month} is ready`, body: "", link: "/payslips" }); }
  else if (a === "paid") { if (p.status !== "finalized") bad("Finalize the payslip first"); p.status = "paid"; p.paidAt = new Date(); }
  else if (a === "reopen") { if (p.status === "draft") bad("Already a draft"); p.status = "draft"; p.finalizedAt = undefined; p.paidAt = undefined; }
  else bad("Unknown action");
  await p.save(); res.json(p);
}));
router.get("/payslips/:id", h(async (req, res) => {
  oid(req.params.id);
  const p = await Payslip.findById(req.params.id);
  if (!p) throw new HttpError(404, "Payslip not found");
  res.json({ payslip: p, user: await User.findById(p.user), hr: hrOut(await HrProfile.findOne({ user: p.user })) });
}));
module.exports = router;
module.exports.compute = compute;
