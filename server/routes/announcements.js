const router = require("express").Router();
const { Announcement, User } = require("../models");
const { HttpError, bad, h, oid, auth, manager, notify, parseMentions } = require("../core");

const fits = (a, u) => u.role === "manager" || a.audience === "all" || (a.department && String(u.department || "").toLowerCase() === a.department.toLowerCase());
router.use(auth);

router.get("/", h(async (req, res) => {
  const all = await Announcement.find({}).sort({ pinned: -1, at: -1 }).limit(200);
  res.json(all.filter((a) => fits(a, req.user)));
}));

router.post("/", manager, h(async (req, res) => {
  const b = req.body || {};
  const title = String(b.title || "").trim(), body = String(b.body || "").trim();
  if (!title) bad("A title is required");
  if (!body) bad("The message is required");
  const audience = b.audience === "department" ? "department" : "all";
  const department = audience === "department" ? String(b.department || "").trim() : undefined;
  if (audience === "department" && !department) bad("Choose a department");
  const a = await Announcement.create({ title, body, author: req.user._id, pinned: !!b.pinned, audience, department });
  const people = await User.find({ active: true, _id: { $ne: req.user._id } });
  const targets = people.filter((u) => fits(a, u));
  const mentioned = new Set(parseMentions(`${title} ${body}`, targets));
  await notify(targets.filter((u) => !mentioned.has(String(u._id))).map((u) => u._id), { type: "announcement", title: `Announcement: ${title}`, body: body.slice(0, 120), link: "/announcements" });
  await notify([...mentioned], { type: "mention", title: `${req.user.name} mentioned you in an announcement`, body: title, link: "/announcements" });
  res.status(201).json(a);
}));

router.put("/:id", manager, h(async (req, res) => {
  oid(req.params.id);
  const a = await Announcement.findById(req.params.id);
  if (!a) throw new HttpError(404, "Announcement not found");
  if (req.body?.pinned !== undefined) a.pinned = !!req.body.pinned;
  if (req.body?.title !== undefined) { if (!String(req.body.title).trim()) bad("A title is required"); a.title = String(req.body.title).trim(); }
  if (req.body?.body !== undefined) { if (!String(req.body.body).trim()) bad("The message is required"); a.body = String(req.body.body).trim(); }
  await a.save(); res.json(a);
}));
router.delete("/:id", manager, h(async (req, res) => {
  oid(req.params.id);
  if (!(await Announcement.findByIdAndDelete(req.params.id))) throw new HttpError(404, "Announcement not found");
  res.json({ ok: true });
}));
module.exports = router;
