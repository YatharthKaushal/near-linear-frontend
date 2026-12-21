"use client";

/**
 * `/:ws/members` — the workspace member directory behind the sidebar's
 * More → Members row (MASTER_PROMPT.md §5 popover, §17.2 roles + invites).
 *
 * Everything on this page is store-backed and every action is a real
 * mutation through the local-first engine:
 *   · the member list is the User pool (avatar, name, email, role, joined)
 *   · "Invite people" writes a pending Invite row
 *   · "Change role" updates User.role
 *   · "Remove from workspace" deletes the User row, drops them from every
 *     team's member list and unassigns their issues (no orphan references)
 *
 * `?member=<id>` focuses one row: the command palette's Users group routes
 * here, so picking a person scrolls their row into view, rings it and moves
 * keyboard focus onto it (§13 — the directory is the member profile view).
 */

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { useSearchParams } from "next/navigation";
import { observer } from "mobx-react-lite";
import { Icon } from "@/components/icons/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Toggle } from "@/components/ui/Toggle";
import { Menu, type MenuItem } from "@/components/ui/Menu";
import { Header } from "@/components/shell/Header";
import { adminApi, AdminApiError, type AdminMember } from "@/lib/admin/adminApi";
import { useAuth } from "@/lib/auth/AuthContext";
import { useSyncClient } from "@/lib/data/DataProvider";
import { CURRENT_USER_ID } from "@/lib/issues/viewPrefs";
import { fetchInviteLink } from "@/lib/invites/inviteLink";
import { copyToClipboard, showToast } from "@/lib/toast";
import { isTeamMember, setTeamMembership } from "@/lib/workspace/teams";
import type { UserData, WorkspaceRole } from "@/lib/data/types";
import {
  ROLE_LABEL,
  ROLE_OPTIONS,
  openInviteDialog,
} from "./InvitePeopleDialog";
import styles from "@/components/workspace/directory.module.css";

