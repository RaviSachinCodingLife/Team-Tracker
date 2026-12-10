const router = require("express").Router();
const { Notification } = require("../models");
const { h, auth } = require("../core");
router.use(auth);
router.get("/", h(async (req, res) => {
  const items = await Notification.find({ user: req.user._id }).sort({ at: -1 }).limit(60);
  res.json({ items, unread: await Notification.countDocuments({ user: req.user._id, read: false }) });
}));
router.post("/read", h(async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : null;
  await Notification.updateMany(ids ? { user: req.user._id, _id: { $in: ids } } : { user: req.user._id, read: false }, { $set: { read: true } });
  res.json({ ok: true });
}));
module.exports = router;
