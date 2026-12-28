require("dotenv").config();
const http = require("http");
const mongoose = require("mongoose");
const { Server } = require("socket.io");
const { app, allowed } = require("./app");
const { setIO, online, verifyToken, emitAll } = require("./core");
const { User } = require("./models");
const { seed, ensureDefaults } = require("./seed");
const { checkMissingLogs } = require("./services");
const { maybeSendWeekly } = require("./weekly");

const PORT = process.env.PORT || 5000;
const URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/takxila_connect";
if (!process.env.MONGO_URI) console.warn("WARNING: MONGO_URI is not set, using local MongoDB.");

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: (o, cb) => cb(null, allowed(o)) } });
setIO(io);
io.use(async (socket, next) => {
  try {
    const p = verifyToken(socket.handshake.auth?.token || "");
    const u = await User.findById(p.id).select("active");
    if (!u || !u.active) return next(new Error("unauthorized"));
    socket.userId = String(p.id); next();
  } catch { next(new Error("unauthorized")); }
});
io.on("connection", (socket) => {
  const id = socket.userId;
  socket.join(id);
  online.set(id, (online.get(id) || 0) + 1);
  emitAll("presence", [...online.keys()]);
  socket.emit("presence", [...online.keys()]);
  socket.on("typing", (to) => { if (typeof to === "string") io.to(to).emit("typing", { from: id }); });
  socket.on("disconnect", () => {
    const n = (online.get(id) || 1) - 1;
    if (n <= 0) online.delete(id); else online.set(id, n);
    emitAll("presence", [...online.keys()]);
  });
});

// Open the port first so the host sees the service, then connect to MongoDB (retrying).
server.listen(PORT, "0.0.0.0", () => console.log("Takxila Connect API listening on port " + PORT));
async function connect() {
  try {
    await mongoose.connect(URI, { serverSelectionTimeoutMS: 15000 });
    console.log("MongoDB connected");
    await Promise.all(Object.values(mongoose.models).map((m) => m.init().catch(() => {})));
    await seed();
    await ensureDefaults();
    checkMissingLogs().catch(() => {});
    setInterval(() => { checkMissingLogs().catch((e) => console.error("log check failed:", e.message)); maybeSendWeekly(); }, 5 * 60 * 1000);
  } catch (e) {
    console.error("MongoDB connection failed: " + e.message + " (retrying in 10s)");
    setTimeout(connect, 10000);
  }
}
connect();
process.on("unhandledRejection", (e) => console.error("Unhandled rejection:", e));
