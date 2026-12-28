const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const { User, Task, WorkLog, Attendance, Leave, Project, Holiday, Setting, Goal, Announcement, HrProfile } = require("./models");
const { recomputeTaskMinutes, refreshHolidays } = require("./services");
const { notify } = require("./core");
const U = require("./util");

const DEFAULT_PROJECTS = [["ChatNGrow", "#4f46e5"], ["CourseGenie", "#06b6d4"], ["ContentGenie", "#10b981"], ["Takxila Ai course", "#f59e0b"]];
const FIXED_HOLIDAYS = [["01-26", "Republic Day"], ["08-15", "Independence Day"], ["10-02", "Gandhi Jayanti"], ["12-25", "Christmas Day"]];

// Runs on every start, but each default is only ever created ONCE (so deleting one later sticks).
async function ensureDefaults() {
  const once = async (key, fn) => { if (await Setting.exists({ key })) return; await fn(); await Setting.create({ key, value: true }); };
  await once("seeded:projects", async () => { if (!(await Project.countDocuments())) for (const [name, color] of DEFAULT_PROJECTS) await Project.create({ name, color, description: `${name} project` }); });
  await once("seeded:holidays", async () => {
    const y = +U.dateStr().slice(0, 4);
    for (const yr of [y, y + 1]) for (const [md, name] of FIXED_HOLIDAYS) await Holiday.updateOne({ date: `${yr}-${md}` }, { $setOnInsert: { name } }, { upsert: true });
  });
  // Tell everyone about the new features, once. (Needs a manager to be the author; retried on the next start if there is none yet.)
  const flag = "seeded:whatsnew-v2";
  if (!(await Setting.exists({ key: flag }))) {
    const author = await User.findOne({ role: "manager", active: true }).sort({ createdAt: 1 });
    if (author) {
      const a = await Announcement.create({ title: "What's new in Takxila Connect", pinned: true, author: author._id, body: WHATS_NEW });
      const people = await User.find({ active: true, _id: { $ne: author._id } });
      await notify(people.map((u) => u._id), { type: "announcement", title: `Announcement: ${a.title}`, body: "See everything that is new.", link: "/announcements" });
      await Setting.create({ key: flag, value: true });
    }
  }
  await refreshHolidays();
}
const WHATS_NEW = [
  "Here is what you can now do in Takxila Connect:",
  "",
  "WORK",
  "• Projects: every task now belongs to a project (ChatNGrow, CourseGenie, ContentGenie, Takxila Ai course and more).",
  "• Task checklists: tick items and the progress bar moves. Add links and files (up to 3 MB) to a task.",
  "• Work timer: press Start timer on a task and Stop when done. The time goes into your daily log automatically.",
  "• Daily log: you can add entries at any time of the day, and choose General / other work when there is no task. Aim for 8 hours a day. Less or more tells your manager.",
  "• Goals: your goals and progress are under My report & goals.",
  "",
  "TIME OFF AND ATTENDANCE",
  "• Leave balances: you see how many casual and sick days are left when you apply. Company holidays are not counted.",
  "• After a leave is approved, use Request rollback (all or some days, with a reason) if you want to work on a leave day.",
  "• WFH & requests: ask for work from home, approved overtime, or an attendance correction.",
  "",
  "TEAM",
  "• Chat: groups of up to 10 people, @mentions, and a pop-up with the sender's name. Your chats and groups are private.",
  "• Announcements: company and department notices (like this one).",
  "• Team leads can assign and review work for their project members.",
  "",
  "SECURITY AND PAY",
  "• Two-step login: turn it on from your profile menu.",
  "• My payslips: your payslips appear here once payroll is finalized.",
].join("\n");

