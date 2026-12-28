import { Box } from "./Box";
import { ElementType, HTMLAttributes, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Avatar, Button, Chip, LinearProgress, Paper, Skeleton } from "@mui/material";
import MuiTypography from "@mui/material/Typography";
import ErrorIcon from "@mui/icons-material/ErrorOutlineRounded";
import EventBusyIcon from "@mui/icons-material/EventBusyRounded";
import RateReviewIcon from "@mui/icons-material/RateReviewRounded";
import AlarmIcon from "@mui/icons-material/AlarmRounded";
import EditNoteIcon from "@mui/icons-material/EditNoteRounded";
import TrendingDownIcon from "@mui/icons-material/TrendingDownRounded";
import PersonOffIcon from "@mui/icons-material/PersonOffRounded";
import ReplayIcon from "@mui/icons-material/ReplayRounded";
import FlagIcon from "@mui/icons-material/FlagRounded";
import HomeWorkIcon from "@mui/icons-material/HomeWorkRounded";
import ChevronRightIcon from "@mui/icons-material/ChevronRightRounded";
import CheckIcon from "@mui/icons-material/CheckCircleOutlineRounded";
import { HEALTH, STATUS, avatarColor, initials } from "../lib/util";
import type { Attention, Health, Priority, TaskStatus, User } from "../lib/types";
import type { SxProps, Theme } from "@mui/material/styles";

/* ------------------------------------------------------------------ */
/* Lightly-typed wrappers: avoid TS2590 ("union type too complex")     */
/* ------------------------------------------------------------------ */
export { Box };

type TypographyProps = {
  variant?: string;
  color?: string;
  component?: ElementType;
  noWrap?: boolean;
  sx?: SxProps<Theme>;
  className?: string;
  children?: ReactNode;
};
export const Typography = MuiTypography as unknown as (props: TypographyProps) => JSX.Element;

/* ------------------------------------------------------------------ */

export function UserAvatar({ user, size = 36 }: { user?: Pick<User, "name" | "avatar"> | null; size?: number }) {
  const name = user?.name || "?";
  return (
    <Avatar
      src={user?.avatar || undefined}
      alt={name}
      sx={{ width: size, height: size, fontSize: size * 0.38, fontWeight: 700, bgcolor: avatarColor(name) }}
    >
      {initials(name)}
    </Avatar>
  );
}

const headerBoxStyles: SxProps<Theme> = {
  display: "flex",
  alignItems: "flex-end",
  justifyContent: "space-between",
  gap: 2,
  flexWrap: "wrap",
  mb: 2.5,
};

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <Box sx={headerBoxStyles}>
      <Box>
        <Typography variant="h5" component="h1">
          {title}
        </Typography>
        {subtitle && (
          <Typography color="text.secondary" sx={{ mt: 0.3 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }} className="no-print">
        {actions}
      </Box>
    </Box>
  );
}

export function Card({
  children,
  sx,
  className,
  onClick,
}: {
  children: ReactNode;
  sx?: SxProps<Theme>;
  className?: string;
  onClick?: () => void;
}) {
  const baseSx: SxProps<Theme> = {
    p: 2.5,
    borderRadius: 4,
    border: "1px solid #e8ebf3",
    boxShadow: "0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.04)",
  };
  const merged = [baseSx, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])] as SxProps<Theme>;
  return (
    <Paper className={`card ${className || ""}`} onClick={onClick} sx={merged}>
      {children}
    </Paper>
  );
}

export function StatCard({
  label,
  value,
  color = "#4f46e5",
  hint,
  onClick,
}: {
  label: string;
  value: ReactNode;
  color?: string;
  hint?: string;
  onClick?: () => void;
}) {
  const cardSx: SxProps<Theme> = {
    cursor: onClick ? "pointer" : "default",
    position: "relative",
    overflow: "hidden",
    transition: "transform .15s, box-shadow .15s",
    "&:hover": onClick ? { transform: "translateY(-2px)", boxShadow: "0 12px 28px rgba(79,70,229,.14)" } : {},
  };
  return (
    <Tilt>
    <Card onClick={onClick} sx={cardSx}>
      <Box sx={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 5, bgcolor: color }} />
      <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
        {label}
      </Typography>
      <Typography sx={{ fontSize: 32, fontWeight: 800, lineHeight: 1.2, mt: 0.5 }}>{value}</Typography>
      {hint && (
        <Typography variant="caption" color="text.secondary">
          {hint}
        </Typography>
      )}
    </Card>
    </Tilt>
  );
}

