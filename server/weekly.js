// Weekly summary email for managers: last week's tasks, hours, attendance and log discipline.
const { User, Setting } = require("./models");
const { sendMail, configured } = require("./mailer");
const { activeStaff } = require("./services");
const U = require("./util");

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const mondayOf = (d) => U.addDays(d, -((U.dow(d) + 6) % 7));
const lastWeek = (today = U.dateStr()) => { const m = mondayOf(today); return { from: U.addDays(m, -7), to: U.addDays(m, -1) }; };

async function buildWeekly(from, to) {
  const { memberReport } = require("./routes/reports"); // loaded lazily to avoid a circular require
  const rows = [];
  for (const u of await activeStaff()) rows.push(await memberReport(u, from, to));
  const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
  const t = { done: sum((r) => r.tasks.completed), overdue: sum((r) => r.tasks.overdue), hours: Math.round(sum((r) => r.hours.logged) * 10) / 10, present: sum((r) => r.attendance.present), absent: sum((r) => r.attendance.absent), leave: sum((r) => r.attendance.leave), goals: sum((r) => r.goals.achieved) };
  const cell = "padding:8px 10px;border-bottom:1px solid #e8ebf3;font-size:13px";
  const card = (label, v, color) => `<td style="padding:12px 16px;background:#f6f7fc;border-radius:10px;border-top:4px solid ${color}"><div style="font-size:12px;color:#64748b">${label}</div><div style="font-size:22px;font-weight:800">${v}</div></td><td width="8"></td>`;
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:760px;margin:auto;color:#111827">
  <h2 style="margin:0 0 4px;color:#4f46e5">Takxila Connect: weekly summary</h2><div style="color:#64748b;margin-bottom:16px">${from} to ${to}</div>
  <table cellspacing="0" style="margin-bottom:18px"><tr>${card("Tasks completed", t.done, "#10b981")}${card("Overdue tasks", t.overdue, "#ef4444")}${card("Hours logged", t.hours, "#06b6d4")}${card("Goals achieved", t.goals, "#8b5cf6")}</tr></table>
  <table cellspacing="0" width="100%" style="border-collapse:collapse"><tr style="background:#4f46e5;color:#fff;text-align:left"><th style="${cell}">Employee</th><th style="${cell}">Tasks done</th><th style="${cell}">Hours</th><th style="${cell}">Present</th><th style="${cell}">Absent</th><th style="${cell}">Leave</th><th style="${cell}">Log discipline</th></tr>
  ${rows.map((r) => `<tr><td style="${cell}"><b>${esc(r.user.name)}</b></td><td style="${cell}">${r.tasks.completed}/${r.tasks.total}</td><td style="${cell}">${r.hours.logged}h</td><td style="${cell}">${r.attendance.present}</td><td style="${cell}">${r.attendance.absent}</td><td style="${cell}">${r.attendance.leave}</td><td style="${cell}">${r.logs.compliance}%</td></tr>`).join("")}</table>
  <p style="color:#94a3b8;font-size:12px;margin-top:20px">Sent automatically by Takxila Connect every Monday.</p></div>`;
  const text = `Weekly summary ${from} to ${to}\nTasks completed: ${t.done}\nOverdue: ${t.overdue}\nHours logged: ${t.hours}\nPresent days: ${t.present}, absent: ${t.absent}, leave: ${t.leave}\n\n` + rows.map((r) => `${r.user.name}: ${r.tasks.completed}/${r.tasks.total} tasks, ${r.hours.logged}h, log discipline ${r.logs.compliance}%`).join("\n");
  return { subject: `Takxila Connect weekly summary (${from} to ${to})`, html, text, totals: t, members: rows.length };
}
async function recipients() {
  const mgrs = (await User.find({ role: "manager", active: true })).map((u) => u.email);
  const extra = String(process.env.WEEKLY_EXTRA_RECIPIENTS || "").split(",").map((x) => x.trim()).filter(Boolean);
  return [...new Set([...mgrs, ...extra])];
}
async function sendWeekly(from, to) {
  const mail = await buildWeekly(from, to), to_ = await recipients();
  if (!to_.length) throw Object.assign(new Error("There is no manager email to send to."), { status: 400 });
  await sendMail({ to: to_.join(", "), subject: mail.subject, html: mail.html, text: mail.text });
  return { sent: to_.length, to: to_, subject: mail.subject, totals: mail.totals };
}
// Called by a timer and when a manager opens the dashboard: sends last week's summary once, from Monday 09:00 on.
let lastTry = 0;
async function maybeSendWeekly() {
  if (!configured() || Date.now() - lastTry < 5 * 60 * 1000) return;
  lastTry = Date.now();
  const today = U.dateStr(), week = lastWeek(today);
  if (U.dow(today) === 1 && U.minutesNow() < 9 * 60) return;
  try {
    const s = await Setting.findOne({ key: "weeklySent" });
    if (s?.value?.week === week.from) return;
    await Setting.findOneAndUpdate({ key: "weeklySent" }, { $set: { value: { week: week.from, at: new Date() } } }, { upsert: true }); // claim first so two servers never double-send
    await sendWeekly(week.from, week.to);
  } catch (e) { console.error("weekly summary failed:", e.message); await Setting.deleteOne({ key: "weeklySent" }).catch(() => {}); }
}
module.exports = { buildWeekly, sendWeekly, maybeSendWeekly, lastWeek };
