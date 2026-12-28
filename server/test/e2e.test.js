// End-to-end tests: starts the real server against a throw-away database and exercises every feature.
// Run:  MONGO_URI=mongodb://127.0.0.1:27017 npm test
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { io: ioc } = require("socket.io-client");
const { createHarness } = require("./helpers");
const S2 = require("../secure");

const H = createHarness(5055);
const { api, ok, fails, today, d } = H;
const S = {}; // shared state across the ordered tests
before(() => H.start());
after(() => H.stop());

test("health, login and basic security", async () => {
  assert.equal((await ok(api("GET", "/health"))).ok, true);
  await fails(api("POST", "/auth/login", { email: "boss@test.com", password: "wrong" }), 401, /Invalid/);
  await fails(api("POST", "/auth/login", {}), 400);
  const r = await ok(api("POST", "/auth/login", { email: "BOSS@test.com", password: "Boss@12345" }));
  S.m = r.token; assert.equal(r.user.role, "manager"); assert.equal(r.user.passwordHash, undefined); assert.equal(r.user.twoFactor, undefined);
  await fails(api("GET", "/users"), 401); await fails(api("GET", "/users", null, "garbage"), 401);
});

test("default projects exist and the manager can add more", async () => {
  const ps = await ok(api("GET", "/projects", null, S.m));
  assert.deepEqual(ps.map((p) => p.name).sort(), ["ChatNGrow", "ContentGenie", "CourseGenie", "Takxila Ai course"]);
  S.p = Object.fromEntries(ps.map((p) => [p.name, p._id]));
  const np = await ok(api("POST", "/projects", { name: "Skyline", description: "New product", members: [] }, S.m)); assert.equal(np.name, "Skyline");
  await fails(api("POST", "/projects", { name: "skyline" }, S.m), 400, /already exists/);
  await fails(api("POST", "/projects", { name: "" }, S.m), 400, /name/);
  S.p.Skyline = np._id;
  // the fixed-date default holidays exist, then are removed so the dates used by the other tests do not depend on today's date
  const hs = await ok(api("GET", "/settings/holidays", null, S.m)); assert.ok(hs.length >= 4 && hs.some((x) => x.name === "Christmas Day"), "default holidays are created once");
  for (const x of hs) await ok(api("DELETE", `/settings/holidays/${x._id}`, null, S.m));
});

test("manager creates people; permissions and validation", async () => {
  const mk = (name, email, extra = {}) => ok(api("POST", "/users", { name, email, ...extra }, S.m));
  const a = await mk("Asha Rao", "asha@test.com", { jobTitle: "Developer", department: "Eng", skills: "React, Node" }); S.aId = a.user._id; S.aPw = a.tempPassword; assert.deepEqual(a.user.skills, ["React", "Node"]);
  S.bId = (await mk("Bimal Das", "bimal@test.com", { password: "Bimal@1234", department: "Eng" })).user._id;
  S.cId = (await mk("Chitra Sen", "chitra@test.com", { password: "Chitra@1234", department: "Design" })).user._id;
  await fails(api("POST", "/users", { name: "Dup", email: "asha@test.com" }, S.m), 409, /already/);
  await fails(api("POST", "/users", { name: "", email: "x@test.com" }, S.m), 400, /Name/);
  await fails(api("POST", "/users", { name: "Bad", email: "nope" }, S.m), 400, /email/);
  await fails(api("POST", "/users", { name: "R", email: "r@test.com", role: "king" }, S.m), 400, /role/);
  S.a = await H.login("asha@test.com", S.aPw); S.b = await H.login("bimal@test.com", "Bimal@1234"); S.c = await H.login("chitra@test.com", "Chitra@1234");
  await fails(api("POST", "/users", { name: "Hack", email: "h@test.com" }, S.a), 403);
  await fails(api("PUT", `/users/${S.bId}`, { name: "Hacked" }, S.a), 403);
  const me = await ok(api("PUT", `/users/${S.aId}`, { phone: "999", role: "manager", jobTitle: "CEO" }, S.a));
  assert.equal(me.phone, "999"); assert.equal(me.role, "employee"); assert.equal(me.jobTitle, "Developer");
  assert.equal((await ok(api("GET", "/users", null, S.a))).length, 4);
});

test("project members decide who can get a task; project is mandatory", async () => {
  await ok(api("PUT", `/projects/${S.p.ChatNGrow}`, { members: [S.aId, S.bId] }, S.m));
  await ok(api("PUT", `/projects/${S.p.CourseGenie}`, { members: [S.cId] }, S.m));
  const good = { title: "Build API", details: "Create the reports API", project: S.p.ChatNGrow, assignee: S.aId, startDate: d(-2), expectedEnd: d(8), hoursRequired: 20, priority: "high" };
  await fails(api("POST", "/tasks", { ...good, title: "" }, S.m), 400, /Task name/);
  await fails(api("POST", "/tasks", { ...good, details: " " }, S.m), 400, /details/);
  await fails(api("POST", "/tasks", { ...good, project: undefined }, S.m), 400, /project/i);
  await fails(api("POST", "/tasks", { ...good, assignee: undefined }, S.m), 400, /assigned/);
  await fails(api("POST", "/tasks", { ...good, startDate: undefined }, S.m), 400, /Start date/);
  await fails(api("POST", "/tasks", { ...good, expectedEnd: undefined }, S.m), 400, /end date/);
  await fails(api("POST", "/tasks", { ...good, expectedEnd: d(-5) }, S.m), 400, /before/);
  await fails(api("POST", "/tasks", { ...good, hoursRequired: 0 }, S.m), 400, /Hours/);
  await fails(api("POST", "/tasks", { ...good, assignee: S.cId }, S.m), 400, /not a member of ChatNGrow/);
  await fails(api("POST", "/tasks", good, S.a), 403);
  const t = await ok(api("POST", "/tasks", good, S.m)); S.t1 = t._id;
  assert.equal(t.status, "assigned"); assert.equal(String(t.project), S.p.ChatNGrow); assert.ok(t.baseline > 0 && t.baseline < 100);
  S.t2 = (await ok(api("POST", "/tasks", { ...good, title: "Bimal task", assignee: S.bId }, S.m)))._id;
  const mine = await ok(api("GET", "/tasks", null, S.a)); assert.equal(mine.length, 1);
  assert.equal((await ok(api("GET", "/tasks", null, S.m))).length, 2);
  assert.equal((await ok(api("GET", `/tasks?project=${S.p.CourseGenie}`, null, S.m))).length, 0);
  await fails(api("GET", `/tasks/${S.t2}`, null, S.a), 403);
  assert.ok((await ok(api("GET", "/notifications", null, S.a))).items.some((x) => x.type === "task_assigned"));
  assert.equal((await ok(api("PUT", `/tasks/${S.t1}`, { hoursRequired: 24 }, S.m))).hoursRequired, 24);
  // an empty project adopts the first assignee
  const sky = await ok(api("POST", "/tasks", { ...good, title: "Sky", project: S.p.Skyline, assignee: S.cId }, S.m));
  assert.equal((await ok(api("GET", "/projects", null, S.m))).find((p) => p._id === S.p.Skyline).members.length, 1); await ok(api("DELETE", `/tasks/${sky._id}`, null, S.m));
});

