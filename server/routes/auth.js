const router = require("express").Router();
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const { User, WorkLog, Attendance } = require("../models");
const { HttpError, bad, h, auth, signToken, notify, managerIds } = require("../core");
const U = require("../util");

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.LOGIN_LIMIT || 30), standardHeaders: true, legacyHeaders: false, message: { error: "Too many login attempts. Please wait a few minutes." } });

router.post("/login", limiter, h(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) bad("Email and password are required");
  const u = await User.findOne({ email: String(email).toLowerCase().trim() });
  if (!u || !u.active || !(await bcrypt.compare(String(password), u.passwordHash))) throw new HttpError(401, "Invalid email or password");
  u.lastLoginAt = new Date(); await u.save();
  if (u.role === "employee") {
    const today = U.dateStr();
    await Attendance.updateOne({ user: u._id, date: today }, { $setOnInsert: { checkIn: new Date() }, $set: { checkOut: null } }, { upsert: true });
  }
  res.json({ token: signToken(u._id), user: u });
}));

router.get("/me", auth, (req, res) => res.json(req.user));

// Employees must fill today's work log before logging out. If they refuse (skipLog) the manager is notified.
router.post("/logout", auth, h(async (req, res) => {
  const u = req.user, today = U.dateStr();
  if (u.role === "employee") {
    const att = await Attendance.findOne({ user: u._id, date: today });
    const filed = await WorkLog.exists({ user: u._id, date: today });
    if (att && !filed && U.isWorkDay(today)) {
      if (!req.body?.skipLog) return res.status(409).json({ error: "Please fill today's work log before logging out.", code: "LOG_REQUIRED" });
      await notify(await managerIds(), { type: "log_missing", title: `${u.name} logged out without filling the work log`, body: `Work log for ${today} is missing`, link: `/logs?date=${today}&user=${u._id}`, key: `skip:${u._id}:${today}` });
    }
    if (att) { att.checkOut = new Date(); await att.save(); }
  }
  res.json({ ok: true });
}));

router.post("/password", auth, h(async (req, res) => {
  const { current, next } = req.body || {};
  if (!(await bcrypt.compare(String(current || ""), req.user.passwordHash))) throw new HttpError(400, "Current password is wrong");
  if (!next || String(next).length < 8) bad("New password must be at least 8 characters");
  req.user.passwordHash = await bcrypt.hash(String(next), 10); req.user.mustChangePassword = false; await req.user.save();
  res.json({ ok: true });
}));

module.exports = router;
