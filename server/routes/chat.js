const router = require("express").Router();
const { User, Message, ChatGroup, Notification } = require("../models");
const { HttpError, bad, h, oid, auth, emitTo, online, notify } = require("../core");

router.use(auth);

const preview = (t) => (t.length > 90 ? t.slice(0, 87) + "..." : t);
const cleanText = (v) => {
  const text = String(v || "").trim();
  if (!text) bad("Message cannot be empty");
  if (text.length > 2000) bad("Message is too long");
  return text;
};
const idsOf = (g) => g.members.map(String);
const canManage = (g, u) => u.role === "manager" || String(g.createdBy) === String(u._id);

// Group the signed-in user belongs to (or, with manage:true, may manage).
async function loadGroup(req, { manage = false } = {}) {
  oid(req.params.id, "group");
  const g = await ChatGroup.findById(req.params.id);
  if (!g) throw new HttpError(404, "Group not found");
  if (manage ? !canManage(g, req.user) : !idsOf(g).includes(String(req.user._id))) throw new HttpError(403, manage ? "Only the group creator or a manager can do that" : "You are not a member of this group");
  return g;
}

// Validates the chosen member ids and always includes the creator. Returns the list of ids.
async function pickMembers(raw, creatorId) {
  const want = [...new Set((Array.isArray(raw) ? raw : []).map(String))];
  want.forEach((id) => oid(id, "member"));
  const found = await User.find({ _id: { $in: want }, active: true }).select("_id");
  if (found.length !== want.length) bad("One of the selected people is not available");
  const all = [...new Set([String(creatorId), ...want])];
  if (all.length < 2) bad("Add at least one other person to the group");
  return all;
}
const cleanName = (v) => {
  const name = String(v || "").trim();
  if (!name) bad("Give the group a name");
  if (name.length > 60) bad("Group name is too long");
  return name;
};

router.get("/conversations", h(async (req, res) => {
  const me = req.user._id;
  const users = await User.find({ active: true, _id: { $ne: me } }).sort({ name: 1 });
  const msgs = await Message.find({ group: null, $or: [{ from: me }, { to: me }] }).sort({ at: -1 }).limit(1500);
  const last = new Map(), unread = new Map();
  for (const m of msgs) {
    const other = String(m.from) === String(me) ? String(m.to) : String(m.from);
    if (!last.has(other)) last.set(other, m);
    if (String(m.to) === String(me) && !m.readAt) unread.set(other, (unread.get(other) || 0) + 1);
  }
  const list = users.map((u) => ({ user: u, last: last.get(String(u._id)) || null, unread: unread.get(String(u._id)) || 0, online: online.has(String(u._id)) }));
  list.sort((a, b) => (b.last ? +new Date(b.last.at) : 0) - (a.last ? +new Date(a.last.at) : 0) || a.user.name.localeCompare(b.user.name));

  const groups = await ChatGroup.find({ members: me });
  const gLast = new Map(), gUnread = new Map();
  if (groups.length) {
    const gm = await Message.find({ group: { $in: groups.map((g) => g._id) } }).sort({ at: -1 }).limit(1500);
    for (const m of gm) {
      const k = String(m.group);
      if (!gLast.has(k)) gLast.set(k, m);
      if (String(m.from) !== String(me) && !m.readBy.some((x) => String(x) === String(me))) gUnread.set(k, (gUnread.get(k) || 0) + 1);
    }
  }
  const glist = groups.map((g) => ({ group: g, last: gLast.get(String(g._id)) || null, unread: gUnread.get(String(g._id)) || 0 }));
  glist.sort((a, b) => +new Date(b.last ? b.last.at : b.group.createdAt) - +new Date(a.last ? a.last.at : a.group.createdAt));

  const totalUnread = [...unread.values(), ...gUnread.values()].reduce((a, b) => a + b, 0);
  res.json({ conversations: list, groups: glist, totalUnread });
}));

// ---- group chats (these routes must stay above "/:userId") ----
router.post("/groups", h(async (req, res) => {
  const name = cleanName(req.body?.name);
  const members = await pickMembers(req.body?.members, req.user._id);
  const g = await ChatGroup.create({ name, members, createdBy: req.user._id });
  members.forEach((id) => emitTo(id, "chat:group", { id: String(g._id) }));
  await notify(members.filter((id) => id !== String(req.user._id)), { type: "chat_group", title: `${req.user.name} added you to the group "${name}"`, link: `/chat?group=${g._id}`, key: `chatg-add:${g._id}` });
  res.status(201).json(g);
}));

