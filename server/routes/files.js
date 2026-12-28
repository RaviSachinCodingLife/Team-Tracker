const router = require("express").Router();
const { File } = require("../models");
const { HttpError, h, oid, auth } = require("../core");
const { loadTask } = require("../access");

router.get("/:id", auth, h(async (req, res) => {
  oid(req.params.id, "file id");
  const f = await File.findById(req.params.id);
  if (!f) throw new HttpError(404, "File not found");
  await loadTask(req.user, f.task); // same access rule as the task
  res.set({ "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, "X-Content-Type-Options": "nosniff", "Content-Length": f.data.length });
  res.send(f.data);
}));
module.exports = router;
