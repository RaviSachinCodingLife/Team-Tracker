const path = require("path");
const fs = require("fs");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const mongoose = require("mongoose");
const { HttpError } = require("./core");

const origins = (process.env.CLIENT_URL || "").split(",").map((x) => x.trim().replace(/\/$/, "")).filter(Boolean);
const allowed = (o) => !o || origins.includes(o.replace(/\/$/, "")) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) || /^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(o);

const app = express();
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: false }));
app.use(cors({ origin: (o, cb) => cb(null, allowed(o)) }));
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true, db: mongoose.connection.readyState === 1, name: "Takxila Connect" }));
app.use("/api/auth", require("./routes/auth"));
app.use("/api/users", require("./routes/users"));
app.use("/api/tasks", require("./routes/tasks"));
app.use("/api/logs", require("./routes/logs"));
app.use("/api/attendance", require("./routes/attendance"));
app.use("/api/leaves", require("./routes/leaves"));
app.use("/api/chat", require("./routes/chat"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/reports", require("./routes/reports"));
app.use("/api/projects", require("./routes/projects"));
app.use("/api/files", require("./routes/files"));
app.use("/api/timer", require("./routes/timer"));
app.use("/api/requests", require("./routes/requests"));
app.use("/api/settings", require("./routes/settings"));
app.use("/api/announcements", require("./routes/announcements"));
app.use("/api/goals", require("./routes/goals"));
app.use("/api/hr", require("./routes/hr"));
app.use("/api/export", require("./routes/export"));
app.use("/api/admin", require("./routes/admin"));
app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

// Optional: serve the built website from the same server (npm run build in /client first).
const dist = path.join(__dirname, "..", "client", "dist");
if (fs.existsSync(path.join(dist, "index.html"))) {
  app.use(express.static(dist));
  app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
  if (err.name === "ValidationError") return res.status(400).json({ error: Object.values(err.errors).map((e) => e.message).join(", ") });
  if (err.name === "CastError") return res.status(400).json({ error: "Invalid value for " + err.path });
  if (err.code === 11000) return res.status(409).json({ error: "That email address is already in use" });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
  if (err.type === "entity.too.large") return res.status(413).json({ error: "Request is too large (photos must be small)" });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server" });
});

module.exports = { app, allowed };
