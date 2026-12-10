import { Box } from "../components/Box";
import { Chip, Typography } from "@mui/material";
import { Card, PageHeader } from "../components/Common";
import { useData } from "../state/Data";

const LIVE: [string, string][] = [
  ["Individual logins", "Every person has their own account and dashboard. Managers create accounts; passwords are encrypted."],
  ["Task assignment", "Task name, details, start date, hours required and expected end date are mandatory. Managers assign; members see only their own."],
  ["Review workflow", "Member starts, updates progress and shares for review. The manager marks it Complete or Pending (sent back with a note)."],
  ["Gantt report", "Baseline (plan) versus real progress for every task, with On track, At risk and Delayed health and a tick for where it should be today."],
  ["Needs attention", "Clickable list of overdue work, reviews waiting, delayed tasks, leave requests and missing work logs."],
  ["Daily work log", "Entries with task, time from/to and description inside working hours. Required at logout. Managers are notified when it is filed or missed."],
  ["Attendance calendar", "Auto check-in on login. Manager calendar shows present, absent and on-leave for the whole team."],
  ["Leave management", "Members apply, the manager gets a popup and a notification, approves or rejects, the member is notified."],
  ["Chat", "Real-time one-to-one messages between any members and managers, with online status and unread counts."],
  ["Notifications", "Live bell for assignments, reviews, leave decisions, logs and comments."],
  ["Member reports", "Printable report per member: tasks, on-time rate, hours, attendance and log discipline. Timesheet export to CSV."],
];
const NEXT: Record<string, string[]> = {
  "Planning and productivity": ["Task dependencies and milestones on the Gantt chart", "Recurring tasks and checklists / sub-tasks", "File attachments and links on tasks", "Start/stop timer on tasks (instead of typing times)", "Workload heat-map with over-capacity warnings", "Weekly planner and sprint boards"],
  "People and HR": ["Company holiday calendar", "Leave balances and policies (casual / sick quota)", "Work-from-home, overtime and attendance-regularisation requests", "Shift timings per person", "Birthdays, work anniversaries and kudos wall", "Onboarding checklists for new joiners", "Goals / OKRs and performance reviews"],
  "Communication": ["Group chats and department channels", "Company announcements board", "@mentions and file sharing in chat", "Email, WhatsApp and push alerts for important events"],
  "Reports and administration": ["Excel / PDF export of all reports", "Weekly report emailed to the manager automatically", "Audit trail of who changed what", "Team leads with limited manager rights", "Two-factor login and password rules", "Installable mobile app (PWA)", "Company logo and colour theme settings"],
};

export default function Roadmap() {
  const { rules } = useData();
  return (
    <>
      <PageHeader title="Features and roadmap" subtitle="What Takxila Connect does today, and what we suggest building next." />
      <Card sx={{ mb: 2.5, background: "linear-gradient(135deg,#eef0ff,#e6fbff)" }}>
        <Typography variant="h6" sx={{ mb: 1 }}>How a normal day works</Typography>
        <Box component="ol" sx={{ m: 0, pl: 2.5, display: "grid", gap: 0.5, color: "text.secondary" }}>
          <li>Team members sign in; attendance is recorded automatically.</li>
          <li>They open <b>My tasks</b>, start work, and update progress. Finished work is <b>shared for review</b>.</li>
          <li>Working hours are <b>{rules?.start ?? "08:10"} to {rules?.end ?? "19:00"}</b>. Before logging out they fill the <b>daily work log</b> (task, time, description).</li>
          <li>The manager reviews work, marks it <b>Complete</b> or <b>Pending</b>, checks the <b>Gantt chart</b>, attendance and logs, and approves leave.</li>
        </Box>
      </Card>
      <Typography variant="h6" sx={{ mb: 1.5 }}>Available now</Typography>
      <Box className="grid g3" sx={{ mb: 4 }}>
        {LIVE.map(([t, d]) => <Card key={t}><Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, mb: 0.6 }}><Typography sx={{ fontWeight: 800 }}>{t}</Typography><Chip size="small" color="success" label="Live" /></Box><Typography variant="body2" color="text.secondary">{d}</Typography></Card>)}
      </Box>
      <Typography variant="h6" sx={{ mb: 1.5 }}>Suggested next features</Typography>
      <Box className="grid g2">
        {Object.entries(NEXT).map(([g, items]) => (
          <Card key={g}><Typography sx={{ fontWeight: 800, mb: 1.2 }}>{g}</Typography>
            <Box sx={{ display: "grid", gap: 0.9 }}>{items.map((i) => <Box key={i} sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}><Chip size="small" label="Suggested" color="primary" variant="outlined" sx={{ flex: "none", mt: 0.1 }} /><Typography variant="body2">{i}</Typography></Box>)}</Box>
          </Card>
        ))}
      </Box>
    </>
  );
}
