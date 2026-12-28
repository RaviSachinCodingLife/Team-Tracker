const router = require("express").Router();
const { Project, User, Task } = require("../models");
const { HttpError, bad, h, oid, auth, manager } = require("../core");

const COLORS = ["#4f46e5", "#06b6d4", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#0ea5e9"];
async function cleanPeople(ids, what) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
  list.forEach((id) => oid(id, what));
  const users = await User.find({ _id: { $in: list }, active: true, role: { $ne: "manager" } });
  if (users.length !== list.length) bad("Some selected people are not active team members");
  return list;
}
async function readBody(b, current) {
  const name = String(b.name ?? current?.name ?? "").trim();
  if (!name) bad("Project name is required");
  const dup = await Project.findOne({ name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), ...(current ? { _id: { $ne: current._id } } : {}) });
  if (dup) bad("A project with that name already exists");
  let members = b.members !== undefined ? await cleanPeople(b.members, "member") : (current?.members || []).map(String);
  let lead = b.lead !== undefined ? b.lead || null : current?.lead ? String(current.lead) : null;
  if (lead) {
    oid(lead, "project manager");
    const u = await User.findById(lead);
    if (!u || !u.active || u.role === "manager") bad("The project manager must be an active team member");
    if (u.role === "employee") { u.role = "lead"; await u.save(); } // being the project manager makes someone a team lead
    if (!members.includes(String(lead))) members = [...members, String(lead)];
  }
  return { name, description: b.description !== undefined ? String(b.description).trim() : current?.description, color: b.color || current?.color || COLORS[Math.floor(Math.random() * COLORS.length)], lead: lead || undefined, members, active: b.active !== undefined ? !!b.active : current?.active ?? true };
}

router.use(auth);
router.get("/", h(async (req, res) => {
  const u = req.user, q = {};
  if (u.role !== "manager") q.$or = [{ members: u._id }, { lead: u._id }];
  if (!(u.role === "manager" && req.query.all === "1")) q.active = true;
  res.json(await Project.find(q).sort({ name: 1 }));
}));
router.post("/", manager, h(async (req, res) => res.status(201).json(await Project.create(await readBody(req.body || {})))));
router.put("/:id", manager, h(async (req, res) => {
  oid(req.params.id);
  const p = await Project.findById(req.params.id);
  if (!p) throw new HttpError(404, "Project not found");
  Object.assign(p, await readBody(req.body || {}, p));
  if (!req.body.lead && req.body.lead !== undefined) p.lead = undefined;
  await p.save(); res.json(p);
}));
// Projects with tasks are archived (history is kept); empty projects are deleted.
router.delete("/:id", manager, h(async (req, res) => {
  oid(req.params.id);
  const p = await Project.findById(req.params.id);
  if (!p) throw new HttpError(404, "Project not found");
  if (await Task.exists({ project: p._id })) { p.active = false; await p.save(); return res.json({ archived: true }); }
  await p.deleteOne(); res.json({ deleted: true });
}));
module.exports = router;
