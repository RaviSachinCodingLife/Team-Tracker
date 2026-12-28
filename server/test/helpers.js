// Shared test helpers: start the real server against a throw-away database and talk to it over HTTP.
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const U = require("../util");

function createHarness(port, extraEnv = {}) {
  const BASE = `http://127.0.0.1:${port}/api`, DB = `tc_test_${port}_${Date.now()}`;
  const mongo = (process.env.MONGO_URI || "mongodb://127.0.0.1:27017").replace(/\/+$/, "");
  let proc;
  const h = {
    BASE, DB, today: U.dateStr(), mongoUri: `${mongo}/${DB}`, U,
    d: (n) => U.addDays(U.dateStr(), n),
    async start() {
      proc = spawn("node", ["index.js"], { cwd: __dirname + "/..", stdio: "ignore", env: { ...process.env, PORT: String(port), MONGO_URI: h.mongoUri, JWT_SECRET: "test-secret", DATA_KEY: "test-data-key", SEED_DEMO: "false", MANAGER_EMAIL: "boss@test.com", MANAGER_PASSWORD: "Boss@12345", WORK_DAYS: "0,1,2,3,4,5,6", WORK_START: "08:10", WORK_END: "19:00", LOG_START: "08:10", LOG_END: "19:00", WORK_HOURS: "8", OWNER_EMAIL: "owner@test.com", LOGIN_LIMIT: "1000", TIMEZONE: "Asia/Kolkata", SMTP_HOST: "json", WEEKLY_EXTRA_RECIPIENTS: "owner@test.com", ...extraEnv } });
      for (let i = 0; i < 80; i++) { try { const r = await fetch(BASE + "/health"); if ((await r.json()).db) { await new Promise((r2) => setTimeout(r2, 1500)); return; } } catch { /* wait */ } await new Promise((r) => setTimeout(r, 500)); }
      throw new Error("server did not start");
    },
    stop() { proc?.kill(); },
    async api(method, path, body, token, raw) {
      const headers = { ...(token ? { Authorization: "Bearer " + token } : {}) };
      let payload;
      if (raw !== undefined) { headers["Content-Type"] = "application/octet-stream"; payload = raw; }
      else if (body !== undefined && body !== null) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
      const r = await fetch(BASE + path, { method, headers, body: payload });
      const type = r.headers.get("content-type") || "";
      let data = null;
      if (type.includes("json")) { try { data = await r.json(); } catch { /* empty */ } } else data = Buffer.from(await r.arrayBuffer());
      return { status: r.status, data, type, headers: r.headers };
    },
    async ok(p) { const r = await p; assert.ok(r.status < 300, `expected success, got ${r.status}: ${JSON.stringify(r.data)?.slice(0, 300)}`); return r.data; },
    async fails(p, status, text) { const r = await p; assert.equal(r.status, status, `expected ${status}, got ${r.status}: ${JSON.stringify(r.data)?.slice(0, 300)}`); if (text) assert.match(r.data.error, text); return r.data; },
    async login(email, password) { const r = await h.ok(h.api("POST", "/auth/login", { email, password })); return r.token; },
  };
  return h;
}
module.exports = { createHarness };
