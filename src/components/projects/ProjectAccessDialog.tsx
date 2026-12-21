"use client";

/**
 * A project's people with their project roles (backend Phase 19): Project manager, Project member,
 * Project viewer, or a custom project role. Being on a project is what lets a member see it, so this
 * list is the project's access list. Admins and the project's managers can add people, change a
 * role or remove someone; the server enforces that - this only decides which controls to offer.
 */

import * as React from "react";
import { observer } from "mobx-react-lite";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { AccessApiError, accessApi, type ProjectPerson, type ProjectRole } from "@/lib/admin/accessApi";
import { useAuth } from "@/lib/auth/AuthContext";
import { useStore } from "@/lib/data/DataProvider";
import { showToast } from "@/lib/toast";
import css from "./dialogs.module.css";

const CHOOSE = "__choose__";

export const ProjectAccessDialog = observer(function ProjectAccessDialog({
  open,
  onOpenChange,
  projectId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
}) {
  const store = useStore();
  const { can, canInProject } = useAuth();
  const [people, setPeople] = React.useState<ProjectPerson[] | null>(null);
  const [roles, setRoles] = React.useState<ProjectRole[]>([]);
  const [error, setError] = React.useState("");
  const [newUserId, setNewUserId] = React.useState(CHOOSE);
  const [newRoleId, setNewRoleId] = React.useState(CHOOSE);
  const [busy, setBusy] = React.useState(false);

  const canManage = can("admin:users:manage") || canInProject("project:people:manage", projectId);
  const project = store.get("Project", projectId);
  // Re-read when the member list changes through sync - someone may have just added a person.
  const memberKey = (project?.memberIds ?? []).join(",");

  const reload = React.useCallback(async () => {
    try {
      const [nextPeople, nextRoles] = await Promise.all([accessApi.projectPeople(projectId), accessApi.projectRoles()]);
      setPeople(nextPeople);
      setRoles(nextRoles);
      setNewRoleId((current) =>
        current === CHOOSE ? (nextRoles.find((r) => r.name === "Project member")?.id ?? nextRoles[0]?.id ?? CHOOSE) : current,
      );
      setError("");
    } catch (err) {
      setError(err instanceof AccessApiError ? err.message : "Couldn't load this project's people.");
    }
  }, [projectId]);

  React.useEffect(() => {
    if (open) void reload();
  }, [open, reload, memberKey]);

  const run = async (action: () => Promise<ProjectPerson[]>, done: string) => {
    setBusy(true);
    try {
      setPeople(await action());
      showToast(done);
    } catch (err) {
      showToast(err instanceof AccessApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const onProject = new Set((people ?? []).map((p) => p.userId));
  const candidates = store
    .all("User")
    .filter((u) => !onProject.has(u.id))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const nameOf = (userId: string) => store.get("User", userId)?.displayName ?? "Former member";

  return (
    <Dialog open={open} onOpenChange={onOpenChange} width={520} label="Project people">
      <div className={css.dialog}>
        <div className={css.header}>
          <span className={css.title}>People on {project?.name ?? "this project"}</span>
        </div>

        <div className={css.body}>
          {error !== "" ? <span className={css.fieldLabel}>{error}</span> : null}
          {people === null && error === "" ? <span className={css.fieldLabel}>Loading people…</span> : null}
          {people !== null && people.length === 0 ? (
            <span className={css.fieldLabel}>Nobody is on this project yet. Only admins can see it until someone is added.</span>
          ) : null}

          {(people ?? [])
            .slice()
            .sort((a, b) => nameOf(a.userId).localeCompare(nameOf(b.userId)))
            .map((person) => {
              const user = store.get("User", person.userId);
              return (
                <div key={person.userId} className={css.teamRow} style={{ gap: 8 }}>
                  <Avatar initials={user?.initials ?? "?"} color={user?.avatarColor} size={22} src={user?.avatarUrl} />
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{nameOf(person.userId)}</span>
                  {canManage ? (
                    <>
                      <Select
                        label={`Role for ${nameOf(person.userId)}`}
                        value={person.roleId}
                        disabled={busy}
                        onValueChange={(roleId) =>
                          void run(
                            () => accessApi.setProjectPerson(projectId, person.userId, roleId),
                            `${nameOf(person.userId)} is now ${roles.find((r) => r.id === roleId)?.name ?? "updated"}`,
                          )
                        }
                        options={roles.map((r) => ({ value: r.id, label: r.name }))}
                      />
                      <Button
                        size={24}
                        disabled={busy}
                        onClick={() =>
                          void run(() => accessApi.removeProjectPerson(projectId, person.userId), `Removed ${nameOf(person.userId)} from the project`)
                        }
                      >
                        Remove
                      </Button>
                    </>
                  ) : (
                    <span className={css.fieldLabel}>{person.roleName}</span>
                  )}
                </div>
              );
            })}

          {/* Rendered only once people and roles are loaded: a Select mounted before its options
              exist does not show the label of a value chosen for it later. */}
          {canManage && people !== null && roles.length > 0 && candidates.length > 0 ? (
            <div className={css.teamRow} style={{ gap: 8, marginTop: 4 }}>
              <Select
                label="Person to add"
                value={newUserId}
                onValueChange={setNewUserId}
                options={[{ value: CHOOSE, label: "Add a person…" }, ...candidates.map((u) => ({ value: u.id, label: u.displayName }))]}
              />
              <Select
                label="Their project role"
                value={newRoleId}
                onValueChange={setNewRoleId}
                options={roles.map((r) => ({ value: r.id, label: r.name }))}
              />
              <Button
                variant="primary"
                size={28}
                disabled={busy || newUserId === CHOOSE || newRoleId === CHOOSE}
                onClick={() => {
                  const who = nameOf(newUserId);
                  const userId = newUserId;
                  setNewUserId(CHOOSE);
                  void run(() => accessApi.setProjectPerson(projectId, userId, newRoleId), `Added ${who}`);
                }}
              >
                Add
              </Button>
            </div>
          ) : null}
        </div>

        <div className={css.footer}>
          <Button variant="ghost" size={28} onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      </div>
    </Dialog>
  );
});
