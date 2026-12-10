const router = require("express").Router();
const { User } = require("../models");
const { bad, h, oid, auth } = require("../core");
const { activeEmployees, attendanceMap } = require("../services");
const U = require("../util");

router.use(auth);
router.get("/month", h(async (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || "") ? req.query.month : U.dateStr().slice(0, 7);
  const first = `${month}-01`, nextFirst = new Date(Date.parse(first + "T00:00:00Z")); nextFirst.setUTCMonth(nextFirst.getUTCMonth() + 1);
  const last = U.addDays(nextFirst.toISOString().slice(0, 10), -1);
  let users;
  if (req.user.role !== "manager") users = [req.user];
  else if (req.query.user) { oid(req.query.user, "user"); const u = await User.findById(req.query.user); if (!u) bad("User not found"); users = [u]; }
  else users = await activeEmployees();
  const cells = await attendanceMap(users, first, last);
  const summary = {};
  for (const u of users) {
    const c = { present: 0, absent: 0, leave: 0, loggedMinutes: 0 };
    for (const d of Object.values(cells[String(u._id)])) { if (d.s === "present") c.present++; else if (d.s === "absent") c.absent++; else if (d.s === "leave") c.leave++; c.loggedMinutes += d.mins; }
    summary[String(u._id)] = c;
  }
  res.json({ month, first, last, today: U.dateStr(), days: U.range(first, last).map((d) => ({ date: d, workday: U.isWorkDay(d) })), users, cells, summary });
}));
module.exports = router;
