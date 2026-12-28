const router = require("express").Router();
const { Goal, User } = require("../models");
const { HttpError, bad, h, oid, auth, notify, scopeOf, inScope } = require("../core");
const U = require("../util");

const statusOf = (g) => (g.current >= g.target ? "achieved" : g.dueDate < U.dateStr() ? "missed" : "active");
const out = (g) => { const o = g.toObject ? g.toObject() : g; return { ...o, status: statusOf(o), percent: Math.min(100, Math.round((o.current / o.target) * 100)) }; };
router.use(auth);

router.get("/", h(async (req, res) => {
  const q = {}, scope = await scopeOf(req.user);
  if (req.query.user) { oid(req.query.user, "user"); if (!inScope(scope, req.query.user)) throw new HttpError(403, "Not allowed"); q.user = req.query.user; }
  else if (scope) q.user = { $in: [...scope] };
  if (req.user.role === "employee") q.user = req.user._id;
  let list = (await Goal.find(q).sort({ dueDate: 1 }).limit(500)).map(out);
  if (req.query.status) list = list.filter((g) => g.status === req.query.status);
  res.json(list);
}));

function read(b) {
  const title = String(b.title || "").trim(), target = Number(b.target), current = b.current === undefined || b.current === "" ? 0 : Number(b.current);
  if (!title) bad("Goal title is required");
  if (!(target > 0)) bad("Target must be greater than 0");
  if (!(current >= 0)) bad("Progress cannot be negative");
  if (!U.isDate(b.dueDate)) bad("Due date is required");
  return { title, description: String(b.description || "").trim(), target, current, unit: String(b.unit || "%").trim().slice(0, 20) || "%", dueDate: b.dueDate };
}
async function canManage(user, ownerId) { if (user.role === "manager") return true; if (user.role !== "lead") return false; return inScope(await scopeOf(user), ownerId) && String(ownerId) !== String(user._id); }

router.post("/", h(async (req, res) => {
  const ownerId = req.body?.user || req.user._id;
  oid(ownerId, "user");
  const owner = await User.findById(ownerId);
  if (!owner || !owner.active || owner.role === "manager") bad("Goals are for active team members");
  const self = String(ownerId) === String(req.user._id);
  if (!self && !(await canManage(req.user, ownerId))) throw new HttpError(403, "You can only set goals for yourself or your team");
  const g = await Goal.create({ ...read(req.body || {}), user: ownerId, createdBy: req.user._id });
  if (!self) await notify([ownerId], { type: "goal", title: `New goal: ${g.title}`, body: `Target ${g.target} ${g.unit}, due ${g.dueDate}`, link: "/reports?tab=goals" });
  res.status(201).json(out(g));
}));

router.put("/:id", h(async (req, res) => {
  oid(req.params.id);
  const g = await Goal.findById(req.params.id);
  if (!g) throw new HttpError(404, "Goal not found");
  const mgr = await canManage(req.user, g.user), own = String(g.user) === String(req.user._id);
  if (!mgr && !own) throw new HttpError(403, "Not allowed");
  if (mgr || String(g.createdBy) === String(req.user._id)) Object.assign(g, read({ ...g.toObject(), ...req.body }));
  else { // goals set by the manager: the person only reports their progress
    const cur = Number(req.body?.current);
    if (!(cur >= 0)) bad("Progress must be a number");
    g.current = cur;
  }
  g.status = statusOf(g); await g.save();
  if (g.status === "achieved") await notify([g.user, g.createdBy].filter((x) => x && String(x) !== String(req.user._id)), { type: "goal", title: `Goal achieved: ${g.title}`, body: "", link: "/reports?tab=goals" });
  res.json(out(g));
}));
router.delete("/:id", h(async (req, res) => {
  oid(req.params.id);
  const g = await Goal.findById(req.params.id);
  if (!g) throw new HttpError(404, "Goal not found");
  if (!(await canManage(req.user, g.user)) && String(g.createdBy) !== String(req.user._id)) throw new HttpError(403, "Not allowed");
  await g.deleteOne(); res.json({ ok: true });
}));
module.exports = router;
module.exports.goalOut = out;