export function ErrorBar({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <Alert
      severity="error"
      sx={{ mb: 2 }}
      action={
        onRetry ? (
          <Button color="inherit" size="small" onClick={onRetry}>
            Retry
          </Button>
        ) : undefined
      }
    >
      {error}
    </Alert>
  );
}

// Branded spinner: a ring around the Takxila mark. Used for page loads, chat and anywhere data is on its way.
export function BrandLoader({ label, size = 56 }: { label?: string; size?: number }) {
  return (
    <Box role="status" aria-live="polite" className="brand-loader" sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1.5, py: 4 }}>
      <Box sx={{ position: "relative", width: size, height: size }}>
        <Box className="bl-ring" sx={{ width: size, height: size }} />
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 48 48" aria-hidden="true" style={{ position: "absolute", inset: size * 0.21 }}>
          <defs><linearGradient id="blg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4f46e5" /><stop offset="1" stopColor="#06b6d4" /></linearGradient></defs>
          <rect width="48" height="48" rx="13" fill="url(#blg)" /><path d="M13 17h22M24 17v17" stroke="#fff" strokeWidth="4.6" strokeLinecap="round" fill="none" /><circle cx="13" cy="17" r="4" fill="#fff" /><circle cx="35" cy="17" r="4" fill="#fff" /><circle cx="24" cy="35" r="4" fill="#fff" />
        </svg>
      </Box>
      {label && <Typography variant="body2" color="text.secondary">{label}</Typography>}
    </Box>
  );
}
export const PageLoader = ({ label = "Loading..." }: { label?: string }) => <Box sx={{ minHeight: "42vh", display: "grid", placeItems: "center" }}><BrandLoader label={label} /></Box>;
export function SkeletonList({ rows = 4, height = 58 }: { rows?: number; height?: number }) {
  return <Box sx={{ display: "grid", gap: 1.2 }} aria-hidden="true">{Array.from({ length: rows }).map((_, i) => <Skeleton key={i} variant="rounded" height={height} animation="wave" sx={{ borderRadius: 3 }} />)}</Box>;
}
// shown while a list is loading for the first time: a thin progress bar plus placeholder rows
export const Loading = ({ show, rows = 3 }: { show: boolean; rows?: number }) =>
  show ? (
    <Box role="status" aria-label="Loading" sx={{ mb: 1.5 }}>
      <LinearProgress sx={{ mb: 1.5, borderRadius: 2 }} />
      <SkeletonList rows={rows} />
    </Box>
  ) : null;

// Gentle 3D tilt that follows the pointer (pure CSS transform, no extra libraries, switched off for touch and reduced-motion users).
export function Tilt({ children, max = 7, className, sx }: { children: ReactNode; max?: number; className?: string; sx?: SxProps<Theme> }) {
  const move = (e: React.MouseEvent<HTMLElement>) => {
    const el = e.currentTarget, r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--rx", `${(-y * max).toFixed(2)}deg`); el.style.setProperty("--ry", `${(x * max).toFixed(2)}deg`);
  };
  const leave = (e: React.MouseEvent<HTMLElement>) => { e.currentTarget.style.setProperty("--rx", "0deg"); e.currentTarget.style.setProperty("--ry", "0deg"); };
  return <Box className={`tilt ${className || ""}`} onMouseMove={move} onMouseLeave={leave} sx={sx}>{children}</Box>;
}

const emptyStyles: SxProps<Theme> = {
  textAlign: "center",
  py: 5,
  color: "text.secondary",
};

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <Box sx={emptyStyles}>
      <Typography sx={{ fontWeight: 700, color: "text.primary" }}>{title}</Typography>
      {text && (
        <Typography variant="body2" sx={{ mt: 0.5 }}>
          {text}
        </Typography>
      )}
      {action && <Box sx={{ mt: 2 }}>{action}</Box>}
    </Box>
  );
}

