"use client";

/**
 * Real auth (docs/IMPLEMENTATION_PLAN.md Phases 3/3b/4) — email + password against the backend's
 * httpOnly-cookie session (frontend/BACKEND_API.md §6.5's recommended path: same-origin via
 * next.config.ts's `/auth/*` rewrite, so no CORS/`credentials` handling is needed here).
 *
 * This is the ONE place that talks to `/auth/*`. Everything else in the app — LoginView,
 * SecurityView, the route guard, `workspaces.ts`'s local demo-provisioning — goes through
 * `useAuth()` (components) or `getAuthSnapshot()` (the rare non-component caller).
 */

import "@/lib/polyfills"; // crypto.randomUUID fallback for plain-http deployments
import { adoptSignedInUser, clearUserLocalState } from "@/lib/auth/localState";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { setCurrentUserId } from "@/lib/issues/viewPrefs";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

/** docs/IMPLEMENTATION_PLAN.md Phase 11, task 3 — mirrors the backend's WorkspaceMembership status. */
export type MembershipStatus = "active" | "pending" | "rejected" | "removed";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  displayName: string;
  initials: string;
  avatarColor: string;
  avatarUrl?: string;
  role?: "admin" | "member" | "guest";
  title?: string;
}

export interface AuthWorkspace {
  id: string;
  slug: string;
  name: string;
}

