// End-to-end tests: starts the real server against a throw-away database and exercises every feature.
// Run:  MONGO_URI=mongodb://127.0.0.1:27017 npm test
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { io: ioc } = require("socket.io-client");
const U = require("../util");

const PORT = 5055, BASE = `http://127.0.0.1:${PORT}/api`;
const DB = `tc_test_${Date.now()}`;
const mongo = (process.env.MONGO_URI || "mongodb://127.0.0.1:27017").replace(/\/+$/, "");
let proc;
const today = U.dateStr(), d = (n) => U.addDays(today, n);

async function api(method, path, body, token) {
  const r = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await r.json(); } catch { /* empty */ }
  return { status: r.status, data };
}
const ok = async (p) => { const r = await p; assert.ok(r.status < 300, `expected success, got ${r.status}: ${JSON.stringify(r.data)}`); return r.data; };
const fails = async (p, status, text) => { const r = await p; assert.equal(r.status, status, `expected ${status}, got ${r.status}: ${JSON.stringify(r.data)}`); if (text) assert.match(r.data.error, text); return r.data; };

const S = {}; // shared state

before(async () => {
  proc = spawn("node", ["index.js"], { cwd: __dirname + "/..", env: { ...process.env, PORT, MONGO_URI: `${mongo.replace(/\/$/, "")}/${DB}`, JWT_SECRET: "test-secret", SEED_DEMO: "false", MANAGER_EMAIL: "boss@test.com", MANAGER_PASSWORD: "Boss@12345", WORK_DAYS: "0,1,2,3,4,5,6", LOGIN_LIMIT: "1000", TIMEZONE: "Asia/Kolkata" }, stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { const r = await fetch(BASE + "/health"); if ((await r.json()).db) return; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 500)); }
  throw new Error("server did not start");
});
after(async () => { proc?.kill(); });

test("health and login", async () => {
  assert.equal((await ok(api("GET", "/health"))).ok, true);
  await fails(api("POST", "/auth/login", { email: "boss@test.com", password: "wrong" }), 401, /Invalid/);
  await fails(api("POST", "/auth/login", {}), 400);
  const r = await ok(api("POST", "/auth/login", { email: "BOSS@test.com", password: "Boss@12345" }));
  S.m = r.token; assert.equal(r.user.role, "manager"); assert.equal(r.user.passwordHash, undefined);
  await fails(api("GET", "/users"), 401);
  await fails(api("GET", "/users", null, "garbage"), 401);
});

test("manager creates employees, permissions and validation", async () => {
  const a = await ok(api("POST", "/users", { name: "Asha Rao", email: "asha@test.com", jobTitle: "Developer", department: "Eng", skills: "React, Node" }, S.m));
  assert.ok(a.tempPassword.length >= 8); assert.deepEqual(a.user.skills, ["React", "Node"]);
  S.aId = a.user._id; S.aPw = a.tempPassword;
  const b = await ok(api("POST", "/users", { name: "Bimal Das", email: "bimal@test.com", password: "Bimal@1234" }, S.m)); S.bId = b.user._id;
  await fails(api("POST", "/users", { name: "Dup", email: "asha@test.com" }, S.m), 409, /already/);
  await fails(api("POST", "/users", { name: "", email: "x@test.com" }, S.m), 400, /Name/);
  await fails(api("POST", "/users", { name: "Bad", email: "nope" }, S.m), 400, /email/);
  S.a = (await ok(api("POST", "/auth/login", { email: "asha@test.com", password: S.aPw }))).token;
  S.b = (await ok(api("POST", "/auth/login", { email: "bimal@test.com", password: "Bimal@1234" }))).token;
  await fails(api("POST", "/users", { name: "Hack", email: "h@test.com" }, S.a), 403);
  await fails(api("PUT", `/users/${S.bId}`, { name: "Hacked" }, S.a), 403);
  const me = await ok(api("PUT", `/users/${S.aId}`, { phone: "999", role: "manager", jobTitle: "CEO" }, S.a));
  assert.equal(me.phone, "999"); assert.equal(me.role, "employee"); assert.equal(me.jobTitle, "Developer"); // employees cannot self-promote
  const list = await ok(api("GET", "/users", null, S.a)); assert.equal(list.length, 3);
});

