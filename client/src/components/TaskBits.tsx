import { Box } from "@mui/material";
import { HEALTH } from "../lib/util";
import type { Task } from "../lib/types";

// Progress bar with a black tick showing where the task SHOULD be today (the baseline).
export function ProgressBar({ task, height = 8 }: { task: Pick<Task, "progress" | "baseline" | "health" | "status"> & Partial<Task>; height?: number }) {
  const color = HEALTH[task.health].color;
  const showTick = !["completed", "upcoming"].includes(task.health);
  return (
    <Box title={`Actual ${task.progress}% · expected today ${task.baseline}%`} sx={{ position: "relative", height, borderRadius: height, bgcolor: "#e8ebf3", overflow: "visible" }}>
      <Box sx={{ width: `${task.progress}%`, height: "100%", borderRadius: height, bgcolor: color, transition: "width .4s" }} />
      {showTick && <Box sx={{ position: "absolute", left: `calc(${task.baseline}% - 1px)`, top: -3, width: 2, height: height + 6, bgcolor: "#0f172a", borderRadius: 1 }} />}
    </Box>
  );
}