test("review flow: start, progress, submit, pending, complete", async () => {
  await fails(api("POST", `/tasks/${S.t1}/status`, { action: "submit" }, S.a), 400, /Start/);
  await fails(api("POST", `/tasks/${S.t1}/status`, { action: "complete" }, S.a), 403);
  await ok(api("POST", `/tasks/${S.t1}/status`, { action: "start" }, S.a));
  await fails(api("POST", `/tasks/${S.t1}/progress`, { progress: 150 }, S.a), 400);
  assert.equal((await ok(api("POST", `/tasks/${S.t1}/progress`, { progress: 40 }, S.a))).progress, 40);
  await fails(api("POST", `/tasks/${S.t2}/progress`, { progress: 10 }, S.a), 403);
  const sub = await ok(api("POST", `/tasks/${S.t1}/status`, { action: "submit", note: "Ready" }, S.a)); assert.equal(sub.status, "in_review"); assert.equal(sub.progress, 100);
  assert.ok((await ok(api("GET", "/notifications", null, S.m))).items.some((x) => x.type === "task_review"));
  await fails(api("POST", `/tasks/${S.t1}/status`, { action: "pending" }, S.m), 400, /note/);
  const pend = await ok(api("POST", `/tasks/${S.t1}/status`, { action: "pending", note: "Add tests" }, S.m)); assert.equal(pend.status, "pending"); assert.ok(pend.progress <= 90);
  assert.ok((await ok(api("GET", "/notifications", null, S.a))).items.some((x) => x.type === "task_pending"));
  await ok(api("POST", `/tasks/${S.t1}/status`, { action: "start" }, S.a)); await ok(api("POST", `/tasks/${S.t1}/status`, { action: "submit" }, S.a));
  const done = await ok(api("POST", `/tasks/${S.t1}/status`, { action: "complete", note: "Great" }, S.m)); assert.equal(done.status, "completed"); assert.equal(done.health, "completed");
  assert.equal((await ok(api("POST", `/tasks/${S.t1}/status`, { action: "reopen" }, S.m))).status, "in_progress");
  await ok(api("POST", `/tasks/${S.t1}/status`, { action: "submit" }, S.a)); await ok(api("POST", `/tasks/${S.t1}/status`, { action: "complete" }, S.m));
  assert.equal((await ok(api("POST", `/tasks/${S.t1}/comments`, { text: "Nice work" }, S.m))).comments.length, 1);
  await fails(api("POST", `/tasks/${S.t1}/comments`, { text: " " }, S.a), 400);
});

test("task checklist drives progress; attachments: links and files with access control", async () => {
  const t = await ok(api("POST", "/tasks", { title: "Checklist task", details: "d", project: S.p.ChatNGrow, assignee: S.bId, startDate: d(-1), expectedEnd: d(6), hoursRequired: 8 }, S.m)); S.t3 = t._id;
  await fails(api("POST", `/tasks/${S.t3}/subtasks`, { text: " " }, S.b), 400, /empty/);
  await fails(api("POST", `/tasks/${S.t3}/subtasks`, { text: "x" }, S.a), 403);
  let x = null; for (const s of ["Design", "Build", "Test", "Ship"]) x = await ok(api("POST", `/tasks/${S.t3}/subtasks`, { text: s }, S.b));
  assert.equal(x.subtasks.length, 4); assert.equal(x.progress, 0);
  x = await ok(api("PUT", `/tasks/${S.t3}/subtasks/${x.subtasks[0]._id}`, { done: true }, S.b)); assert.equal(x.progress, 25); assert.equal(x.status, "in_progress");
  x = await ok(api("PUT", `/tasks/${S.t3}/subtasks/${x.subtasks[1]._id}`, { done: true }, S.b)); assert.equal(x.progress, 50);
  x = await ok(api("DELETE", `/tasks/${S.t3}/subtasks/${x.subtasks[3]._id}`, null, S.b)); assert.equal(x.subtasks.length, 3); assert.equal(x.progress, 67);
  // links
  await fails(api("POST", `/tasks/${S.t3}/attachments`, { url: "javascript:alert(1)" }, S.b), 400, /valid link/);
  await fails(api("POST", `/tasks/${S.t3}/attachments`, { url: "ftp://x" }, S.b), 400);
  x = await ok(api("POST", `/tasks/${S.t3}/attachments`, { name: "Spec", url: "https://example.com/spec" }, S.b)); assert.equal(x.attachments[0].kind, "link");
  // files
  const bytes = Buffer.from("hello takxila file");
  x = await ok(api("POST", `/tasks/${S.t3}/attachments/file?name=${encodeURIComponent("notes v1.txt")}&type=text/plain`, null, S.b, bytes));
  const fa = x.attachments.find((a) => a.kind === "file"); assert.equal(fa.name, "notes v1.txt"); assert.equal(fa.size, bytes.length);
  const dl = await api("GET", `/files/${fa.fileId}`, null, S.m); assert.equal(dl.status, 200); assert.equal(dl.data.toString(), "hello takxila file"); assert.match(dl.headers.get("content-disposition"), /attachment/);
  await fails(api("GET", `/files/${fa.fileId}`, null, S.a), 403); await fails(api("GET", `/files/${fa.fileId}`), 401);
  await fails(api("POST", `/tasks/${S.t3}/attachments/file?name=big`, null, S.b, Buffer.alloc(3.5 * 1024 * 1024)), 413);
  x = await ok(api("DELETE", `/tasks/${S.t3}/attachments/${fa._id}`, null, S.b)); assert.equal(x.attachments.length, 1);
  await fails(api("GET", `/files/${fa.fileId}`, null, S.m), 404);
});

test("daily work log: rules, 'general work', totals, task hours", async () => {
  const rules = await ok(api("GET", "/logs/rules", null, S.a)); assert.equal(rules.start, "08:10"); assert.equal(rules.end, "19:00"); assert.equal(rules.workMinutes, 480);
  const e = (o) => ({ description: "Work", start: "09:00", end: "10:00", ...o });
  await fails(api("PUT", `/logs/${today}`, { entries: [] }, S.a), 400, /at least one/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e({ start: "08:00", end: "09:00" })] }, S.a), 400, /between 08:10 and 19:00/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e({ start: "18:00", end: "19:30" })] }, S.a), 400, /between/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e({ start: "10:00", end: "09:00" })] }, S.a), 400, /after/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e({ description: "" })] }, S.a), 400, /describe/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e(), e({ start: "09:30", end: "10:30" })] }, S.a), 400, /overlap/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e({ task: S.t2 })] }, S.a), 400, /not assigned/);
  await fails(api("PUT", `/logs/${d(1)}`, { entries: [e()] }, S.a), 400, /future/);
  await fails(api("PUT", `/logs/${d(-20)}`, { entries: [e()] }, S.a), 400, /7 days/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e()] }, S.m), 403);
  const log = await ok(api("PUT", `/logs/${today}`, { entries: [e({ task: S.t1, start: "09:00", end: "12:30" }), e({ description: "General / other work", start: "14:00", end: "15:00" })] }, S.a)); assert.equal(log.totalMinutes, 270);
  assert.equal((await ok(api("GET", `/tasks/${S.t1}`, null, S.a))).loggedMinutes, 210);
  await ok(api("PUT", `/logs/${today}`, { entries: [e({ task: S.t1, start: "09:00", end: "11:00" })] }, S.a));
  assert.equal((await ok(api("GET", `/tasks/${S.t1}`, null, S.a))).loggedMinutes, 120);
  assert.equal((await ok(api("GET", `/logs?date=${today}`, null, S.m))).length, 1); assert.equal((await ok(api("GET", `/logs?date=${today}`, null, S.b))).length, 0);
  assert.equal((await ok(api("GET", "/notifications", null, S.m))).items.filter((x) => x.type === "log_filed").length, 1);
});

