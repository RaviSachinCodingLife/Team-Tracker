import { ReactNode, Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  IconButton,
  Menu,
  MenuItem,
  Popover,
} from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import DashboardIcon from "@mui/icons-material/SpaceDashboardRounded";
import TasksIcon from "@mui/icons-material/TaskAltRounded";
import TeamIcon from "@mui/icons-material/GroupsRounded";
import ReportsIcon from "@mui/icons-material/InsightsRounded";
import LogIcon from "@mui/icons-material/EditCalendarRounded";
import CalendarIcon from "@mui/icons-material/CalendarMonthRounded";
import LeaveIcon from "@mui/icons-material/BeachAccessRounded";
import ChatIcon from "@mui/icons-material/ForumRounded";
import ProjectsIcon from "@mui/icons-material/FolderSpecialRounded";
import AnnounceIcon from "@mui/icons-material/CampaignRounded";
import RequestIcon from "@mui/icons-material/HomeWorkRounded";
import HrIcon from "@mui/icons-material/BadgeRounded";
import PayIcon from "@mui/icons-material/PaymentsRounded";
import StopIcon from "@mui/icons-material/StopCircleRounded";
import OvertimeIcon from "@mui/icons-material/MoreTimeRounded";
import MenuIcon from "@mui/icons-material/MenuRounded";
import BellIcon from "@mui/icons-material/NotificationsRounded";
import LogoutIcon from "@mui/icons-material/LogoutRounded";
import PersonIcon from "@mui/icons-material/PersonRounded";
import Logo from "./Logo";
import { Box, PageLoader, Typography, UserAvatar } from "./Common";
import ErrorBoundary from "./ErrorBoundary";
import DailyLogForm from "./DailyLogForm";
import LeavePopup from "./LeavePopup";
import ProfileDialog from "./ProfileDialog";
import { post } from "../lib/api";
import { fmtAgo, ROLE_LABEL } from "../lib/util";
import type { TimerState } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  badge?: number;
}

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const popoverPaperSx: SxProps<Theme> = { width: 380, maxWidth: "94vw", borderRadius: 3 };
const popoverHeadSx: SxProps<Theme> = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  p: 1.5,
  pl: 2,
};
const popoverListSx: SxProps<Theme> = { maxHeight: 420, overflowY: "auto" };
const emptyNotifSx: SxProps<Theme> = { p: 3, textAlign: "center" };
const notifTopSx: SxProps<Theme> = { display: "flex", justifyContent: "space-between", gap: 1 };
const notifTimeSx: SxProps<Theme> = { whiteSpace: "nowrap" };
const sideTopSx: SxProps<Theme> = { p: 2.5, pb: 2 };
const navSx: SxProps<Theme> = { px: 1.5, display: "grid", gap: 0.4 };
const sideFootSx: SxProps<Theme> = { mt: "auto", p: 2.5, color: "#a5b4fc", fontSize: 12 };
const asideSx: SxProps<Theme> = { display: { xs: "none", md: "block" } };
const drawerPaperSx: SxProps<Theme> = { width: 270, border: 0 };
const menuBtnSx: SxProps<Theme> = { display: { md: "none" } };
const mobileLogoSx: SxProps<Theme> = { display: { xs: "block", md: "none" } };
const growSx: SxProps<Theme> = { flex: 1 };
const userBoxSx: SxProps<Theme> = { display: "flex", alignItems: "center", gap: 1, cursor: "pointer", pl: 1 };
const userTextSx: SxProps<Theme> = { display: { xs: "none", sm: "block" }, lineHeight: 1.15 };
const userNameSx: SxProps<Theme> = { fontWeight: 700, fontSize: 14 };
const userRoleSx: SxProps<Theme> = { textTransform: "capitalize" };
const menuIconSx: SxProps<Theme> = { mr: 1 };
const dialogFooterSx: SxProps<Theme> = { justifyContent: "space-between", p: 2 };

