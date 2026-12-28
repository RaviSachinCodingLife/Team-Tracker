const mongoose = require("mongoose");
const { Schema } = mongoose;
const ref = (name, extra = {}) => ({ type: Schema.Types.ObjectId, ref: name, ...extra });
const clean = (_, ret) => {
  delete ret.__v; delete ret.passwordHash;
  // the "owner" (OWNER_EMAIL) may reset other managers' passwords. Passwords themselves are never readable by anyone.
  if (ret.email) ret.isOwner = !!process.env.OWNER_EMAIL && String(ret.email).toLowerCase() === process.env.OWNER_EMAIL.trim().toLowerCase();
  if (ret.twoFactor !== undefined) { ret.twoFactorEnabled = !!ret.twoFactor?.enabled; delete ret.twoFactor; }
  return ret;
};
const opts = (extra = {}) => ({ toJSON: { transform: clean }, ...extra });
const date = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };

// roles: manager = full access, lead = team lead (limited manager rights over the projects they lead), employee
const User = mongoose.model("User", new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["manager", "lead", "employee"], default: "employee" },
  jobTitle: String, department: String, phone: String, location: String,
  skills: [String], avatar: String,
  active: { type: Boolean, default: true },
  mustChangePassword: { type: Boolean, default: false },
  twoFactor: { enabled: { type: Boolean, default: false }, secretEnc: String, pendingEnc: String, backup: [String] },
  joinedOn: { type: Date, default: Date.now },
  lastLoginAt: Date,
}, opts({ collection: "tc_users", timestamps: true })));

const Project = mongoose.model("Project", new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  description: { type: String, trim: true, maxlength: 500 },
  color: { type: String, default: "#4f46e5" },
  lead: ref("User"),              // project manager / team lead
  members: [ref("User")],
  active: { type: Boolean, default: true },
}, opts({ collection: "tc_projects", timestamps: true })));

const Task = mongoose.model("Task", new Schema({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  details: { type: String, required: true, trim: true, maxlength: 5000 },
  project: ref("Project", { index: true }),
  assignee: ref("User", { required: true, index: true }),
  createdBy: ref("User"),
  priority: { type: String, enum: ["low", "medium", "high"], default: "medium" },
  startDate: { ...date, required: true },
  expectedEnd: { ...date, required: true },
  hoursRequired: { type: Number, required: true, min: 0.5, max: 2000 },
  status: { type: String, enum: ["assigned", "in_progress", "in_review", "pending", "completed"], default: "assigned" },
  progress: { type: Number, min: 0, max: 100, default: 0 },
  loggedMinutes: { type: Number, default: 0 },
  startedAt: Date, submittedAt: Date, completedAt: Date,
  reviewNote: String,
  subtasks: [{ text: { type: String, required: true, trim: true, maxlength: 200 }, done: { type: Boolean, default: false }, by: ref("User"), at: Date }],
  attachments: [{ kind: { type: String, enum: ["link", "file"] }, name: String, url: String, fileId: ref("File"), size: Number, by: ref("User"), at: { type: Date, default: Date.now } }],
  comments: [{ user: ref("User"), text: String, at: { type: Date, default: Date.now } }],
}, opts({ collection: "tc_tasks", timestamps: true })));

const File = mongoose.model("File", new Schema({
  name: String, mime: String, size: Number, data: Buffer, task: ref("Task", { index: true }), uploadedBy: ref("User"),
}, opts({ collection: "tc_files", timestamps: true })));

const WorkLog = mongoose.model("WorkLog", new Schema({
  user: ref("User", { required: true }),
  date: { ...date, required: true },
  entries: [{ task: ref("Task"), description: { type: String, required: true, trim: true, maxlength: 1000 }, start: String, end: String, minutes: Number, source: { type: String, enum: ["manual", "timer"], default: "manual" } }],
  note: String,
  totalMinutes: Number,
  submittedAt: { type: Date, default: Date.now },
}, opts({ collection: "tc_worklogs" })));
WorkLog.schema.index({ user: 1, date: 1 }, { unique: true });

const Timer = mongoose.model("Timer", new Schema({
  user: ref("User", { required: true, unique: true }), task: ref("Task", { required: true }), startedAt: { type: Date, default: Date.now },
}, opts({ collection: "tc_timers" })));

const Attendance = mongoose.model("Attendance", new Schema({
  user: ref("User", { required: true }), date: { ...date, required: true }, checkIn: Date, checkOut: Date, corrected: Boolean,
}, opts({ collection: "tc_attendance" })));
Attendance.schema.index({ user: 1, date: 1 }, { unique: true });

const Leave = mongoose.model("Leave", new Schema({
  user: ref("User", { required: true, index: true }),
  type: { type: String, enum: ["casual", "sick", "earned", "unpaid", "other"], default: "casual" },
  from: { ...date, required: true }, to: { ...date, required: true }, days: Number,
  reason: { type: String, required: true, trim: true, maxlength: 1000 },
  status: { type: String, enum: ["pending", "approved", "rejected", "cancelled"], default: "pending" },
  decidedBy: ref("User"), decisionNote: String, decidedAt: Date,
  // After approval the employee cannot simply cancel; they ask the manager to roll back all or some of the days.
  rollback: { status: { type: String, enum: ["pending", "approved", "rejected"] }, from: date, to: date, reason: String, requestedAt: Date, decidedAt: Date, note: String },
}, opts({ collection: "tc_leaves", timestamps: true })));

