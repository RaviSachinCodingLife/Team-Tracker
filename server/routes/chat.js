// Direct messages and group chats.
// PRIVACY: a conversation is only ever visible to the people in it. Managers cannot read employee-to-employee chats or
// employee groups (there is no admin override). Groups created by employees can only contain employees.
const router = require("express").Router();
const { User, Message, Group, Project } = require("../models");
const { HttpError, bad, h, oid, auth, emitTo, online, notify, parseMentions } = require("../core");

const MAX_GROUP = 10;
const ids = (g) => g.members.map(String);
const mine = (g, uid) => ids(g).includes(String(uid));
const lastReadOf = (g, uid) => g.lastRead.find((r) => String(r.user) === String(uid))?.at;
async function touchRead(g, uid) {
  const r = g.lastRead.find((x) => String(x.user) === String(uid));
  if (r) r.at = new Date(); else g.lastRead.push({ user: uid, at: new Date() });
  await g.save();
}
async function loadGroup(user, id) {
  oid(id, "group");
  const g = await Group.findById(id);
  if (!g) throw new HttpError(404, "Group not found");
  if (!mine(g, user._id)) throw new HttpError(403, "You are not a member of this group");
  return g;
}
async function cleanMembers(user, list, existing = []) {
  const wanted = [...new Set((Array.isArray(list) ? list : []).map(String))].filter((x) => x !== String(user._id));
  wanted.forEach((x) => oid(x, "member"));
  const users = await User.find({ _id: { $in: wanted }, active: true });
  if (users.length !== wanted.length) bad("Some selected people are not available");
  const staffOnly = user.role !== "manager";
  if (staffOnly && users.some((u) => u.role === "manager")) bad("Groups made by team members are private to the team. Managers cannot be added.");
  return wanted;
}
const groupOut = (g) => g.toObject ? g.toObject() : g;

router.use(auth);

router.get("/conversations", h(async (req, res) => {
  const me = req.user._id;
  const users = await User.find({ active: true, _id: { $ne: me } }).sort({ name: 1 });
  const msgs = await Message.find({ $or: [{ from: me }, { to: me }] }).sort({ at: -1 }).limit(1500);
  const last = new Map(), unread = new Map();
  for (const m of msgs) {
    if (m.group) continue;
    const other = String(m.from) === String(me) ? String(m.to) : String(m.from);
    if (!last.has(other)) last.set(other, m);
    if (String(m.to) === String(me) && !m.readAt) unread.set(other, (unread.get(other) || 0) + 1);
  }
  const list = users.map((u) => ({ user: u, last: last.get(String(u._id)) || null, unread: unread.get(String(u._id)) || 0, online: online.has(String(u._id)) }));
  list.sort((a, b) => (b.last ? +new Date(b.last.at) : 0) - (a.last ? +new Date(a.last.at) : 0) || a.user.name.localeCompare(b.user.name));
  const groups = await Group.find({ members: me }).sort({ name: 1 });
  const gm = groups.length ? await Message.find({ group: { $in: groups.map((g) => g._id) } }).sort({ at: -1 }).limit(3000) : [];
  const glist = groups.map((g) => {
    const mm = gm.filter((m) => String(m.group) === String(g._id)), lr = lastReadOf(g, me);
    return { group: groupOut(g), last: mm[0] || null, unread: mm.filter((m) => String(m.from) !== String(me) && (!lr || m.at > lr)).length };
  }).sort((a, b) => (b.last ? +new Date(b.last.at) : 0) - (a.last ? +new Date(a.last.at) : 0) || a.group.name.localeCompare(b.group.name));
  res.json({ conversations: list, groups: glist, totalUnread: [...unread.values(), ...glist.map((g) => g.unread)].reduce((a, b) => a + b, 0), maxGroupSize: MAX_GROUP });
}));

// ---- groups ----
router.post("/groups", h(async (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) bad("Give the group a name");
  const members = await cleanMembers(req.user, req.body?.members);
  if (!members.length) bad("Add at least one other person");
  if (members.length + 1 > MAX_GROUP) bad(`A group can have at most ${MAX_GROUP} members (including you)`);
  let project;
  if (req.body?.project) {
    oid(req.body.project, "project");
    const p = await Project.findById(req.body.project);
    if (!p || !p.active) bad("That project is not available");
    if (req.user.role !== "manager" && ![...p.members, p.lead].filter(Boolean).some((m) => String(m) === String(req.user._id))) throw new HttpError(403, "You are not part of that project");
    project = p._id;
  }
  const g = await Group.create({ name: name.slice(0, 60), project, members: [req.user._id, ...members], createdBy: req.user._id, staffOnly: req.user.role !== "manager", lastRead: [{ user: req.user._id, at: new Date() }] });
  await notify(members, { type: "chat_group", title: `${req.user.name} added you to the group "${g.name}"`, body: "", link: `/chat?group=${g._id}` });
  res.status(201).json(groupOut(g));
}));

