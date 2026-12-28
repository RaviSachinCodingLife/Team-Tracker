// Company holiday calendar and leave policy (days per year for each leave type).
const router = require("express").Router();
const { Holiday, Setting } = require("../models");
const { HttpError, bad, h, oid, auth, manager } = require("../core");
const { refreshHolidays, getPolicy } = require("../services");
const U = require("../util");

router.use(auth);
router.get("/holidays", h(async (req, res) => {
  const year = /^\d{4}$/.test(req.query.year || "") ? req.query.year : null;
  res.json(await Holiday.find(year ? { date: { $gte: `${year}-01-01`, $lte: `${year}-12-31` } } : {}).sort({ date: 1 }));
}));
router.post("/holidays", manager, h(async (req, res) => {
  const items = Array.isArray(req.body) ? req.body : [req.body || {}];
  if (!items.length || items.length > 60) bad("Send between 1 and 60 holidays");
  const out = [];
  for (const it of items) {
    if (!U.isDate(it.date)) bad("A valid date is required for every holiday");
    const name = String(it.name || "").trim();
    if (!name) bad("A name is required for every holiday");
    out.push(await Holiday.findOneAndUpdate({ date: it.date }, { $set: { date: it.date, name: name.slice(0, 80) } }, { upsert: true, new: true }));
  }
  await refreshHolidays(); res.status(201).json(out);
}));
router.delete("/holidays/:id", manager, h(async (req, res) => {
  oid(req.params.id);
  if (!(await Holiday.findByIdAndDelete(req.params.id))) throw new HttpError(404, "Holiday not found");
  await refreshHolidays(); res.json({ ok: true });
}));
router.get("/policy", h(async (_req, res) => res.json(await getPolicy())));
router.put("/policy", manager, h(async (req, res) => {
  const out = {};
  for (const t of ["casual", "sick", "earned", "unpaid", "other"]) {
    const v = req.body?.[t];
    if (v === null || v === "" || v === undefined) { out[t] = null; continue; } // unlimited
    const n = Number(v);
    if (!(n >= 0 && n <= 366)) bad(`${t}: enter days between 0 and 366 (leave empty for unlimited)`);
    out[t] = n;
  }
  await Setting.findOneAndUpdate({ key: "leavePolicy" }, { $set: { value: out } }, { upsert: true });
  res.json(await getPolicy());
}));
module.exports = router;