export const HealthChip = ({ health }: { health: Health }) => (
  <Chip
    size="small"
    label={HEALTH[health].label}
    sx={{ bgcolor: HEALTH[health].color + "1f", color: HEALTH[health].color, fontWeight: 700 }}
  />
);

export const StatusChip = ({ status }: { status: TaskStatus }) => (
  <Chip
    size="small"
    label={STATUS[status].label}
    sx={{ bgcolor: STATUS[status].color + "1f", color: STATUS[status].color, fontWeight: 700 }}
  />
);

export const PriorityChip = ({ p }: { p: Priority }) => (
  <Chip
    size="small"
    variant="outlined"
    label={p}
    sx={{
      textTransform: "capitalize",
      borderColor: p === "high" ? "#ef4444" : p === "medium" ? "#f59e0b" : "#94a3b8",
      color: p === "high" ? "#ef4444" : p === "medium" ? "#b45309" : "#64748b",
    }}
  />
);

const KIND: Record<string, { icon: ReactNode; label: string; color: string }> = {
  overdue: { icon: <AlarmIcon fontSize="small" />, label: "Overdue", color: "#ef4444" },
  review: { icon: <RateReviewIcon fontSize="small" />, label: "Review", color: "#8b5cf6" },
  delayed: { icon: <TrendingDownIcon fontSize="small" />, label: "Delayed", color: "#ef4444" },
  at_risk: { icon: <TrendingDownIcon fontSize="small" />, label: "At risk", color: "#f59e0b" },
  leave: { icon: <EventBusyIcon fontSize="small" />, label: "Leave", color: "#3b82f6" },
  log: { icon: <EditNoteIcon fontSize="small" />, label: "Work log", color: "#ef4444" },
  absent: { icon: <PersonOffIcon fontSize="small" />, label: "Absent", color: "#f59e0b" },
  pending: { icon: <ReplayIcon fontSize="small" />, label: "Sent back", color: "#f59e0b" },
  due_soon: { icon: <AlarmIcon fontSize="small" />, label: "Due soon", color: "#f59e0b" },
  request: { icon: <HomeWorkIcon fontSize="small" />, label: "Request", color: "#0ea5e9" },
  goal: { icon: <FlagIcon fontSize="small" />, label: "Goal", color: "#8b5cf6" },
};

// "Needs attention": every row is clickable and opens the exact task / leave request / log it is about.
export function AttentionList({
  items,
  empty = "All clear. Nothing needs your attention right now.",
}: {
  items: Attention[];
  empty?: string;
}) {
  const navigate = useNavigate();

  if (!items.length) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "success.main", py: 2 }}>
        <CheckIcon />
        <Typography>{empty}</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ display: "grid", gap: 0.8, gridTemplateColumns: "minmax(0, 1fr)" }}>
      {items.map((a) => {
        const k = KIND[a.kind] || { icon: <ErrorIcon fontSize="small" />, label: a.kind, color: "#64748b" };
        const rowSx: SxProps<Theme> = {
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          p: 1.2,
          pr: 1,
          borderRadius: 3,
          cursor: "pointer",
          border: "1px solid #eef0f6",
          borderLeft: `4px solid ${k.color}`,
          transition: "background .15s, transform .15s",
          "&:hover": { bgcolor: "#f5f6ff", transform: "translateX(2px)" },
        };
        return (
          <Box
            key={a.id}
            role="link"
            tabIndex={0}
            className="attn"
            onClick={() => navigate(a.link)}
            onKeyDown={(e) => {
              if (e.key === "Enter") navigate(a.link);
            }}
            sx={rowSx}
          >
            <Box sx={{ color: k.color, display: "flex" }}>{k.icon}</Box>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography sx={{ fontWeight: 700, fontSize: 14 }} noWrap>
                {a.title}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
                {a.sub}
              </Typography>
            </Box>
            <Chip size="small" label={k.label} sx={{ bgcolor: k.color + "1a", color: k.color, fontWeight: 700 }} />
            <ChevronRightIcon sx={{ color: "#94a3b8" }} />
          </Box>
        );
      })}
    </Box>
  );
}