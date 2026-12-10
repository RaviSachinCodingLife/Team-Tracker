import type { SxProps, Theme } from "@mui/material/styles";
import { Box } from "./Common";
import { HEALTH } from "../lib/util";
import type { Task } from "../lib/types";

const clamp = (n: unknown) => Math.max(0, Math.min(100, Number(n) || 0));

// Progress bar with a black tick showing where the task SHOULD be today (the baseline).
export function ProgressBar({
  task,
  height = 8,
}: {
  task: Pick<Task, "progress" | "baseline" | "health" | "status"> & Partial<Task>;
  height?: number;
}) {
  const color = HEALTH[task.health]?.color ?? "#94a3b8";
  const showTick = !["completed", "upcoming"].includes(task.health);
  const progress = clamp(task.progress);
  const baseline = clamp(task.baseline);

  const trackSx: SxProps<Theme> = {
    position: "relative",
    height,
    borderRadius: `${height}px`,
    bgcolor: "#e8ebf3",
    overflow: "visible",
  };
  const fillSx: SxProps<Theme> = {
    width: `${progress}%`,
    height: "100%",
    borderRadius: `${height}px`,
    bgcolor: color,
    transition: "width .4s",
  };
  const tickSx: SxProps<Theme> = {
    position: "absolute",
    left: `calc(${baseline}% - 1px)`,
    top: -3,
    width: 2,
    height: height + 6,
    bgcolor: "#0f172a",
    borderRadius: 1,
  };

  return (
    <Box title={`Actual ${progress}% · expected today ${baseline}%`} sx={trackSx}>
      <Box sx={fillSx} />
      {showTick && <Box sx={tickSx} />}
    </Box>
  );
}