/**
 * Project tasks: a to-do for a person on a project or one of its phases. Who may change one is
 * the server's call (its creator, assignee, whoever manages the project, admins); `canEditTask`
 * mirrors that so the UI doesn't offer edits the server would refuse.
 */

import type { SyncStore as Store } from "@/lib/data/store";
import type { EntityType, ProjectPhaseData, TaskData, TaskStatus } from "@/lib/data/types";

export const TASK_STATUSES: readonly TaskStatus[] = ["todo", "in_progress", "done", "cancelled"];

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
  cancelled: "Cancelled",
};

/** Index = priority value. 0 is "no priority". */
export const TASK_PRIORITY_LABEL = ["No priority", "Urgent", "High", "Medium", "Low"] as const;

export function isOpenTask(task: TaskData): boolean {
  return task.status === "todo" || task.status === "in_progress";
}

export function today(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function isOverdue(task: TaskData, now = today()): boolean {
  return isOpenTask(task) && task.dueDate !== undefined && task.dueDate.slice(0, 10) < now;
}

/** Open tasks first (by due date, undated last, then priority), finished ones after. */
export function compareTasks(a: TaskData, b: TaskData): number {
  const openA = isOpenTask(a) ? 0 : 1;
  const openB = isOpenTask(b) ? 0 : 1;
  if (openA !== openB) return openA - openB;
  const dueA = a.dueDate ?? "9999";
  const dueB = b.dueDate ?? "9999";
  if (dueA !== dueB) return dueA.localeCompare(dueB);
  const prioA = a.priority === 0 ? 5 : a.priority;
  const prioB = b.priority === 0 ? 5 : b.priority;
  if (prioA !== prioB) return prioA - prioB;
  return a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt);
}

export function tasksOn(store: Store, entityType: EntityType, entityId: string): TaskData[] {
  return store
    .all("Task")
    .filter((task) => task.entityType === entityType && task.entityId === entityId && task.parentTaskId === undefined)
    .sort(compareTasks);
}

export function phasesOf(store: Store, projectId: string): ProjectPhaseData[] {
  return store
    .all("ProjectPhase")
    .filter((phase) => phase.projectId === projectId)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Mirror of the server rule: creator, assignee, whoever manages the project, and admins. */
export function canEditTask(task: TaskData, userId: string | undefined, canManageProject: boolean): boolean {
  return canManageProject || (userId !== undefined && (task.creatorId === userId || task.assigneeId === userId));
}

/** Mirror of the server rule for delete: the creator or whoever manages the project. */
export function canDeleteTask(task: TaskData, userId: string | undefined, canManageProject: boolean): boolean {
  return canManageProject || (userId !== undefined && task.creatorId === userId);
}