test("task mandatory fields are enforced", async () => {
  const good = { title: "Build API", details: "Create the reports API", assignee: S.aId, startDate: d(-2), expectedEnd: d(8), hoursRequired: 20, priority: "high" };
  await fails(api("POST", "/tasks", { ...good, title: "" }, S.m), 400, /Task name/);
  await fails(api("POST", "/tasks", { ...good, details: " " }, S.m), 400, /details/);
  await fails(api("POST", "/tasks", { ...good, assignee: undefined }, S.m), 400, /assigned/);
  await fails(api("POST", "/tasks", { ...good, startDate: undefined }, S.m), 400, /Start date/);
  await fails(api("POST", "/tasks", { ...good, expectedEnd: undefined }, S.m), 400, /end date/);
  await fails(api("POST", "/tasks", { ...good, expectedEnd: d(-5) }, S.m), 400, /before/);
  await fails(api("POST", "/tasks", { ...good, hoursRequired: 0 }, S.m), 400, /Hours/);
  await fails(api("POST", "/tasks", { ...good, hoursRequired: undefined }, S.m), 400, /Hours/);
  await fails(api("POST", "/tasks", { ...good, assignee: "123" }, S.m), 400);
  await fails(api("POST", "/tasks", good, S.a), 403);
  const t = await ok(api("POST", "/tasks", good, S.m)); S.t1 = t._id;
  assert.equal(t.status, "assigned"); assert.ok(["on_track", "at_risk", "delayed"].includes(t.health)); assert.ok(t.baseline > 0 && t.baseline < 100);
  const t2 = await ok(api("POST", "/tasks", { ...good, title: "Bimal task", assignee: S.bId }, S.m)); S.t2 = t2._id;
  const mine = await ok(api("GET", "/tasks", null, S.a)); assert.equal(mine.length, 1); assert.equal(mine[0]._id, S.t1);
  assert.equal((await ok(api("GET", "/tasks", null, S.m))).length, 2);
  await fails(api("GET", `/tasks/${S.t2}`, null, S.a), 403);
  const n = await ok(api("GET", "/notifications", null, S.a)); assert.ok(n.items.some((x) => x.type === "task_assigned") && n.unread >= 1);
  const upd = await ok(api("PUT", `/tasks/${S.t1}`, { hoursRequired: 24 }, S.m)); assert.equal(upd.hoursRequired, 24);
  await fails(api("PUT", `/tasks/${S.t1}`, { expectedEnd: d(-9) }, S.m), 400, /before/);
});

test("review flow: start, progress, submit, pending, complete", async () => {
  await fails(api("POST", `/tasks/${S.t1}/status`, { action: "submit" }, S.a), 400, /Start/);
  await fails(api("POST", `/tasks/${S.t1}/status`, { action: "complete" }, S.a), 403);
  await ok(api("POST", `/tasks/${S.t1}/status`, { action: "start" }, S.a));
  await fails(api("POST", `/tasks/${S.t1}/progress`, { progress: 150 }, S.a), 400);
  assert.equal((await ok(api("POST", `/tasks/${S.t1}/progress`, { progress: 40 }, S.a))).progress, 40);
  await fails(api("POST", `/tasks/${S.t2}/progress`, { progress: 10 }, S.a), 403);
  const sub = await ok(api("POST", `/tasks/${S.t1}/status`, { action: "submit", note: "Ready" }, S.a));
  assert.equal(sub.status, "in_review"); assert.equal(sub.progress, 100);
  await fails(api("POST", `/tasks/${S.t1}/progress`, { progress: 10 }, S.a), 400, /review/);
  const mn = await ok(api("GET", "/notifications", null, S.m)); assert.ok(mn.items.some((x) => x.type === "task_review"));
  await fails(api("POST", `/tasks/${S.t1}/status`, { action: "pending" }, S.m), 400, /note/);
  const pend = await ok(api("POST", `/tasks/${S.t1}/status`, { action: "pending", note: "Add tests" }, S.m));
  assert.equal(pend.status, "pending"); assert.ok(pend.progress <= 90); assert.equal(pend.reviewNote, "Add tests");
  const an = await ok(api("GET", "/notifications", null, S.a)); assert.ok(an.items.some((x) => x.type === "task_pending"));
  await ok(api("POST", `/tasks/${S.t1}/status`, { action: "start" }, S.a));
  await ok(api("POST", `/tasks/${S.t1}/status`, { action: "submit" }, S.a));
  const done = await ok(api("POST", `/tasks/${S.t1}/status`, { action: "complete", note: "Great" }, S.m));
  assert.equal(done.status, "completed"); assert.equal(done.health, "completed"); assert.ok(done.completedAt);
  const re = await ok(api("POST", `/tasks/${S.t1}/status`, { action: "reopen" }, S.m)); assert.equal(re.status, "in_progress");
  await ok(api("POST", `/tasks/${S.t1}/status`, { action: "submit" }, S.a));
  await ok(api("POST", `/tasks/${S.t1}/status`, { action: "complete" }, S.m));
  const c = await ok(api("POST", `/tasks/${S.t1}/comments`, { text: "Nice work" }, S.m)); assert.equal(c.comments.length, 1);
  await fails(api("POST", `/tasks/${S.t1}/comments`, { text: " " }, S.a), 400);
});

