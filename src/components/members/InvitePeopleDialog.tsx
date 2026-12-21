"use client";

/**
 * "Invite people" — opened from the workspace menu, the sidebar's Try section
 * and the Members page (MASTER_PROMPT.md §17.2 "email invite (role + teams)").
 *
 * What is real here: the pending-invite row is written through the
 * local-first engine (Invite model) and shows up in the Members directory
 * immediately. No mail provider is configured, so after sending, the dialog
 * shows a shareable accept link (POST /api/invites/:id/link) for the admin to
 * pass on. Opening it - or simply signing up with the invited address -
 * creates the account with the invited role and marks the invite accepted.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { observer } from "mobx-react-lite";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useSyncClient } from "@/lib/data/DataProvider";
import { CURRENT_USER_ID } from "@/lib/issues/viewPrefs";
import { fetchInviteLink } from "@/lib/invites/inviteLink";
import { copyToClipboard } from "@/lib/toast";
import type { InviteData, WorkspaceRole } from "@/lib/data/types";
import styles from "@/components/workspace/directory.module.css";

const OPEN_EVENT = "linear:invite-people:open";

/** Roles offered when inviting (Members page reuses the labels). */
export const ROLE_OPTIONS: { value: WorkspaceRole; label: string }[] = [
  { value: "admin", label: "Admin" },
  { value: "member", label: "Member" },
  { value: "guest", label: "Guest" },
];

export const ROLE_LABEL: Record<WorkspaceRole, string> = {
  admin: "Admin",
  member: "Member",
  guest: "Guest",
};

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Ask the mounted <InvitePeopleDialogHost/> to open. */
export function openInviteDialog(): void {
  if (typeof window === "undefined") return; // SSR guard
  window.dispatchEvent(new CustomEvent(OPEN_EVENT));
}

function newId(): string {
  const c = typeof globalThis.crypto !== "undefined" ? globalThis.crypto : undefined;
  if (c !== undefined && typeof c.randomUUID === "function") return c.randomUUID();
  return `invite-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const InvitePeopleDialogHost = observer(function InvitePeopleDialogHost(): JSX.Element {
  const client = useSyncClient();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<WorkspaceRole>("member");
  const [submitted, setSubmitted] = useState(false);
  // Set once the invite has been sent: the dialog then shows the shareable link instead of the form.
  const [sent, setSent] = useState<{ id: string; email: string } | null>(null);
  const [link, setLink] = useState<{ state: "loading" | "ready" | "error"; url: string; message: string }>({
    state: "loading",
    url: "",
    message: "",
  });

  const reset = useCallback(() => {
    setEmail("");
    setRole("member");
    setSubmitted(false);
    setSent(null);
    setLink({ state: "loading", url: "", message: "" });
  }, []);

  const loadLink = useCallback((inviteId: string, attempts: number): void => {
    setLink({ state: "loading", url: "", message: "" });
    fetchInviteLink(inviteId, attempts).then(
      (url) => setLink({ state: "ready", url, message: "" }),
      (err: unknown) =>
        setLink({
          state: "error",
          url: "",
          message: err instanceof Error ? err.message : "Could not create an invite link.",
        }),
    );
  }, []);

  useEffect(() => {
    const onOpen = (): void => {
      reset();
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, [reset]);

  const value = email.trim().toLowerCase();
  const alreadyMember = client.store
    .all("User")
    .some((u) => u.email.toLowerCase() === value);
  const alreadyInvited = client.store
    .all("Invite")
    .some((i) => i.status === "pending" && i.email.toLowerCase() === value);

  const error =
    value === ""
      ? "Enter an email address."
      : !EMAIL_SHAPE.test(value)
        ? "That does not look like an email address."
        : alreadyMember
          ? "That address is already a member of this workspace."
          : alreadyInvited
            ? "An invite is already pending for that address."
            : null;

  const submit = (): void => {
    setSubmitted(true);
    if (error !== null) return;
    const invite: InviteData = {
      id: newId(),
      email: value,
      role,
      invitedById: CURRENT_USER_ID,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    try {
      client.queue.enqueue(
        "create",
        "Invite",
        invite.id,
        invite as unknown as Record<string, unknown>,
      );
    } catch {
      return; // the permission pre-flight already told the user why
    }
    setSent({ id: invite.id, email: invite.email });
    loadLink(invite.id, 8);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen} width={480} label="Invite people">
      {sent !== null ? (
        <>
          <div className={styles.dialogHeader}>
            <span className={styles.dialogTitle}>Invite created</span>
            <span className={styles.dialogSub}>
              No email is sent from here. Share this link with {sent.email}, or just ask them to
              sign up with that address and they will join automatically.
            </span>
          </div>
          <div className={styles.dialogBody}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="invite-link">
                Invite link
              </label>
              <div className={styles.fieldRow}>
                <div className={`${styles.field} ${styles.grow}`}>
                  <Input
                    id="invite-link"
                    inputSize="sm"
                    readOnly
                    spellCheck={false}
                    value={
                      link.state === "ready"
                        ? link.url
                        : link.state === "loading"
                          ? "Creating link…"
                          : ""
                    }
                    onFocus={(e) => e.currentTarget.select()}
                  />
                </div>
                <Button
                  variant="primary"
                  size={32}
                  disabled={link.state !== "ready"}
                  onClick={() => void copyToClipboard(link.url, "Copied invite link")}
                >
                  Copy link
                </Button>
              </div>
              {link.state === "error" ? (
                <span className={styles.error}>
                  {link.message}{" "}
                  <Button variant="ghost" size={24} onClick={() => loadLink(sent.id, 3)}>
                    Try again
                  </Button>
                </span>
              ) : (
                <span className={styles.hint}>
                  The link works for 7 days and for one person. You can copy a fresh one any time
                  from Members, under Pending invites.
                </span>
              )}
            </div>
          </div>
          <div className={styles.dialogFooter}>
            <Button variant="secondary" size={32} onClick={reset}>
              Invite another
            </Button>
            <Button variant="primary" size={32} onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        </>
      ) : (
        <>
      <div className={styles.dialogHeader}>
        <span className={styles.dialogTitle}>Invite people</span>
        <span className={styles.dialogSub}>
          Invited people join this workspace with the role you pick. They appear
          in Members as pending until they accept.
        </span>
      </div>

      <form
        className={styles.dialogBody}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className={styles.fieldRow}>
          <div className={`${styles.field} ${styles.grow}`}>
            <label className={styles.label} htmlFor="invite-email">
              Email address
            </label>
            <Input
              id="invite-email"
              inputSize="sm"
              type="email"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.currentTarget.value)}
            />
          </div>
          <div className={`${styles.field} ${styles.fieldNarrow}`}>
            <span className={styles.label}>Role</span>
            <Select
              label="Invite role"
              value={role}
              onValueChange={(v) => setRole(v as WorkspaceRole)}
              options={ROLE_OPTIONS}
            />
          </div>
        </div>
        {submitted && error !== null ? (
          <span className={styles.error}>{error}</span>
        ) : (
          <span className={styles.hint}>
            Admins manage workspace settings and billing · Members work across
            every team they join · Guests only see the teams they are added to.
          </span>
        )}
      </form>

      <div className={styles.dialogFooter}>
        <span className={styles.footerNote}>
          You get a link to share. No email is sent.
        </span>
        <Button variant="secondary" size={32} onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button variant="primary" size={32} onClick={submit} disabled={error !== null}>
          Send invite
        </Button>
      </div>
        </>
      )}
    </Dialog>
  );
});
