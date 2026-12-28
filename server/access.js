// Who may see / manage a task. Managers: all. Team leads: tasks of people in the projects they lead (and their own). Employees: their own.
const { Task } = require("./models");
const { HttpError, oid, teamIds } = require("./core");

async function taskRights(user, t) {
  const mine = String(t.assignee) === String(user._id);
  if (user.role === "manager") return { view: true, manage: true, mine };
  if (user.role === "lead") {
    const team = await teamIds(user), inTeam = team.includes(String(t.assignee));
    return { view: mine || inTeam, manage: inTeam && !mine, mine };
  }
  return { view: mine, manage: false, mine };
}
async function loadTask(user, id) {
  oid(id, "task id");
  const t = await Task.findById(id);
  if (!t) throw new HttpError(404, "Task not found");
  const r = await taskRights(user, t);
  if (!r.view) throw new HttpError(403, "You do not have access to this task");
  return { t, ...r };
}
module.exports = { taskRights, loadTask };
