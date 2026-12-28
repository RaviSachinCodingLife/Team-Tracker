const router = require("express").Router();
const { h, auth, manager } = require("../core");
const { configured, outbox } = require("../mailer");
const { buildWeekly, sendWeekly, lastWeek } = require("../weekly");
const U = require("../util");

router.use(auth, manager);
router.get("/email-status", (_req, res) => res.json({ configured: configured(), from: process.env.MAIL_FROM || process.env.SMTP_USER || null, test: process.env.SMTP_HOST === "json" }));
const range = (q) => (q.week === "current" ? { from: U.addDays(U.dateStr(), -((U.dow(U.dateStr()) + 6) % 7)), to: U.dateStr() } : lastWeek());
router.get("/weekly-preview", h(async (req, res) => { const r = range(req.query), m = await buildWeekly(r.from, r.to); res.json({ from: r.from, to: r.to, subject: m.subject, html: m.html, totals: m.totals }); }));
router.post("/weekly-send", h(async (req, res) => { const r = range(req.body || {}); res.json({ ...(await sendWeekly(r.from, r.to)), period: r }); }));
router.get("/outbox", (_req, res) => res.json(outbox)); // only filled in test mode
module.exports = router;