test("daily work log rules, totals and task hours", async () => {
  const rules = await ok(api("GET", "/logs/rules", null, S.a)); assert.equal(rules.start, "08:10"); assert.equal(rules.end, "19:00");
  const e = (o) => ({ description: "Work", start: "09:00", end: "10:00", ...o });
  await fails(api("PUT", `/logs/${today}`, { entries: [] }, S.a), 400, /at least one/);
  // Times outside the standard working hours are allowed (extra hours / flexible timings).
  await ok(api("PUT", `/logs/${today}`, { entries: [e({ start: "08:00", end: "09:00" }), e({ start: "18:00", end: "21:30" })] }, S.a));
  await fails(api("PUT", `/logs/${today}`, { entries: [e({ start: "10:00", end: "09:00" })] }, S.a), 400, /after/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e({ description: "" })] }, S.a), 400, /describe/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e(), e({ start: "09:30", end: "10:30" })] }, S.a), 400, /overlap/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e({ task: S.t2 })] }, S.a), 400, /not assigned/);
  await fails(api("PUT", `/logs/${d(1)}`, { entries: [e()] }, S.a), 400, /future/);
  await fails(api("PUT", `/logs/${d(-20)}`, { entries: [e()] }, S.a), 400, /7 days/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e()] }, S.m), 403);
  const log = await ok(api("PUT", `/logs/${today}`, { entries: [e({ task: S.t1, start: "09:00", end: "12:30" }), e({ description: "Meetings", start: "14:00", end: "15:00" })] }, S.a));
  assert.equal(log.totalMinutes, 270);
  const t = await ok(api("GET", `/tasks/${S.t1}`, null, S.a)); assert.equal(t.loggedMinutes, 210); assert.equal(t.loggedHours, 3.5);
  await ok(api("PUT", `/logs/${today}`, { entries: [e({ task: S.t1, start: "09:00", end: "11:00" })] }, S.a)); // overwrite same day
  assert.equal((await ok(api("GET", `/tasks/${S.t1}`, null, S.a))).loggedMinutes, 120);
  const mlogs = await ok(api("GET", `/logs?date=${today}`, null, S.m)); assert.equal(mlogs.length, 1);
  assert.equal((await ok(api("GET", `/logs?date=${today}`, null, S.b))).length, 0); // employees only see their own
  const mn = await ok(api("GET", "/notifications", null, S.m)); assert.equal(mn.items.filter((x) => x.type === "log_filed").length, 1); // not duplicated on edit
});

test("logout requires the log; skipping notifies the manager", async () => {
  const r = await fails(api("POST", "/auth/logout", {}, S.b), 409); assert.equal(r.code, "LOG_REQUIRED");
  await ok(api("POST", "/auth/logout", { skipLog: true }, S.b));
  const mn = await ok(api("GET", "/notifications", null, S.m)); assert.ok(mn.items.some((x) => x.type === "log_missing" && /without filling/.test(x.title)));
  await ok(api("POST", "/auth/logout", {}, S.a)); // asha filed her log
  const cal = await ok(api("GET", `/attendance/month?month=${today.slice(0, 7)}`, null, S.m));
  assert.ok(cal.cells[S.aId][today].out, "checkout recorded");
});

test("missing-log detection (manager view)", async () => {
  await ok(api("POST", "/auth/login", { email: "bimal@test.com", password: "Bimal@1234" }));
  const miss = await ok(api("GET", `/logs/missing?date=${today}`, null, S.m)); assert.deepEqual(miss.users.map((u) => u.name), ["Bimal Das"]);
  await fails(api("GET", `/logs/missing`, null, S.a), 403);
});