test("8-hour rule: short and extra hours notify the employee AND the manager", async () => {
  const e = (s, en) => ({ description: "Work", start: s, end: en });
  const notes = async (tok) => (await ok(api("GET", "/notifications", null, tok))).items;
  // 7 hours, final submit -> short
  await ok(api("PUT", `/logs/${today}`, { final: true, entries: [e("09:00", "16:00")] }, S.a));
  let mine = await notes(S.a), mgr = await notes(S.m);
  assert.ok(mine.some((n) => n.type === "log_short" && /1h 00m short/.test(n.title)), "employee told about short log");
  assert.ok(mgr.some((n) => n.type === "log_short" && /Asha Rao/.test(n.title)), "manager told about short log");
  // 9.5 hours -> over; the short notices are removed
  await ok(api("PUT", `/logs/${today}`, { final: true, entries: [e("09:00", "18:30")] }, S.a));
  mine = await notes(S.a); mgr = await notes(S.m);
  assert.ok(mine.some((n) => n.type === "log_over" && /1h 30m extra/.test(n.title)) && mgr.some((n) => n.type === "log_over"), "extra hours notified");
  assert.ok(!mine.some((n) => n.type === "log_short") && !mgr.some((n) => n.type === "log_short"), "old short notice removed");
  // exactly 8 hours -> neither
  await ok(api("PUT", `/logs/${today}`, { final: true, entries: [e("09:00", "17:00")] }, S.a));
  mine = await notes(S.a); mgr = await notes(S.m);
  assert.ok(![...mine, ...mgr].some((n) => n.type === "log_short" || n.type === "log_over"), "8h exactly is silent");
  // logging out also checks today's log
  await ok(api("PUT", `/logs/${today}`, { entries: [e("09:00", "13:00")] }, S.a)); // not final, mid-day: no check yet
  if (H.U.minutesNow() < 19 * 60) assert.ok(!(await notes(S.a)).some((n) => n.type === "log_short"), "mid-day saves are not checked yet"); // after office hours (19:00) every save is checked
  await ok(api("PUT", `/logs/${today}`, { entries: [e("09:00", "18:30")] }, S.a)); // not final, but already over 8h: reported straight away
  assert.ok((await notes(S.m)).some((n) => n.type === "log_over" && /Asha Rao/.test(n.title)), "extra hours reach the manager immediately, not only at logout");
  assert.ok((await notes(S.a)).some((n) => n.type === "log_over"), "and the employee");
  await ok(api("PUT", `/logs/${today}`, { entries: [e("09:00", "13:00")] }, S.a));
  await ok(api("POST", "/auth/logout", {}, S.a));
  assert.ok((await notes(S.a)).some((n) => n.type === "log_short" && /4h 00m short/.test(n.title)), "logout runs the 8h check");
  await ok(api("PUT", `/logs/${today}`, { entries: [e("09:00", "11:00")] }, S.a)); // leave a small log for later tests
});

test("logout requires the log; skipping notifies the manager; attendance recorded", async () => {
  const r = await fails(api("POST", "/auth/logout", {}, S.b), 409); assert.equal(r.code, "LOG_REQUIRED");
  await ok(api("POST", "/auth/logout", { skipLog: true }, S.b));
  assert.ok((await ok(api("GET", "/notifications", null, S.m))).items.some((x) => x.type === "log_missing" && /without filling/.test(x.title)));
  const cal = await ok(api("GET", `/attendance/month?month=${today.slice(0, 7)}`, null, S.m)); assert.ok(cal.cells[S.aId][today].out);
  await ok(api("POST", "/auth/login", { email: "bimal@test.com", password: "Bimal@1234" }));
  assert.deepEqual((await ok(api("GET", `/logs/missing?date=${today}`, null, S.m))).users.map((u) => u.name).sort(), ["Bimal Das", "Chitra Sen"], "everyone who checked in but has no log");
  await fails(api("GET", `/logs/missing`, null, S.a), 403);
});

test("holidays and leave balances (12 casual / 8 sick), policy, validation", async () => {
  await fails(api("POST", "/settings/holidays", { date: d(40), name: "X" }, S.a), 403);
  await fails(api("POST", "/settings/holidays", { date: "nope", name: "X" }, S.m), 400);
  const hol = await ok(api("POST", "/settings/holidays", { date: d(45), name: "Founders Day" }, S.m)); S.hol = hol[0]._id;
  assert.ok((await ok(api("GET", "/settings/holidays", null, S.a))).some((x) => x.name === "Founders Day"));
  const pol = await ok(api("GET", "/settings/policy", null, S.a)); assert.equal(pol.casual, 12); assert.equal(pol.sick, 8);
  const Y = d(45).slice(0, 4), bal0 = () => api("GET", `/leaves/balance?year=${Y}`, null, S.a).then((r) => r.data.balances.casual);
  assert.equal((await bal0()).remaining, 12);
  await fails(api("POST", "/leaves", { from: d(45), to: d(45), reason: "holiday only" }, S.a), 400, /holiday/);
  const l = await ok(api("POST", "/leaves", { type: "casual", from: d(44), to: d(46), reason: "Trip" }, S.a)); assert.equal(l.days, 2, "the holiday in the middle is not counted"); S.lv0 = l._id;
  let bal = await bal0(); assert.equal(bal.pending, 2); assert.equal(bal.remaining, 10);
  await ok(api("POST", `/leaves/${l._id}/decision`, { decision: "approved" }, S.m));
  bal = await bal0(); assert.equal(bal.used, 2); assert.equal(bal.remaining, 10);
  await fails(api("PUT", "/settings/policy", { casual: 500 }, S.m), 400); await fails(api("PUT", "/settings/policy", { casual: 3 }, S.a), 403);
  await ok(api("PUT", "/settings/policy", { casual: 3, sick: 8, earned: 0, unpaid: "", other: "" }, S.m));
  await fails(api("POST", "/leaves", { type: "casual", from: d(50), to: d(52), reason: "too long" }, S.a), 400, /only have 1 casual leave day left/);
  await fails(api("POST", "/leaves", { type: "earned", from: d(50), to: d(50), reason: "x" }, S.a), 400, /not offered/);
  assert.equal((await ok(api("POST", "/leaves", { type: "unpaid", from: d(80), to: d(90), reason: "long break" }, S.a)))._id !== undefined, true, "unpaid is unlimited");
  await fails(api("POST", "/leaves", { from: d(5), to: d(4), reason: "x" }, S.a), 400, /cannot be before/);
  await fails(api("POST", "/leaves", { from: d(5), to: d(6), reason: "" }, S.a), 400, /reason/);
  await fails(api("POST", "/leaves", { from: d(5), to: d(6), reason: "x" }, S.m), 403);
  await ok(api("PUT", "/settings/policy", { casual: 12, sick: 8, earned: 0, unpaid: "", other: "" }, S.m));
  assert.ok((await ok(api("GET", "/settings/holidays?year=" + d(45).slice(0, 4), null, S.a))).length >= 1);
  const cal = await ok(api("GET", `/attendance/month?month=${d(45).slice(0, 7)}&user=${S.aId}`, null, S.m));
  assert.equal(cal.cells[S.aId][d(45)].s, "holiday"); assert.equal(cal.days.find((x) => x.date === d(45)).holiday, "Founders Day");
});

