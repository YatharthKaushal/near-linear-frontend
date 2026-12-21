"use client";

import clsx from "clsx";
import { Trash2 } from "lucide-react";
import { observer } from "mobx-react-lite";
import { useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { IconButton } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useAuth } from "@/lib/auth/AuthContext";
import { useSyncClient, useStore } from "@/lib/data/DataProvider";
import type { EntityType, TaskData } from "@/lib/data/types";
import {
  TASK_PRIORITY_LABEL,
  canDeleteTask,
  canEditTask,
  isOverdue,
  phasesOf,
  tasksOn,
} from "@/lib/work/tasks";
import styles from "./work.module.css";

const NONE = "__none";

/**
 * To-dos on a project and on each of its phases. Anyone who can see the project can add one (for
 * themselves or a colleague); changing or deleting one follows the same rules as the server:
 * its creator, its assignee, whoever manages the project.
 */
export const ProjectTasks = observer(function ProjectTasks({
  projectId,
  canManage,
}: {
  projectId: string;
  canManage: boolean;
}) {
  const store = useStore();
  const phases = phasesOf(store, projectId);
  const scopes: { type: EntityType; id: string; label: string }[] = [
    { type: "project", id: projectId, label: "Project" },
    ...phases.map((p) => ({ type: "phase" as const, id: p.id, label: p.name })),
  ];
  const [scopeKey, setScopeKey] = useState<string>("all");
  const shown = scopeKey === "all" ? scopes : scopes.filter((s) => s.id === scopeKey);

  return (
    <div className={styles.list}>
      {phases.length > 0 ? (
        <Select
          label="Show tasks for"
          value={scopeKey}
          onValueChange={setScopeKey}
          options={[{ value: "all", label: "All tasks" }, ...scopes.map((s) => ({ value: s.id, label: s.label }))]}
        />
      ) : null}
      {shown.map((scope) => (
        <TaskGroup key={scope.id} scope={scope} showLabel={shown.length > 1} canManage={canManage} />
      ))}
    </div>
  );
});

const TaskGroup = observer(function TaskGroup({
  scope,
  showLabel,
  canManage,
}: {
  scope: { type: EntityType; id: string; label: string };
  showLabel: boolean;
  canManage: boolean;
}) {
  const store = useStore();
  const client = useSyncClient();
  const { user } = useAuth();
  const tasks = tasksOn(store, scope.type, scope.id);
  const users = store.all("User").slice().sort((a, b) => a.displayName.localeCompare(b.displayName));
  const [title, setTitle] = useState("");

  const patch = (task: TaskData, fields: Record<string, unknown>): void => {
    client.queue.enqueue("update", "Task", task.id, { ...fields, updatedAt: new Date().toISOString() });
  };

  const add = (): void => {
    const text = title.trim();
    if (text === "" || user === null) return;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    client.queue.enqueue("create", "Task", id, {
      id,
      title: text,
      status: "todo",
      priority: 0,
      watcherIds: [],
      creatorId: user.id,
      assigneeId: user.id,
      entityType: scope.type,
      entityId: scope.id,
      sortOrder: tasks.reduce((max, t) => Math.max(max, t.sortOrder), 0) + 1,
      createdAt: now,
      updatedAt: now,
    });
    setTitle("");
  };

  return (
    <>
      {showLabel ? <div className={styles.subtle}>{scope.label}</div> : null}
      {tasks.length === 0 ? <div className={styles.empty}>No tasks.</div> : null}
      {tasks.map((task) => {
        const editable = canEditTask(task, user?.id, canManage);
        const assignee = task.assigneeId !== undefined ? store.get("User", task.assigneeId) : undefined;
        const finished = task.status === "done" || task.status === "cancelled";
        return (
          <div key={task.id} className={styles.row}>
            <span className={styles.check}>
              <Checkbox
                checked={task.status === "done"}
                label={`Mark "${task.title}" ${task.status === "done" ? "to do" : "done"}`}
                onChange={(done) => editable && patch(task, { status: done ? "done" : "todo" })}
              />
            </span>
            <div className={styles.grow}>
              <input
                className={clsx(styles.name, finished && styles.done)}
                key={task.title}
                defaultValue={task.title}
                aria-label="Task title"
                disabled={!editable}
                onBlur={(e) => {
                  const next = e.currentTarget.value.trim();
                  if (next === "") e.currentTarget.value = task.title;
                  else if (next !== task.title) patch(task, { title: next });
                }}
              />
            </div>
            {task.priority > 0 ? <span className={styles.meta}>{TASK_PRIORITY_LABEL[task.priority]}</span> : null}
            <Input
              inputSize="sm"
              type="date"
              className={clsx(styles.date, isOverdue(task) && styles.overdue)}
              aria-label="Due date"
              disabled={!editable}
              key={`d-${task.dueDate ?? ""}`}
              defaultValue={task.dueDate?.slice(0, 10) ?? ""}
              onBlur={(e) => {
                const v = e.currentTarget.value;
                if (v !== (task.dueDate?.slice(0, 10) ?? "")) patch(task, { dueDate: v === "" ? null : v });
              }}
            />
            <Select
              label="Assignee"
              value={task.assigneeId ?? NONE}
              disabled={!editable}
              onValueChange={(value) => patch(task, { assigneeId: value === NONE ? null : value })}
              options={[{ value: NONE, label: "Unassigned" }, ...users.map((u) => ({ value: u.id, label: u.displayName }))]}
            />
            {assignee !== undefined ? <Avatar initials={assignee.initials} color={assignee.avatarColor} size={22} /> : null}
            {canDeleteTask(task, user?.id, canManage) ? (
              <IconButton label="Delete task" size={28} onClick={() => client.queue.enqueue("delete", "Task", task.id)}>
                <Trash2 size={14} />
              </IconButton>
            ) : null}
          </div>
        );
      })}
      <div className={styles.row}>
        <div className={styles.grow}>
          <Input
            inputSize="sm"
            value={title}
            placeholder={`Add a task${showLabel ? ` to ${scope.label}` : ""}`}
            onChange={(e) => setTitle(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") add();
            }}
          />
        </div>
      </div>
    </>
  );
});
