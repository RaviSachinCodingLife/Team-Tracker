import { ReactNode, Suspense, useState } from "react";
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
  LinearProgress,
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
import RoadmapIcon from "@mui/icons-material/AutoAwesomeRounded";
import MenuIcon from "@mui/icons-material/MenuRounded";
import BellIcon from "@mui/icons-material/NotificationsRounded";
import LogoutIcon from "@mui/icons-material/LogoutRounded";
import PersonIcon from "@mui/icons-material/PersonRounded";
import Logo from "./Logo";
import { Box, Typography, UserAvatar } from "./Common";
import ErrorBoundary from "./ErrorBoundary";
import DailyLogForm from "./DailyLogForm";
import LeavePopup from "./LeavePopup";
import ProfileDialog from "./ProfileDialog";
import { fmtAgo } from "../lib/util";
import { useAuth } from "../state/Auth";
import { useData } from "../state/Data";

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

export default function Layout() {
  const { user, logout, logoutPrompt, cancelLogout } = useAuth();
  const { chatUnread, today } = useData();
  const location = useLocation();
  const [mobile, setMobile] = useState(false);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [profile, setProfile] = useState(false);

  if (!user) return null;

  const mgr = user.role === "manager";
  const items: NavItem[] = mgr
    ? [
        { to: "/", label: "Dashboard", icon: <DashboardIcon />, end: true },
        { to: "/tasks", label: "Tasks", icon: <TasksIcon /> },
        { to: "/team", label: "Team", icon: <TeamIcon /> },
        { to: "/reports", label: "Reports & Gantt", icon: <ReportsIcon /> },
        { to: "/logs", label: "Daily logs", icon: <LogIcon /> },
        { to: "/attendance", label: "Attendance", icon: <CalendarIcon /> },
        { to: "/leaves", label: "Leaves", icon: <LeaveIcon /> },
        { to: "/chat", label: "Chat", icon: <ChatIcon />, badge: chatUnread },
        { to: "/roadmap", label: "Features & roadmap", icon: <RoadmapIcon /> },
      ]
    : [
        { to: "/", label: "My dashboard", icon: <DashboardIcon />, end: true },
        { to: "/tasks", label: "My tasks", icon: <TasksIcon /> },
        { to: "/logs", label: "Daily log", icon: <LogIcon /> },
        { to: "/attendance", label: "My attendance", icon: <CalendarIcon /> },
        { to: "/leaves", label: "My leaves", icon: <LeaveIcon /> },
        { to: "/reports", label: "My report", icon: <ReportsIcon /> },
        { to: "/team", label: "Team directory", icon: <TeamIcon /> },
        { to: "/chat", label: "Chat", icon: <ChatIcon />, badge: chatUnread },
        { to: "/roadmap", label: "Features & roadmap", icon: <RoadmapIcon /> },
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
                {user.role}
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
            <Suspense fallback={<LinearProgress />}>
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
          <DailyLogForm date={today} onSaved={() => logout(false)} />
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