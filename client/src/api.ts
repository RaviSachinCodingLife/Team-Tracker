import type { Employee, Task } from "./types";
// Accepts "https://host", "https://host/", or "https://host/api" and always ends up as ".../api".
const raw = ((import.meta.env.VITE_API_URL as string | undefined) || "").trim().replace(/\/+$/, "");
export const B = !raw ? "/api" : raw.endsWith("/api") ? raw : raw + "/api";
async function j<T>(p: string, o?: RequestInit): Promise<T> {
  const r = await fetch(B + p, { headers: { "Content-Type": "application/json" }, ...o });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error || r.statusText);
  return r.json();
}
const save = <T extends { _id?: string }>(path: string, x: T) =>
  j<T>(x._id ? `${path}/${x._id}` : path, { method: x._id ? "PUT" : "POST", body: JSON.stringify(x) });
export const api = {
  employees: () => j<Employee[]>("/employees"), tasks: () => j<Task[]>("/tasks"),
  saveEmployee: (e: Partial<Employee>) => save("/employees", e), saveTask: (t: Partial<Task>) => save("/tasks", t),
  delEmployee: (id: string) => j("/employees/" + id, { method: "DELETE" }), delTask: (id: string) => j("/tasks/" + id, { method: "DELETE" }),
};