/** "Jul 1, 2026" — the date idiom the rest of the app uses for absolute dates. */
function formatJoined(iso: string | undefined): string {
  if (iso === undefined) return "—";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "—";
  return new Date(t).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function roleOf(user: UserData): WorkspaceRole {
  return user.role ?? "member";
}

export const MembersView = observer(function MembersView(): JSX.Element {
  const client = useSyncClient();
  const store = client.store;
  const { can } = useAuth();
  const [removing, setRemoving] = useState<UserData | null>(null);

  // Phase 11, task 7 — pending workspace-membership approvals. Not a wire model (WorkspaceMembership
  // is server-internal), so this is a plain REST fetch rather than a store read, and only fetched
  // at all for someone who can actually act on it.
  const canApprove = can("admin:users:manage");

  // Phase 19 - whether members only see the projects and teams they were put on. A workspace
  // setting an admin flips once project people are assigned (off = everyone sees everything).
  const [projectAccessEnforced, setProjectAccessEnforced] = useState<boolean | null>(null);
  useEffect(() => {
    if (!canApprove) return;
    adminApi.getSettings().then(
      (s) => setProjectAccessEnforced(s.projectAccessEnforced),
      () => setProjectAccessEnforced(null),
    );
  }, [canApprove]);
  const changeProjectAccess = async (next: boolean): Promise<void> => {
    if (
      next &&
      !window.confirm(
        "Turn on project-level access? Members will only see the projects they hold a project role on and the teams they belong to. Admins still see everything. Assign people to projects first.",
      )
    ) {
      return;
    }
    try {
      await adminApi.updateSettings({ projectAccessEnforced: next });
      setProjectAccessEnforced(next);
      showToast(next ? "Project-level access is on" : "Project-level access is off");
    } catch (error) {
      showToast(error instanceof AdminApiError ? error.message : "Couldn't change the setting.");
    }
  };
  const [pendingMembers, setPendingMembers] = useState<AdminMember[] | null>(null);
  const [deactivatedMembers, setDeactivatedMembers] = useState<AdminMember[] | null>(null);
  const [deactivating, setDeactivating] = useState<UserData | null>(null);
  const [busy, setBusy] = useState(false);

  const reloadPending = useCallback(async () => {
    if (!canApprove) return;
    const [waiting, deactivated] = await Promise.all([
      adminApi.listPendingMembers("pending"),
      adminApi.listPendingMembers("removed"),
    ]);
    setPendingMembers(waiting);
    setDeactivatedMembers(deactivated);
  }, [canApprove]);

  const setActive = async (userId: string, name: string, active: boolean): Promise<void> => {
    setBusy(true);
    try {
      if (active) await adminApi.reactivateMember(userId);
      else await adminApi.deactivateMember(userId);
      showToast(
        active
          ? `${name} is active again, with the access they had before`
          : `Deactivated ${name}. They're signed out and can't get in until reactivated.`,
      );
      setDeactivating(null);
      await reloadPending();
    } catch (err) {
      showToast(err instanceof AdminApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void reloadPending();
  }, [reloadPending]);

  const approve = async (member: AdminMember) => {
    try {
      await adminApi.approveMember(member.userId);
      showToast(`Approved ${member.user?.displayName ?? member.userId}`);
      await reloadPending();
    } catch (err) {
      showToast(err instanceof AdminApiError ? err.message : "Something went wrong.");
    }
  };

  const reject = async (member: AdminMember) => {
    try {
      await adminApi.rejectMember(member.userId);
      showToast(`Rejected ${member.user?.displayName ?? member.userId}`);
      await reloadPending();
    } catch (err) {
      showToast(err instanceof AdminApiError ? err.message : "Something went wrong.");
    }
  };

  // `?member=<id>` — the row the command palette asked us to focus.
  const searchParams = useSearchParams();
  const focusId = searchParams.get("member");
  const focusRef = useRef<HTMLDivElement>(null);
  const focusedFor = useRef<string | null>(null);

  useEffect(() => {
    if (focusId === null) {
      focusedFor.current = null;
      return;
    }
    // Once per id: the row is only scrolled to when the request changes, so
    // an unrelated re-render never yanks the page around.
    if (focusedFor.current === focusId) return;
    const el = focusRef.current;
    if (el === null) return; // pool still hydrating — the next render retries
    focusedFor.current = focusId;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.focus({ preventScroll: true });
  });

  // People still waiting for approval are listed under Pending approvals, and deactivated people
  // under Deactivated; neither is a member right now.
  const hiddenIds = new Set([
    ...(pendingMembers ?? []).map((member) => member.userId),
    ...(deactivatedMembers ?? []).map((member) => member.userId),
  ]);
  const members = store
    .all("User")
    .filter((user) => !hiddenIds.has(user.id))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const invites = store
    .all("Invite")
    .filter((invite) => invite.status === "pending")
    .sort((a, b) => a.email.localeCompare(b.email));

  const changeRole = async (user: UserData, role: WorkspaceRole): Promise<void> => {
    if (roleOf(user) === role) return;
    try {
      await adminApi.setMemberRole(user.id, role);
      showToast(`${user.displayName} is now ${ROLE_LABEL[role].toLowerCase()}`);
    } catch (err) {
      showToast(err instanceof AdminApiError ? err.message : "Something went wrong.");
    }
  };

  const removeMember = (user: UserData): void => {
    // Drop them from every team they belong to…
    for (const team of store.all("Team")) {
      if (team.memberIds !== undefined && team.memberIds.includes(user.id)) {
        client.queue.enqueue("update", "Team", team.id, {
          memberIds: team.memberIds.filter((id) => id !== user.id),
        });
      }
    }
    // …and unassign their issues, so no row points at a missing user.
    for (const issue of store.all("Issue")) {
      if (issue.assigneeId === user.id) {
        client.queue.enqueue("update", "Issue", issue.id, { assigneeId: null });
      }
    }
    client.queue.enqueue("delete", "User", user.id);
    setRemoving(null);
    showToast(`Removed ${user.displayName} from the workspace`);
  };

  // Team membership drives each person's sidebar ("Your teams"), and until now only the person
  // themself could change it. Admins with team:manage can place anyone on a team from here.
  const canManageTeams = can("team:manage");
  const teamItems = (user: UserData): MenuItem[] =>
    store
      .all("Team")
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((team) => ({
        label: `${team.name} (${team.key})`,
        checked: isTeamMember(team, user.id),
        // A team with no member list means "everyone" (pre-v4 rows); leave those alone.
        disabled: team.memberIds === undefined,
        closeOnSelect: false,
        onSelect: () => {
          const joining = !isTeamMember(team, user.id);
          setTeamMembership(client, team, user.id, joining);
          showToast(
            joining
              ? `Added ${user.displayName} to ${team.name}`
              : `Removed ${user.displayName} from ${team.name}`,
          );
        },
      }));

  const menuFor = (user: UserData): MenuItem[] => {
    const isSelf = user.id === CURRENT_USER_ID;
    return [
      ...(canManageTeams && store.all("Team").length > 0
        ? [{ label: "Teams", submenu: teamItems(user) } satisfies MenuItem]
        : []),
      {
        label: "Change role",
        submenu: ROLE_OPTIONS.map((option) => ({
          label: option.label,
          checked: roleOf(user) === option.value,
          onSelect: () => void changeRole(user, option.value),
        })),
      },
      { type: "separator" },
      {
        label: isSelf ? "Deactivate (that's you)" : "Deactivate",
        disabled: isSelf || !canApprove,
        onSelect: () => setDeactivating(user),
      },
      {
        label: isSelf ? "Remove from workspace (that's you)" : "Remove from workspace",
        disabled: isSelf,
        onSelect: () => setRemoving(user),
      },
    ];
  };

  const copyInviteLink = (id: string, email: string): void => {
    fetchInviteLink(id).then(
      (url) => void copyToClipboard(url, `Copied invite link for ${email}`),
      (err: unknown) =>
        showToast(err instanceof Error ? err.message : "Could not create an invite link."),
    );
  };

  const revokeInvite = (id: string, email: string): void => {
    client.queue.enqueue("delete", "Invite", id);
    showToast(`Revoked the invite for ${email}`);
  };

  return (
    <>
      <Header
        title="Members"
        right={
          <Button variant="primary" size={28} onClick={openInviteDialog}>
            Invite people
          </Button>
        }
      />

      <div className={styles.scroller} tabIndex={0} data-scroll-container="true">
        <div className={styles.page}>
          <p className={styles.lead}>
            Everyone with access to this workspace. Roles decide what a person
            can change: admins manage workspace settings, members work across
            the teams they join, guests only see the teams they are added to.
          </p>

          {canApprove && projectAccessEnforced !== null ? (
            <div className={styles.table} role="table" aria-label="Project-level access">
              <div className={styles.row} role="row">
                <span className={styles.cellMain} role="cell">
                  <span className={styles.stack}>
                    <span className={styles.name}>Project-level access</span>
                    <span className={styles.sub}>
                      Members only see the projects they are on and the teams they belong to. Admins see everything.
                    </span>
                  </span>
                </span>
                <span className={styles.approvalActions}>
                  <Toggle
                    checked={projectAccessEnforced}
                    onChange={(next) => void changeProjectAccess(next)}
                    aria-label="Restrict members to their projects and teams"
                  />
                </span>
              </div>
            </div>
          ) : null}

          {canApprove && pendingMembers !== null && pendingMembers.length > 0 ? (
            <>
              <div className={styles.sectionTitle}>
                Pending approvals <span className={styles.count}>{pendingMembers.length}</span>
              </div>
              <div className={styles.table} role="table" aria-label="Pending approvals">
                {pendingMembers.map((member) => (
                  <div className={styles.row} key={member.userId} role="row">
                    <span className={styles.cellMain} role="cell">
                      <Avatar
                        initials={member.user?.initials ?? "?"}
                        color={member.user?.avatarColor ?? "#8a8f98"}
                        size={24}
                      />
                      <span className={styles.stack}>
                        <span className={styles.name}>{member.user?.displayName ?? member.userId}</span>
                        <span className={styles.sub}>{member.user?.email ?? "Unknown email"}</span>
                      </span>
                    </span>
                    <span className={styles.cellWide} role="cell">
                      <span className={styles.chipPending}>Awaiting approval</span>
                    </span>
                    <span className={styles.cellDate} role="cell" />
                    <span className={styles.approvalActions}>
                      <Button variant="secondary" size={28} onClick={() => void approve(member)}>
                        Approve
                      </Button>
                      <Button variant="ghost" size={28} onClick={() => void reject(member)}>
                        Reject
                      </Button>
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : null}

          {canApprove && deactivatedMembers !== null && deactivatedMembers.length > 0 ? (
            <>
              <div className={styles.sectionTitle}>
                Deactivated <span className={styles.count}>{deactivatedMembers.length}</span>
              </div>
              <div className={styles.table} role="table" aria-label="Deactivated members">
                {deactivatedMembers.map((member) => {
                  const name = member.user?.displayName ?? member.user?.email ?? member.userId;
                  return (
                    <div className={styles.row} key={member.userId} role="row">
                      <span className={styles.cellMain} role="cell">
                        <Avatar
                          initials={member.user?.initials ?? "?"}
                          color={member.user?.avatarColor ?? "#8a8f98"}
                          size={24}
                        />
                        <span className={styles.stack}>
                          <span className={styles.name}>{name}</span>
                          <span className={styles.sub}>{member.user?.email ?? ""}</span>
                        </span>
                      </span>
                      <span className={styles.cellWide} role="cell">
                        <span className={styles.chipPending}>Deactivated</span>
                      </span>
                      <span className={styles.cellDate} role="cell" />
                      <span className={styles.approvalActions}>
                        <Button
                          variant="secondary"
                          size={28}
                          disabled={busy}
                          onClick={() => void setActive(member.userId, name, true)}
                        >
                          Reactivate
                        </Button>
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          ) : null}

          <div className={styles.sectionTitle}>
            Members <span className={styles.count}>{members.length}</span>
          </div>
          <div className={styles.table} role="table" aria-label="Workspace members">
            <div className={styles.headRow} role="row">
              <span className={styles.cellMain} role="columnheader">
                Name
              </span>
              <span className={styles.cellWide} role="columnheader">
                Role
              </span>
              <span className={styles.cellDate} role="columnheader">
                Joined
              </span>
              <span className={styles.menuSlot} aria-hidden="true" />
            </div>

            {members.length === 0 ? (
              /* Only reachable before the pool hydrates or if every member
                 row is gone — never a bare header row with nothing under it. */
              <div className={styles.row} role="row">
                <span className={styles.cellMain} role="cell">
                  <span className={styles.stack}>
                    <span className={styles.name}>No members yet</span>
                    <span className={styles.sub}>
                      Invite the people you work with to get started.
                    </span>
                  </span>
                </span>
              </div>
            ) : null}

            {members.map((user) => (
              <div
                className={styles.row}
                key={user.id}
                role="row"
                ref={user.id === focusId ? focusRef : undefined}
                tabIndex={user.id === focusId ? -1 : undefined}
                data-focused={user.id === focusId ? "true" : undefined}
              >
                <span className={styles.cellMain} role="cell">
                  <Avatar
                    initials={user.initials}
                    color={user.avatarColor}
                    size={24}
                    src={user.avatarUrl}
                  />
                  <span className={styles.stack}>
                    <span className={styles.name}>
                      {user.displayName}
                      {user.id === CURRENT_USER_ID ? (
                        <span className={styles.pill}>You</span>
                      ) : null}
                    </span>
                    <span className={styles.sub}>{user.email}</span>
                  </span>
                </span>
                <span className={styles.cellWide} role="cell">
                  <span className={styles.chip}>{ROLE_LABEL[roleOf(user)]}</span>
                </span>
                <span className={styles.cellDate} role="cell">
                  {formatJoined(user.joinedAt)}
                </span>
                <span className={styles.menuSlot}>
                  <Menu
                    align="end"
                    items={menuFor(user)}
                    trigger={
                      <button
                        type="button"
                        className={styles.iconBtn}
                        aria-label={`Member options: ${user.displayName}`}
                      >
                        <Icon name="More" size={14} />
                      </button>
                    }
                  />
                </span>
              </div>
            ))}
          </div>

          {invites.length > 0 ? (
            <>
              <div className={styles.sectionTitle}>
                Pending invites <span className={styles.count}>{invites.length}</span>
              </div>
              <div className={styles.table} role="table" aria-label="Pending invites">
                {invites.map((invite) => (
                  <div className={styles.row} key={invite.id} role="row">
                    <span className={styles.cellMain} role="cell">
                      <Avatar initials={invite.email.slice(0, 2).toUpperCase()} size={24} />
                      <span className={styles.stack}>
                        <span className={styles.name}>{invite.email}</span>
                        <span className={styles.sub}>
                          Invited by{" "}
                          {store.get("User", invite.invitedById)?.displayName ??
                            "a workspace admin"}
                        </span>
                      </span>
                    </span>
                    <span className={styles.cellWide} role="cell">
                      <span className={styles.chip}>{ROLE_LABEL[invite.role]}</span>
                    </span>
                    <span className={styles.cellDate} role="cell">
                      <span className={styles.chipPending}>Pending</span>
                    </span>
                    <span className={styles.menuSlot}>
                      <Menu
                        align="end"
                        items={[
                          {
                            label: "Copy invite link",
                            onSelect: () => copyInviteLink(invite.id, invite.email),
                          },
                          {
                            label: "Revoke invite",
                            onSelect: () => revokeInvite(invite.id, invite.email),
                          },
                        ]}
                        trigger={
                          <button
                            type="button"
                            className={styles.iconBtn}
                            aria-label={`Invite options: ${invite.email}`}
                          >
                            <Icon name="More" size={14} />
                          </button>
                        }
                      />
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </div>
      </div>

      <Dialog
        open={removing !== null}
        onOpenChange={(next) => {
          if (!next) setRemoving(null);
        }}
        width={440}
        label="Remove member"
      >
        <div className={styles.dialogHeader}>
          <span className={styles.dialogTitle}>
            Remove {removing?.displayName ?? "member"}?
          </span>
        </div>
        <div className={styles.dialogBody}>
          <span className={styles.dialogSub}>
            {removing?.email} loses access to this workspace. They are dropped
            from every team and their assigned issues become unassigned. Issues
            and comments they created are kept.
          </span>
        </div>
        <div className={styles.dialogFooter}>
          <Button variant="secondary" size={32} onClick={() => setRemoving(null)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size={32}
            onClick={() => {
              if (removing !== null) removeMember(removing);
            }}
          >
            Remove
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={deactivating !== null}
        onOpenChange={(next) => {
          if (!next) setDeactivating(null);
        }}
        width={440}
        label="Deactivate member"
      >
        <div className={styles.dialogHeader}>
          <span className={styles.dialogTitle}>
            Deactivate {deactivating?.displayName ?? "member"}?
          </span>
        </div>
        <div className={styles.dialogBody}>
          <span className={styles.dialogSub}>
            {deactivating?.email} is signed out everywhere and can&apos;t get in until you
            reactivate them. Their roles, teams, projects and work are kept. Removing deletes
            the account for good.
          </span>
        </div>
        <div className={styles.dialogFooter}>
          <Button variant="secondary" size={32} onClick={() => setDeactivating(null)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size={32}
            disabled={busy}
            onClick={() => {
              if (deactivating !== null) void setActive(deactivating.id, deactivating.displayName, false);
            }}
          >
            Deactivate
          </Button>
        </div>
      </Dialog>
    </>
  );
});