test("leave: apply, clash, popup notification, approve, calendar, cancel", async () => {
  await fails(api("POST", "/leaves", { from: d(5), to: d(4), reason: "x" }, S.a), 400, /cannot be before/);
  await fails(api("POST", "/leaves", { from: d(5), to: d(6), reason: "" }, S.a), 400, /reason/);
  await fails(api("POST", "/leaves", { from: d(5), to: d(6), reason: "x" }, S.m), 403);
  const l = await ok(api("POST", "/leaves", { type: "sick", from: d(5), to: d(6), reason: "Fever" }, S.a)); S.l = l._id; assert.equal(l.days, 2); assert.equal(l.status, "pending");
  await fails(api("POST", "/leaves", { from: d(6), to: d(7), reason: "overlap" }, S.a), 400, /already/);
  const mn = await ok(api("GET", "/notifications", null, S.m)); assert.ok(mn.items.some((x) => x.type === "leave_request"));
  await fails(api("POST", `/leaves/${S.l}/decision`, { decision: "approved" }, S.a), 403);
  await fails(api("POST", `/leaves/${S.l}/decision`, { decision: "maybe" }, S.m), 400);
  assert.equal((await ok(api("POST", `/leaves/${S.l}/decision`, { decision: "approved", note: "Get well" }, S.m))).status, "approved");
  await fails(api("POST", `/leaves/${S.l}/decision`, { decision: "rejected" }, S.m), 400, /already/);
  assert.ok((await ok(api("GET", "/notifications", null, S.a))).items.some((x) => x.type === "leave_decision" && /approved/.test(x.title)));
  const month = d(5).slice(0, 7);
  const cal = await ok(api("GET", `/attendance/month?month=${month}&user=${S.aId}`, null, S.m));
  assert.equal(cal.cells[S.aId][d(5)].s, "leave"); assert.equal(cal.cells[S.aId][d(6)].s, "leave");
  assert.equal((await ok(api("POST", `/leaves/${S.l}/cancel`, {}, S.a))).status, "cancelled");
  const cal2 = await ok(api("GET", `/attendance/month?month=${month}&user=${S.aId}`, null, S.m)); assert.notEqual(cal2.cells[S.aId][d(5)].s, "leave");
  assert.equal((await ok(api("GET", "/leaves", null, S.b))).length, 0);
});

test("attendance calendar: manager sees everyone, employee only self", async () => {
  const month = today.slice(0, 7);
  const m = await ok(api("GET", `/attendance/month?month=${month}`, null, S.m));
  assert.equal(m.users.length, 2); assert.equal(m.cells[S.aId][today].s, "present"); assert.equal(m.summary[S.aId].present >= 1, true);
  const e = await ok(api("GET", `/attendance/month?month=${month}&user=${S.bId}`, null, S.a)); assert.deepEqual(e.users.map((u) => u._id), [S.aId]);
  assert.equal(m.cells[S.aId][d(-3)].s === "absent" || m.cells[S.aId][d(-3)].s === "na", true);
});

test("chat: send, unread, read", async () => {
  await fails(api("POST", `/chat/${S.aId}`, { text: "me" }, S.a), 400);
  await fails(api("POST", `/chat/${S.bId}`, { text: "  " }, S.a), 400);
  await ok(api("POST", `/chat/${S.bId}`, { text: "Hi Bimal" }, S.a));
  await ok(api("POST", `/chat/${S.aId}`, { text: "Hi Asha" }, S.m));
  const c = await ok(api("GET", "/chat/conversations", null, S.b)); const fromA = c.conversations.find((x) => x.user._id === S.aId);
  assert.equal(fromA.unread, 1); assert.equal(c.totalUnread, 1); assert.equal(fromA.last.text, "Hi Bimal");
  const thread = await ok(api("GET", `/chat/${S.aId}`, null, S.b)); assert.equal(thread.length, 1);
  assert.equal((await ok(api("GET", "/chat/conversations", null, S.b))).totalUnread, 0);
  assert.equal((await ok(api("GET", `/chat/${S.bId}`, null, S.a))).length, 1);
});

test("chat: messages raise a notification popup (one per conversation)", async () => {
  await ok(api("POST", `/chat/${S.bId}`, { text: "ping 1" }, S.a));
  await ok(api("POST", `/chat/${S.bId}`, { text: "ping 2" }, S.a));
  const n = await ok(api("GET", "/notifications", null, S.b));
  const mine = n.items.filter((x) => x.type === "chat_message" && x.link === `/chat?user=${S.aId}`);
  assert.equal(mine.length, 1); assert.equal(mine[0].read, false); assert.match(mine[0].title, /New message from/); assert.equal(mine[0].body, "ping 2");
  await ok(api("GET", `/chat/${S.aId}`, null, S.b)); // opening the chat marks its notification read
  const n2 = await ok(api("GET", "/notifications", null, S.b));
  assert.equal(n2.items.find((x) => x.type === "chat_message" && x.link === `/chat?user=${S.aId}`).read, true);
});