router.put("/groups/:id", h(async (req, res) => {
  const g = await loadGroup(req, { manage: true });
  const before = idsOf(g);
  if (req.body?.name !== undefined) g.name = cleanName(req.body.name);
  if (req.body?.members !== undefined) g.members = await pickMembers(req.body.members, g.createdBy);
  await g.save();
  const after = idsOf(g);
  [...new Set([...before, ...after])].forEach((id) => emitTo(id, "chat:group", { id: String(g._id) }));
  const added = after.filter((id) => !before.includes(id));
  await notify(added, { type: "chat_group", title: `${req.user.name} added you to the group "${g.name}"`, link: `/chat?group=${g._id}`, key: `chatg-add:${g._id}` });
  res.json(g);
}));

router.delete("/groups/:id", h(async (req, res) => {
  const g = await loadGroup(req, { manage: true });
  const members = idsOf(g);
  await Message.deleteMany({ group: g._id });
  await Notification.deleteMany({ key: { $in: [`chatg:${g._id}`, `chatg-add:${g._id}`] } });
  await g.deleteOne();
  members.forEach((id) => emitTo(id, "chat:group", { id: String(g._id), deleted: true }));
  res.json({ ok: true });
}));

router.post("/groups/:id/leave", h(async (req, res) => {
  const g = await loadGroup(req);
  if (String(g.createdBy) === String(req.user._id)) bad("The creator cannot leave the group. Delete it instead.");
  const before = idsOf(g);
  g.members = g.members.filter((x) => String(x) !== String(req.user._id));
  await g.save();
  before.forEach((id) => emitTo(id, "chat:group", { id: String(g._id) }));
  res.json({ ok: true });
}));

router.get("/groups/:id/messages", h(async (req, res) => {
  const g = await loadGroup(req);
  const me = req.user._id;
  const msgs = await Message.find({ group: g._id }).sort({ at: -1 }).limit(150);
  await Message.updateMany({ group: g._id, from: { $ne: me }, readBy: { $ne: me } }, { $addToSet: { readBy: me } });
  await Notification.updateMany({ user: me, key: `chatg:${g._id}` }, { $set: { read: true } });
  res.json(msgs.reverse());
}));

router.post("/groups/:id/messages", h(async (req, res) => {
  const g = await loadGroup(req);
  const text = cleanText(req.body?.text);
  const m = await Message.create({ from: req.user._id, group: g._id, text, readBy: [req.user._id] });
  idsOf(g).forEach((id) => emitTo(id, "message", m.toJSON()));
  await notify(idsOf(g).filter((id) => id !== String(req.user._id)), { type: "chat_message", title: `${req.user.name} in ${g.name}`, body: preview(text), link: `/chat?group=${g._id}`, key: `chatg:${g._id}` }, { refresh: true });
  res.status(201).json(m);
}));

// ---- direct messages ----
router.get("/:userId", h(async (req, res) => {
  oid(req.params.userId, "user");
  const me = req.user._id, other = req.params.userId;
  const msgs = await Message.find({ group: null, $or: [{ from: me, to: other }, { from: other, to: me }] }).sort({ at: -1 }).limit(100);
  await Message.updateMany({ group: null, from: other, to: me, readAt: null }, { $set: { readAt: new Date() } });
  await Notification.updateMany({ user: me, key: `chat:${other}` }, { $set: { read: true } });
  emitTo(other, "chat:read", { by: String(me) });
  res.json(msgs.reverse());
}));

router.post("/:userId", h(async (req, res) => {
  oid(req.params.userId, "user");
  const text = cleanText(req.body?.text);
  if (req.params.userId === String(req.user._id)) bad("You cannot message yourself");
  const other = await User.findById(req.params.userId);
  if (!other || !other.active) throw new HttpError(404, "That person is not available");
  const m = await Message.create({ from: req.user._id, to: other._id, text });
  emitTo(other._id, "message", m.toJSON()); emitTo(req.user._id, "message", m.toJSON());
  // One notification per conversation: it is re-opened (and shown as a popup) with every new message.
  await notify([other._id], { type: "chat_message", title: `New message from ${req.user.name}`, body: preview(text), link: `/chat?user=${req.user._id}`, key: `chat:${req.user._id}` }, { refresh: true });
  res.status(201).json(m);
}));
module.exports = router;
