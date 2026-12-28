import { Box } from "./components/Box";
import { lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { CircularProgress } from "@mui/material";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import { useAuth } from "./state/Auth";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Tasks = lazy(() => import("./pages/Tasks"));
const Team = lazy(() => import("./pages/Team"));
const Reports = lazy(() => import("./pages/Reports"));
const Logs = lazy(() => import("./pages/Logs"));
const Attendance = lazy(() => import("./pages/Attendance"));
const Leaves = lazy(() => import("./pages/Leaves"));
const Chat = lazy(() => import("./pages/Chat"));
const Projects = lazy(() => import("./pages/Projects"));
const Announcements = lazy(() => import("./pages/Announcements"));
const Requests = lazy(() => import("./pages/Requests"));
const Hrms = lazy(() => import("./pages/Hrms"));
const Payslips = lazy(() => import("./pages/Payslips"));
const Overtime = lazy(() => import("./pages/Overtime"));

export default function App() {
  const { user, booting } = useAuth();
  if (booting) return <Box sx={{ display: "grid", placeItems: "center", height: "100vh" }}><CircularProgress /></Box>;
  if (!user) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="team" element={<Team />} />
        <Route path="reports" element={<Reports />} />
        <Route path="logs" element={<Logs />} />
        <Route path="attendance" element={<Attendance />} />
        <Route path="leaves" element={<Leaves />} />
        <Route path="chat" element={<Chat />} />
        <Route path="projects" element={<Projects />} />
        <Route path="announcements" element={<Announcements />} />
        <Route path="requests" element={<Requests />} />
        <Route path="hrms" element={user.role === "manager" ? <Hrms /> : <Navigate to="/" replace />} />
        <Route path="overtime" element={user.role === "manager" ? <Overtime /> : <Navigate to="/" replace />} />
        <Route path="payslips" element={user.role !== "manager" ? <Payslips /> : <Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
