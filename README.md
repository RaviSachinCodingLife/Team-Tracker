# Takxila Connect
**One Team. One Workspace. Better Together.**

A complete workplace app: projects and tasks, Gantt reports, daily work logs with a timer, attendance, leaves with balances, WFH / overtime requests, goals, announcements, private chat and groups, HRMS with payroll, Excel / PDF reports and two-step login.

- `client/` the website (React + Vite + MUI), deploy on **Vercel**
- `server/` the API (Node + Express + MongoDB + Socket.IO), deploy on **Render**
- Database: **MongoDB Atlas**

See **USER_GUIDE.md** for how each role uses it.

---

## What is in this version

| # | Feature | Where |
|---|---|---|
| 1 | Company holiday calendar and leave balances (default 12 casual, 8 sick a year; the remaining balance is shown when applying) | HRMS > Leave policy and holidays, Leaves, Attendance |
| 2 | Task checklists (they move the progress bar), file / link attachments, start/stop timer that writes into the daily log | Task drawer, top bar timer |
| 3 | Announcements board (everyone or one department), group chats, @mentions | Announcements, Chat |
| 4 | Work from home, overtime and attendance-correction requests, approved by the manager | WFH & requests |
| 5 | Excel / PDF / CSV exports and a weekly summary email to managers | Export buttons, see "Email" below |
| 6 | Two-step login (authenticator app) and the **Team lead** role (limited manager rights) | Profile menu, Team |
| 7 | Projects (ChatNGrow, CourseGenie, ContentGenie, Takxila Ai course, add more). Project dropdown on tasks; each project has members and a project manager | Projects |
| 8 | HRMS: people records, salary, payroll, payslips (manager only; people see their own payslips) | HRMS & payroll |
| 9 | Attendance export (Excel / PDF / CSV), manager only | Attendance |
| 10 | After a leave is approved, Cancel is disabled. The employee can ask for a rollback (all or some days) with a reason, for example to work on a leave day | Leaves |
| 11 | Loaders: skeletons and a branded spinner while data loads (chat, lists, pages) | everywhere |
| 12 | Goals, with progress, in the report section | Reports & goals > Goals |
| 13 | Group chats for projects, maximum 10 members each | Chat > Groups |
| 14 | Pop-up showing the sender's name for new messages. Employee chats and employee groups are private: managers cannot read them | Chat |
| 15 | "Features and roadmap" page removed | - |
| 16 | Daily log: "General / other work" is now shown and selectable | Daily log |
| 17 | Under 8 hours or over 8 hours logged notifies the employee and the manager (extra hours are reported as soon as the log is saved) | Daily log, notifications |
| 18 | **Flexible log hours:** entries can be added at any time of day, 00:00 to 23:59 | Daily log |
| 19 | **Overtime section** (managers only): who logged more than 8 hours, which days, by how much, with export | Overtime, dashboard card |
| 20 | **What's new announcement** added automatically (once) for everyone | Announcements |
| 21 | Owner: only `OWNER_EMAIL` can reset another manager's password, from their profile. Nobody can read a password | Profile menu |
| 22 | Responsive layout for every screen size, 320px phones to 4K, with a scrollable sidebar | everywhere |

### Roles

| | Manager | Team lead | Team member |
|---|---|---|---|
| Add people, reset passwords, projects, HRMS, holidays, exports, announcements | yes | no | no |
| Assign and review tasks | everyone | only members of projects they lead | no |
| See logs, attendance, reports, goals | everyone | their team | themselves |
| Approve leaves, WFH, overtime, corrections, rollbacks | yes | no | no |
| Log hours, apply for leave, own goals, timer, chat | n/a (managers do not log hours) | yes | yes |

Assigning someone as a **project manager** (Projects > edit) makes them a Team lead automatically.

---

## Run it on your computer

Node 18+ and a MongoDB (local or a free Atlas cluster).

```bash
cd server && cp .env.example .env     # fill in MONGO_URI, JWT_SECRET, DATA_KEY
npm install && npm start              # http://localhost:5000

cd client && npm install && npm run dev   # http://localhost:5173
```