// WFH, overtime and attendance-correction requests
const Request = mongoose.model("Request", new Schema({
  user: ref("User", { required: true, index: true }),
  kind: { type: String, enum: ["wfh", "overtime", "correction"], required: true },
  date: { ...date, required: true }, endDate: date,
  hours: Number, checkIn: String, checkOut: String,
  reason: { type: String, required: true, trim: true, maxlength: 1000 },
  status: { type: String, enum: ["pending", "approved", "rejected", "cancelled"], default: "pending" },
  decidedBy: ref("User"), decisionNote: String, decidedAt: Date,
}, opts({ collection: "tc_requests", timestamps: true })));

const Holiday = mongoose.model("Holiday", new Schema({ date: { ...date, required: true, unique: true }, name: { type: String, required: true, trim: true, maxlength: 80 } }, opts({ collection: "tc_holidays" })));
const Setting = mongoose.model("Setting", new Schema({ key: { type: String, required: true, unique: true }, value: Schema.Types.Mixed }, opts({ collection: "tc_settings" })));

const Announcement = mongoose.model("Announcement", new Schema({
  title: { type: String, required: true, trim: true, maxlength: 150 }, body: { type: String, required: true, trim: true, maxlength: 4000 },
  author: ref("User", { required: true }), pinned: { type: Boolean, default: false },
  audience: { type: String, enum: ["all", "department"], default: "all" }, department: String,
  at: { type: Date, default: Date.now },
}, opts({ collection: "tc_announcements" })));

const Group = mongoose.model("Group", new Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  project: ref("Project"),
  members: [ref("User")],
  createdBy: ref("User", { required: true }),
  staffOnly: { type: Boolean, default: false }, // groups created by employees never include managers (private from management)
  lastRead: [{ user: ref("User"), at: Date }],
}, opts({ collection: "tc_groups", timestamps: true })));

const Message = mongoose.model("Message", new Schema({
  from: ref("User", { required: true }), to: ref("User"), group: ref("Group", { index: true }),
  text: { type: String, required: true, maxlength: 2000 },
  readAt: Date, at: { type: Date, default: Date.now },
}, opts({ collection: "tc_messages" })));
Message.schema.index({ from: 1, to: 1, at: -1 });
Message.schema.index({ group: 1, at: -1 });

const Notification = mongoose.model("Notification", new Schema({
  user: ref("User", { required: true, index: true }),
  type: String, title: String, body: String, link: String, key: String,
  read: { type: Boolean, default: false },
  at: { type: Date, default: Date.now },
}, opts({ collection: "tc_notifications" })));
Notification.schema.index({ user: 1, key: 1 });

const Goal = mongoose.model("Goal", new Schema({
  user: ref("User", { required: true, index: true }),
  title: { type: String, required: true, trim: true, maxlength: 150 }, description: { type: String, trim: true, maxlength: 1000 },
  target: { type: Number, required: true, min: 0.01 }, current: { type: Number, default: 0, min: 0 }, unit: { type: String, default: "%", maxlength: 20 },
  dueDate: { ...date, required: true },
  status: { type: String, enum: ["active", "achieved", "missed"], default: "active" },
  createdBy: ref("User"),
}, opts({ collection: "tc_goals", timestamps: true })));

// HRMS (manager only)
const HrProfile = mongoose.model("HrProfile", new Schema({
  user: ref("User", { required: true, unique: true }),
  employeeCode: String, designation: String, employmentType: { type: String, enum: ["full-time", "part-time", "contract", "intern"], default: "full-time" },
  salary: { basic: { type: Number, default: 0 }, hra: { type: Number, default: 0 }, allowances: { type: Number, default: 0 }, pf: { type: Number, default: 0 }, tax: { type: Number, default: 0 }, other: { type: Number, default: 0 } },
  bankName: String, accountEnc: String, ifsc: String, panEnc: String, notes: String,
}, opts({ collection: "tc_hr", timestamps: true })));

const Payslip = mongoose.model("Payslip", new Schema({
  user: ref("User", { required: true, index: true }), month: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
  workingDays: Number, presentDays: Number, paidLeaveDays: Number, lopDays: Number,
  basic: Number, hra: Number, allowances: Number, gross: Number, lopAmount: Number, pf: Number, tax: Number, otherFixed: Number,
  bonus: { type: Number, default: 0 }, otherDeduction: { type: Number, default: 0 }, net: Number, note: String,
  status: { type: String, enum: ["draft", "finalized", "paid"], default: "draft" },
  generatedAt: Date, finalizedAt: Date, paidAt: Date,
}, opts({ collection: "tc_payslips", timestamps: true })));
Payslip.schema.index({ user: 1, month: 1 }, { unique: true });

module.exports = { User, Project, Task, File, WorkLog, Timer, Attendance, Leave, Request, Holiday, Setting, Announcement, Group, Message, Notification, Goal, HrProfile, Payslip };
