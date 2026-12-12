# Takxila Connect
**One Team. One Workspace. Better Together.**

A complete workplace app for a small company: task assignment and review, Gantt progress reports, daily work logs, attendance calendar, leave approvals, chat and notifications. One manager (or more) and any number of team members, each with their own login and dashboard.

- `client/` the website (React + Vite + MUI) deploy on **Vercel**
- `server/` the API (Node + Express + MongoDB, live updates with Socket.IO) deploy on **Render**
- Database: **MongoDB Atlas**

---

## What it does

| Area | Manager | Team member |
|---|---|---|
| Login | Creates accounts, resets passwords, deactivates people | Own login id, own dashboard, changes own password |
| Tasks | Assigns tasks. **Mandatory:** task name, details, assignee, start date, hours required, expected end date. Reviews work: **Mark complete** or **Mark pending** (with a note) | Sees only own tasks. Starts, updates progress, **shares for review** |
| Needs attention | Clickable list: overdue, waiting for review, delayed, leave requests, missing work logs, absent today | Clickable list: tasks sent back, overdue, due soon, missing work log |
| Gantt report | Baseline (planned dates) vs real progress per task. On track / At risk / Delayed. Filter by member | Own Gantt chart |
| Daily work log | Sees every log (task, from/to time, what was done). Gets a notification when filed **or missed**. CSV timesheet export | Must fill before logging out (working hours **08:10 to 19:00**, no overlaps). Can skip, and the manager is then notified |
| Attendance | Month calendar of the whole team: present / absent / on leave, day details | Own calendar. Check-in is automatic at login |
| Leaves | Popup + notification on every request. Approve or reject with a note | Apply, track status, cancel |
| Member report | Printable report per person (tasks, on-time %, hours, attendance, log discipline) | Own report |
| Chat | Message anyone, real time, online status, unread counts | Same |
| Notifications | Live bell + toast for everything above | Same |

See **Features and roadmap** inside the app for the list of suggested next features.

---

## Run it on your computer

You need Node 18+ and a MongoDB (local, or a free Atlas cluster).

```bash
# 1) backend
cd server
cp .env.example .env        # fill in MONGO_URI, JWT_SECRET, MANAGER_EMAIL, MANAGER_PASSWORD
npm install
npm start                   # http://localhost:5000

# 2) website (new terminal)
cd client
npm install
npm run dev                 # http://localhost:5173  (talks to :5000 automatically)
```

On the first start with an empty database the server creates the manager account from `MANAGER_EMAIL` / `MANAGER_PASSWORD`.
Want to look around with sample people, tasks and logs? Set `SEED_DEMO=true` once on an **empty** database
(all demo people use the password `Employee@123`).

**Coming from the old Team Tracker?** If your database has the old `employees` collection and no users yet, those people are imported automatically as team members (password `Welcome@123`, they must change it). Old tasks are not imported because the new tasks need dates and hours.

---

## Put it online (step by step)

### 1. MongoDB Atlas
Use the cluster you already have. In **Network Access** keep `0.0.0.0/0` (Render's IP changes). Copy the connection string and add the database name, for example
`mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/takxila_connect?retryWrites=true&w=majority`

### 2. Push to GitHub
Put this whole folder (with `client/` and `server/`) in one repository. `.env` and `node_modules` are already ignored.

### 3. Backend on Render
New > **Web Service** > pick the repository.

| Setting | Value |
|---|---|
| Root Directory | `server` |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

Environment variables:

| Name | Value |
|---|---|
| `MONGO_URI` | your Atlas string from step 1 |
| `JWT_SECRET` | a long random text (never share it) |
| `CLIENT_URL` | your Vercel address, e.g. `https://takxila-connect.vercel.app` (no trailing slash; add it after step 4) |
| `MANAGER_EMAIL`, `MANAGER_PASSWORD`, `MANAGER_NAME` | the first manager login |
| `TIMEZONE` | `Asia/Kolkata` |

When it says **Live**, open `https://YOUR-SERVICE.onrender.com/api/health`. You should see `{"ok":true,"db":true,...}`.

### 4. Website on Vercel
New Project > same repository.

| Setting | Value |
|---|---|
| Root Directory | `client` |
| Framework | Vite |
| Environment variable `VITE_API_URL` | `https://YOUR-SERVICE.onrender.com` (the `/api` part is added automatically) |

Deploy. Then go back to Render and set `CLIENT_URL` to the Vercel address. (Any `*.vercel.app` address is already allowed.)
**Important:** if you change `VITE_API_URL` later, press **Redeploy** in Vercel because the value is baked in at build time.

### 5. First login
Sign in with the manager email and password you set. You will be asked to change the password. Then open **Team > Add member** to create everyone's login (a temporary password is shown once; share it with them).

### Render free plan notes
- The server sleeps after 15 minutes idle; the first request can take up to a minute. For an office tool a paid instance (or an uptime pinger hitting `/api/health` every 10 minutes) removes the delay.
- Missed-work-log reminders also run whenever the manager opens the dashboard, so they still work after the server wakes up.

---

## Rules you can change (server environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `WORK_START` / `WORK_END` | `08:10` / `19:00` | Standard working hours shown as a guide; work log times are not restricted to this range |
| `WORK_DAYS` | `1,2,3,4,5` | Working days (0 = Sunday ... 6 = Saturday). Use `1,2,3,4,5,6` for Mon to Sat |
| `TIMEZONE` | `Asia/Kolkata` | Used for "today", attendance and reminders |

---

## Tests

```bash
cd server
MONGO_URI=mongodb://127.0.0.1:27017 npm test     # 15 end-to-end API tests on a throw-away database
cd ../client && npx tsc --noEmit && npm run build
```

## Notes for developers
- Do not add `manualChunks` to `vite.config.ts` (it breaks React in production builds).
- All pages read data through `useApi`, which keeps the last good data on screen while refreshing, so a slow or failed request never empties a screen. Any change calls `invalidate()` and every open page refreshes.
- Passwords are hashed with bcrypt; logins are rate limited; employees can only read their own tasks, logs and reports (enforced on the server).
