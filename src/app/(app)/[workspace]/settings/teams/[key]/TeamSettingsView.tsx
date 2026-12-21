"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { observer } from "mobx-react-lite";
import { Icon } from "@/components/icons/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import {
  SettingsCard,
  SettingsCustomRow,
  SettingsEmptyRow,
  SettingsPageHeader,
  SettingsRow,
  SettingsSection,
  SettingsSections,
} from "@/components/settings/SettingsPage";
import { useAuth } from "@/lib/auth/AuthContext";
import { useStore, useSyncClient } from "@/lib/data/DataProvider";
import { PROJECT_STATUS_LABEL } from "@/lib/projects/viewPrefs";
import { CURRENT_USER_ID } from "@/lib/issues/viewPrefs";
import {
  TEAM_COLOR_CHOICES,
  TEAM_ICON_CHOICES,
  deleteTeam,
  setTeamMembership,
  teamDeletionImpact,
  teamMemberIds,
} from "@/lib/workspace/teams";
import { showToast } from "@/lib/toast";
import type { StateCategory } from "@/lib/data/types";
import styles from "@/components/settings/settings.module.css";
import directory from "@/components/workspace/directory.module.css";

/**
 * Settings → Your teams → {team}. The team's name, icon and colour and its members (editable with
 * team:manage), its `WorkflowState` rows grouped by category (the statuses every issue in this team
 * moves through, with live issue counts), the projects it works on, and deleting it (team:delete).
 */

/** The member picker's resting value. */
const CHOOSE = "__choose__";

const CATEGORY_LABEL: Record<StateCategory, string> = {
  triage: "Triage",
  backlog: "Backlog",
  unstarted: "Unstarted",
  started: "Started",
  completed: "Completed",
  canceled: "Canceled",
};

const CATEGORY_ORDER: StateCategory[] = [
  "triage",
  "backlog",
  "unstarted",
  "started",
  "completed",
  "canceled",
];