test("chat: project group chats", async () => {
  await fails(api("POST", "/chat/groups", { name: " ", members: [S.bId] }, S.a), 400, /name/);
  await fails(api("POST", "/chat/groups", { name: "Solo", members: [] }, S.a), 400, /at least one/);
  const g = await ok(api("POST", "/chat/groups", { name: "ChatNGrow team", members: [S.bId] }, S.a));
  assert.equal(g.members.length, 2);
  assert.ok((await ok(api("GET", "/notifications", null, S.b))).items.some((x) => x.type === "chat_group" && x.link === `/chat?group=${g._id}`));
  await fails(api("POST", `/chat/groups/${g._id}/messages`, { text: "hi" }, S.m), 403); // not a member
  await fails(api("POST", `/chat/groups/${g._id}/messages`, { text: " " }, S.a), 400);
  await ok(api("POST", `/chat/groups/${g._id}/messages`, { text: "Hello team" }, S.a));
  const before = await ok(api("GET", "/chat/conversations", null, S.b));
  assert.equal(before.groups.length, 1); assert.equal(before.groups[0].unread, 1); assert.equal(before.groups[0].last.text, "Hello team"); assert.equal(before.totalUnread, 1);
  assert.ok((await ok(api("GET", "/notifications", null, S.b))).items.some((x) => x.type === "chat_message" && x.link === `/chat?group=${g._id}` && !x.read));
  assert.equal((await ok(api("GET", `/chat/groups/${g._id}/messages`, null, S.b))).length, 1);
  const after = await ok(api("GET", "/chat/conversations", null, S.b));
  assert.equal(after.groups[0].unread, 0); assert.equal(after.totalUnread, 0);
  assert.equal((await ok(api("GET", "/chat/conversations", null, S.m))).groups.length, 0); // others do not see it
  assert.ok(!(await ok(api("GET", "/chat/conversations", null, S.a))).conversations.some((c) => c.last && c.last.text === "Hello team")); // group messages stay out of direct chats
  await fails(api("PUT", `/chat/groups/${g._id}`, { name: "Hacked" }, S.b), 403); // member, but not creator or manager
  const renamed = await ok(api("PUT", `/chat/groups/${g._id}`, { name: "Renamed" }, S.m)); // a manager can manage any group
  assert.equal(renamed.name, "Renamed");
  await fails(api("POST", `/chat/groups/${g._id}/leave`, {}, S.a), 400, /creator/);
  await ok(api("POST", `/chat/groups/${g._id}/leave`, {}, S.b));
  await fails(api("GET", `/chat/groups/${g._id}/messages`, null, S.b), 403);
  await ok(api("DELETE", `/chat/groups/${g._id}`, null, S.a));
  assert.equal((await ok(api("GET", "/chat/conversations", null, S.a))).groups.length, 0);
});

test("reports: gantt, member report, team report, dashboards", async () => {
  const g = await ok(api("GET", "/reports/gantt", null, S.m)); assert.equal(g.tasks.length, 2); assert.ok(g.tasks.every((t) => "baseline" in t && "health" in t));
  assert.equal((await ok(api("GET", "/reports/gantt", null, S.a))).tasks.length, 1);
  const r = await ok(api("GET", `/reports/member/${S.aId}?from=${d(-10)}&to=${today}`, null, S.m));
  assert.equal(r.tasks.completed, 1); assert.equal(r.tasks.onTimeRate, 100); assert.equal(r.hours.logged, 2); assert.equal(r.hours.estimated, 24); assert.equal(r.attendance.present >= 1, true); assert.equal(r.logs.compliance, 100);
  await fails(api("GET", `/reports/member/${S.bId}`, null, S.a), 403);
  await ok(api("GET", `/reports/member/${S.aId}`, null, S.a));
  const team = await ok(api("GET", "/reports/team", null, S.m)); assert.equal(team.members.length, 2);
  await fails(api("GET", "/reports/team", null, S.a), 403);
  const dm = await ok(api("GET", "/reports/dashboard", null, S.m)); assert.equal(dm.role, "manager"); assert.equal(dm.stats.team, 2); assert.ok(dm.attention.every((x) => x.link && x.title));
  assert.ok(dm.attention.some((x) => x.kind === "log" && /Bimal/.test(x.title)) || U.minutesNow() < U.WORK_END);
  const de = await ok(api("GET", "/reports/dashboard", null, S.a)); assert.equal(de.role, "employee"); assert.equal(de.stats.completed, 1);
});