test("leave cancel is disabled after approval; rollback request lets them work on a leave day", async () => {
  const l = await ok(api("POST", "/leaves", { type: "sick", from: d(5), to: d(7), reason: "Fever" }, S.a)); S.l = l._id; assert.equal(l.days, 3);
  await fails(api("POST", `/leaves/${S.l}/rollback`, { reason: "x" }, S.a), 400, /approved/);
  await ok(api("POST", `/leaves/${S.l}/decision`, { decision: "approved", note: "Get well" }, S.m));
  await fails(api("POST", `/leaves/${S.l}/cancel`, {}, S.a), 400, /rollback/);
  await fails(api("POST", `/leaves/${S.l}/rollback`, { from: d(5), to: d(7), reason: "" }, S.a), 400, /reason/);
  await fails(api("POST", `/leaves/${S.l}/rollback`, { from: d(1), to: d(6), reason: "x" }, S.a), 400, /inside the approved/);
  await fails(api("POST", `/leaves/${S.l}/rollback`, { from: d(6), to: d(6), reason: "x" }, S.b), 404);
  await ok(api("POST", `/leaves/${S.l}/rollback`, { from: d(6), to: d(6), reason: "I want to work on this day" }, S.a));
  await fails(api("POST", `/leaves/${S.l}/rollback`, { from: d(7), to: d(7), reason: "again" }, S.a), 400, /already waiting/);
  assert.ok((await ok(api("GET", "/notifications", null, S.m))).items.some((x) => x.type === "leave_rollback"));
  await fails(api("POST", `/leaves/${S.l}/rollback/decision`, { decision: "approved" }, S.a), 403);
  await ok(api("POST", `/leaves/${S.l}/rollback/decision`, { decision: "approved", note: "OK" }, S.m));
  const leaves = (await ok(api("GET", "/leaves", null, S.a))).filter((x) => x.status === "approved");
  const parts = leaves.filter((x) => x.from === d(5) || x.from === d(7)); assert.equal(parts.length, 2, "split into the days before and after");
  assert.deepEqual(parts.map((x) => [x.from, x.to, x.days]).sort(), [[d(5), d(5), 1], [d(7), d(7), 1]]);
  const cal = await ok(api("GET", `/attendance/month?month=${d(6).slice(0, 7)}&user=${S.aId}`, null, S.m)); assert.notEqual(cal.cells[S.aId][d(6)].s, "leave"); assert.equal(cal.cells[S.aId][d(5)].s, "leave");
  // rejected rollback keeps the leave; whole rollback cancels it
  const keep = parts.find((x) => x.from === d(7));
  await ok(api("POST", `/leaves/${keep._id}/rollback`, { reason: "plans changed" }, S.a));
  await ok(api("POST", `/leaves/${keep._id}/rollback/decision`, { decision: "rejected", note: "need cover" }, S.m));
  assert.equal((await ok(api("GET", "/leaves", null, S.a))).find((x) => x._id === keep._id).status, "approved");
  await ok(api("POST", `/leaves/${keep._id}/rollback`, { reason: "plans changed again" }, S.a));
  await ok(api("POST", `/leaves/${keep._id}/rollback/decision`, { decision: "approved" }, S.m));
  assert.equal((await ok(api("GET", "/leaves", null, S.a))).find((x) => x._id === keep._id).status, "cancelled");
  // pending leave can still be cancelled
  const p = await ok(api("POST", "/leaves", { type: "casual", from: d(55), to: d(55), reason: "x" }, S.a));
  assert.equal((await ok(api("POST", `/leaves/${p._id}/cancel`, {}, S.a))).status, "cancelled");
  assert.equal((await ok(api("GET", "/leaves", null, S.b))).length, 0);
});

test("WFH, overtime and attendance-correction requests", async () => {
  const post = (b, tok = S.a) => api("POST", "/requests", b, tok);
  await fails(post({ kind: "nope", date: today, reason: "x" }), 400, /type/);
  await fails(post({ kind: "wfh", date: today, reason: "" }), 400, /reason/);
  await fails(post({ kind: "overtime", date: today, hours: 9, reason: "x" }), 400, /0.5 and 6/);
  await fails(post({ kind: "correction", date: d(1), checkIn: "09:00", reason: "x" }), 400, /passed/);
  await fails(post({ kind: "correction", date: d(-2), checkIn: "10:00", checkOut: "09:00", reason: "x" }), 400, /after check-in/);
  await fails(post({ kind: "wfh", date: today, reason: "x" }, S.m), 403);
  const wfh = await ok(post({ kind: "wfh", date: d(10), endDate: d(11), reason: "Internet install at office" }));
  await fails(post({ kind: "wfh", date: d(11), reason: "again" }), 400, /already have/);
  const ot = await ok(post({ kind: "overtime", date: today, hours: 2, reason: "Release night" }));
  const cor = await ok(post({ kind: "correction", date: d(-3), checkIn: "09:15", checkOut: "18:05", reason: "Forgot to log in" }));
  assert.ok((await ok(api("GET", "/notifications", null, S.m))).items.filter((x) => x.type === "request").length >= 3);
  await fails(api("POST", `/requests/${ot._id}/decision`, { decision: "approved" }, S.a), 403);
  // overtime approved -> the log window grows for that day
  await fails(api("PUT", `/logs/${today}`, { entries: [{ description: "late", start: "19:10", end: "20:00" }] }, S.a), 400, /between/);
  await ok(api("POST", `/requests/${ot._id}/decision`, { decision: "approved", note: "ok" }, S.m));
  assert.equal((await ok(api("GET", `/logs/rules?date=${today}`, null, S.a))).end, "21:00");
  await ok(api("PUT", `/logs/${today}`, { entries: [{ description: "release", start: "17:00", end: "20:30" }] }, S.a));
  await ok(api("PUT", `/logs/${today}`, { entries: [{ description: "General", start: "09:00", end: "11:00" }] }, S.a));
  // WFH approved -> flagged in the attendance calendar
  await ok(api("POST", `/requests/${wfh._id}/decision`, { decision: "approved" }, S.m));
  const cal = await ok(api("GET", `/attendance/month?month=${d(10).slice(0, 7)}&user=${S.aId}`, null, S.m)); assert.equal(cal.cells[S.aId][d(10)].wfh, true); const free = [d(9), d(12)].find((x) => x.slice(0, 7) === d(10).slice(0, 7)); if (free) assert.equal(cal.cells[S.aId][free].wfh, false, "days outside the approved WFH range are not marked");
  // correction approved -> attendance record created
  await ok(api("POST", `/requests/${cor._id}/decision`, { decision: "approved" }, S.m));
  const cal2 = await ok(api("GET", `/attendance/month?month=${d(-3).slice(0, 7)}&user=${S.aId}`, null, S.m)); const cell = cal2.cells[S.aId][d(-3)]; assert.equal(cell.s, "present"); assert.ok(cell.in && cell.out);
  assert.equal(new Date(cell.in).toISOString(), H.U.zoned(d(-3), "09:15").toISOString());
  await fails(api("POST", `/requests/${cor._id}/decision`, { decision: "rejected" }, S.m), 400, /already/);
  const rej = await ok(post({ kind: "correction", date: d(-4), checkIn: "09:00", reason: "x" })); await ok(api("POST", `/requests/${rej._id}/decision`, { decision: "rejected", note: "no" }, S.m));
  assert.ok((await ok(api("GET", "/notifications", null, S.a))).items.some((x) => x.type === "request_decision"));
  const c = await ok(post({ kind: "overtime", date: d(3), hours: 1, reason: "x" })); assert.equal((await ok(api("POST", `/requests/${c._id}/cancel`, {}, S.a))).status, "cancelled");
  assert.equal((await ok(api("GET", "/requests", null, S.b))).length, 0);
});

