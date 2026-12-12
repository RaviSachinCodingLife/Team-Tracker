const mongoose = require("mongoose");
const { Schema } = mongoose;
const ref = (name, extra = {}) => ({ type: Schema.Types.ObjectId, ref: name, ...extra });
const clean = (_, ret) => { delete ret.__v; delete ret.passwordHash; return ret; };
const opts = (extra = {}) => ({ toJSON: { transform: clean }, ...extra });

const User = mongoose.model("User", new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["manager", "employee"], default: "employee" },
  jobTitle: String, department: String, phone: String, location: String,
  skills: [String], avatar: String,
  active: { type: Boolean, default: true },
  mustChangePassword: { type: Boolean, default: false },
  joinedOn: { type: Date, default: Date.now },
  lastLoginAt: Date,
}, opts({ collection: "tc_users", timestamps: true })));

const date = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };
const Task = mongoose.model("Task", new Schema({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  details: { type: String, required: true, trim: true, maxlength: 5000 },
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
  comments: [{ user: ref("User"), text: String, at: { type: Date, default: Date.now } }],
}, opts({ collection: "tc_tasks", timestamps: true })));

const WorkLog = mongoose.model("WorkLog", new Schema({
  user: ref("User", { required: true }),
  date: { ...date, required: true },
  entries: [{ task: ref("Task"), description: { type: String, required: true, trim: true, maxlength: 1000 }, start: String, end: String, minutes: Number }],
  note: String,
  totalMinutes: Number,
  submittedAt: { type: Date, default: Date.now },
}, opts({ collection: "tc_worklogs" })));
WorkLog.schema.index({ user: 1, date: 1 }, { unique: true });

const Attendance = mongoose.model("Attendance", new Schema({
  user: ref("User", { required: true }), date: { ...date, required: true }, checkIn: Date, checkOut: Date,
}, opts({ collection: "tc_attendance" })));
Attendance.schema.index({ user: 1, date: 1 }, { unique: true });

const Leave = mongoose.model("Leave", new Schema({
  user: ref("User", { required: true, index: true }),
  type: { type: String, enum: ["casual", "sick", "earned", "unpaid", "other"], default: "casual" },
  from: { ...date, required: true }, to: { ...date, required: true }, days: Number,
  reason: { type: String, required: true, trim: true, maxlength: 1000 },
  status: { type: String, enum: ["pending", "approved", "rejected", "cancelled"], default: "pending" },
  decidedBy: ref("User"), decisionNote: String, decidedAt: Date,
}, opts({ collection: "tc_leaves", timestamps: true })));

const Notification = mongoose.model("Notification", new Schema({
  user: ref("User", { required: true, index: true }),
  type: String, title: String, body: String, link: String, key: String,
  read: { type: Boolean, default: false },
  at: { type: Date, default: Date.now },
}, opts({ collection: "tc_notifications" })));
Notification.schema.index({ user: 1, key: 1 });

// A group chat (for example one per project). Members can all read and write; the creator or a manager can manage it.
const ChatGroup = mongoose.model("ChatGroup", new Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  members: [ref("User")],
  createdBy: ref("User", { required: true }),
}, opts({ collection: "tc_chat_groups", timestamps: true })));
ChatGroup.schema.index({ members: 1 });

// Direct message: from + to. Group message: from + group (readBy lists the members who have seen it).
const Message = mongoose.model("Message", new Schema({
  from: ref("User", { required: true }),
  to: ref("User", { required: function () { return !this.group; } }),
  group: ref("ChatGroup", { index: true }),
  readBy: [ref("User")],
  text: { type: String, required: true, maxlength: 2000 },
  readAt: Date, at: { type: Date, default: Date.now },
}, opts({ collection: "tc_messages" })));
Message.schema.index({ from: 1, to: 1, at: -1 });
Message.schema.index({ group: 1, at: -1 });

module.exports = { User, Task, WorkLog, Attendance, Leave, Notification, Message, ChatGroup };