router.get("/groups/:id", h(async (req, res) => {
  const g = await loadGroup(req.user, req.params.id);
  const msgs = await Message.find({ group: g._id }).sort({ at: -1 }).limit(150);
  await touchRead(g, req.user._id);
  res.json({ group: groupOut(g), messages: msgs.reverse() });
}));

router.put("/groups/:id", h(async (req, res) => {
  const g = await loadGroup(req.user, req.params.id);
  if (String(g.createdBy) !== String(req.user._id)) throw new HttpError(403, "Only the person who created the group can change it");
  if (req.body?.name !== undefined) { const n = String(req.body.name).trim(); if (!n) bad("Give the group a name"); g.name = n.slice(0, 60); }
  if (req.body?.members !== undefined) {
    const members = await cleanMembers(req.user, req.body.members);
    if (members.length + 1 > MAX_GROUP) bad(`A group can have at most ${MAX_GROUP} members (including you)`);
    if (!members.length) bad("A group needs at least one other person");
    const added = members.filter((m) => !ids(g).includes(m));
    g.members = [req.user._id, ...members];
    await notify(added, { type: "chat_group", title: `${req.user.name} added you to the group "${g.name}"`, body: "", link: `/chat?group=${g._id}` });
  }
  await g.save(); res.json(groupOut(g));
}));

router.post("/groups/:id/leave", h(async (req, res) => {
  const g = await loadGroup(req.user, req.params.id);
  g.members = g.members.filter((m) => String(m) !== String(req.user._id));
  if (!g.members.length) { await Message.deleteMany({ group: g._id }); await g.deleteOne(); return res.json({ deleted: true }); }
  if (String(g.createdBy) === String(req.user._id)) g.createdBy = g.members[0];
  await g.save(); res.json({ left: true });
}));
router.delete("/groups/:id", h(async (req, res) => {
  const g = await loadGroup(req.user, req.params.id);
  if (String(g.createdBy) !== String(req.user._id)) throw new HttpError(403, "Only the person who created the group can delete it");
  await Message.deleteMany({ group: g._id }); await g.deleteOne(); res.json({ deleted: true });
}));

router.post("/groups/:id/messages", h(async (req, res) => {
  const g = await loadGroup(req.user, req.params.id);
  const text = String(req.body?.text || "").trim();
  if (!text) bad("Message cannot be empty");
  if (text.length > 2000) bad("Message is too long");
  const m = await Message.create({ from: req.user._id, group: g._id, text });
  await touchRead(g, req.user._id);
  const payload = { ...m.toJSON(), groupName: g.name, fromName: req.user.name };
  for (const uid of ids(g)) emitTo(uid, "message", payload);
  const members = await User.find({ _id: { $in: ids(g) }, active: true });
  const mentioned = parseMentions(text, members.filter((u) => String(u._id) !== String(req.user._id)));
  await notify(mentioned, { type: "mention", title: `${req.user.name} mentioned you in ${g.name}`, body: text.slice(0, 120), link: `/chat?group=${g._id}` });
  res.status(201).json(payload);
}));

// ---- direct messages ----
router.get("/:userId", h(async (req, res) => {
  oid(req.params.userId, "user");
  const me = req.user._id, other = req.params.userId;
  const msgs = await Message.find({ group: { $exists: false }, $or: [{ from: me, to: other }, { from: other, to: me }] }).sort({ at: -1 }).limit(150);
  await Message.updateMany({ from: other, to: me, readAt: null, group: { $exists: false } }, { $set: { readAt: new Date() } });
  emitTo(other, "chat:read", { by: String(me) });
  res.json(msgs.reverse());
}));

router.post("/:userId", h(async (req, res) => {
  oid(req.params.userId, "user");
  const text = String(req.body?.text || "").trim();
  if (!text) bad("Message cannot be empty");
  if (text.length > 2000) bad("Message is too long");
  if (req.params.userId === String(req.user._id)) bad("You cannot message yourself");
  const other = await User.findById(req.params.userId);
  if (!other || !other.active) throw new HttpError(404, "That person is not available");
  const m = await Message.create({ from: req.user._id, to: other._id, text });
  const payload = { ...m.toJSON(), fromName: req.user.name };
  emitTo(other._id, "message", payload); emitTo(req.user._id, "message", payload);
  if (parseMentions(text, [other]).length) await notify([other._id], { type: "mention", title: `${req.user.name} mentioned you`, body: text.slice(0, 120), link: `/chat?user=${req.user._id}` });
  res.status(201).json(payload);
}));
module.exports = router;
