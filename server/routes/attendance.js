const router = require("express").Router();
const { User } = require("../models");
const { HttpError, bad, h, oid, auth, scopeOf, inScope } = require("../core");
const { activeStaff, attendanceMap } = require("../services");
const U = require("../util");

router.use(auth);
async function monthData(user, month, userId) {
  const first = `${month}-01`, nf = new Date(Date.parse(first + "T00:00:00Z")); nf.setUTCMonth(nf.getUTCMonth() + 1);
  const last = U.addDays(nf.toISOString().slice(0, 10), -1), scope = await scopeOf(user);
  let users;
  if (user.role === "employee") users = [user];
  else if (userId) { oid(userId, "user"); if (!inScope(scope, userId)) throw new HttpError(403, "That person is not on your team"); const u = await User.findById(userId); if (!u) bad("User not found"); users = [u]; }
  else users = scope ? (await User.find({ _id: { $in: [...scope] }, active: true }).sort({ name: 1 })) : await activeStaff();
  const cells = await attendanceMap(users, first, last);
  const summary = {};
  for (const u of users) {
    const c = { present: 0, absent: 0, leave: 0, wfh: 0, loggedMinutes: 0 };
    for (const d of Object.values(cells[String(u._id)])) { if (d.s === "present") { c.present++; if (d.wfh) c.wfh++; } else if (d.s === "absent") c.absent++; else if (d.s === "leave") c.leave++; c.loggedMinutes += d.mins; }
    summary[String(u._id)] = c;
  }
  return { month, first, last, today: U.dateStr(), days: U.range(first, last).map((d) => ({ date: d, workday: U.isWorkDay(d), holiday: U.holidayName(d) || null })), users, cells, summary };
}
router.get("/month", h(async (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || "") ? req.query.month : U.dateStr().slice(0, 7);
  res.json(await monthData(req.user, month, req.query.user));
}));
module.exports = router;
module.exports.monthData = monthData;