function Bell() {
  const { notifs, unread, markRead } = useData();
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  return (
    <>
      <IconButton aria-label="Notifications" onClick={(e) => setAnchor(e.currentTarget)}>
        <Badge badgeContent={unread} color="error" max={99}>
          <BellIcon />
        </Badge>
      </IconButton>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: popoverPaperSx } }}
      >
        <Box sx={popoverHeadSx}>
          <Typography sx={{ fontWeight: 800 }}>Notifications</Typography>
          <Button size="small" disabled={!unread} onClick={() => markRead()}>
            Mark all read
          </Button>
        </Box>
        <Divider />
        <Box sx={popoverListSx}>
          {notifs.length === 0 && (
            <Typography color="text.secondary" sx={emptyNotifSx}>
              You are all caught up.
            </Typography>
          )}
          {notifs.slice(0, 40).map((n) => {
            const rowSx: SxProps<Theme> = {
              p: 1.5,
              pl: 2,
              cursor: "pointer",
              borderBottom: "1px solid #f1f3f9",
              bgcolor: n.read ? "transparent" : "#eef0ff",
              "&:hover": { bgcolor: "#f5f6ff" },
            };
            const open = () => {
              if (!n.read) markRead([n._id]);
              setAnchor(null);
              if (n.link) navigate(n.link);
            };
            return (
              <Box
                key={n._id}
                role="button"
                tabIndex={0}
                onClick={open}
                onKeyDown={(e) => {
                  if (e.key === "Enter") open();
                }}
                sx={rowSx}
              >
                <Box sx={notifTopSx}>
                  <Typography sx={{ fontWeight: n.read ? 600 : 800, fontSize: 14 }}>{n.title}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={notifTimeSx}>
                    {fmtAgo(n.at)}
                  </Typography>
                </Box>
                {n.body && (
                  <Typography variant="body2" color="text.secondary">
                    {n.body}
                  </Typography>
                )}
              </Box>
            );
          })}
        </Box>
      </Popover>
    </>
  );
}

// Running timer (team members): shows the task being timed; stopping writes the time into today's work log.
function TimerBar() {
  const { invalidate, toast } = useData();
  const q = useApi<TimerState>("/timer");
  const t = q.data?.timer ?? null;
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!t) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [t?.startedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return null;
  const secs = Math.max(0, Math.floor((now - new Date(t.startedAt).getTime()) / 1000));
  const clock = `${String(Math.floor(secs / 3600)).padStart(2, "0")}:${String(Math.floor((secs % 3600) / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  const stop = async () => {
    setBusy(true);
    try {
      const r = await post<{ minutes: number; note?: string }>("/timer/stop");
      toast(r.minutes > 0 ? `Timer stopped. ${r.minutes} min added to today's work log.` : r.note || "Timer stopped.", r.minutes > 0 ? "success" : "info");
      invalidate();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  return (
    <Box className="timerbar" role="status" aria-label="Timer running">
      <span className="rec" />
      <Typography noWrap sx={{ maxWidth: { xs: 90, md: 220 }, fontWeight: 700, fontSize: 13 }}>{t.task.title}</Typography>
      <Typography sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 800, fontSize: 13 }}>{clock}</Typography>
      <Button size="small" color="error" variant="contained" disabled={busy} onClick={stop} startIcon={<StopIcon />} sx={{ py: 0, minWidth: 0 }}>Stop</Button>
    </Box>
  );
}

