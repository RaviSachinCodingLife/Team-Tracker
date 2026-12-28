// Start/stop timer: needs a working window that covers "now", so it runs its own server with 00:00 to 23:59 working hours.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { createHarness } = require("./helpers");

const H = createHarness(5056, { WORK_START: "00:00", WORK_END: "23:59", LOG_START: "00:00", LOG_END: "23:59" });
const { api, ok, fails, today } = H;
const S = {};
before(async () => {
  await H.start();
  S.m = await H.login("boss@test.com", "Boss@12345");
  const ps = await ok(api("GET", "/projects", null, S.m)); S.proj = ps[0]._id;
  const u = await ok(api("POST", "/users", { name: "Tina Timer", email: "tina@test.com", password: "Tina@12345" }, S.m)); S.tid = u.user._id;
  const o = await ok(api("POST", "/users", { name: "Omar Other", email: "omar@test.com", password: "Omar@12345" }, S.m)); S.oid = o.user._id;
  await ok(api("PUT", `/projects/${S.proj}`, { members: [S.tid, S.oid] }, S.m));
  S.t = await H.login("tina@test.com", "Tina@12345"); S.o = await H.login("omar@test.com", "Omar@12345");
  const mk = async (title, who) => (await ok(api("POST", "/tasks", { title, details: "d", project: S.proj, assignee: who, startDate: H.d(-1), expectedEnd: H.d(5), hoursRequired: 8 }, S.m)))._id;
  S.t1 = await mk("Timed task one", S.tid); S.t2 = await mk("Timed task two", S.tid); S.tOther = await mk("Omar task", S.oid);
  await mongoose.connect(H.mongoUri);
});
after(async () => { await mongoose.disconnect(); H.stop(); });
const backdate = (mins) => mongoose.connection.collection("tc_timers").updateOne({}, { $set: { startedAt: new Date(Date.now() - mins * 60000) } });

test("timer: start, running state, stop writes into today's work log", async () => {
  await fails(api("POST", "/timer/start", { task: S.t1 }, S.m), 403);
  await fails(api("POST", "/timer/start", { task: S.tOther }, S.t), 403, /own tasks/);
  await fails(api("POST", "/timer/stop", {}, S.t), 400, /No timer/);
  assert.equal((await ok(api("GET", "/timer", null, S.t))).timer, null);
  const st = await ok(api("POST", "/timer/start", { task: S.t1 }, S.t)); assert.equal(st.timer.task.title, "Timed task one");
  assert.equal((await ok(api("GET", `/tasks/${S.t1}`, null, S.t))).status, "in_progress", "starting the timer starts the task");
  assert.equal((await ok(api("GET", "/timer", null, S.t))).timer.task._id, S.t1);
  await mongoose.connection.collection("tc_timers").updateOne({}, { $set: { startedAt: new Date(Date.now() - 3 * 60000) } });
  const r = await ok(api("POST", "/timer/stop", {}, S.t)); assert.ok(r.minutes >= 2 && r.minutes <= 4, `minutes=${r.minutes}`);
  const log = (await ok(api("GET", `/logs?date=${r.date}`, null, S.t)))[0]; assert.equal(log.entries.length, 1); assert.equal(log.entries[0].source, "timer"); assert.equal(String(log.entries[0].task), S.t1); assert.match(log.entries[0].description, /^Timer:/);
  assert.equal((await ok(api("GET", `/tasks/${S.t1}`, null, S.t))).loggedMinutes, r.minutes, "task hours updated");
  assert.equal((await ok(api("GET", "/timer", null, S.t))).timer, null);
  assert.ok((await ok(api("GET", "/notifications", null, S.m))).items.some((n) => n.type === "log_filed"));
});

test("timer: never overlaps existing entries; starting a second timer stops the first; logout stops it", async () => {
  await ok(api("POST", "/timer/start", { task: S.t2 }, S.t)); await backdate(12);
  const s2 = await ok(api("POST", "/timer/start", { task: S.t1 }, S.t)); assert.ok(s2.stopped && s2.stopped.minutes >= 8 && s2.stopped.minutes <= 10, "first timer saved when the second starts, minus time already logged: " + s2.stopped?.minutes);
  const log1 = (await ok(api("GET", `/logs?date=${today}`, null, S.t)))[0];
  const spans = log1.entries.map((e) => [e.start, e.end]).sort(); for (let i = 1; i < spans.length; i++) assert.ok(spans[i][0] >= spans[i - 1][1], "entries never overlap: " + JSON.stringify(spans));
  await backdate(4);
  await ok(api("POST", "/auth/logout", {}, S.t)); // logging out saves the running timer first, so a log exists and logout is allowed
  assert.equal((await ok(api("GET", "/timer", null, S.t))).timer, null);
  const log2 = (await ok(api("GET", `/logs?date=${today}`, null, S.t)))[0]; assert.ok(log2.entries.length >= 2); assert.ok(log2.totalMinutes >= 11, "total " + log2.totalMinutes);
  await fails(api("POST", "/timer/start", { task: S.t1 }, S.o), 403);
  // a task that is waiting for review cannot be timed
  await ok(api("POST", `/tasks/${S.t2}/status`, { action: "submit" }, S.t));
  await fails(api("POST", "/timer/start", { task: S.t2 }, S.t), 400, /waiting for review/);
});
