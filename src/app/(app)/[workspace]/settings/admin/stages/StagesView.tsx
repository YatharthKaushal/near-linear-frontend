"use client";

/**
 * Settings → Admin → Project stages. The stages a project phase moves through. Admins add, rename,
 * recolour, reorder and delete them; phases point at a stage by id, so a rename shows everywhere at
 * once. Deleting a stage moves its phases to another stage of the same category (the server does
 * this), and the last stage cannot be deleted.
 */

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { observer } from "mobx-react-lite";
import { Button, IconButton } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import {
  SettingsCard,
  SettingsCustomRow,
  SettingsEmptyRow,
  SettingsPageHeader,
  SettingsSection,
  SettingsSections,
} from "@/components/settings/SettingsPage";
import { useAuth } from "@/lib/auth/AuthContext";
import { useStore, useSyncClient } from "@/lib/data/DataProvider";
import type { StageCategory, StageData } from "@/lib/data/types";
import { CATEGORY_LABEL, STAGE_CATEGORIES, stagesFor } from "@/lib/work/stages";
import styles from "@/components/settings/settings.module.css";

const CATEGORY_OPTIONS = STAGE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }));

export const StagesView = observer(function StagesView() {
  const store = useStore();
  const client = useSyncClient();
  const { can } = useAuth();
  const canEdit = can("admin:pipelines:manage");
  const stages = stagesFor(store, "phase");

  const update = (stage: StageData, fields: Record<string, unknown>): void => {
    client.queue.enqueue("update", "Stage", stage.id, { ...fields, updatedAt: new Date().toISOString() });
  };

  const add = (): void => {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    client.queue.enqueue("create", "Stage", id, {
      id,
      pipeline: "phase",
      name: "New stage",
      color: "#8a8f98",
      category: "started",
      position: (stages[stages.length - 1]?.position ?? 0) + 1000,
      createdAt: now,
      updatedAt: now,
    });
  };

  /** Swap positions with the neighbour in the given direction. */
  const move = (index: number, direction: -1 | 1): void => {
    const a = stages[index];
    const b = stages[index + direction];
    if (a === undefined || b === undefined) return;
    update(a, { position: b.position });
    update(b, { position: a.position });
  };

  const remove = (stage: StageData): void => {
    const phases = store.all("ProjectPhase").filter((p) => p.stageId === stage.id).length;
    const note = phases > 0 ? ` ${phases} ${phases === 1 ? "phase moves" : "phases move"} to another stage.` : "";
    if (window.confirm(`Delete the stage "${stage.name}"?${note}`)) client.queue.enqueue("delete", "Stage", stage.id);
  };

  return (
    <>
      <SettingsPageHeader
        title="Project stages"
        description="The stages a project phase moves through, in order."
      />
      <SettingsSections>
        <SettingsSection
          id="phase-stages"
          title="Phase stages"
          description={canEdit ? "The category decides what counts as finished; names and colours are yours to choose." : "Only admins can change these."}
        >
          <SettingsCard>
            {stages.length === 0 ? <SettingsEmptyRow>No stages yet.</SettingsEmptyRow> : null}
            {stages.map((stage, index) => {
              const used = store.all("ProjectPhase").filter((p) => p.stageId === stage.id).length;
              return (
                <SettingsCustomRow key={stage.id}>
                  <input
                    type="color"
                    aria-label={`${stage.name} colour`}
                    defaultValue={/^#[0-9a-f]{6}$/i.test(stage.color) ? stage.color : "#8a8f98"}
                    disabled={!canEdit}
                    onBlur={(e) => e.currentTarget.value !== stage.color && update(stage, { color: e.currentTarget.value })}
                    style={{ width: 24, height: 24, padding: 0, border: 0, background: "none", marginRight: 8 }}
                  />
                  <span className={styles.rowText}>
                    <input
                      aria-label="Stage name"
                      key={stage.name}
                      defaultValue={stage.name}
                      disabled={!canEdit}
                      className={styles.rowLabel}
                      style={{ background: "transparent", border: 0, padding: 0, font: "inherit", color: "inherit", width: "100%" }}
                      onBlur={(e) => {
                        const next = e.currentTarget.value.trim();
                        if (next === "") e.currentTarget.value = stage.name;
                        else if (next !== stage.name) update(stage, { name: next });
                      }}
                    />
                    <span className={styles.rowDescription}>
                      {used} {used === 1 ? "phase" : "phases"}
                    </span>
                  </span>
                  <span className={styles.rowControl} style={{ gap: 4 }}>
                    <Select
                      label="Category"
                      value={stage.category}
                      disabled={!canEdit}
                      onValueChange={(value) => update(stage, { category: value as StageCategory })}
                      options={CATEGORY_OPTIONS}
                    />
                    {canEdit ? (
                      <>
                        <IconButton label="Move up" size={28} disabled={index === 0} onClick={() => move(index, -1)}>
                          <ArrowUp size={14} />
                        </IconButton>
                        <IconButton label="Move down" size={28} disabled={index === stages.length - 1} onClick={() => move(index, 1)}>
                          <ArrowDown size={14} />
                        </IconButton>
                        <IconButton label="Delete stage" size={28} disabled={stages.length <= 1} onClick={() => remove(stage)}>
                          <Trash2 size={14} />
                        </IconButton>
                      </>
                    ) : null}
                  </span>
                </SettingsCustomRow>
              );
            })}
          </SettingsCard>
          {canEdit ? (
            <div style={{ marginTop: 12 }}>
              <Button variant="secondary" size={28} onClick={add}>
                <Plus size={14} /> Add stage
              </Button>
            </div>
          ) : null}
        </SettingsSection>
      </SettingsSections>
    </>
  );
});
