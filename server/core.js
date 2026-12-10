// Shared plumbing: errors, auth middleware, realtime notifications.
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const mongoose = require("mongoose");
const { User, Notification } = require("./models");

class HttpError extends Error { constructor(status, message, code) { super(message); this.status = status; this.code = code; } }
const bad = (m) => { throw new HttpError(400, m); };
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const oid = (id, what = "id") => { if (!mongoose.isValidObjectId(id)) throw new HttpError(400, `Invalid ${what}`); return id; };

const SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");
if (!process.env.JWT_SECRET) console.warn("WARNING: JWT_SECRET is not set. A random one is used, so everyone is logged out on every restart. Set JWT_SECRET.");
const signToken = (id) => jwt.sign({ id: String(id) }, SECRET, { expiresIn: "12h" });
const verifyToken = (t) => jwt.verify(t, SECRET);

const auth = h(async (req, _res, next) => {
  const raw = (req.headers.authorization || "").replace(/^Bearer /, "");
  if (!raw) throw new HttpError(401, "Please log in");
  let p; try { p = verifyToken(raw); } catch { throw new HttpError(401, "Session expired. Please log in again."); }
  const u = await User.findById(p.id);
  if (!u || !u.active) throw new HttpError(401, "Account not available");
  req.user = u; next();
});
const manager = (req, _res, next) => (req.user.role === "manager" ? next() : next(new HttpError(403, "Managers only")));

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

module.exports = { HttpError, bad, h, oid, auth, manager, signToken, verifyToken, setIO, emitTo, emitAll, online, notify, managerIds };