async function seed() {
  if (await User.countDocuments()) return;
  const mgrPw = process.env.MANAGER_PASSWORD || "Takxila@123";
  const mgr = await User.create({
    name: process.env.MANAGER_NAME || "Takxila Admin", email: process.env.MANAGER_EMAIL || "takxila.admin@gmail.com", role: "manager",
    jobTitle: "Manager", department: "Management", passwordHash: await bcrypt.hash(mgrPw, 10), mustChangePassword: true,
  });
  console.log(`Created manager account: ${mgr.email}`);

  // Bring over people from the old "Team Tracker" collection so nothing is lost.
  let legacy = [];
  try { legacy = await mongoose.connection.db.collection("employees").find({}).toArray(); } catch { /* none */ }
  if (legacy.length) {
    const pw = await bcrypt.hash("Welcome@123", 10), seen = new Set([mgr.email]);
    for (const e of legacy) {
      const email = String(e.email || `${String(e.name || "member").toLowerCase().replace(/\s+/g, ".")}@takxila.com`).toLowerCase();
      if (seen.has(email) || !e.name) continue; seen.add(email);
      await User.create({ name: e.name, email, passwordHash: pw, role: "employee", jobTitle: e.role, department: e.department, phone: e.phone, location: e.location, skills: e.skills || [], avatar: e.avatar, mustChangePassword: true });
    }
    console.log(`Imported ${seen.size - 1} people from the old Team Tracker (password: Welcome@123).`);
    return;
  }
  if (process.env.SEED_DEMO !== "true") return; // demo data only when explicitly requested

  await ensureDefaults();
  const pw = await bcrypt.hash("Employee@123", 10);
  const people = [
    ["Aarav Mehta", "Engineering Lead", "Engineering", "Pune", ["React", "Node", "AWS"], 12, "lead"],
    ["Ishita Rao", "Frontend Developer", "Engineering", "Bengaluru", ["TypeScript", "MUI"], 47],
    ["Kabir Shah", "Backend Developer", "Engineering", "Mumbai", ["MongoDB", "Express", "Docker"], 33],
    ["Meera Nair", "UI/UX Designer", "Design", "Pune", ["Figma", "Research"], 44],
    ["Rohan Iyer", "QA Engineer", "Quality", "Hyderabad", ["Cypress", "Jest"], 15],
    ["Sanya Kapoor", "Product Manager", "Product", "Delhi", ["Roadmaps", "Analytics"], 49],
  ];
  const emps = [];
  for (const p of people) emps.push(await User.create({ name: p[0], email: p[0].toLowerCase().replace(" ", ".") + "@takxila.com", passwordHash: pw, role: p[6] || "employee", jobTitle: p[1], department: p[2], location: p[3], skills: p[4], phone: "+91 98765 4" + (3200 + emps.length), avatar: `https://i.pravatar.cc/200?img=${p[5]}`, joinedOn: new Date(Date.now() - 60 * 864e5) }));
  const projects = await Project.find({}).sort({ name: 1 }), pj = Object.fromEntries(projects.map((p) => [p.name, p]));
  pj.ChatNGrow.lead = emps[0]._id; pj.ChatNGrow.members = [emps[0], emps[1], emps[2], emps[4]].map((e) => e._id); await pj.ChatNGrow.save();
  pj.CourseGenie.members = [emps[3]._id, emps[5]._id]; await pj.CourseGenie.save();
  pj.ContentGenie.members = [emps[1]._id, emps[3]._id]; await pj.ContentGenie.save();

  const today = U.dateStr(), d = (n) => U.addDays(today, n);
  const T = [
    ["Login & roles module", "Build secure login with manager and employee roles.", 0, -14, -4, 24, "completed", 100, "ChatNGrow"],
    ["Dashboard charts", "Create the team dashboard with progress charts.", 1, -6, 6, 40, "in_progress", 55, "ChatNGrow"],
    ["REST API for reports", "Endpoints for member and team reports.", 2, -8, 3, 32, "in_progress", 45, "ChatNGrow"],
    ["Design system v2", "Refresh components, colours and icons.", 3, -10, 2, 30, "in_review", 100, "ContentGenie"],
    ["Regression test suite", "Automated regression tests for core flows.", 4, 1, 12, 36, "assigned", 0, "ChatNGrow"],
    ["Q1 product roadmap", "Prepare and present the Q1 roadmap.", 5, -5, 5, 20, "in_progress", 60, "CourseGenie"],
    ["Mongo index tuning", "Review slow queries and add indexes.", 2, -12, -2, 16, "in_progress", 30, "ChatNGrow"],
    ["Onboarding flow UX", "Design the first-run experience.", 3, -3, 9, 28, "in_progress", 25, "CourseGenie"],
  ];
  const tasks = [];
  for (const t of T) tasks.push(await Task.create({ title: t[0], details: t[1], assignee: emps[t[2]]._id, project: pj[t[8]]._id, createdBy: mgr._id, priority: t[5] > 30 ? "high" : "medium", startDate: d(t[3]), expectedEnd: d(t[4]), hoursRequired: t[5], status: t[6], progress: t[7], startedAt: t[6] !== "assigned" ? new Date() : undefined, submittedAt: t[6] === "in_review" ? new Date() : undefined, completedAt: t[6] === "completed" ? new Date(Date.now() - 5 * 864e5) : undefined, subtasks: t[0] === "Dashboard charts" ? [{ text: "Wireframe the charts", done: true }, { text: "Build chart components", done: true }, { text: "Connect to the API", done: false }, { text: "Polish and test", done: false }] : [] }));

  const pastDays = [];
  for (let i = 1; pastDays.length < 6 && i < 14; i++) if (U.isWorkDay(d(-i))) pastDays.push(d(-i));
  for (const [ei, e] of emps.entries()) {
    const mine = tasks.filter((t) => String(t.assignee) === String(e._id));
    for (const [di, day] of pastDays.entries()) {
      if (ei === 4 && di === 1) continue; // one absence for the demo
      await Attendance.create({ user: e._id, date: day, checkIn: new Date(day + "T03:00:00Z"), checkOut: new Date(day + "T13:30:00Z") });
      const entries = [{ description: "Stand-up and planning", start: "09:30", end: "10:00", minutes: 30 }, { task: mine[0]?._id, description: "Worked on " + (mine[0]?.title || "assigned work"), start: "10:00", end: "13:30", minutes: 210 }, { task: mine[mine.length - 1]?._id, description: "Continued " + (mine[mine.length - 1]?.title || "assigned work"), start: "14:30", end: "18:30", minutes: 240 }];
      await WorkLog.create({ user: e._id, date: day, entries, totalMinutes: 480 });
    }
  }
  await recomputeTaskMinutes(tasks.map((t) => t._id));
  await Leave.create({ user: emps[1]._id, type: "casual", from: d(3), to: d(4), days: U.workingDays(d(3), d(4)), reason: "Family function" });
  await Goal.create({ user: emps[1]._id, title: "Ship the dashboard", target: 100, current: 55, unit: "%", dueDate: d(20), createdBy: mgr._id });
  await Goal.create({ user: emps[2]._id, title: "Close 12 API tickets", target: 12, current: 7, unit: "tickets", dueDate: d(25), createdBy: mgr._id });
  await Announcement.create({ title: "Welcome to Takxila Connect", body: "Please fill your daily work log before you log out. Questions? Ask in the chat.", author: mgr._id, pinned: true });
  const sal = [[60000, 24000, 6000], [45000, 18000, 5000], [50000, 20000, 5000], [40000, 16000, 4000], [38000, 15000, 3000], [55000, 22000, 5000]];
  for (const [i, e] of emps.entries()) await HrProfile.create({ user: e._id, employeeCode: `TX-${String(i + 1).padStart(3, "0")}`, designation: people[i][1], salary: { basic: sal[i][0], hra: sal[i][1], allowances: sal[i][2], pf: Math.round(sal[i][0] * 0.12), tax: 0, other: 0 } });
  console.log("Seeded demo team (password for everyone: Employee@123)");
}
module.exports = { seed, ensureDefaults };
