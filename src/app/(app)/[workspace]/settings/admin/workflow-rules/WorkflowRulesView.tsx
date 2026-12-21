"use client";

/**
 * Settings → Admin → Workflow Rules (docs/IMPLEMENTATION_PLAN.md Phase 11, task 9) - configures
 * Phase 8's opt-in workflow transition engine per team. A team with zero rules stays fully
 * permissive (today's behavior); this screen is the only way to add restrictions.
 *
 * Server-internal REST resource (`@/lib/admin/adminApi`), like RolesView - not a wire model, so no
 * `client.queue`/`store` here for the rules themselves (team/category data still comes from the
 * store, same as every other Settings screen).
 */

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { observer } from "mobx-react-lite";
import { ArrowRight, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import {
  SettingsCard,
  SettingsCustomRow,
  SettingsEmptyRow,
  SettingsPageHeader,
  SettingsSection,
  SettingsSections,
} from "@/components/settings/SettingsPage";
import { CATEGORY_ORDER } from "@/lib/data/store";
import type { StateCategory } from "@/lib/data/types";
import { useStore } from "@/lib/data/DataProvider";
import { AdminApiError, adminApi, type AdminTransitionRule } from "@/lib/admin/adminApi";
import { showToast } from "@/lib/toast";
import styles from "@/components/settings/settings.module.css";

const CATEGORY_LABEL: Record<StateCategory, string> = {
  triage: "Triage",
  backlog: "Backlog",
  unstarted: "Unstarted",
  started: "In Progress",
  completed: "Completed",
  canceled: "Canceled",
};

const CATEGORY_OPTIONS = CATEGORY_ORDER.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }));

/** Keeps the word "to" for screen readers where the arrow icon (aria-hidden) stands in for it. */
const VISUALLY_HIDDEN: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
};

const errorMessage = (err: unknown) => (err instanceof AdminApiError ? err.message : "Something went wrong.");

export const WorkflowRulesView = observer(function WorkflowRulesView() {
  const store = useStore();
  const teams = store.all("Team").slice().sort((a, b) => a.sortOrder - b.sortOrder);
  const [teamId, setTeamId] = useState<string>("");

  // The store is still hydrating on first render (before bootstrap resolves), so `teams` starts
  // empty - default to the first team once it actually has one, but only once (never override an
  // admin's deliberate pick).
  useEffect(() => {
    if (teamId === "" && teams.length > 0) setTeamId(teams[0]!.id);
  }, [teamId, teams]);
  const [rules, setRules] = useState<AdminTransitionRule[] | null>(null);
  const [fromCategory, setFromCategory] = useState<string>(CATEGORY_ORDER[0]);
  const [toCategory, setToCategory] = useState<string>(CATEGORY_ORDER[1] ?? CATEGORY_ORDER[0]);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  // The team whose rules belong on screen, so a slow response for an earlier pick is dropped.
  const latestTeamId = useRef("");

  const reload = useCallback(async (forTeamId: string) => {
    latestTeamId.current = forTeamId;
    setLoadError("");
    if (forTeamId === "") {
      setRules([]);
      return;
    }
    setRules(null);
    try {
      const next = await adminApi.listTransitionRules(forTeamId);
      if (latestTeamId.current === forTeamId) setRules(next);
    } catch (err) {
      if (latestTeamId.current !== forTeamId) return;
      setLoadError(errorMessage(err));
      showToast(`Couldn't load workflow rules: ${errorMessage(err)}`);
    }
  }, []);

  useEffect(() => {
    void reload(teamId);
  }, [teamId, reload]);

  const createRule = async () => {
    setError("");
    try {
      await adminApi.createTransitionRule(teamId, { fromCategory, toCategory });
      showToast("Transition rule added");
    } catch (err) {
      setError(errorMessage(err));
      showToast(`Couldn't add the rule: ${errorMessage(err)}`);
      return;
    }
    await reload(teamId);
  };

  const deleteRule = async (ruleId: string) => {
    try {
      await adminApi.deleteTransitionRule(teamId, ruleId);
      showToast("Transition rule removed");
    } catch (err) {
      showToast(`Couldn't remove the rule: ${errorMessage(err)}`);
      return;
    }
    await reload(teamId);
  };

  return (
    <>
      <SettingsPageHeader
        title="Workflow Rules"
        description="Choose which changes of status category each team allows (for example Backlog to In Progress). A team with no rules allows every status change. Once a team has any rule, a move from one category to another is refused unless a rule allows it. Moves between statuses in the same category are always allowed."
      />

      <SettingsSections>
        <SettingsSection id="workflow-rules" title="Team">
          <SettingsCard>
            <SettingsCustomRow>
              <span className={styles.inlineForm}>
                <Select
                  label="Team"
                  value={teamId}
                  onValueChange={setTeamId}
                  options={teams.map((t) => ({ value: t.id, label: t.name }))}
                />
              </span>
            </SettingsCustomRow>
          </SettingsCard>
        </SettingsSection>

        <SettingsSection
          id="rules"
          title="Rules"
          description={
            rules !== null && rules.length === 0
              ? "No rules for this team, so every status change is allowed. Once you add a rule, only the category changes listed here are allowed, so add every move the team needs."
              : undefined
          }
        >
          {rules !== null && rules.length > 0 ? (
            <p
              role="note"
              className={styles.rowLabel}
              style={{ display: "flex", alignItems: "flex-start", gap: 8, margin: 0 }}
            >
              <TriangleAlert
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
                style={{ flex: "none", marginTop: 2, color: "var(--color-orange)" }}
              />
              Only the moves listed below are allowed for this team; any other change of status category is refused.
            </p>
          ) : null}
          <SettingsCard
            footer={
              <span className={styles.inlineForm}>
                <Select
                  label="From"
                  value={fromCategory}
                  onValueChange={setFromCategory}
                  options={CATEGORY_OPTIONS}
                />
                <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" className={styles.fieldHint} style={{ flex: "none" }} />
                <Select label="To" value={toCategory} onValueChange={setToCategory} options={CATEGORY_OPTIONS} />
                <Button variant="secondary" size={32} disabled={teamId === ""} onClick={() => void createRule()}>
                  Add rule
                </Button>
              </span>
            }
          >
            {rules === null ? (
              <SettingsEmptyRow>
                {loadError !== "" ? (
                  <span className={styles.error}>Couldn&apos;t load workflow rules: {loadError}</span>
                ) : (
                  "Loading…"
                )}
              </SettingsEmptyRow>
            ) : rules.length === 0 ? (
              <SettingsEmptyRow>No rules yet.</SettingsEmptyRow>
            ) : (
              rules.map((rule) => (
                <SettingsCustomRow key={rule.id}>
                  <span className={styles.rowText}>
                    <span className={styles.rowLabel} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {CATEGORY_LABEL[rule.fromCategory as StateCategory] ?? rule.fromCategory}
                      <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                      <span style={VISUALLY_HIDDEN}>to</span>
                      {CATEGORY_LABEL[rule.toCategory as StateCategory] ?? rule.toCategory}
                    </span>
                    {rule.requiredAttribute ? (
                      <span className={styles.rowDescription}>Requires {rule.requiredAttribute}</span>
                    ) : null}
                  </span>
                  <span className={styles.rowControl}>
                    <Button variant="ghost" size={32} onClick={() => void deleteRule(rule.id)}>
                      Delete
                    </Button>
                  </span>
                </SettingsCustomRow>
              ))
            )}
          </SettingsCard>
          {error !== "" ? <span className={styles.error}>{error}</span> : null}
        </SettingsSection>
      </SettingsSections>
    </>
  );
});
