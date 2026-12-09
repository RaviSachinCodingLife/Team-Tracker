require("dotenv").config();
const express = require("express"), cors = require("cors"), mongoose = require("mongoose");
const app = express();
const origins = (process.env.CLIENT_URL || "").split(",").map((x) => x.trim().replace(/\/$/, "")).filter(Boolean);
// Allow: origins listed in CLIENT_URL, localhost (dev), and any *.vercel.app (production + preview deploys).
const allowed = (o) => !o || origins.includes(o.replace(/\/$/, "")) || /^https?:\/\/localhost(:\d+)?$/.test(o) || /^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(o);
app.use(cors({ origin: (o, cb) => cb(null, allowed(o)) }));
app.use(express.json({ limit: "5mb" }));
app.get("/api/health", (_, r) => r.json({ ok: true, db: mongoose.connection.readyState === 1 }));

const Employee = mongoose.model("Employee", new mongoose.Schema({
  name: { type: String, required: true }, email: String, role: String, department: String,
  phone: String, location: String, skills: [String], avatar: String,
  joinedOn: { type: Date, default: Date.now },
}));
const Task = mongoose.model("Task", new mongoose.Schema({
  title: { type: String, required: true }, description: String,
  employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee" },
  status: { type: String, enum: ["todo", "doing", "review", "done"], default: "todo" },
  priority: { type: String, enum: ["low", "medium", "high"], default: "medium" },
  progress: { type: Number, min: 0, max: 100, default: 0 }, due: Date,
}, { timestamps: true }));

const h = (fn) => (req, res) => fn(req, res).catch((e) => res.status(400).json({ error: e.message }));
function crud(path, M, onDelete) {
  app.get(path, h(async (_, r) => r.json(await M.find().sort({ _id: -1 }))));
  app.post(path, h(async (q, r) => r.status(201).json(await M.create(q.body))));
  app.put(`${path}/:id`, h(async (q, r) => r.json(await M.findByIdAndUpdate(q.params.id, q.body, { new: true, runValidators: true }))));
  app.delete(`${path}/:id`, h(async (q, r) => { await M.findByIdAndDelete(q.params.id); if (onDelete) await onDelete(q.params.id); r.json({ ok: true }); }));
}
crud("/api/employees", Employee, (id) => Task.deleteMany({ employee: id }));
crud("/api/tasks", Task);

async function seed() {
  if (await Employee.countDocuments()) return;
  const people = [
    ["Aarav Mehta", "Engineering Lead", "Engineering", "Pune", ["React", "Node", "AWS"]],
    ["Ishita Rao", "Frontend Developer", "Engineering", "Bengaluru", ["TypeScript", "MUI", "Three.js"]],
    ["Kabir Shah", "Backend Developer", "Engineering", "Mumbai", ["MongoDB", "Express", "Docker"]],
    ["Meera Nair", "UI/UX Designer", "Design", "Pune", ["Figma", "Motion", "Research"]],
    ["Rohan Iyer", "QA Engineer", "Quality", "Hyderabad", ["Cypress", "Jest", "API testing"]],
    ["Sanya Kapoor", "Product Manager", "Product", "Delhi", ["Roadmaps", "Agile", "Analytics"]],
  ];
  const emps = await Employee.insertMany(people.map((p, i) => ({
    name: p[0], role: p[1], department: p[2], location: p[3], skills: p[4],
    email: p[0].toLowerCase().replace(" ", ".") + "@company.com", phone: "+91 98765 4" + (3210 + i),
    avatar: `https://i.pravatar.cc/300?img=${[12, 47, 33, 44, 15, 49][i]}`,
  })));
  const t = [
    ["Build login & roles", 0, "done", "high", 100], ["Dashboard charts", 1, "doing", "high", 60],
    ["REST API for reports", 2, "doing", "medium", 45], ["Design system v2", 3, "review", "medium", 85],
    ["Regression test suite", 4, "todo", "low", 0], ["Q1 roadmap", 5, "doing", "high", 70],
    ["Mongo index tuning", 2, "todo", "medium", 10], ["Onboarding flow UX", 3, "doing", "low", 35],
  ];
  await Task.insertMany(t.map((x, i) => ({ title: x[0], employee: emps[x[1]]._id, status: x[2], priority: x[3], progress: x[4], due: new Date(Date.now() + (i + 3) * 864e5) })));
  console.log("Seeded demo data");
}

const PORT = process.env.PORT || 5000;
const URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/pulse_tracker";
if (!process.env.MONGO_URI) console.error("WARNING: MONGO_URI is not set. Add it in your hosting environment variables.");

// Start listening first so the host sees the port open, then connect to MongoDB (retry if it fails).
app.listen(PORT, "0.0.0.0", () => console.log("API listening on port " + PORT));
async function connect() {
  try {
    await mongoose.connect(URI, { serverSelectionTimeoutMS: 15000 });
    console.log("MongoDB connected");
    await seed();
  } catch (e) {
    console.error("MongoDB connection failed: " + e.message + " (retrying in 10s)");
    setTimeout(connect, 10000);
  }
}
connect();
