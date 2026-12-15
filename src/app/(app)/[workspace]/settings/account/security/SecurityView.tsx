"use client";

import { useCallback, useEffect, useState } from "react";
import { McpAccess } from "./McpAccess";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import {
  SettingsCard,
  SettingsPageHeader,
  SettingsRow,
  SettingsSection,
  SettingsSections,
} from "@/components/settings/SettingsPage";
import { apiFetch, useAuth } from "@/lib/auth/AuthContext";
import styles from "@/components/settings/settings.module.css";

/**
 * Settings → Account → Security & access (docs/IMPLEMENTATION_PLAN.md Phase 4, task 7): real
 * sessions from GET /auth/sessions, per-row revoke via DELETE /auth/sessions/:id, "Log out all
 * other devices" / "Log out everywhere" via POST /auth/logout-all.
 */

interface SessionSummary {
  id: string;
  deviceLabel: string;
  ip?: string;
  createdAt: string;
  lastUsedAt: string;
  isCurrent: boolean;
}

function relative(iso: string): string {
  const delta = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(delta / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export function SecurityView() {
  const router = useRouter();
  const { user, logout, logoutAllDevices } = useAuth();
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadSessions = useCallback(async () => {
    const res = await apiFetch("/auth/sessions");
    if (!res.ok) {
      setError("Could not load sessions.");
      return;
    }
    const body = await res.json();
    setSessions(body.data as SessionSummary[]);
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const revoke = async (id: string) => {
    setBusyId(id);
    setError("");
    try {
      const res = await apiFetch(`/auth/sessions/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      await loadSessions();
    } catch {
      setError("Could not revoke that session.");
    } finally {
      setBusyId(null);
    }
  };

  const revokeOtherDevices = async () => {
    setError("");
    try {
      await logoutAllDevices(true);
      await loadSessions();
    } catch {
      setError("Could not log out other devices.");
    }
  };

  const revokeEverywhere = async () => {
    setError("");
    try {
      await logoutAllDevices(false);
      router.push("/login");
    } catch {
      setError("Could not log out everywhere.");
    }
  };

  const signOut = async () => {
    await logout();
    router.push("/login");
  };

  const otherSessions = sessions?.filter((s) => !s.isCurrent) ?? [];
  const currentSession = sessions?.find((s) => s.isCurrent);

  return (
    <>
      <SettingsPageHeader
        title="Security & access"
        description="Sessions, passkeys and API access for your account."
      />

      <SettingsSections>
        <SettingsSection
          id="sessions"
          title="Sessions"
          description="Inactive sessions expire automatically after 30 days."
        >
          <SettingsCard>
            <SettingsRow
              label={`${currentSession?.deviceLabel ?? "This device"} — current session`}
              description={
                currentSession !== undefined
                  ? `Active, last used ${relative(currentSession.lastUsedAt)}${
                      user !== null ? ` — ${user.email}` : ""
                    }`
                  : "Loading…"
              }
              control={
                <span className={styles.pillTag} data-tone="on">
                  Active
                </span>
              }
            />

            {otherSessions.map((session) => (
              <SettingsRow
                key={session.id}
                label={session.deviceLabel}
                description={`Last used ${relative(session.lastUsedAt)}${
                  session.ip !== undefined ? ` · ${session.ip}` : ""
                }`}
                control={
                  <Button
                    variant="secondary"
                    size={32}
                    disabled={busyId === session.id}
                    onClick={() => void revoke(session.id)}
                  >
                    {busyId === session.id ? "Revoking…" : "Revoke"}
                  </Button>
                }
              />
            ))}

            <SettingsRow
              label="Other sessions"
              description={
                sessions === null
                  ? "Loading…"
                  : otherSessions.length === 0
                    ? "No other active sessions."
                    : `${otherSessions.length} other active session${otherSessions.length === 1 ? "" : "s"}.`
              }
              control={
                <Button
                  variant="secondary"
                  size={32}
                  disabled={otherSessions.length === 0}
                  onClick={() => void revokeOtherDevices()}
                >
                  Revoke all
                </Button>
              }
            />

            <SettingsRow
              label="Log out everywhere"
              description="Ends every session, including this one — the docs' documented meaning of a full sign-out."
              control={
                <Button variant="secondary" size={32} onClick={() => void revokeEverywhere()}>
                  Log out everywhere
                </Button>
              }
            />

            <SettingsRow
              label="Sign out"
              description="Ends this session and returns you to the login screen"
              control={
                <Button variant="secondary" size={32} onClick={() => void signOut()}>
                  Sign out
                </Button>
              }
            />
          </SettingsCard>
          {error !== "" ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
        </SettingsSection>

        <SettingsSection
          id="passkeys"
          title="Passkeys"
          description="Passwordless sign-in; several devices can be registered. Not available in the desktop app."
        >
          <SettingsCard>
            <SettingsRow
              label="Registered passkeys"
              description="Registering a passkey needs a single-use WebAuthn challenge. The backend stubs this endpoint but doesn't implement WebAuthn yet."
              control={
                <Button variant="secondary" size={32} disabled>
                  Add passkey
                </Button>
              }
            />
          </SettingsCard>
        </SettingsSection>

        {user && <McpAccess key={user.id} />}
      </SettingsSections>
    </>
  );
}