test("pending-review and overdue tasks appear in manager 'needs attention' with clickable links", async () => {
  const late = await ok(api("POST", "/tasks", { title: "Late job", details: "d", assignee: S.bId, startDate: d(-10), expectedEnd: d(-3), hoursRequired: 5 }, S.m));
  assert.equal(late.overdue, true); assert.equal(late.health, "delayed");
  await ok(api("POST", `/tasks/${S.t2}/status`, { action: "start" }, S.b)); await ok(api("POST", `/tasks/${S.t2}/status`, { action: "submit" }, S.b));
  const dm = await ok(api("GET", "/reports/dashboard", null, S.m));
  const od = dm.attention.find((x) => x.kind === "overdue"), rv = dm.attention.find((x) => x.kind === "review");
  assert.ok(od && od.link === `/tasks?task=${late._id}` && od.severity === "high"); assert.ok(rv && rv.link === `/tasks?task=${S.t2}`);
  const de = await ok(api("GET", "/reports/dashboard", null, S.b)); assert.ok(de.attention.some((x) => x.kind === "overdue"));
  await ok(api("DELETE", `/tasks/${late._id}`, null, S.m)); await fails(api("GET", `/tasks/${late._id}`, null, S.m), 404);
});

test("deleting/deactivating people never breaks other data", async () => {
  await fails(api("PUT", `/users/${(await ok(api("GET", "/auth/me", null, S.m)))._id}`, { active: false }, S.m), 400, /own account|manager/);
  const rp = await ok(api("POST", `/users/${S.bId}/reset-password`, {}, S.m)); assert.ok(rp.tempPassword);
  await ok(api("POST", "/auth/login", { email: "bimal@test.com", password: rp.tempPassword }));
  await ok(api("PUT", `/users/${S.bId}`, { active: false }, S.m));
  await fails(api("POST", "/auth/login", { email: "bimal@test.com", password: rp.tempPassword }), 401);
  await fails(api("GET", "/tasks", null, S.b), 401);
  assert.equal((await ok(api("GET", "/users", null, S.m))).length, 2);
  assert.equal((await ok(api("GET", "/users?all=1", null, S.m))).length, 3);
  assert.equal((await ok(api("GET", "/tasks", null, S.m))).length, 2); // tasks stay visible
  const g = await ok(api("GET", "/reports/dashboard", null, S.m)); assert.equal(g.stats.team, 1);
  await ok(api("PUT", `/users/${S.bId}`, { active: true }, S.m));
  assert.equal((await ok(api("GET", "/users", null, S.m))).length, 3);
});

test("password change", async () => {
  await fails(api("POST", "/auth/password", { current: "nope", next: "NewPass@123" }, S.a), 400, /wrong/);
  await fails(api("POST", "/auth/password", { current: S.aPw, next: "short" }, S.a), 400, /8/);
  await ok(api("POST", "/auth/password", { current: S.aPw, next: "NewPass@123" }, S.a));
  await ok(api("POST", "/auth/login", { email: "asha@test.com", password: "NewPass@123" }));
});

test("realtime: socket receives notifications and chat messages; rejects bad tokens", async () => {
  const bad = ioc(`http://127.0.0.1:${PORT}`, { auth: { token: "bad" }, reconnection: false, transports: ["websocket"] });
  await new Promise((res) => bad.on("connect_error", () => res())); bad.close();
  const a = ioc(`http://127.0.0.1:${PORT}`, { auth: { token: S.a }, transports: ["websocket"] });
  await new Promise((res, rej) => { a.on("connect", res); a.on("connect_error", rej); });
  const gotN = new Promise((res) => a.once("notification", res)), gotM = new Promise((res) => a.once("message", res));
  await ok(api("POST", "/tasks", { title: "Realtime", details: "d", assignee: S.aId, startDate: today, expectedEnd: d(3), hoursRequired: 2 }, S.m));
  assert.match((await gotN).title, /Realtime/);
  await ok(api("POST", `/chat/${S.aId}`, { text: "live!" }, S.m));
  assert.equal((await gotM).text, "live!"); a.close();
});