export default function Layout() {
  const { user, logout, logoutPrompt, cancelLogout } = useAuth();
  const { chatUnread, today } = useData();
  const location = useLocation();
  const [mobile, setMobile] = useState(false);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [profile, setProfile] = useState(false);

  if (!user) return null;

  const mgr = user.role === "manager", lead = user.role === "lead", staff = !mgr;
  const items: NavItem[] = [
    { to: "/", label: mgr || lead ? "Dashboard" : "My dashboard", icon: <DashboardIcon />, end: true },
    { to: "/tasks", label: mgr ? "Tasks" : lead ? "Team tasks" : "My tasks", icon: <TasksIcon /> },
    { to: "/projects", label: "Projects", icon: <ProjectsIcon /> },
    ...(mgr || lead ? [{ to: "/team", label: "Team", icon: <TeamIcon /> }] : [{ to: "/team", label: "Team directory", icon: <TeamIcon /> }]),
    { to: "/reports", label: mgr ? "Reports & goals" : lead ? "Reports & goals" : "My report & goals", icon: <ReportsIcon /> },
    { to: "/logs", label: mgr || lead ? "Daily logs" : "Daily log", icon: <LogIcon /> },
    { to: "/attendance", label: mgr || lead ? "Attendance" : "My attendance", icon: <CalendarIcon /> },
    ...(mgr ? [{ to: "/overtime", label: "Overtime", icon: <OvertimeIcon /> }] : []),
    { to: "/leaves", label: mgr ? "Leaves" : "My leaves", icon: <LeaveIcon /> },
    { to: "/requests", label: mgr ? "WFH & requests" : "WFH & requests", icon: <RequestIcon /> },
    { to: "/announcements", label: "Announcements", icon: <AnnounceIcon /> },
    { to: "/chat", label: "Chat", icon: <ChatIcon />, badge: chatUnread },
    ...(mgr ? [{ to: "/hrms", label: "HRMS & payroll", icon: <HrIcon /> }] : [{ to: "/payslips", label: "My payslips", icon: <PayIcon /> }]),
  ];

  const side = (
    <Box className="sb">
      <Box sx={sideTopSx}>
        <Logo light size={38} />
      </Box>
      <Box component="nav" sx={navSx}>
        {items.map((i) => (
          <NavLink
            key={i.to}
            to={i.to}
            end={i.end}
            className={({ isActive }) => "sb-link" + (isActive ? " on" : "")}
            onClick={() => setMobile(false)}
          >
            <Badge badgeContent={i.badge} color="error" max={99}>
              {i.icon}
            </Badge>
            <span>{i.label}</span>
          </NavLink>
        ))}
      </Box>
      <Box sx={sideFootSx}>
        One Team. One Workspace.
        <br />
        Better Together.
      </Box>
    </Box>
  );

  return (
    <Box className="app">
      <Box component="aside" className="sb-wrap" sx={asideSx}>
        {side}
      </Box>
      <Drawer open={mobile} onClose={() => setMobile(false)} PaperProps={{ sx: drawerPaperSx }}>
        {side}
      </Drawer>

      <Box className="main">
        <Box className="topbar no-print">
          <IconButton sx={menuBtnSx} onClick={() => setMobile(true)} aria-label="Menu">
            <MenuIcon />
          </IconButton>
          <Box sx={mobileLogoSx}>
            <Logo size={30} />
          </Box>
          <Box sx={growSx} />
          {staff && <TimerBar />}
          <Bell />
          <Box
            role="button"
            tabIndex={0}
            aria-label="Account menu"
            onClick={(e) => setMenu(e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key === "Enter") setMenu(e.currentTarget);
            }}
            sx={userBoxSx}
          >
            <UserAvatar user={user} size={36} />
            <Box sx={userTextSx}>
              <Typography sx={userNameSx}>{user.name}</Typography>
              <Typography variant="caption" color="text.secondary" sx={userRoleSx}>
                {ROLE_LABEL[user.role]}
              </Typography>
            </Box>
          </Box>
          <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}>
            <MenuItem
              onClick={() => {
                setMenu(null);
                setProfile(true);
              }}
            >
              <PersonIcon fontSize="small" sx={menuIconSx} />
              My profile & password
            </MenuItem>
            <MenuItem
              onClick={() => {
                setMenu(null);
                logout();
              }}
            >
              <LogoutIcon fontSize="small" sx={menuIconSx} />
              Log out
            </MenuItem>
          </Menu>
        </Box>

        <Box className="page">
          {user.mustChangePassword && (
            <Alert
              severity="warning"
              sx={{ mb: 2 }}
              action={
                <Button color="inherit" size="small" onClick={() => setProfile(true)}>
                  Change now
                </Button>
              }
            >
              You are using a temporary password. Please change it.
            </Alert>
          )}
          <ErrorBoundary inline key={location.pathname}>
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </Box>
      </Box>

      <LeavePopup />
      {profile && <ProfileDialog open onClose={() => setProfile(false)} />}

      <Dialog open={logoutPrompt} onClose={cancelLogout} fullWidth maxWidth="md">
        <DialogTitle sx={{ fontWeight: 800 }}>Before you log out: fill today's work log</DialogTitle>
        <DialogContent dividers>
          <DailyLogForm date={today} final onSaved={() => logout(false)} />
        </DialogContent>
        <DialogActions sx={dialogFooterSx}>
          <Button color="warning" onClick={() => logout(true)}>
            Log out without filling (manager is notified)
          </Button>
          <Button onClick={cancelLogout}>Back to work</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}