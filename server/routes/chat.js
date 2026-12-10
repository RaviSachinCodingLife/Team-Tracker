const router = require("express").Router();
const { User, Message } = require("../models");
const { HttpError, bad, h, oid, auth, emitTo, online } = require("../core");

router.use(auth);

router.get("/conversations", h(async (req, res) => {
  const me = req.user._id;
  const users = await User.find({ active: true, _id: { $ne: me } }).sort({ name: 1 });
  const msgs = await Message.find({ $or: [{ from: me }, { to: me }] }).sort({ at: -1 }).limit(1500);
  const last = new Map(), unread = new Map();
  for (const m of msgs) {
    const other = String(m.from) === String(me) ? String(m.to) : String(m.from);
    if (!last.has(other)) last.set(other, m);
    if (String(m.to) === String(me) && !m.readAt) unread.set(other, (unread.get(other) || 0) + 1);
  }
  const list = users.map((u) => ({ user: u, last: last.get(String(u._id)) || null, unread: unread.get(String(u._id)) || 0, online: online.has(String(u._id)) }));
  list.sort((a, b) => (b.last ? +new Date(b.last.at) : 0) - (a.last ? +new Date(a.last.at) : 0) || a.user.name.localeCompare(b.user.name));
  res.json({ conversations: list, totalUnread: [...unread.values()].reduce((a, b) => a + b, 0) });
}));

router.get("/:userId", h(async (req, res) => {
  oid(req.params.userId, "user");
  const me = req.user._id, other = req.params.userId;
  const msgs = await Message.find({ $or: [{ from: me, to: other }, { from: other, to: me }] }).sort({ at: -1 }).limit(100);
  await Message.updateMany({ from: other, to: me, readAt: null }, { $set: { readAt: new Date() } });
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
  emitTo(other._id, "message", m.toJSON()); emitTo(req.user._id, "message", m.toJSON());
  res.status(201).json(m);
}));
module.exports = router;