The first start with an empty database creates the manager from `MANAGER_EMAIL` / `MANAGER_PASSWORD`
(default `takxila.admin@gmail.com` / `Takxila@123`; you are asked to change it). `SEED_DEMO=true` on an **empty** database adds sample people (password `Employee@123`).

**Already have data?** Nothing is deleted. On start the server adds the four default projects and four fixed-date holidays **once**, and old tasks without a project keep working (new tasks need a project). People from the old `employees` collection are imported only into an empty database.

---

## Put it online

1. **Atlas:** keep Network Access at `0.0.0.0/0` and copy your connection string (add the database name, e.g. `/takxila_connect`).
2. **GitHub:** push this folder as one repository (`.env` and `node_modules` are ignored).
3. **Render** > New Web Service. Root Directory `server`, Build `npm install`, Start `npm start`, Health check `/api/health`. Environment:

| Name | Value |
|---|---|
| `MONGO_URI` | Atlas string |
| `JWT_SECRET` | long random text |
| `DATA_KEY` | another long random text. Set once, never change (it protects bank / PAN details and 2FA secrets) |
| `CLIENT_URL` | your Vercel address, no trailing slash |
| `TIMEZONE`, `WORK_START`, `WORK_END`, `WORK_DAYS`, `WORK_HOURS` | your office rules (defaults: Asia/Kolkata, 10:00, 19:00, Mon to Sat, 8 hours). They drive reminders and "absent", not when a log entry may be added |
| `LOG_START`, `LOG_END` | when log entries may be added. Default `00:00` to `23:59` (any time) |
| `OWNER_EMAIL` | the one manager who can reset other managers' passwords (create this person under Team with role Manager) |
| `MANAGER_EMAIL`, `MANAGER_PASSWORD`, `MANAGER_NAME` | optional first manager login |
| `SMTP_*`, `MAIL_FROM`, `WEEKLY_EXTRA_RECIPIENTS` | optional, for the weekly email |

4. **Vercel** > New Project. Root Directory `client`, framework Vite, environment variable `VITE_API_URL` = your Render address (`https://xxx.onrender.com`, no `/api`). Redeploy after changing it.
5. Open the site, sign in as the manager and change the password.

**Render free plan:** the server sleeps when idle, so the first request can take a minute. Reminders (missing logs) and the weekly email also run when a manager opens the dashboard, so they still happen after the server wakes up.

### Email (weekly summary)
Add `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM`. For Gmail: host `smtp.gmail.com`, port `465`, and a Google **App password** (Google Account > Security > 2-Step Verification > App passwords). Managers get the summary of the previous week every Monday after 09:00. Without SMTP settings nothing is sent and nothing breaks.

---

## Daily rules
- Office hours and expected hours come from the environment (default 10:00 to 19:00, 8 hours). Log entries can be added at any time of day.
- Team members fill the work log before logging out. Skipping notifies the manager.
- Under 8 hours is checked at logout, after the day, or when the final log is saved. Over 8 hours is reported as soon as it is saved. Both notify the employee and the manager / team lead, and over-8 days appear in the manager-only **Overtime** section.
- Missing logs are reported to the manager (and the project's team lead) after the day.

## Security notes
- Passwords: bcrypt. Logins are rate limited. Sessions expire after 12 hours.
- Two-step login: TOTP (works with Google Authenticator, Microsoft Authenticator, Authy) plus 8 single-use backup codes. A manager can reset someone's 2FA.
- Bank account numbers, PAN and 2FA secrets are encrypted in the database with `DATA_KEY`.
- Chat privacy is enforced by the server: a conversation is only readable by the people in it. Groups made by team members can never include managers.
- Uploaded files are limited to 3 MB, stored in the database and always downloaded as attachments.

## Tests
```bash
cd server && MONGO_URI=mongodb://127.0.0.1:27017 npm test      # 31 end-to-end API tests on a throw-away database
cd client && npx tsc --noEmit && npm run build
```

## Notes for developers
- Do not add `manualChunks` to `vite.config.ts` (it breaks React in production).
- Import `Box` from `components/Box` (or `Common`) and `Typography` from `components/Common`. They are typed wrappers that avoid TypeScript's "union type too complex" error (TS2590).
- Every page reads data through `useApi`, which keeps the last good data on screen while refreshing. After a change call `invalidate()` so all open pages refresh.
