export type Role = "manager" | "employee";
export interface User { _id: string; name: string; email: string; role: Role; jobTitle?: string; department?: string; phone?: string; location?: string; skills: string[]; avatar?: string; active: boolean; mustChangePassword?: boolean; joinedOn?: string; lastLoginAt?: string }
export type TaskStatus = "assigned" | "in_progress" | "in_review" | "pending" | "completed";
export type Health = "on_track" | "at_risk" | "delayed" | "in_review" | "completed" | "upcoming";
export type Priority = "low" | "medium" | "high";
export interface Comment { _id?: string; user: string; text: string; at: string }
export interface Task {
  _id: string; title: string; details: string; assignee: string; createdBy?: string; priority: Priority;
  startDate: string; expectedEnd: string; hoursRequired: number; status: TaskStatus; progress: number;
  loggedMinutes: number; loggedHours: number; baseline: number; health: Health; overdue: boolean;
  reviewNote?: string; startedAt?: string; submittedAt?: string; completedAt?: string; comments: Comment[]; createdAt?: string;
}
export interface Leave { _id: string; user: string; type: string; from: string; to: string; days: number; reason: string; status: "pending" | "approved" | "rejected" | "cancelled"; decisionNote?: string; decidedAt?: string; createdAt?: string }
export interface Notif { _id: string; type: string; title: string; body?: string; link?: string; read: boolean; at: string }
export interface Msg { _id: string; from: string; to?: string; group?: string; text: string; at: string; readAt?: string | null; readBy?: string[] }
export interface ChatGroup { _id: string; name: string; members: string[]; createdBy: string; createdAt?: string }
export interface LogEntry { task?: string; description: string; start: string; end: string; minutes?: number }
export interface WorkLog { _id: string; user: string; date: string; entries: LogEntry[]; note?: string; totalMinutes: number; submittedAt: string }
export interface Attention { id: string; kind: string; severity: "high" | "medium" | "low"; title: string; sub: string; link: string; user?: string }
export interface Rules { start: string; end: string; today: string; timezone: string }
export type DayStatus = "present" | "absent" | "leave" | "weekend" | "future" | "not_in" | "na";
export interface DayCell { s: DayStatus; in: string | null; out: string | null; mins: number; logged: boolean }
export interface MonthData { month: string; first: string; last: string; today: string; days: { date: string; workday: boolean }[]; users: User[]; cells: Record<string, Record<string, DayCell>>; summary: Record<string, { present: number; absent: number; leave: number; loggedMinutes: number }> }
export interface MemberReport {
  user: User; from: string; to: string; workdays: number;
  tasks: { total: number; completed: number; completedOnTime: number; inProgress: number; inReview: number; pending: number; assigned: number; overdue: number; onTimeRate: number | null; health: Record<string, number> };
  hours: { estimated: number; logged: number; avgPerDay: number };
  attendance: { present: number; absent: number; leave: number };
  logs: { filed: number; due: number; compliance: number };
  leaves: { approvedDays: number; pending: number };
  recentTasks?: Task[];
}
export interface MgrDash {
  role: "manager"; today: string;
  stats: { team: number; present: number; onLeave: number; notIn: number; open: number; inReview: number; overdue: number; atRisk: number; completedWeek: number };
  attention: Attention[];
  today_team: { user: User; status: DayStatus; in: string | null; logged: boolean }[];
  workload: { user: User; open: number; progress: number; delayed: number }[];
  recentLogs: WorkLog[];
}
export interface EmpDash {
  role: "employee"; today: string;
  stats: { open: number; inReview: number; overdue: number; hoursWeek: number; presentMonth: number; completed: number };
  attention: Attention[]; checkedIn: string | null; logFiled: boolean; tasks: Task[];
}
