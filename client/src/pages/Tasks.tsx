import { KeyboardEvent, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, Chip, InputAdornment, MenuItem, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import AddIcon from "@mui/icons-material/AddRounded";
import SearchIcon from "@mui/icons-material/SearchRounded";
import ChecklistIcon from "@mui/icons-material/ChecklistRounded";
import AttachIcon from "@mui/icons-material/AttachFileRounded";
import {
  Box,
  Empty,
  ErrorBar,
  HealthChip,
  Loading,
  PageHeader,
  PriorityChip,
  Typography,
  UserAvatar,
} from "../components/Common";
import { ProgressBar } from "../components/TaskBits";
import TaskDrawer from "../components/TaskDrawer";
import TaskForm from "../components/TaskForm";
import { STATUS, STATUS_ORDER, fmtShort } from "../lib/util";
import type { Task } from "../lib/types";
import { useAuth } from "../state/Auth";
import { useApi, useData } from "../state/Data";

const FILTERS = [
  ["all", "All"],
  ["review", "Needs review"],
  ["overdue", "Overdue"],
  ["risk", "At risk / delayed"],
] as const;

/* Style constants typed as SxProps<Theme> to avoid TS2590 */
const filterBarSx: SxProps<Theme> = { display: "flex", gap: 1.5, flexWrap: "wrap", mb: 2, alignItems: "center" };
const searchSx: SxProps<Theme> = { minWidth: 220, bgcolor: "#fff", borderRadius: 2 };
const whoSx: SxProps<Theme> = { minWidth: 190, bgcolor: "#fff", borderRadius: 2 };
const chipRowSx: SxProps<Theme> = { display: "flex", gap: 0.8, flexWrap: "wrap" };
const countChipSx: SxProps<Theme> = { ml: "auto" };
const emptyColSx: SxProps<Theme> = { px: 1 };
const cardTitleSx: SxProps<Theme> = { fontWeight: 700, fontSize: 14, mb: 0.8 };
const cardChipsSx: SxProps<Theme> = { display: "flex", gap: 0.7, flexWrap: "wrap", mb: 1.2 };
const cardFootSx: SxProps<Theme> = { display: "flex", justifyContent: "space-between", mt: 1, alignItems: "center" };
const projTagSx: SxProps<Theme> = { display: "block", color: "text.secondary", fontWeight: 700, mb: 0.4 };
const metaRowSx: SxProps<Theme> = { display: "flex", alignItems: "center", gap: 1.2, flexWrap: "wrap" };
const metaItemSx: SxProps<Theme> = { display: "inline-flex", alignItems: "center", gap: 0.3 };
const assigneeSx: SxProps<Theme> = { display: "flex", alignItems: "center", gap: 0.8, minWidth: 0 };

export default function Tasks() {
  const { user } = useAuth();
  const { userById, employees, projects, canManage } = useData();
  const mgr = canManage; // managers and team leads assign and review
  const lead = user?.role === "lead";
  const [sp, setSp] = useSearchParams();
  const q = useApi<Task[]>("/tasks");
  const [search, setSearch] = useState("");
  const [who, setWho] = useState("all");
  const project = sp.get("project") || "all";
  const [formOpen, setFormOpen] = useState(sp.get("new") === "1");
  const filter = sp.get("filter") || "all";
  const openId = sp.get("task");

  const setParams = (u: Record<string, string | undefined>) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(u)) {
      if (v) n.set(k, v);
      else n.delete(k);
    }
    setSp(n, { replace: true });
  };
  const setParam = (k: string, v?: string) => setParams({ [k]: v });

  const tasks = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (q.data ?? []).filter((t) => {
      if (who !== "all" && t.assignee !== who) return false;
      if (project !== "all" && t.project !== project) return false;
      if (filter === "review" && t.status !== "in_review") return false;
      if (filter === "overdue" && !t.overdue) return false;
      if (filter === "risk" && !["at_risk", "delayed"].includes(t.health)) return false;
      return !s || t.title.toLowerCase().includes(s) || (userById(t.assignee)?.name ?? "").toLowerCase().includes(s);
    });
  }, [q.data, who, project, filter, search, userById]);

  const onCardKey = (id: string) => (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setParam("task", id);
    }
  };

  return (
    <>
      <PageHeader
        title={lead ? "Team tasks" : mgr ? "Tasks" : "My tasks"}
        subtitle={
          mgr
            ? lead ? "Assign work in your projects, follow progress and review what your team shares." : "Assign work, follow progress and review what the team shares."
            : "Start your tasks, update progress and share finished work for review."
        }
        actions={
          mgr ? (
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setFormOpen(true)}>
              New task
            </Button>
          ) : undefined
        }
      />

      <Box sx={filterBarSx}>
        <TextField
          placeholder="Search tasks"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={searchSx}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          }}
        />
        {projects.length > 0 && (
          <TextField select value={project} onChange={(e) => setParam("project", e.target.value === "all" ? undefined : e.target.value)} sx={whoSx} SelectProps={{ displayEmpty: true }} aria-label="Filter by project">
            <MenuItem value="all">All projects</MenuItem>
            {projects.map((p) => (
              <MenuItem key={p._id} value={p._id}>
                <span className="dot" style={{ background: p.color, marginRight: 8 }} />
                {p.name}
              </MenuItem>
            ))}
          </TextField>
        )}
        {mgr && (
          <TextField
            select
            value={who}
            onChange={(e) => setWho(e.target.value)}
            sx={whoSx}
            SelectProps={{ displayEmpty: true }}
          >
            <MenuItem value="all">Everyone</MenuItem>
            {employees.map((u) => (
              <MenuItem key={u._id} value={u._id}>
                {u.name}
              </MenuItem>
            ))}
          </TextField>
        )}
        <Box sx={chipRowSx}>
          {FILTERS.map(([k, l]) => (
            <Chip
              key={k}
              label={l}
              clickable
              color={filter === k ? "primary" : "default"}
              variant={filter === k ? "filled" : "outlined"}
              onClick={() => setParam("filter", k === "all" ? undefined : k)}
            />
          ))}
        </Box>
      </Box>

      <ErrorBar error={q.error} onRetry={q.reload} />
      <Loading show={q.loading && !q.data} />

      {q.data && q.data.length === 0 && (
        <Empty
          title={mgr ? "No tasks yet" : "No tasks assigned to you yet"}
          text={mgr ? "Create the first task and assign it to a team member." : "Your manager will assign work here."}
          action={
            mgr ? (
              <Button variant="contained" onClick={() => setFormOpen(true)}>
                Assign a task
              </Button>
            ) : undefined
          }
        />
      )}

      {q.data && q.data.length > 0 && (
        <div className="kanban">
          {STATUS_ORDER.map((s) => {
            const col = tasks.filter((t) => t.status === s);
            const st = STATUS[s];
            return (
              <div key={s} className="kcol">
                <h4>
                  <span style={{ width: 10, height: 10, borderRadius: 5, background: st.color }} />
                  {st.label}
                  <Chip size="small" label={col.length} sx={countChipSx} />
                </h4>
                {col.length === 0 && (
                  <Typography variant="caption" color="text.secondary" sx={emptyColSx}>
                    Nothing here
                  </Typography>
                )}
                {col.map((t) => {
                  const assignee = userById(t.assignee);
                  const pr = projects.find((x) => x._id === t.project);
                  const doneSub = t.subtasks.filter((x) => x.done).length;
                  const dateSx: SxProps<Theme> = { fontWeight: t.overdue ? 700 : 400 };
                  return (
                    <div
                      key={t._id}
                      className="kcard"
                      role="button"
                      tabIndex={0}
                      onClick={() => setParam("task", t._id)}
                      onKeyDown={onCardKey(t._id)}
                    >
                      {pr && (
                        <Typography variant="caption" sx={projTagSx} noWrap>
                          <span className="dot" style={{ background: pr.color, marginRight: 6 }} />
                          {pr.name}
                        </Typography>
                      )}
                      <Typography sx={cardTitleSx}>{t.title}</Typography>
                      <Box sx={cardChipsSx}>
                        <HealthChip health={t.health} />
                        <PriorityChip p={t.priority} />
                      </Box>
                      <ProgressBar task={t} />
                      <Box sx={cardFootSx}>
                        {mgr ? (
                          <Box sx={assigneeSx}>
                            <UserAvatar user={assignee} size={22} />
                            <Typography variant="caption" noWrap>
                              {assignee?.name?.split(" ")[0]}
                            </Typography>
                          </Box>
                        ) : (
                          <Typography variant="caption">{t.progress}%</Typography>
                        )}
                        <Typography variant="caption" color={t.overdue ? "error" : "text.secondary"} sx={dateSx}>
                          {fmtShort(t.startDate)} to {fmtShort(t.expectedEnd)}
                        </Typography>
                      </Box>
                      <Box sx={metaRowSx}>
                        <Typography variant="caption" color="text.secondary">
                          {t.loggedHours}h of {t.hoursRequired}h logged
                        </Typography>
                        {t.subtasks.length > 0 && (
                          <Typography variant="caption" color="text.secondary" sx={metaItemSx}>
                            <ChecklistIcon sx={{ fontSize: 14 }} /> {doneSub}/{t.subtasks.length}
                          </Typography>
                        )}
                        {t.attachments.length > 0 && (
                          <Typography variant="caption" color="text.secondary" sx={metaItemSx}>
                            <AttachIcon sx={{ fontSize: 14 }} /> {t.attachments.length}
                          </Typography>
                        )}
                      </Box>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {q.data && q.data.length > 0 && tasks.length === 0 && <Empty title="No tasks match these filters" />}

      {openId && <TaskDrawer id={openId} onClose={() => setParam("task")} />}
      {formOpen && (
        <TaskForm
          open
          defaultAssignee={who !== "all" ? who : undefined}
          defaultProject={project !== "all" ? project : undefined}
          onClose={(saved) => {
            setFormOpen(false);
            setParams({ new: undefined, task: saved?._id });
          }}
        />
      )}
    </>
  );
}