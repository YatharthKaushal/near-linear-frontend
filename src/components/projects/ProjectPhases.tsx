"use client";

import { Trash2 } from "lucide-react";
import { observer } from "mobx-react-lite";
import { Icon } from "@/components/icons/Icon";
import { IconButton } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useSyncClient, useStore } from "@/lib/data/DataProvider";
import type { ProjectPhaseData } from "@/lib/data/types";
import { defaultStageId, stagesFor } from "@/lib/work/stages";
import { phasesOf } from "@/lib/work/tasks";
import styles from "./work.module.css";

const NONE = "__none";

/**
 * A project's phases: named stretches with dates, an owner and a stage from the admin-editable
 * "phase" pipeline. Progress comes from the issues grouped under the phase (`Issue.phaseId`).
 * Anyone who can see the project reads them; editing needs `project:manage` (the server enforces it
 * too, so `canManage` only decides whether the controls are offered).
 */
export const ProjectPhases = observer(function ProjectPhases({
  projectId,
  canManage,
}: {
  projectId: string;
  canManage: boolean;
}) {
  const store = useStore();
  const client = useSyncClient();
  const phases = phasesOf(store, projectId);
  const stages = stagesFor(store, "phase");
  const users = store.all("User").slice().sort((a, b) => a.displayName.localeCompare(b.displayName));

  const update = (phase: ProjectPhaseData, fields: Record<string, unknown>): void => {
    client.queue.enqueue("update", "ProjectPhase", phase.id, { ...fields, updatedAt: new Date().toISOString() });
  };

  const add = (): void => {
    const stageId = defaultStageId(store, "phase");
    if (stageId === undefined) return;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    client.queue.enqueue("create", "ProjectPhase", id, {
      id,
      projectId,
      name: "New phase",
      stageId,
      sortOrder: phases.reduce((max, p) => Math.max(max, p.sortOrder), 0) + 1,
      createdAt: now,
      updatedAt: now,
    });
  };

  return (
    <div className={styles.list}>
      {phases.length === 0 ? <div className={styles.empty}>No phases yet.</div> : null}
      {phases.map((phase) => {
        const stage = stages.find((s) => s.id === phase.stageId);
        const issues = store.issuesForProject(projectId).filter((i) => i.phaseId === phase.id);
        const finished = issues.filter((i) => store.get("WorkflowState", i.stateId)?.category === "completed").length;
        const pct = issues.length === 0 ? 0 : Math.round((finished / issues.length) * 100);
        return (
          <div key={phase.id} className={styles.row}>
            <span className={styles.dot} style={{ background: stage?.color ?? "#8a8f98" }} aria-hidden="true" />
            <div className={styles.grow}>
              <input
                className={styles.name}
                key={phase.name}
                defaultValue={phase.name}
                aria-label="Phase name"
                disabled={!canManage}
                onBlur={(e) => {
                  const next = e.currentTarget.value.trim();
                  if (next === "") e.currentTarget.value = phase.name;
                  else if (next !== phase.name) update(phase, { name: next });
                }}
              />
            </div>
            {issues.length > 0 ? (
              <span className={styles.meta} title={`${finished} of ${issues.length} issues done`}>
                <span className={styles.progress}>
                  <span className={styles.progressFill} style={{ width: `${pct}%` }} />
                </span>
                {pct}%
              </span>
            ) : null}
            <Select
              label="Stage"
              value={phase.stageId}
              disabled={!canManage}
              onValueChange={(value) => update(phase, { stageId: value })}
              options={stages.map((s) => ({ value: s.id, label: s.name }))}
            />
            <Select
              label="Owner"
              value={phase.ownerId ?? NONE}
              disabled={!canManage}
              onValueChange={(value) => update(phase, { ownerId: value === NONE ? null : value })}
              options={[{ value: NONE, label: "No owner" }, ...users.map((u) => ({ value: u.id, label: u.displayName }))]}
            />
            <Input
              inputSize="sm"
              type="date"
              className={styles.date}
              aria-label="Start date"
              disabled={!canManage}
              key={`s-${phase.startDate ?? ""}`}
              defaultValue={phase.startDate?.slice(0, 10) ?? ""}
              onBlur={(e) => {
                const v = e.currentTarget.value;
                if (v !== (phase.startDate?.slice(0, 10) ?? "")) update(phase, { startDate: v === "" ? null : v });
              }}
            />
            <Input
              inputSize="sm"
              type="date"
              className={styles.date}
              aria-label="End date"
              disabled={!canManage}
              key={`e-${phase.endDate ?? ""}`}
              defaultValue={phase.endDate?.slice(0, 10) ?? ""}
              onBlur={(e) => {
                const v = e.currentTarget.value;
                if (v !== (phase.endDate?.slice(0, 10) ?? "")) update(phase, { endDate: v === "" ? null : v });
              }}
            />
            {canManage ? (
              <IconButton
                label="Delete phase"
                size={28}
                onClick={() => {
                  if (window.confirm(`Delete phase "${phase.name}"? Its tasks are deleted; its issues stay on the project.`)) {
                    client.queue.enqueue("delete", "ProjectPhase", phase.id);
                  }
                }}
              >
                <Trash2 size={14} />
              </IconButton>
            ) : null}
          </div>
        );
      })}
      {canManage ? (
        <button type="button" className={styles.add} onClick={add} disabled={stages.length === 0}>
          <Icon name="Plus" size={14} />
          Phase
        </button>
      ) : null}
    </div>
  );
});
