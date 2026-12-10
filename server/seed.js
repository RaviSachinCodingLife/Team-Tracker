const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const { User, Task, WorkLog, Attendance, Leave } = require("./models");
const { recomputeTaskMinutes } = require("./services");
const U = require("./util");

async function seed() {
  if (await User.countDocuments()) return;
  const mgrPw = process.env.MANAGER_PASSWORD || "Manager@123";
  const mgr = await User.create({
    name: process.env.MANAGER_NAME || "Manager", email: process.env.MANAGER_EMAIL || "takxila.admin@gmail.com", role: "manager",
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

  const pw = await bcrypt.hash("Employee@123", 10);
  const people = [
    ["Aarav Mehta", "Engineering Lead", "Engineering", "Pune", ["React", "Node", "AWS"], 12],
    ["Ishita Rao", "Frontend Developer", "Engineering", "Bengaluru", ["TypeScript", "MUI"], 47],
    ["Kabir Shah", "Backend Developer", "Engineering", "Mumbai", ["MongoDB", "Express", "Docker"], 33],
    ["Meera Nair", "UI/UX Designer", "Design", "Pune", ["Figma", "Research"], 44],
    ["Rohan Iyer", "QA Engineer", "Quality", "Hyderabad", ["Cypress", "Jest"], 15],
    ["Sanya Kapoor", "Product Manager", "Product", "Delhi", ["Roadmaps", "Analytics"], 49],
  ];
  const emps = [];
  for (const p of people) emps.push(await User.create({ name: p[0], email: p[0].toLowerCase().replace(" ", ".") + "@takxila.com", passwordHash: pw, role: "employee", jobTitle: p[1], department: p[2], location: p[3], skills: p[4], phone: "+91 98765 4" + (3200 + emps.length), avatar: `https://i.pravatar.cc/200?img=${p[5]}`, joinedOn: new Date(Date.now() - 60 * 864e5) }));

  const today = U.dateStr(), d = (n) => U.addDays(today, n);
  const T = [
    ["Login & roles module", "Build secure login with manager and employee roles.", 0, -14, -4, 24, "completed", 100],
    ["Dashboard charts", "Create the team dashboard with progress charts.", 1, -6, 6, 40, "in_progress", 55],
    ["REST API for reports", "Endpoints for member and team reports.", 2, -8, 3, 32, "in_progress", 45],
    ["Design system v2", "Refresh components, colours and icons.", 3, -10, 2, 30, "in_review", 100],
    ["Regression test suite", "Automated regression tests for core flows.", 4, 1, 12, 36, "assigned", 0],
    ["Q1 product roadmap", "Prepare and present the Q1 roadmap.", 5, -5, 5, 20, "in_progress", 60],
    ["Mongo index tuning", "Review slow queries and add indexes.", 2, -12, -2, 16, "in_progress", 30],
    ["Onboarding flow UX", "Design the first-run experience.", 3, -3, 9, 28, "in_progress", 25],
  ];
  const tasks = [];
  for (const t of T) tasks.push(await Task.create({ title: t[0], details: t[1], assignee: emps[t[2]]._id, createdBy: mgr._id, priority: t[5] > 30 ? "high" : "medium", startDate: d(t[3]), expectedEnd: d(t[4]), hoursRequired: t[5], status: t[6], progress: t[7], startedAt: t[6] !== "assigned" ? new Date() : undefined, submittedAt: t[6] === "in_review" ? new Date() : undefined, completedAt: t[6] === "completed" ? new Date(Date.now() - 5 * 864e5) : undefined }));

  // a few days of attendance + logs so reports are not empty
  const pastDays = [];
  for (let i = 1; pastDays.length < 6 && i < 14; i++) if (U.isWorkDay(d(-i))) pastDays.push(d(-i));
  for (const [ei, e] of emps.entries()) {
    const mine = tasks.filter((t) => String(t.assignee) === String(e._id));
    for (const [di, day] of pastDays.entries()) {
      if (ei === 4 && di === 1) continue; // one absence for the demo
      await Attendance.create({ user: e._id, date: day, checkIn: new Date(day + "T03:00:00Z"), checkOut: new Date(day + "T13:30:00Z") });
      const entries = [{ description: "Stand-up and planning", start: "09:30", end: "10:00", minutes: 30 }, { task: mine[0]?._id, description: "Worked on " + (mine[0]?.title || "assigned work"), start: "10:00", end: "13:00", minutes: 180 }, { task: mine[mine.length - 1]?._id, description: "Continued " + (mine[mine.length - 1]?.title || "assigned work"), start: "14:00", end: "17:30", minutes: 210 }];
      await WorkLog.create({ user: e._id, date: day, entries, totalMinutes: 420 });
    }
  }
  await recomputeTaskMinutes(tasks.map((t) => t._id));
  await Leave.create({ user: emps[1]._id, type: "casual", from: d(3), to: d(4), days: U.workingDays(d(3), d(4)), reason: "Family function" });
  console.log("Seeded demo team (password for everyone: Employee@123)");
}
module.exports = { seed };