export const TeamSettingsView = observer(function TeamSettingsView({
  workspace,
  teamKey,
}: {
  workspace: string;
  teamKey: string;
}) {
  const store = useStore();
  const client = useSyncClient();
  const router = useRouter();
  const { can } = useAuth();
  const team = store.teamByKey(teamKey);
  const [name, setName] = useState(team?.name ?? "");
  useEffect(() => {
    if (team !== undefined) setName(team.name);
  }, [team?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const [newMemberId, setNewMemberId] = useState(CHOOSE);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const canEdit = can("team:manage");
  const canDelete = can("team:delete");

  if (team === undefined) {
    return (
      <>
        <SettingsPageHeader
          title="Team not found"
          description={`No team with the key “${teamKey}” exists in this workspace.`}
        />
        <SettingsCard>
          <SettingsEmptyRow>
            Pick a team from the sidebar, or{" "}
            <Link href={`/${workspace}/teams`}>join or create a team</Link>.
          </SettingsEmptyRow>
        </SettingsCard>
      </>
    );
  }

  const update = (fields: { name?: string; icon?: string; color?: string }) =>
    client.queue.enqueue("update", "Team", team.id, fields);
  const commitName = () => {
    const next = name.trim();
    if (next === "") {
      setName(team.name);
      showToast("The team name can't be empty");
      return;
    }
    if (next !== team.name) update({ name: next });
  };

  const states = store.statesForTeam(team.id);
  const issues = store.issuesForTeam(team.id);
  const projects = store
    .all("Project")
    .filter((project) => project.teamIds.includes(team.id));

  const byCategory = CATEGORY_ORDER.map((category) => ({
    category,
    items: states.filter((state) => state.category === category),
  })).filter((group) => group.items.length > 0);

  const openToEveryone = team.memberIds === undefined;
  const memberIdSet = new Set(teamMemberIds(store, team));
  const users = store
    .all("User")
    .slice()
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const members = users.filter((user) => memberIdSet.has(user.id));
  const candidates = users.filter((user) => !memberIdSet.has(user.id));

  const addMember = () => {
    const user = store.get("User", newMemberId);
    if (user === undefined) return;
    setTeamMembership(client, team, user.id, true);
    setNewMemberId(CHOOSE);
    showToast(`Added ${user.displayName} to ${team.name}`);
  };

  const impact = deleteOpen ? teamDeletionImpact(store, team) : null;
  const confirmDelete = () => {
    if (deleteConfirm.trim().toUpperCase() !== team.key.toUpperCase()) return;
    deleteTeam(client, team);
    setDeleteOpen(false);
    showToast(`Deleted ${team.name}`);
    router.push(`/${workspace}/settings`);
  };

  return (
    <>
      <SettingsPageHeader
        title={team.name}
        description={`Team settings for ${team.key}.`}
      />

      <SettingsSections>
        <SettingsSection id="team-general" title="General">
          <SettingsCard>
            {canEdit ? (
              <>
                <SettingsRow
                  label="Name"
                  labelFor="team-name"
                  description="Shown in the sidebar and on every issue in this team"
                  control={
                    <Input
                      id="team-name"
                      inputSize="sm"
                      maxLength={48}
                      value={name}
                      onChange={(e) => setName(e.currentTarget.value)}
                      onBlur={commitName}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                    />
                  }
                />
                <SettingsCustomRow>
                  <span className={styles.rowText}>
                    <span className={styles.rowLabel}>Icon</span>
                  </span>
                  <span className={directory.choiceGrid} role="group" aria-label="Team icon">
                    {TEAM_ICON_CHOICES.map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        className={directory.choice}
                        aria-label={choice}
                        aria-pressed={team.icon === choice}
                        onClick={() => update({ icon: choice })}
                      >
                        <Icon name={choice} size={16} color={team.icon === choice ? team.color : undefined} />
                      </button>
                    ))}
                  </span>
                </SettingsCustomRow>
                <SettingsCustomRow>
                  <span className={styles.rowText}>
                    <span className={styles.rowLabel}>Color</span>
                  </span>
                  <span className={directory.choiceGrid} role="group" aria-label="Team color">
                    {TEAM_COLOR_CHOICES.map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        className={directory.swatch}
                        style={{ background: choice }}
                        aria-label={`Color ${choice}`}
                        aria-pressed={team.color === choice}
                        onClick={() => update({ color: choice })}
                      />
                    ))}
                  </span>
                </SettingsCustomRow>
              </>
            ) : (
              <SettingsCustomRow>
                <span className={styles.rowText}>
                  <span className={styles.rowLabel}>Icon and name</span>
                  <span className={styles.rowDescription}>Only people who manage teams can change these</span>
                </span>
                <span className={styles.rowControl}>
                  <Icon name={team.icon} size={16} color={team.color} />
                  <span className={styles.rowLabel}>{team.name}</span>
                </span>
              </SettingsCustomRow>
            )}
            <SettingsRow
              label="Identifier"
              description="Prefixes every issue in this team (e.g. TEAM-123). It can't be changed, because issue links use it."
              control={<span className={styles.pillTag}>{team.key}</span>}
            />
            <SettingsRow
              label="Cycles"
              description="Fixed-length iterations for planning team work"
              control={
                <span className={styles.pillTag} data-tone={team.cyclesEnabled ? "on" : undefined}>
                  {team.cyclesEnabled ? "Enabled" : "Disabled"}
                </span>
              }
            />
            <SettingsRow
              label="Triage"
              description="Route incoming issues through a triage queue before the backlog"
              control={
                <span className={styles.pillTag} data-tone={team.triageEnabled ? "on" : undefined}>
                  {team.triageEnabled ? "Enabled" : "Disabled"}
                </span>
              }
            />
          </SettingsCard>
        </SettingsSection>

        <SettingsSection
          id="team-members"
          title="Members"
          description={
            openToEveryone
              ? "Open to everyone in the workspace. Removing someone turns this into a fixed member list."
              : "People on this team see its issues and appear in its sidebar list."
          }
        >
          <SettingsCard
            footer={
              <>
                <span className={styles.fieldHint}>
                  {members.length} {members.length === 1 ? "member" : "members"}
                </span>
                {canEdit && candidates.length > 0 ? (
                  <span className={styles.rowControl}>
                    <Select
                      label="Person to add"
                      value={newMemberId}
                      onValueChange={setNewMemberId}
                      options={[
                        { value: CHOOSE, label: "Add a person…" },
                        ...candidates.map((user) => ({ value: user.id, label: user.displayName })),
                      ]}
                    />
                    <Button variant="primary" size={32} disabled={newMemberId === CHOOSE} onClick={addMember}>
                      Add
                    </Button>
                  </span>
                ) : null}
              </>
            }
          >
            {members.length === 0 ? (
              <SettingsEmptyRow>No one is on this team yet.</SettingsEmptyRow>
            ) : (
              members.map((user) => (
                <SettingsCustomRow key={user.id}>
                  <span className={styles.memberRow}>
                    <Avatar initials={user.initials} color={user.avatarColor} size={28} src={user.avatarUrl} />
                    <span className={styles.rowText}>
                      <span className={styles.rowLabel}>
                        {user.displayName}
                        {user.id === CURRENT_USER_ID ? <span className={styles.pillTag}>You</span> : null}
                      </span>
                      <span className={styles.rowDescription}>{user.email}</span>
                    </span>
                  </span>
                  {canEdit ? (
                    <span className={styles.rowControl}>
                      <Button
                        variant="ghost"
                        size={28}
                        onClick={() => {
                          setTeamMembership(client, team, user.id, false);
                          showToast(`Removed ${user.displayName} from ${team.name}`);
                        }}
                      >
                        Remove
                      </Button>
                    </span>
                  ) : null}
                </SettingsCustomRow>
              ))
            )}
          </SettingsCard>
        </SettingsSection>

        <SettingsSection
          id="team-statuses"
          title="Issue statuses"
          description={`${states.length} statuses across ${byCategory.length} categories, carrying ${issues.length} ${issues.length === 1 ? "issue" : "issues"}.`}
        >
          {byCategory.map((group) => (
            <SettingsCard key={group.category}>
              <SettingsCustomRow>
                <span className={styles.categoryTitle}>
                  {CATEGORY_LABEL[group.category]}
                </span>
              </SettingsCustomRow>
              {group.items.map((state) => {
                const count = issues.filter((issue) => issue.stateId === state.id).length;
                return (
                  <SettingsCustomRow key={state.id}>
                    <span className={styles.rowText}>
                      <span className={styles.rowLabel}>
                        <span
                          className={styles.dot}
                          style={{
                            background: state.color,
                            display: "inline-block",
                            marginRight: 8,
                            verticalAlign: -1,
                          }}
                          aria-hidden="true"
                        />
                        {state.name}
                      </span>
                      <span className={styles.rowDescription}>
                        {state.description ??
                          `${CATEGORY_LABEL[state.category]} category · position ${state.position + 1}`}
                      </span>
                    </span>
                    <span className={styles.rowControl}>
                      <span className={styles.count}>{count}</span>
                    </span>
                  </SettingsCustomRow>
                );
              })}
            </SettingsCard>
          ))}
        </SettingsSection>

        <SettingsSection
          id="team-projects"
          title="Projects"
          description="Projects this team contributes to."
        >
          <SettingsCard
            footer={
              <>
                <span className={styles.fieldHint}>
                  {projects.length} {projects.length === 1 ? "project" : "projects"}
                </span>
                <Link href={`/${workspace}/team/${team.key}/projects/all`}>
                  <Button variant="secondary" size={32}>
                    Open team projects
                  </Button>
                </Link>
              </>
            }
          >
            {projects.length === 0 ? (
              <SettingsEmptyRow>
                This team is not attached to any project yet.
              </SettingsEmptyRow>
            ) : (
              projects.map((project) => (
                <SettingsCustomRow key={project.id}>
                  <span className={styles.rowText}>
                    <span className={styles.rowLabel}>{project.name}</span>
                    <span className={styles.rowDescription}>
                      {project.summary ?? `Status: ${PROJECT_STATUS_LABEL[project.statusCategory] ?? project.statusCategory}`}
                    </span>
                  </span>
                  <span className={styles.rowControl}>
                    <span className={styles.pillTag}>{PROJECT_STATUS_LABEL[project.statusCategory] ?? project.statusCategory}</span>
                  </span>
                </SettingsCustomRow>
              ))
            )}
          </SettingsCard>
        </SettingsSection>

        {canDelete ? (
          <SettingsSection id="team-delete" title="Delete team">
            <SettingsCard>
              <SettingsRow
                label="Delete this team"
                description="Deletes the team with all of its issues, and the projects that belong only to this team. It can't be undone."
                control={
                  <Button
                    variant="secondary"
                    size={32}
                    onClick={() => {
                      setDeleteConfirm("");
                      setDeleteOpen(true);
                    }}
                  >
                    Delete team…
                  </Button>
                }
              />
            </SettingsCard>
          </SettingsSection>
        ) : null}
      </SettingsSections>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen} width={480} label="Delete team">
        <div className={styles.dialogHeader}>
          <span className={styles.dialogTitle}>Delete {team.name}?</span>
        </div>
        {impact !== null ? (
          <div className={styles.dialogBody}>
            <span className={styles.fieldHint}>
              This permanently deletes {impact.issues} {impact.issues === 1 ? "issue" : "issues"}
              {impact.deletedProjects.length > 0
                ? ` and ${impact.deletedProjects.length} ${impact.deletedProjects.length === 1 ? "project" : "projects"} (${impact.deletedProjects.join(", ")})`
                : ""}
              , along with the team&apos;s statuses, cycles, labels and documents. It can&apos;t be undone.
            </span>
            {impact.sharedProjects.length > 0 ? (
              <span className={styles.fieldHint}>
                Kept, because other teams share {impact.sharedProjects.length === 1 ? "it" : "them"}:{" "}
                {impact.sharedProjects.join(", ")}. This team is removed from{" "}
                {impact.sharedProjects.length === 1 ? "it" : "them"}.
              </span>
            ) : null}
            <Input
              inputSize="sm"
              aria-label="Team identifier"
              placeholder={`Type ${team.key} to confirm`}
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") confirmDelete();
              }}
            />
          </div>
        ) : null}
        <div className={styles.dialogFooter}>
          <Button variant="secondary" size={32} onClick={() => setDeleteOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size={32}
            disabled={deleteConfirm.trim().toUpperCase() !== team.key.toUpperCase()}
            onClick={confirmDelete}
          >
            Delete team
          </Button>
        </div>
      </Dialog>
    </>
  );
});
