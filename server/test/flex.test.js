// Flexible log hours: with the default settings, work-log entries can be added at any time of day (00:00 to 23:59),
// even though the office hours are 10:00 to 19:00.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers");

// empty values = "use the built-in defaults"; office hours stay 10:00 to 19:00 like a real company
const H = createHarness(5057, { WORK_START: "10:00", WORK_END: "19:00", LOG_START: "", LOG_END: "" });
const { api, ok, fails, today } = H;
const S = {};
before(async () => {
  await H.start();
  S.m = await H.login("boss@test.com", "Boss@12345");
  await ok(api("POST", "/users", { name: "Flex Person", email: "flex@test.com", password: "Flex@12345" }, S.m));
  S.e = await H.login("flex@test.com", "Flex@12345");
});
after(() => H.stop());

test("the log window is the whole day by default", async () => {
  const r = await ok(api("GET", "/logs/rules", null, S.e));
  assert.equal(r.start, "00:00"); assert.equal(r.end, "23:59"); assert.equal(r.workStart, "10:00"); assert.equal(r.standardEnd, "19:00");
});

test("entries before office hours, after office hours and late at night are accepted", async () => {
  const e = (s, en, d = "Work") => ({ description: d, start: s, end: en });
  const log = await ok(api("PUT", `/logs/${today}`, { entries: [e("07:25", "09:25"), e("10:30", "11:00"), e("17:00", "19:15"), e("22:30", "23:59")] }, S.e));
  assert.equal(log.totalMinutes, 120 + 30 + 135 + 89);
});

test("overlaps and backwards times are still rejected", async () => {
  const e = (s, en) => ({ description: "x", start: s, end: en });
  await fails(api("PUT", `/logs/${today}`, { entries: [e("05:00", "07:00"), e("06:30", "08:00")] }, S.e), 400, /overlap/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e("09:00", "08:00")] }, S.e), 400, /after the start/);
  await fails(api("PUT", `/logs/${today}`, { entries: [e("23:00", "24:30")] }, S.e), 400, /start and end time/);
});

test("the 8-hour rule still applies to the total", async () => {
  await ok(api("PUT", `/logs/${today}`, { final: true, entries: [{ description: "Night shift", start: "01:00", end: "09:00" }] }, S.e));
  assert.ok(!(await ok(api("GET", "/notifications", null, S.e))).items.some((n) => n.type === "log_short" || n.type === "log_over"), "exactly 8h at night is fine");
  await ok(api("PUT", `/logs/${today}`, { final: true, entries: [{ description: "Short", start: "02:00", end: "05:00" }] }, S.e));
  assert.ok((await ok(api("GET", "/notifications", null, S.e))).items.some((n) => n.type === "log_short"));
});