export class AuthApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "AuthApiError";
  }
}

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  workspace: AuthWorkspace | null;
  /** Effective attribute keys (core/authz's RBAC/ABAC engine), workspace-wide — Phase 11, task 10. */
  permissions: string[];
  /** `null` until the first `/auth/me` resolves; a pending/rejected value gates AppEntryView. */
  membershipStatus: MembershipStatus | null;
  /** `permissions.includes(key)` — the client-side affordance check; the server enforces for real. */
  can: (attributeKey: string) => boolean;
  /**
   * Phase 19: whether the key is held workspace-wide OR on this one project (via a project role).
   * Affordance only - the server decides.
   */
  canInProject: (attributeKey: string, projectId: string) => boolean;
  /** Holds `workspace:see_all` workspace-wide (admins): reads every team and project, on or off it. */
  seesAll: boolean;
  signup: (email: string, password: string, name?: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  /**
   * Backend's POST /invites/:token/accept (Phase 11, task 2), reached at /api/invites/:token/accept
   * here — next.config.ts remaps that prefix so it doesn't collide with the real Next.js page at
   * /invites/:token/accept. Public, but results in a real session like signup/login.
   */
  acceptInvite: (token: string, input: { name?: string; password?: string }) => Promise<void>;
  logout: () => Promise<void>;
  logoutAllDevices: (exceptCurrent?: boolean) => Promise<void>;
  me: () => Promise<void>;
  refresh: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Matches the backend's 15-minute access token (src/modules/auth/tokens.ts) — renew at ~80%. */
const ACCESS_TOKEN_LIFETIME_MS = 15 * 60 * 1000;
const SILENT_RENEW_DELAY_MS = Math.round(ACCESS_TOKEN_LIFETIME_MS * 0.8);

// ---------------------------------------------------------------------------
// Non-component snapshot — for the handful of plain (non-hook) callers, e.g.
// src/lib/workspace/workspaces.ts's local demo-provisioning code. Kept in
// lockstep with the provider's `user` state; never the other way around.
// ---------------------------------------------------------------------------
let snapshot: { userId: string; email: string } | null = null;

export function getAuthSnapshot(): { userId: string; email: string } | null {
  return snapshot;
}

// Effective permission keys of the signed-in user (null = unknown: signed out / not loaded yet).
let permissionsSnapshot: string[] | null = null;

export function getPermissionsSnapshot(): readonly string[] | null {
  return permissionsSnapshot;
}

// ---------------------------------------------------------------------------
// Fetch layer: same-origin (next.config.ts proxies /auth/* to the backend),
// so no `credentials` option is needed — same-origin is fetch's default.
// ---------------------------------------------------------------------------

async function rawFetch(path: string, init?: RequestInit): Promise<Response> {
  return fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
}

/** Dedupes concurrent refresh attempts to exactly one in-flight request. */
let refreshPromise: Promise<boolean> | null = null;

async function doRefresh(): Promise<boolean> {
  try {
    const res = await rawFetch("/auth/refresh", { method: "POST" });
    return res.ok;
  } catch {
    return false;
  }
}

function ensureRefreshed(): Promise<boolean> {
  refreshPromise ??= doRefresh().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

/**
 * The shared fetch wrapper every auth call (and, per Phase 4 task 6, the sync transport once
 * Phase 6 exists) should use: a 401 triggers exactly one `/auth/refresh` attempt, then retries the
 * original request once. If refresh itself fails, the 401 is returned as-is for the caller to
 * treat as "signed out."
 */
export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const res = await rawFetch(path, init);
  if (res.status !== 401 || path === "/auth/refresh") return res;

  const refreshed = await ensureRefreshed();
  if (!refreshed) return res;

  return rawFetch(path, init);
}

async function parseJsonBody(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function throwIfError(res: Response, body: any): Promise<void> {
  if (res.ok) return;
  const message: string = body?.error?.message ?? `Request failed: HTTP ${res.status}`;
  throw new AuthApiError(message, res.status, body?.error?.code);
}

export function AuthProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspace, setWorkspace] = useState<AuthWorkspace | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [workspacePermissions, setWorkspacePermissions] = useState<string[]>([]);
  const [projectPermissions, setProjectPermissions] = useState<Record<string, string[]>>({});
  const [membershipStatus, setMembershipStatus] = useState<MembershipStatus | null>(null);
  const renewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * Real bug found 2026-09-26: `me()` fires on every mount (including a fresh
   * navigation to /login while an OLD, still-valid session cookie exists from a
   * previous account). If a user then submits signup/login before that mount-time
   * `me()` resolves, and `me()` happens to resolve LATER, its stale identity
   * silently clobbered the just-completed signup's — the new account's session
   * cookie was set correctly, but the UI kept showing the OLD account (repro:
   * a fresh signup landed showing the seeded admin's email in the workspace
   * menu). Every call below that can end in `applySignedIn`/`applySignedOut`
   * claims a generation number and only applies its result if nothing newer
   * has started since — the classic "stale response wins a race" fix.
   */
  const authGeneration = useRef(0);

  const clearRenewTimer = useCallback(() => {
    if (renewTimer.current !== null) {
      clearTimeout(renewTimer.current);
      renewTimer.current = null;
    }
  }, []);

  const scheduleRenew = useCallback(() => {
    clearRenewTimer();
    renewTimer.current = setTimeout(() => {
      void ensureRefreshed().then((ok) => {
        if (ok) scheduleRenew();
        // A failed silent renew means the refresh token is also gone — the next
        // apiFetch a component makes will 401 and this same failure path (see
        // `me`/`refresh` below) puts status back to "unauthenticated".
      });
    }, SILENT_RENEW_DELAY_MS);
  }, [clearRenewTimer]);

  const applySignedIn = useCallback(
    (
      nextUser: AuthUser,
      nextWorkspace: AuthWorkspace,
      nextPermissions: string[],
      nextMembershipStatus: MembershipStatus,
      scoped?: { workspacePermissions?: string[]; projectPermissions?: Record<string, string[]> },
    ) => {
      setUser(nextUser);
      setWorkspace(nextWorkspace);
      setPermissions(nextPermissions);
      setWorkspacePermissions(scoped?.workspacePermissions ?? nextPermissions);
      setProjectPermissions(scoped?.projectPermissions ?? {});
      setMembershipStatus(nextMembershipStatus);
      setStatus("authenticated");
      snapshot = { userId: nextUser.id, email: nextUser.email };
      permissionsSnapshot = nextPermissions;
      setCurrentUserId(nextUser.id);
      scheduleRenew();
    },
    [scheduleRenew],
  );

  const applySignedOut = useCallback(() => {
    setUser(null);
    setWorkspace(null);
    setPermissions([]);
    setWorkspacePermissions([]);
    setProjectPermissions({});
    setMembershipStatus(null);
    setStatus("unauthenticated");
    permissionsSnapshot = null;
    clearRenewTimer();
    // Deliberately NOT clearing `snapshot`/CURRENT_USER_ID here — see
    // src/lib/issues/viewPrefs.ts: anything still reading it after sign-out is
    // about to be routed to /login anyway, and the demo (`?demo=1`) identity
    // must survive an unrelated sign-out elsewhere in the same browser.
  }, [clearRenewTimer]);

  const me = useCallback(async () => {
    const myGeneration = ++authGeneration.current;
    const res = await apiFetch("/auth/me");
    const body = res.ok ? await parseJsonBody(res) : null;
    if (authGeneration.current !== myGeneration) return; // superseded by a newer signup/login/logout
    if (!res.ok) {
      applySignedOut();
      return;
    }
    // A different account than the one that last used this browser must not inherit its cache
    // (awaited so the wipe finishes before any data provider opens the workspace database).
    await adoptSignedInUser(body.data.user.id);
    if (authGeneration.current !== myGeneration) return; // superseded while wiping
    applySignedIn(body.data.user, body.data.workspace, body.data.permissions, body.data.membershipStatus, {
      workspacePermissions: body.data.workspacePermissions,
      projectPermissions: body.data.projectPermissions,
    });
  }, [applySignedIn, applySignedOut]);

  // Phase 19: the sync client re-bootstrapped because this person's access changed; their
  // permissions (notably per-project ones) may have changed with it.
  useEffect(() => {
    const onAccessChanged = () => void me();
    window.addEventListener("linear:access-changed", onAccessChanged);
    return () => window.removeEventListener("linear:access-changed", onAccessChanged);
  }, [me]);

  useEffect(() => {
    void me();
    return () => clearRenewTimer();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  const signup = useCallback(
    async (email: string, password: string, name?: string) => {
      const myGeneration = ++authGeneration.current;
      const res = await rawFetch("/auth/signup", {
        method: "POST",
        body: JSON.stringify({ email, password, name }),
      });
      const body = await parseJsonBody(res);
      await throwIfError(res, body);
      if (authGeneration.current !== myGeneration) return;
      // A different account than the one that last used this browser must not inherit its cache
    // (awaited so the wipe finishes before any data provider opens the workspace database).
    await adoptSignedInUser(body.data.user.id);
    if (authGeneration.current !== myGeneration) return; // superseded while wiping
    applySignedIn(body.data.user, body.data.workspace, body.data.permissions, body.data.membershipStatus, {
      workspacePermissions: body.data.workspacePermissions,
      projectPermissions: body.data.projectPermissions,
    });
    },
    [applySignedIn],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const myGeneration = ++authGeneration.current;
      const res = await rawFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      const body = await parseJsonBody(res);
      await throwIfError(res, body);
      if (authGeneration.current !== myGeneration) return;
      // A different account than the one that last used this browser must not inherit its cache
    // (awaited so the wipe finishes before any data provider opens the workspace database).
    await adoptSignedInUser(body.data.user.id);
    if (authGeneration.current !== myGeneration) return; // superseded while wiping
    applySignedIn(body.data.user, body.data.workspace, body.data.permissions, body.data.membershipStatus, {
      workspacePermissions: body.data.workspacePermissions,
      projectPermissions: body.data.projectPermissions,
    });
    },
    [applySignedIn],
  );

  const acceptInvite = useCallback(
    async (token: string, input: { name?: string; password?: string }) => {
      const myGeneration = ++authGeneration.current;
      const res = await rawFetch(`/api/invites/${token}/accept`, {
        method: "POST",
        body: JSON.stringify(input),
      });
      const body = await parseJsonBody(res);
      await throwIfError(res, body);
      if (authGeneration.current !== myGeneration) return;
      // A different account than the one that last used this browser must not inherit its cache
    // (awaited so the wipe finishes before any data provider opens the workspace database).
    await adoptSignedInUser(body.data.user.id);
    if (authGeneration.current !== myGeneration) return; // superseded while wiping
    applySignedIn(body.data.user, body.data.workspace, body.data.permissions, body.data.membershipStatus, {
      workspacePermissions: body.data.workspacePermissions,
      projectPermissions: body.data.projectPermissions,
    });
    },
    [applySignedIn],
  );

  const logout = useCallback(async () => {
    const myGeneration = ++authGeneration.current;
    try {
      await rawFetch("/auth/logout", { method: "POST" });
    } finally {
      if (authGeneration.current === myGeneration) {
        applySignedOut();
        // Drop this user's cached data and in-memory stores (chats, workspace cache, ...) so the
        // next person to sign in on this browser starts clean. A full navigation (not router.push)
        // is what resets the module-level singletons and releases the IndexedDB connections.
        await clearUserLocalState();
        if (typeof window !== "undefined") window.location.assign("/login");
      }
    }
  }, [applySignedOut]);

  const logoutAllDevices = useCallback(
    async (exceptCurrent = false) => {
      const myGeneration = ++authGeneration.current;
      const res = await apiFetch(`/auth/logout-all?exceptCurrent=${exceptCurrent}`, {
        method: "POST",
      });
      const body = await parseJsonBody(res);
      await throwIfError(res, body);
      if (!exceptCurrent && authGeneration.current === myGeneration) applySignedOut();
    },
    [applySignedOut],
  );

  const refresh = useCallback(async () => {
    const myGeneration = ++authGeneration.current;
    const ok = await ensureRefreshed();
    if (authGeneration.current !== myGeneration) return ok;
    if (ok) scheduleRenew();
    else applySignedOut();
    return ok;
  }, [applySignedOut, scheduleRenew]);

  const can = useCallback((attributeKey: string) => permissions.includes(attributeKey), [permissions]);
  const seesAll = workspacePermissions.includes("workspace:see_all");
  const canInProject = useCallback(
    (attributeKey: string, projectId: string) =>
      workspacePermissions.includes(attributeKey) || (projectPermissions[projectId] ?? []).includes(attributeKey),
    [workspacePermissions, projectPermissions],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      workspace,
      permissions,
      membershipStatus,
      can,
      canInProject,
      seesAll,
      signup,
      login,
      acceptInvite,
      logout,
      logoutAllDevices,
      me,
      refresh,
    }),
    [
      status,
      user,
      workspace,
      permissions,
      membershipStatus,
      can,
      canInProject,
      seesAll,
      signup,
      login,
      acceptInvite,
      logout,
      logoutAllDevices,
      me,
      refresh,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (ctx === null) throw new Error("useAuth() must be used inside <AuthProvider>");
  return ctx;
}