test("announcements: managers post, people are notified, departments, mentions", async () => {
  await fails(api("POST", "/announcements", { title: "Hi", body: "x" }, S.a), 403);
  await fails(api("POST", "/announcements", { title: "", body: "x" }, S.m), 400, /title/);
  await fails(api("POST", "/announcements", { title: "T", body: "x", audience: "department" }, S.m), 400, /department/);
  const all = await ok(api("POST", "/announcements", { title: "Office closed Friday", body: "Please plan ahead @Bimal Das", pinned: true }, S.m));
  const dept = await ok(api("POST", "/announcements", { title: "Design review", body: "Thursday 4pm", audience: "department", department: "Design" }, S.m));
  assert.equal((await ok(api("GET", "/announcements", null, S.a))).length, 2, "Eng person sees the all-staff notice and the What's new announcement");
  assert.ok((await ok(api("GET", "/announcements", null, S.a))).some((a) => /What's new in Takxila Connect/.test(a.title) && a.pinned && /Start timer/.test(a.body)), "new features were announced automatically");
  assert.equal((await ok(api("GET", "/announcements", null, S.c))).length, 3);
  assert.ok((await ok(api("GET", "/notifications", null, S.a))).items.some((n) => n.type === "announcement" && /Office closed/.test(n.title)));
  assert.ok((await ok(api("GET", "/notifications", null, S.b))).items.some((n) => n.type === "mention"), "mentioned person gets a mention");
  assert.ok(!(await ok(api("GET", "/notifications", null, S.a))).items.some((n) => /Design review/.test(n.title)));
  await ok(api("PUT", `/announcements/${all._id}`, { pinned: false }, S.m)); await fails(api("PUT", `/announcements/${all._id}`, { pinned: true }, S.a), 403);
  await ok(api("DELETE", `/announcements/${dept._id}`, null, S.m)); assert.equal((await ok(api("GET", "/announcements", null, S.c))).length, 2);
});

test("chat: direct messages, unread, and PRIVATE groups (max 10, no managers in employee groups)", async () => {
  await fails(api("POST", `/chat/${S.aId}`, { text: "me" }, S.a), 400);
  await fails(api("POST", `/chat/${S.bId}`, { text: "  " }, S.a), 400);
  await ok(api("POST", `/chat/${S.bId}`, { text: "Hi Bimal, secret plan" }, S.a)); await ok(api("POST", `/chat/${S.aId}`, { text: "Hi Asha" }, S.m));
  const c = await ok(api("GET", "/chat/conversations", null, S.b)); const fromA = c.conversations.find((x) => x.user._id === S.aId);
  assert.equal(fromA.unread, 1); assert.equal(c.totalUnread, 1);
  assert.equal((await ok(api("GET", `/chat/${S.aId}`, null, S.b))).length, 1); assert.equal((await ok(api("GET", "/chat/conversations", null, S.b))).totalUnread, 0);
  // the manager can never read the employees' direct chat
  assert.equal((await ok(api("GET", `/chat/${S.aId}`, null, S.m))).length, 1, "manager only sees their own thread with Asha");
  assert.ok(!(await ok(api("GET", `/chat/${S.bId}`, null, S.m))).some((m) => /secret plan/.test(m.text)));
  // employee group
  await fails(api("POST", "/chat/groups", { name: "", members: [S.bId] }, S.a), 400, /name/);
  await fails(api("POST", "/chat/groups", { name: "Alpha", members: [] }, S.a), 400, /at least one/);
  const mgrId = (await ok(api("GET", "/auth/me", null, S.m)))._id;
  await fails(api("POST", "/chat/groups", { name: "Alpha", members: [S.bId, mgrId] }, S.a), 400, /Managers cannot be added/);
  const g = await ok(api("POST", "/chat/groups", { name: "ChatNGrow devs", members: [S.bId], project: S.p.ChatNGrow }, S.a)); S.g = g._id; assert.equal(g.staffOnly, true);
  await fails(api("POST", "/chat/groups", { name: "Nope", members: [S.bId], project: S.p.CourseGenie }, S.a), 403, /not part of that project/);
  await ok(api("POST", `/chat/groups/${S.g}/messages`, { text: "standup at 10, ping @Bimal Das" }, S.a));
  await fails(api("GET", `/chat/groups/${S.g}`, null, S.m), 403, /not a member/);
  await fails(api("POST", `/chat/groups/${S.g}/messages`, { text: "spy" }, S.m), 403);
  await fails(api("GET", `/chat/groups/${S.g}`, null, S.c), 403);
  assert.ok((await ok(api("GET", "/notifications", null, S.b))).items.some((n) => n.type === "mention" && /ChatNGrow devs/.test(n.title)), "@mention in a group notifies");
  const cv = await ok(api("GET", "/chat/conversations", null, S.b)); assert.equal(cv.groups.length, 1); assert.equal(cv.groups[0].unread, 1);
  assert.equal((await ok(api("GET", `/chat/groups/${S.g}`, null, S.b))).messages.length, 1); assert.equal((await ok(api("GET", "/chat/conversations", null, S.b))).groups[0].unread, 0);
  assert.equal((await ok(api("GET", "/chat/conversations", null, S.m))).groups.length, 0, "the manager's chat list has no employee groups");
  await fails(api("PUT", `/chat/groups/${S.g}`, { name: "x" }, S.b), 403, /created/);
  // 10-member limit (creator + 9)
  const many = []; for (let i = 0; i < 10; i++) many.push((await ok(api("POST", "/users", { name: `Extra ${i}`, email: `extra${i}@test.com` }, S.m))).user._id);
  await fails(api("POST", "/chat/groups", { name: "Big", members: many.slice(0, 10) }, S.a), 400, /at most 10/);
  const big = await ok(api("POST", "/chat/groups", { name: "Big", members: many.slice(0, 9) }, S.a)); assert.equal(big.members.length, 10);
  await fails(api("PUT", `/chat/groups/${big._id}`, { members: many }, S.a), 400, /at most 10/);
  await ok(api("PUT", `/chat/groups/${big._id}`, { members: many.slice(0, 5), name: "Smaller" }, S.a));
  // a manager-made group can include employees
  const mg = await ok(api("POST", "/chat/groups", { name: "Project leads", members: [S.aId, S.bId] }, S.m)); assert.equal(mg.staffOnly, false);
  await ok(api("POST", `/chat/groups/${mg._id}/messages`, { text: "Welcome" }, S.m)); await fails(api("GET", `/chat/groups/${mg._id}`, null, S.c), 403);
  await ok(api("POST", `/chat/groups/${mg._id}/leave`, {}, S.b)); assert.equal((await ok(api("GET", `/chat/groups/${mg._id}`, null, S.a))).group.members.length, 2);
  await ok(api("DELETE", `/chat/groups/${big._id}`, null, S.a)); await fails(api("GET", `/chat/groups/${big._id}`, null, S.a), 404);
  S.extra = many;
});

test("goals: set by manager, progress by the person, shown in the report", async () => {
  const g = { title: "Close 10 tickets", target: 10, unit: "tickets", dueDate: d(30), user: S.aId };
  await fails(api("POST", "/goals", { ...g, title: "" }, S.m), 400, /title/); await fails(api("POST", "/goals", { ...g, target: 0 }, S.m), 400, /Target/); await fails(api("POST", "/goals", { ...g, dueDate: "x" }, S.m), 400, /Due date/);
  await fails(api("POST", "/goals", { ...g, user: S.bId }, S.a), 403, /yourself or your team/);
  const goal = await ok(api("POST", "/goals", g, S.m)); assert.equal(goal.percent, 0); assert.equal(goal.status, "active");
  assert.ok((await ok(api("GET", "/notifications", null, S.a))).items.some((n) => n.type === "goal"));
  assert.equal((await ok(api("PUT", `/goals/${goal._id}`, { current: 4 }, S.a))).percent, 40);
  await fails(api("PUT", `/goals/${goal._id}`, { title: "changed" }, S.b), 403);
  const mine = await ok(api("POST", "/goals", { title: "Learn Docker", target: 5, unit: "modules", dueDate: d(60) }, S.a)); assert.equal(String(mine.user), S.aId);
  assert.equal((await ok(api("GET", "/goals", null, S.a))).length, 2); assert.equal((await ok(api("GET", "/goals", null, S.b))).length, 0);
  const done = await ok(api("PUT", `/goals/${goal._id}`, { current: 10 }, S.a)); assert.equal(done.status, "achieved");
  const rep = await ok(api("GET", `/reports/member/${S.aId}`, null, S.m)); assert.equal(rep.goals.total, 2); assert.equal(rep.goals.achieved, 1);
  await ok(api("DELETE", `/goals/${mine._id}`, null, S.a));
});

test("team lead: limited manager rights over the projects they lead", async () => {
  // make Asha the project manager (team lead) of ChatNGrow (members: Asha, Bimal)
  await ok(api("PUT", `/projects/${S.p.ChatNGrow}`, { lead: S.aId }, S.m));
  const me = await ok(api("GET", "/auth/me", null, S.a)); assert.equal(me.role, "lead", "assigning a project manager makes them a team lead");
  // can assign to team members in her project only
  const mk = (o, tok = S.a) => api("POST", "/tasks", { title: "Lead task", details: "d", project: S.p.ChatNGrow, assignee: S.bId, startDate: d(0), expectedEnd: d(5), hoursRequired: 6, ...o }, tok);
  const lt = await ok(mk()); S.t4 = lt._id;
  await fails(mk({ assignee: S.aId }), 403, /themselves/);
  await fails(mk({ assignee: S.cId, project: S.p.CourseGenie }), 403, /projects you lead/);
  await fails(mk({ assignee: S.cId }), 400, /not a member/);
  // sees team tasks, not other people's
  const tasks = await ok(api("GET", "/tasks", null, S.a)); assert.ok(tasks.some((t) => t._id === S.t2) && !tasks.some((t) => String(t.assignee) === S.cId));
  const cTask = await ok(api("POST", "/tasks", { title: "Chitra only", details: "d", project: S.p.CourseGenie, assignee: S.cId, startDate: d(0), expectedEnd: d(3), hoursRequired: 4 }, S.m));
  await fails(api("GET", `/tasks/${cTask._id}`, null, S.a), 403); await fails(api("PUT", `/tasks/${cTask._id}`, { title: "x" }, S.a), 403);
  // reviews the team's work (complete / pending) but not her own
  await ok(api("POST", `/tasks/${S.t4}/status`, { action: "start" }, S.b)); await ok(api("POST", `/tasks/${S.t4}/status`, { action: "submit" }, S.b));
  assert.ok((await ok(api("GET", "/notifications", null, S.a))).items.some((n) => n.type === "task_review"), "the lead is notified of submissions");
  assert.equal((await ok(api("POST", `/tasks/${S.t4}/status`, { action: "pending", note: "more" }, S.a))).status, "pending");
  await ok(api("POST", `/tasks/${S.t4}/status`, { action: "start" }, S.b)); await ok(api("POST", `/tasks/${S.t4}/status`, { action: "submit" }, S.b));
  assert.equal((await ok(api("POST", `/tasks/${S.t4}/status`, { action: "complete" }, S.a))).status, "completed");
  const own = await ok(api("POST", "/tasks", { title: "Asha own", details: "d", project: S.p.ChatNGrow, assignee: S.aId, startDate: d(0), expectedEnd: d(5), hoursRequired: 6 }, S.m));
  await ok(api("POST", `/tasks/${own._id}/status`, { action: "start" }, S.a)); await ok(api("POST", `/tasks/${own._id}/status`, { action: "submit" }, S.a));
  await fails(api("POST", `/tasks/${own._id}/status`, { action: "complete" }, S.a), 403); await ok(api("POST", `/tasks/${own._id}/status`, { action: "complete" }, S.m));
  // team views; but no HR / user management / approvals
  assert.equal((await ok(api("GET", `/reports/member/${S.bId}`, null, S.a)))._id === undefined, true);
  await fails(api("GET", `/reports/member/${S.cId}`, null, S.a), 403);
  assert.deepEqual((await ok(api("GET", "/reports/team", null, S.a))).members.map((m) => m.user.name).sort(), ["Asha Rao", "Bimal Das"], "a lead sees her team and herself, never other projects");
  assert.equal((await ok(api("GET", `/logs?date=${today}`, null, S.a))).length, 1);
  await fails(api("GET", `/logs?user=${S.cId}`, null, S.a), 403);
  await fails(api("GET", "/hr/overview", null, S.a), 403); await fails(api("POST", "/users", { name: "x", email: "x@y.com" }, S.a), 403); await fails(api("POST", "/projects", { name: "Z" }, S.a), 403);
  await fails(api("POST", `/leaves/${S.lv0}/decision`, { decision: "approved" }, S.a), 403); await fails(api("GET", "/export/attendance", null, S.a), 403);
  const g = await ok(api("POST", "/goals", { user: S.bId, title: "Lead's goal", target: 5, dueDate: d(10) }, S.a)); assert.equal(String(g.user), S.bId);
  const dash = await ok(api("GET", "/reports/dashboard", null, S.a)); assert.equal(dash.role, "lead"); assert.equal(dash.stats.team, 1); assert.ok(dash.mine && dash.mine.role === "employee"); assert.equal(dash.projects[0].name, "ChatNGrow");
  const cal = await ok(api("GET", `/attendance/month?month=${today.slice(0, 7)}`, null, S.a)); assert.deepEqual(cal.users.map((u) => u.name).sort(), ["Asha Rao", "Bimal Das"], "a lead sees her team and herself");
  // a lead still does employee things
  await ok(api("POST", "/requests", { kind: "wfh", date: d(25), reason: "x" }, S.a)); assert.equal((await ok(api("GET", "/leaves/balance", null, S.a))).balances.casual.quota, 12);
});

test("HRMS: salary, payroll, payslips (manager only; employees see only their finalized payslips)", async () => {
  for (const p of ["/hr/overview", "/hr/employees", "/hr/payroll?month=" + today.slice(0, 7)]) await fails(api("GET", p, null, S.b), 403);
  await fails(api("PUT", `/hr/employees/${S.bId}`, { salary: { basic: 1 } }, S.b), 403);
  await fails(api("PUT", `/hr/employees/${S.bId}`, { salary: { basic: -5 } }, S.m), 400, /Basic/);
  const sal = { employeeCode: "TX-101", designation: "Backend Dev", salary: { basic: 30000, hra: 12000, allowances: 3000, pf: 3600, tax: 0, other: 0 }, bankName: "HDFC", account: "123456789012", ifsc: "hdfc0001234", pan: "abcde1234f" };
  const r = await ok(api("PUT", `/hr/employees/${S.bId}`, sal, S.m)); assert.equal(r.hr.gross, 45000); assert.match(r.hr.account, /^•+9012$/); assert.match(r.hr.pan, /234F$/);
  assert.equal((await ok(api("GET", `/hr/employees/${S.bId}`, null, S.m))).hr.account, "123456789012", "full number only on the detail view");
  await fails(api("PUT", `/hr/employees/${S.cId}`, { employeeCode: "TX-101", salary: { basic: 1000 } }, S.m), 400, /already used/);
  await ok(api("PUT", `/hr/employees/${S.cId}`, { ...sal, employeeCode: "TX-102", account: "5555", pan: "" }, S.m));
  const list = await ok(api("GET", "/hr/employees", null, S.m)); assert.ok(list.find((x) => x.user._id === S.bId).hr.account.includes("•")); assert.ok(!JSON.stringify(list).includes("123456789012"), "account number never in the list");
  const month = today.slice(0, 7);
  await fails(api("POST", "/hr/payroll/generate", { month: "2099-01" }, S.m), 400, /future/);
  const gen = await ok(api("POST", "/hr/payroll/generate", { month }, S.m)); assert.equal(gen.generated, 2); assert.ok(gen.skipped.length >= 2);
  const pr = await ok(api("GET", `/hr/payroll?month=${month}`, null, S.m)); const ps = pr.payslips.find((p) => String(p.user) === S.bId);
  assert.equal(ps.gross, 45000); assert.equal(ps.status, "draft"); assert.ok(ps.workingDays > 0);
  assert.equal(ps.net, Math.round((45000 - ps.lopAmount - 3600) * 100) / 100); assert.equal(ps.lopAmount, Math.round((45000 / ps.workingDays) * ps.lopDays * 100) / 100);
  const ed = await ok(api("PUT", `/hr/payslips/${ps._id}`, { bonus: 5000, otherDeduction: 1000, note: "Diwali bonus" }, S.m)); assert.equal(ed.net, Math.round((45000 - ps.lopAmount - 3600 + 4000) * 100) / 100);
  await fails(api("GET", "/hr/my/payslips/" + ps._id, null, S.b), 404, /not found/i); assert.equal((await ok(api("GET", "/hr/my/payslips", null, S.b))).length, 0, "drafts are hidden");
  await fails(api("POST", `/hr/payslips/${ps._id}/status`, { action: "paid" }, S.m), 400, /Finalize/);
  await ok(api("POST", `/hr/payslips/${ps._id}/status`, { action: "finalize" }, S.m));
  await fails(api("PUT", `/hr/payslips/${ps._id}`, { bonus: 1 }, S.m), 400, /draft/);
  assert.ok((await ok(api("GET", "/notifications", null, S.b))).items.some((n) => n.type === "payslip"));
  const mine = await ok(api("GET", "/hr/my/payslips", null, S.b)); assert.equal(mine.length, 1); assert.equal((await ok(api("GET", `/hr/my/payslips/${ps._id}`, null, S.b))).payslip.bonus, 5000);
  await fails(api("GET", `/hr/my/payslips/${ps._id}`, null, S.c), 404);
  await ok(api("POST", `/hr/payslips/${ps._id}/status`, { action: "paid" }, S.m));
  const again = await ok(api("POST", "/hr/payroll/generate", { month }, S.m)); assert.ok(again.skipped.some((s) => /paid/.test(s.reason)), "paid payslips are never regenerated");
  const ov = await ok(api("GET", "/hr/overview", null, S.m)); assert.ok(ov.headcount >= 14); assert.equal(ov.lastPayroll.month, month); assert.ok(ov.byDepartment.length >= 1);
});

test("exports: Excel, PDF and CSV (manager only)", async () => {
  const month = today.slice(0, 7);
  for (const p of ["/export/attendance", "/export/logs", "/export/tasks", "/export/team-report", "/export/leaves", "/export/payroll?month=" + month]) await fails(api("GET", p, null, S.a), 403);
  const get = (p, fmt) => api("GET", `${p}${p.includes("?") ? "&" : "?"}format=${fmt}`, null, S.m);
  for (const p of ["/export/attendance?month=" + month, "/export/logs", "/export/tasks", "/export/team-report", "/export/leaves", "/export/payroll?month=" + month]) {
    const x = await get(p, "xlsx"), pdf = await get(p, "pdf"), csv = await get(p, "csv");
    assert.equal(x.status, 200, p); assert.equal(x.data.slice(0, 2).toString(), "PK", p + " xlsx is a zip");
    assert.equal(pdf.status, 200, p); assert.equal(pdf.data.slice(0, 5).toString(), "%PDF-", p + " pdf");
    assert.equal(csv.status, 200, p); assert.match(csv.headers.get("content-disposition"), /\.csv"/); assert.ok(csv.data.toString().length > 20);
  }
  await fails(api("GET", "/export/tasks?format=doc", null, S.m), 400, /Format/);
  const csv = (await get("/export/attendance?month=" + month, "csv")).data.toString(); assert.match(csv, /"Employee","Department"/); assert.match(csv, /Asha Rao/);
  const ExcelJS = require("exceljs"), wb = new ExcelJS.Workbook(); await wb.xlsx.load((await get("/export/attendance?month=" + month, "xlsx")).data);
  const ws = wb.worksheets[0]; assert.match(ws.getRow(1).getCell(1).value, /Attendance/); assert.equal(ws.getRow(3).getCell(1).value, "Employee"); assert.ok(ws.rowCount >= 6);
});

test("weekly summary email to managers", async () => {
  await fails(api("GET", "/admin/email-status", null, S.a), 403);
  const st = await ok(api("GET", "/admin/email-status", null, S.m)); assert.equal(st.configured, true);
  const pv = await ok(api("GET", "/admin/weekly-preview", null, S.m)); assert.match(pv.html, /weekly summary/); assert.match(pv.html, /Asha Rao/);
  const sent = await ok(api("POST", "/admin/weekly-send", {}, S.m)); assert.deepEqual([...sent.to].sort(), ["boss@test.com", "owner@test.com"]); assert.match(sent.subject, /weekly summary/);
  assert.equal((await ok(api("GET", "/admin/outbox", null, S.m))).length, 1);
});

test("two-factor login (authenticator app + backup codes) and reset by manager", async () => {
  const email = "bimal@test.com", pw = "Bimal@1234";
  const setup = await ok(api("POST", "/auth/2fa/setup", {}, S.b)); assert.match(setup.qr, /^data:image\/png/); assert.match(setup.otpauth, /^otpauth:\/\/totp\//); assert.equal(setup.secret.length, 32);
  await fails(api("POST", "/auth/2fa/enable", { code: "000000" }, S.b), 400, /not correct/);
  const code = () => S2.hotp(setup.secret, Math.floor(Date.now() / 30000));
  const en = await ok(api("POST", "/auth/2fa/enable", { code: code() }, S.b)); assert.equal(en.backupCodes.length, 8);
  assert.equal((await ok(api("GET", "/auth/me", null, S.b))).twoFactorEnabled, true); assert.equal((await ok(api("GET", "/auth/me", null, S.b))).twoFactor, undefined);
  const step1 = await ok(api("POST", "/auth/login", { email, password: pw })); assert.equal(step1.twoFactor, true); assert.equal(step1.token, undefined);
  await fails(api("POST", "/auth/login/2fa", { ticket: step1.ticket, code: "123456" }), 401, /not correct/);
  await fails(api("POST", "/auth/login/2fa", { ticket: "junk", code: code() }), 401, /timed out/);
  await fails(api("GET", "/users", null, step1.ticket), 401, /Session|log in/i); // a ticket is not a session
  const done = await ok(api("POST", "/auth/login/2fa", { ticket: step1.ticket, code: code() })); assert.ok(done.token && done.user.twoFactorEnabled);
  const s2 = await ok(api("POST", "/auth/login", { email, password: pw })); const viaBackup = await ok(api("POST", "/auth/login/2fa", { ticket: s2.ticket, code: en.backupCodes[0] })); assert.ok(viaBackup.token);
  const s3 = await ok(api("POST", "/auth/login", { email, password: pw })); await fails(api("POST", "/auth/login/2fa", { ticket: s3.ticket, code: en.backupCodes[0] }), 401, /not correct/); // single use
  await fails(api("POST", "/auth/2fa/disable", { password: "bad", code: code() }, done.token), 400, /Password/);
  await ok(api("POST", "/auth/2fa/disable", { password: pw, code: code() }, done.token));
  assert.equal((await ok(api("POST", "/auth/login", { email, password: pw }))).twoFactor, undefined);
  // manager reset (lost phone)
  const s4 = await ok(api("POST", "/auth/2fa/setup", {}, S.b)); await ok(api("POST", "/auth/2fa/enable", { code: S2.hotp(s4.secret, Math.floor(Date.now() / 30000)) }, S.b));
  await fails(api("POST", `/users/${S.bId}/reset-2fa`, {}, S.a), 403); await ok(api("POST", `/users/${S.bId}/reset-2fa`, {}, S.m));
  assert.equal((await ok(api("POST", "/auth/login", { email, password: pw }))).twoFactor, undefined);
  S.b = await H.login(email, pw);
});

test("reports, dashboards and needs-attention links", async () => {
  const g = await ok(api("GET", "/reports/gantt", null, S.m)); assert.ok(g.tasks.every((t) => "baseline" in t && "health" in t));
  assert.ok((await ok(api("GET", `/reports/gantt?project=${S.p.CourseGenie}`, null, S.m))).tasks.every((t) => String(t.project) === S.p.CourseGenie));
  assert.ok((await ok(api("GET", "/reports/gantt", null, S.a))).tasks.length >= 1);
  const r = await ok(api("GET", `/reports/member/${S.aId}?from=${d(-10)}&to=${today}`, null, S.m)); assert.equal(r.tasks.completed, 2); assert.ok(r.attendance.present >= 1);
  await fails(api("GET", `/reports/member/${S.bId}`, null, S.c), 403); await ok(api("GET", `/reports/member/${S.cId}`, null, S.c));
  const team = await ok(api("GET", "/reports/team", null, S.m)); assert.ok(team.members.length >= 3); await fails(api("GET", "/reports/team", null, S.c), 403);
  const late = await ok(api("POST", "/tasks", { title: "Late job", details: "d", project: S.p.ChatNGrow, assignee: S.bId, startDate: d(-10), expectedEnd: d(-3), hoursRequired: 5 }, S.m)); assert.equal(late.overdue, true);
  const dm = await ok(api("GET", "/reports/dashboard", null, S.m)); assert.equal(dm.role, "manager");
  const od = dm.attention.find((x) => x.kind === "overdue" && x.link === `/tasks?task=${late._id}`); assert.ok(od && od.severity === "high");
  assert.ok(dm.attention.some((x) => x.kind === "request" || x.kind === "leave"), "approvals appear in needs attention"); assert.ok(dm.stats.pendingApprovals >= 1);
  assert.ok((await ok(api("GET", "/reports/dashboard", null, S.c))).role === "employee");
  await ok(api("DELETE", `/tasks/${late._id}`, null, S.m));
});

test("deactivating people keeps data safe; project archiving; password change", async () => {
  await fails(api("PUT", `/users/${(await ok(api("GET", "/auth/me", null, S.m)))._id}`, { active: false }, S.m), 400, /own account|manager/);
  const rp = await ok(api("POST", `/users/${S.cId}/reset-password`, {}, S.m)); await ok(api("POST", "/auth/login", { email: "chitra@test.com", password: rp.tempPassword }));
  await ok(api("PUT", `/users/${S.cId}`, { active: false }, S.m)); await fails(api("POST", "/auth/login", { email: "chitra@test.com", password: rp.tempPassword }), 401); await fails(api("GET", "/tasks", null, S.c), 401);
  assert.ok((await ok(api("GET", "/users?all=1", null, S.m))).some((u) => u._id === S.cId && !u.active)); await ok(api("PUT", `/users/${S.cId}`, { active: true }, S.m));
  assert.equal((await ok(api("DELETE", `/projects/${S.p.ChatNGrow}`, null, S.m))).archived, true, "projects with tasks are archived, not deleted");
  assert.ok(!(await ok(api("GET", "/projects", null, S.m))).some((p) => p.name === "ChatNGrow")); await ok(api("PUT", `/projects/${S.p.ChatNGrow}`, { active: true }, S.m));
  assert.equal((await ok(api("DELETE", `/projects/${S.p.Skyline}`, null, S.m))).deleted, true);
  await fails(api("POST", "/auth/password", { current: "nope", next: "NewPass@123" }, S.a), 400, /wrong/); await fails(api("POST", "/auth/password", { current: S.aPw, next: "short" }, S.a), 400, /8/);
  await ok(api("POST", "/auth/password", { current: S.aPw, next: "NewPass@123" }, S.a)); await ok(api("POST", "/auth/login", { email: "asha@test.com", password: "NewPass@123" }));
});

test("overtime section: managers see who worked more than the expected hours", async () => {
  const e = (s, en) => ({ description: "Release work", start: s, end: en });
  await ok(api("PUT", `/logs/${d(-1)}`, { entries: [e("09:00", "18:30")] }, S.a)); // 9h 30m
  await ok(api("PUT", `/logs/${d(-2)}`, { entries: [e("09:00", "17:00")] }, S.a)); // exactly 8h: not overtime
  await ok(api("PUT", `/logs/${d(-3)}`, { entries: [e("09:00", "19:00")] }, S.a)); // 10h
  const r = await ok(api("GET", `/reports/overtime?from=${d(-5)}&to=${today}`, null, S.m));
  assert.equal(r.workMinutes, 480);
  const mine = r.rows.filter((x) => x.user._id === S.aId);
  assert.deepEqual(mine.map((x) => [x.date, x.extraMinutes]).sort(), [[d(-3), 120], [d(-1), 90]].sort());
  const sum = r.byUser.find((x) => x.user._id === S.aId); assert.equal(sum.extraMinutes, 210); assert.equal(sum.days, 2);
  assert.ok(!r.rows.some((x) => x.date === d(-2)), "8 hours exactly is not overtime");
  assert.equal((await ok(api("GET", `/reports/overtime?from=${d(-5)}&to=${today}&user=${S.bId}`, null, S.m))).rows.length, 0);
  await fails(api("GET", "/reports/overtime", null, S.a), 403); await fails(api("GET", "/reports/overtime", null, S.b), 403);
  const x = await api("GET", `/export/overtime?from=${d(-5)}&to=${today}&format=xlsx`, null, S.m); assert.equal(x.status, 200); assert.equal(x.data.slice(0, 2).toString(), "PK");
  const dash = await ok(api("GET", "/reports/dashboard", null, S.m)); assert.ok(dash.stats.overtimeDays >= 2, "manager dashboard counts overtime days");
  assert.equal((await ok(api("GET", "/reports/dashboard", null, S.a))).stats.overtimeDays, undefined, "leads and employees do not get the overtime figure");
});

test("owner: only the owner can reset another manager's password, and nobody can read a password", async () => {
  const m2 = await ok(api("POST", "/users", { name: "Second Manager", email: "boss2@test.com", role: "manager", password: "Second@1234" }, S.m));
  await ok(api("POST", "/users", { name: "The Owner", email: "owner@test.com", role: "manager", password: "Owner@12345" }, S.m));
  const O = await H.login("owner@test.com", "Owner@12345");
  assert.equal((await ok(api("GET", "/auth/me", null, O))).isOwner, true); assert.equal((await ok(api("GET", "/auth/me", null, S.m))).isOwner, false);
  await fails(api("POST", `/users/${m2.user._id}/reset-password`, {}, S.m), 403, /Only the owner/);
  const r = await ok(api("POST", `/users/${m2.user._id}/reset-password`, {}, O)); assert.ok(r.tempPassword.length >= 8);
  await ok(api("POST", "/auth/login", { email: "boss2@test.com", password: r.tempPassword }));
  const bossId = (await ok(api("GET", "/auth/me", null, S.m)))._id;
  const again = await ok(api("POST", `/users/${bossId}/reset-password`, {}, O)); assert.ok(again.tempPassword);
  S.m = await H.login("boss@test.com", again.tempPassword);
  assert.ok((await ok(api("POST", `/users/${S.aId}/reset-password`, {}, S.m))).tempPassword, "a manager can still reset employees");
  for (const u of await ok(api("GET", "/users?all=1", null, O))) { assert.equal(u.passwordHash, undefined); assert.equal(JSON.stringify(u).includes("$2"), false, "no password hash in any user record"); }
});

test("realtime: sockets deliver notifications and chat; bad tokens are rejected", async () => {
  const url = `http://127.0.0.1:5055`;
  const bad = ioc(url, { auth: { token: "bad" }, reconnection: false, transports: ["websocket"] }); await new Promise((res) => bad.on("connect_error", () => res())); bad.close();
  const a = ioc(url, { auth: { token: S.b }, transports: ["websocket"] });
  await new Promise((res, rej) => { a.on("connect", res); a.on("connect_error", rej); });
  const gotN = new Promise((res) => a.once("notification", res)), gotM = new Promise((res) => a.once("message", res));
  await ok(api("POST", "/tasks", { title: "Realtime", details: "d", project: S.p.ChatNGrow, assignee: S.bId, startDate: today, expectedEnd: d(3), hoursRequired: 2 }, S.m));
  assert.match((await gotN).title, /Realtime/);
  await ok(api("POST", `/chat/${S.bId}`, { text: "live!" }, S.m)); const m = await gotM; assert.equal(m.text, "live!"); assert.equal(m.fromName.length > 0, true);
  const gg = new Promise((res) => a.once("message", res));
  await ok(api("POST", `/chat/groups/${(await ok(api("GET", "/chat/conversations", null, S.b))).groups[0].group._id}/messages`, { text: "group live" }, S.a)); const gm = await gg; assert.equal(gm.text, "group live"); assert.ok(gm.group && gm.groupName);
  a.close();
});
