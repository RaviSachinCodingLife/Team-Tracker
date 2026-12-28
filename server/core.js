// Shared plumbing: errors, auth middleware, realtime notifications.
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const mongoose = require("mongoose");
const { User, Notification, Project } = require("./models");

class HttpError extends Error { constructor(status, message, code) { super(message); this.status = status; this.code = code; } }
const bad = (m) => { throw new HttpError(400, m); };
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const oid = (id, what = "id") => { if (!mongoose.isValidObjectId(id)) throw new HttpError(400, `Invalid ${what}`); return id; };

const SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");
if (!process.env.JWT_SECRET) console.warn("WARNING: JWT_SECRET is not set. A random one is used, so everyone is logged out on every restart. Set JWT_SECRET.");
const signToken = (id) => jwt.sign({ id: String(id) }, SECRET, { expiresIn: "12h" });
const verifyToken = (t) => { const p = jwt.verify(t, SECRET); if (p.purpose) throw new Error("not a session token"); return p; };
// Short-lived ticket handed out after the password step when two-factor login is on.
const signTicket = (id) => jwt.sign({ id: String(id), purpose: "2fa" }, SECRET, { expiresIn: "5m" });
const verifyTicket = (t) => { const p = jwt.verify(t, SECRET); if (p.purpose !== "2fa") throw new Error("bad ticket"); return p; };

const auth = h(async (req, _res, next) => {
  const raw = (req.headers.authorization || "").replace(/^Bearer /, "");
  if (!raw) throw new HttpError(401, "Please log in");
  let p; try { p = verifyToken(raw); } catch { throw new HttpError(401, "Session expired. Please log in again."); }
  const u = await User.findById(p.id);
  if (!u || !u.active) throw new HttpError(401, "Account not available");
  req.user = u; next();
});
const manager = (req, _res, next) => (req.user.role === "manager" ? next() : next(new HttpError(403, "Managers only")));
const managerOrLead = (req, _res, next) => (["manager", "lead"].includes(req.user.role) ? next() : next(new HttpError(403, "Managers and team leads only")));
const isMgr = (u) => u.role === "manager";
const isStaff = (u) => u.role !== "manager"; // employees and team leads work, log hours, apply for leave, and so on

// Who can this person manage? manager: everyone. lead: members of the projects they lead. employee: nobody.
async function teamIds(user) {
  if (user.role === "manager") return (await User.find({ role: { $ne: "manager" }, active: true }).select("_id")).map((u) => String(u._id));
  if (user.role !== "lead") return [];
  const ps = await Project.find({ lead: user._id, active: true }).select("members");
  return [...new Set(ps.flatMap((p) => p.members.map(String)))].filter((id) => id !== String(user._id));
}
// scope = null (everyone) or Set of user ids this person may look at, including themselves.
async function scopeOf(user) {
  if (user.role === "manager") return null;
  const ids = new Set(await teamIds(user)); ids.add(String(user._id)); return ids;
}
const inScope = (scope, id) => scope === null || scope.has(String(id));
// Managers + the team leads of the projects a person belongs to (they get the work notifications).
async function supervisorIds(userId) {
  const mgrs = (await User.find({ role: "manager", active: true }).select("_id")).map((u) => String(u._id));
  const ps = await Project.find({ members: userId, active: true }).select("lead");
  return [...new Set([...mgrs, ...ps.map((p) => p.lead && String(p.lead)).filter(Boolean)])].filter((id) => id !== String(userId));
}

// ---- realtime ----
let io = null;
const online = new Map(); // userId -> socket count
const setIO = (x) => { io = x; };
const emitTo = (uid, ev, payload) => { if (io) io.to(String(uid)).emit(ev, payload); };
const emitAll = (ev, payload) => { if (io) io.emit(ev, payload); };

// notify(userIds, data, {key, refresh}) : with a key the same notification is only created once (refresh:true re-opens it).
async function notify(userIds, data, { refresh = false } = {}) {
  const ids = [...new Set((userIds || []).map(String))];
  for (const uid of ids) {
    try {
      let n;
      if (data.key && refresh) {
        n = await Notification.findOneAndUpdate({ user: uid, key: data.key }, { $set: { ...data, user: uid, read: false, at: new Date() } }, { upsert: true, new: true });
      } else if (data.key) {
        const had = await Notification.findOne({ user: uid, key: data.key });
        if (had) continue;
        n = await Notification.create({ ...data, user: uid });
      } else n = await Notification.create({ ...data, user: uid });
      emitTo(uid, "notification", n.toJSON());
    } catch (e) { console.error("notify failed:", e.message); }
  }
}
const managerIds = async () => (await User.find({ role: "manager", active: true }).select("_id")).map((u) => u._id);

module.exports = { HttpError, bad, h, oid, auth, manager, managerOrLead, isMgr, isStaff, teamIds, scopeOf, inScope, supervisorIds, signToken, verifyToken, signTicket, verifyTicket, setIO, emitTo, emitAll, online, notify, managerIds };

// "@Full Name" mentions -> ids of the users mentioned
const parseMentions = (text, users) => users.filter((u) => new RegExp("@" + String(u.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w])", "i").test(text)).map((u) => String(u._id));
module.exports.parseMentions = parseMentions;
