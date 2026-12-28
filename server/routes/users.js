const router = require("express").Router();
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { User, Project } = require("../models");
const { HttpError, bad, h, oid, auth, manager } = require("../core");

const tempPassword = () => "Tk" + crypto.randomBytes(5).toString("hex");
const skillsOf = (s) => (Array.isArray(s) ? s : String(s || "").split(",")).map((x) => String(x).trim()).filter(Boolean).slice(0, 20);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COMMON = ["name", "phone", "location", "avatar"];
const MANAGER_ONLY = ["email", "role", "jobTitle", "department", "active"];

router.use(auth);
router.get("/", h(async (req, res) => {
  const all = req.user.role === "manager" && req.query.all === "1";
  res.json(await User.find(all ? {} : { active: true }).sort({ name: 1 }));
}));

router.post("/", manager, h(async (req, res) => {
  const b = req.body || {};
  if (!String(b.name || "").trim()) bad("Name is required");
  if (!EMAIL.test(String(b.email || ""))) bad("A valid email is required");
  const pw = b.password ? String(b.password) : tempPassword();
  if (pw.length < 8) bad("Password must be at least 8 characters");
  if (b.role && !["manager", "lead", "employee"].includes(b.role)) bad("Invalid role");
  const user = await User.create({
    name: b.name, email: b.email, role: b.role || "employee", jobTitle: b.jobTitle, department: b.department, phone: b.phone,
    location: b.location, skills: skillsOf(b.skills), avatar: b.avatar, passwordHash: await bcrypt.hash(pw, 10), mustChangePassword: true,
  });
  res.status(201).json({ user, tempPassword: pw });
}));

router.put("/:id", h(async (req, res) => {
  oid(req.params.id);
  const isMgr = req.user.role === "manager", self = String(req.user._id) === req.params.id;
  if (!isMgr && !self) throw new HttpError(403, "You can only edit your own profile");
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, "User not found");
  const b = req.body || {};
  const wasActiveManager = u.role === "manager" && u.active;
  if (b.email !== undefined && !EMAIL.test(String(b.email))) bad("A valid email is required");
  if (isMgr && b.role !== undefined && !["manager", "lead", "employee"].includes(b.role)) bad("Invalid role");
  for (const k of [...COMMON, ...(isMgr ? MANAGER_ONLY : [])]) if (b[k] !== undefined) u[k] = b[k];
  if (b.skills !== undefined) u.skills = skillsOf(b.skills);
  if (!String(u.name || "").trim()) bad("Name is required");
  if (isMgr && self && (b.active === false || (b.role && b.role !== "manager"))) bad("You cannot deactivate or demote your own account");
  if (wasActiveManager && !(u.role === "manager" && u.active)) {
    const left = await User.countDocuments({ role: "manager", active: true, _id: { $ne: u._id } });
    if (!left) bad("At least one active manager is required");
  }
  await u.save();
  if (u.role === "employee") await Project.updateMany({ lead: u._id }, { $unset: { lead: 1 } }); // no longer a team lead
  res.json(u);
}));

router.post("/:id/reset-2fa", manager, h(async (req, res) => {
  oid(req.params.id);
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, "User not found");
  u.twoFactor = { enabled: false, secretEnc: "", pendingEnc: "", backup: [] }; await u.save();
  res.json({ ok: true });
}));

router.post("/:id/reset-password", manager, h(async (req, res) => {
  oid(req.params.id);
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, "User not found");
  const owner = String(process.env.OWNER_EMAIL || "").trim().toLowerCase();
  if (u.role === "manager" && String(u._id) !== String(req.user._id) && owner && req.user.email !== owner) throw new HttpError(403, "Only the owner can reset another manager's password");
  const pw = tempPassword();
  u.passwordHash = await bcrypt.hash(pw, 10); u.mustChangePassword = true; await u.save();
  res.json({ tempPassword: pw });
}));

module.exports = router;
