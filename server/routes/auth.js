const router = require("express").Router();
const bcrypt = require("bcryptjs");
const QRCode = require("qrcode");
const rateLimit = require("express-rate-limit");
const { User, WorkLog, Attendance } = require("../models");
const { HttpError, bad, h, auth, signToken, signTicket, verifyTicket, notify, supervisorIds } = require("../core");
const { stopTimer, lengthChecks } = require("../services");
const S = require("../secure");
const U = require("../util");

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.LOGIN_LIMIT || 30), standardHeaders: true, legacyHeaders: false, message: { error: "Too many login attempts. Please wait a few minutes." } });

async function finishLogin(u, res) {
  u.lastLoginAt = new Date(); await u.save();
  if (u.role !== "manager") {
    const today = U.dateStr();
    await stopTimer(u._id).catch(() => {}); // a timer left running from an earlier session is closed first
    await Attendance.updateOne({ user: u._id, date: today }, { $setOnInsert: { checkIn: new Date() }, $set: { checkOut: null } }, { upsert: true });
  }
  res.json({ token: signToken(u._id), user: u });
}
// true if the code is a valid authenticator code or an unused backup code
function secondFactorOk(u, code) {
  if (S.verifyTotp(S.decrypt(u.twoFactor?.secretEnc), code)) return true;
  const hash = S.sha(String(code || "").trim().toLowerCase()), i = (u.twoFactor?.backup || []).indexOf(hash);
  if (i >= 0) { u.twoFactor.backup.splice(i, 1); u.markModified("twoFactor"); return true; }
  return false;
}

router.post("/login", limiter, h(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) bad("Email and password are required");
  const u = await User.findOne({ email: String(email).toLowerCase().trim() });
  if (!u || !u.active || !(await bcrypt.compare(String(password), u.passwordHash))) throw new HttpError(401, "Invalid email or password");
  if (u.twoFactor?.enabled) return res.json({ twoFactor: true, ticket: signTicket(u._id) });
  await finishLogin(u, res);
}));

router.post("/login/2fa", limiter, h(async (req, res) => {
  let p; try { p = verifyTicket(String(req.body?.ticket || "")); } catch { throw new HttpError(401, "Your sign-in timed out. Please start again."); }
  const u = await User.findById(p.id);
  if (!u || !u.active || !u.twoFactor?.enabled) throw new HttpError(401, "Account not available");
  if (!secondFactorOk(u, req.body?.code)) throw new HttpError(401, "That code is not correct");
  await finishLogin(u, res);
}));

router.get("/me", auth, (req, res) => res.json(req.user));

// Staff must fill today's work log before logging out. If they refuse (skipLog) the manager is notified.
router.post("/logout", auth, h(async (req, res) => {
  const u = req.user, today = U.dateStr();
  if (u.role !== "manager") {
    await stopTimer(u._id).catch((e) => console.error("timer stop failed:", e.message));
    const att = await Attendance.findOne({ user: u._id, date: today });
    const log = await WorkLog.findOne({ user: u._id, date: today });
    if (att && !log && U.isWorkDay(today)) {
      if (!req.body?.skipLog) return res.status(409).json({ error: "Please fill today's work log before logging out.", code: "LOG_REQUIRED" });
      await notify(await supervisorIds(u._id), { type: "log_missing", title: `${u.name} logged out without filling the work log`, body: `Work log for ${today} is missing`, link: `/logs?date=${today}&user=${u._id}`, key: `skip:${u._id}:${today}` });
    }
    if (log && U.isWorkDay(today)) await lengthChecks(u, today, log.totalMinutes || 0, { refresh: true });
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

// ---- two-factor login (authenticator app) ----
router.post("/2fa/setup", auth, h(async (req, res) => {
  if (req.user.twoFactor?.enabled) bad("Two-factor login is already on");
  const secret = S.newSecret(), url = S.otpauth(req.user.email, secret);
  req.user.twoFactor = { ...(req.user.twoFactor?.toObject?.() || {}), enabled: false, pendingEnc: S.encrypt(secret) }; await req.user.save();
  res.json({ secret, otpauth: url, qr: await QRCode.toDataURL(url, { margin: 1, width: 220 }) });
}));
router.post("/2fa/enable", auth, h(async (req, res) => {
  const secret = S.decrypt(req.user.twoFactor?.pendingEnc);
  if (!secret) bad("Start the setup first");
  if (!S.verifyTotp(secret, req.body?.code)) bad("That code is not correct. Check the time on your phone and try again.");
  const codes = S.backupCodes();
  req.user.twoFactor = { enabled: true, secretEnc: S.encrypt(secret), pendingEnc: "", backup: codes.map((c) => S.sha(c)) }; await req.user.save();
  res.json({ ok: true, backupCodes: codes });
}));
router.post("/2fa/disable", auth, h(async (req, res) => {
  if (!req.user.twoFactor?.enabled) bad("Two-factor login is not on");
  if (!(await bcrypt.compare(String(req.body?.password || ""), req.user.passwordHash))) throw new HttpError(400, "Password is wrong");
  if (!secondFactorOk(req.user, req.body?.code)) throw new HttpError(400, "That code is not correct");
  req.user.twoFactor = { enabled: false, secretEnc: "", pendingEnc: "", backup: [] }; await req.user.save();
  res.json({ ok: true });
}));

module.exports = router;
