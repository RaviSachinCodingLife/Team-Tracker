export type Status = "todo" | "doing" | "review" | "done";
export interface Employee { _id: string; name: string; email?: string; role?: string; department?: string; phone?: string; location?: string; skills: string[]; avatar?: string; joinedOn?: string; }
export interface Task { _id: string; title: string; employee?: string; status: Status; priority: "low" | "medium" | "high"; progress: number; due?: string; }
export const STATUSES: { key: Status; label: string; color: string }[] = [
  { key: "todo", label: "To do", color: "#94a3b8" }, { key: "doing", label: "In progress", color: "#22d3ee" },
  { key: "review", label: "In review", color: "#f472b6" }, { key: "done", label: "Done", color: "#a3e635" },
];
