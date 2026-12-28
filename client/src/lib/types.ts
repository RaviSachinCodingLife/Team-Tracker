export type Role = "manager" | "lead" | "employee";
export interface User { _id: string; name: string; email: string; role: Role; jobTitle?: string; department?: string; phone?: string; location?: string; skills: string[]; avatar?: string; active: boolean; mustChangePassword?: boolean; twoFactorEnabled?: boolean; isOwner?: boolean; joinedOn?: string; lastLoginAt?: string }
export interface Project { _id: string; name: string; description?: string; color: string; lead?: string; members: string[]; active: boolean }
export type TaskStatus = "assigned" | "in_progress" | "in_review" | "pending" | "completed";
export type Health = "on_track" | "at_risk" | "delayed" | "in_review" | "completed" | "upcoming";
export type Priority = "low" | "medium" | "high";
export interface Comment { _id?: string; user: string; text: string; at: string }
export interface Subtask { _id: string; text: string; done: boolean }
export interface Attachment { _id: string; kind: "link" | "file"; name: string; url?: string; fileId?: string; size?: number; by?: string; at?: string }
export interface Task {
  _id: string; title: string; details: string; project?: string; assignee: string; createdBy?: string; priority: Priority;
  startDate: string; expectedEnd: string; hoursRequired: number; status: TaskStatus; progress: number;
  loggedMinutes: number; loggedHours: number; baseline: number; health: Health; overdue: boolean;
  reviewNote?: string; startedAt?: string; submittedAt?: string; completedAt?: string; comments: Comment[];
  subtasks: Subtask[]; attachments: Attachment[]; createdAt?: string;
}
export type LeaveType = "casual" | "sick" | "earned" | "unpaid" | "other";
export interface Rollback { status?: "pending" | "approved" | "rejected"; from?: string; to?: string; reason?: string; requestedAt?: string; decidedAt?: string; note?: string }
export interface Leave { _id: string; user: string; type: LeaveType; from: string; to: string; days: number; reason: string; status: "pending" | "approved" | "rejected" | "cancelled"; decisionNote?: string; decidedAt?: string; rollback?: Rollback; createdAt?: string }
export interface LeaveBalance { quota: number | null; used: number; pending: number; remaining: number | null }
export interface BalanceData { year: string; balances: Record<LeaveType, LeaveBalance>; policy: Record<LeaveType, number | null> }
export interface Holiday { _id: string; date: string; name: string }
export type ReqKind = "wfh" | "overtime" | "correction";
export interface Req { _id: string; user: string; kind: ReqKind; date: string; endDate?: string; hours?: number; checkIn?: string; checkOut?: string; reason: string; status: "pending" | "approved" | "rejected" | "cancelled"; decisionNote?: string; createdAt?: string }
export interface Notif { _id: string; type: string; title: string; body?: string; link?: string; read: boolean; at: string }
export interface Msg { _id: string; from: string; to?: string; group?: string; text: string; at: string; readAt?: string | null; fromName?: string; groupName?: string }
export interface Group { _id: string; name: string; project?: string; members: string[]; createdBy: string; staffOnly: boolean }
export interface Conv { user: User; last: Msg | null; unread: number; online: boolean }
export interface GroupConv { group: Group; last: Msg | null; unread: number }
export interface LogEntry { task?: string; description: string; start: string; end: string; minutes?: number; source?: "manual" | "timer" }
export interface WorkLog { _id: string; user: string; date: string; entries: LogEntry[]; note?: string; totalMinutes: number; submittedAt: string }
export interface Attention { id: string; kind: string; severity: "high" | "medium" | "low"; title: string; sub: string; link: string; user?: string }
export interface Rules { start: string; end: string; workStart?: string; standardEnd?: string; overtimeMinutes?: number; workMinutes?: number; workDays?: number[]; today: string; timezone: string }
export type DayStatus = "present" | "absent" | "leave" | "weekend" | "holiday" | "future" | "not_in" | "na";
export interface DayCell { s: DayStatus; in: string | null; out: string | null; mins: number; logged: boolean; wfh?: boolean; holiday?: string | null }
export interface MonthData { month: string; first: string; last: string; today: string; days: { date: string; workday: boolean; holiday?: string | null }[]; users: User[]; cells: Record<string, Record<string, DayCell>>; summary: Record<string, { present: number; absent: number; leave: number; wfh?: number; loggedMinutes: number }> }
export type GoalStatus = "active" | "achieved" | "missed";
export interface Goal { _id: string; user: string; title: string; description?: string; target: number; current: number; unit: string; dueDate: string; status: GoalStatus; percent: number; createdBy?: string }
export interface MemberReport {
  user: User; from: string; to: string; workdays: number;
  tasks: { total: number; completed: number; completedOnTime: number; inProgress: number; inReview: number; pending: number; assigned: number; overdue: number; onTimeRate: number | null; health: Record<string, number> };
  hours: { estimated: number; logged: number; avgPerDay: number };
  attendance: { present: number; absent: number; leave: number; wfh?: number };
  logs: { filed: number; due: number; compliance: number };
  leaves: { approvedDays: number; pending: number };
  goals?: { total: number; achieved: number; avgPercent: number | null; list?: Goal[] };
  recentTasks?: Task[];
}
export interface TeamStats { team: number; present: number; onLeave: number; notIn: number; open: number; inReview: number; overdue: number; atRisk: number; completedWeek: number; pendingApprovals?: number; overtimeDays?: number }
export interface TeamDash {
  today: string; stats: TeamStats; attention: Attention[];
  today_team: { user: User; status: DayStatus; in: string | null; logged: boolean; wfh?: boolean }[];
  workload: { user: User; open: number; progress: number; delayed: number }[];
  recentLogs: WorkLog[];
}
export interface MgrDash extends TeamDash { role: "manager" }
export interface EmpDash {
  role: "employee"; today: string;
  stats: { open: number; inReview: number; overdue: number; hoursWeek: number; presentMonth: number; completed: number };
  attention: Attention[]; checkedIn: string | null; logFiled: boolean; tasks: Task[];
}
export interface LeadDash extends TeamDash { role: "lead"; projects: { _id: string; name: string; color: string }[]; mine: EmpDash }
export interface Announcement { _id: string; title: string; body: string; author: string; pinned: boolean; audience: "all" | "department"; department?: string; at: string }
export interface TimerState { timer: { task: { _id: string; title: string }; startedAt: string } | null }
export interface Salary { basic: number; hra: number; allowances: number; pf: number; tax: number; other: number }
export interface HrInfo { employeeCode: string; designation: string; employmentType: string; salary: Salary; gross: number; bankName: string; ifsc: string; account: string; pan: string; notes: string }
export interface Payslip {
  _id: string; user: string; month: string; workingDays: number; presentDays: number; paidLeaveDays: number; lopDays: number;
  basic: number; hra: number; allowances: number; gross: number; lopAmount: number; pf: number; tax: number; otherFixed: number;
  bonus: number; otherDeduction: number; net: number; note?: string; status: "draft" | "finalized" | "paid"; userInfo?: User;
}
export interface OvertimeRow { user: User; date: string; totalMinutes: number; extraMinutes: number; approvedMinutes: number; nonWorkingDay: boolean; from?: string; to?: string; entries: number }
export interface OvertimeData { from: string; to: string; workMinutes: number; rows: OvertimeRow[]; byUser: { user: User; days: number; extraMinutes: number; approvedMinutes: number }[]; totalExtraMinutes: number }
