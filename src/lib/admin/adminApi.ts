/**
 * Thin client for `/admin/*` and `/admin/teams/:id/transition-rules` (docs/IMPLEMENTATION_PLAN.md
 * Phase 11). These aren't wire models — Role/Attribute/RoleAssignment/AttributeAssignment/
 * WorkflowTransitionRule/WorkspaceMembership are all server-internal (core/authz, workflow-states,
 * workspaces on the backend) — so unlike everything else in Settings, these screens talk to plain
 * REST endpoints instead of the local-first sync engine's `client.queue`/`store`. Reuses
 * AuthContext's `apiFetch` for the same 401-retry-refresh behavior every other authenticated
 * request gets.
 */

import { apiFetch } from "@/lib/auth/AuthContext";

export interface AdminAttribute {
  id: string;
  key: string;
  name: string;
  description: string;
  scope: "workspace" | "team" | "project";
}

export interface AdminRole {
  id: string;
  name: string;
  description?: string;
  isSystem: boolean;
  /** Phase 19: "project" roles are only ever held on one project (see the project's Roles dialog). */
  kind?: "workspace" | "project";
  attributes: { id: string; key: string }[];
}

export interface AdminMember {
  userId: string;
  status: "pending" | "active" | "rejected" | "removed";
  joinedAt: string;
  user: { email: string; displayName: string; initials: string; avatarColor: string } | null;
}

export interface AdminTransitionRule {
  id: string;
  teamId: string;
  fromCategory: string;
  toCategory: string;
  requiredAttribute?: string;
  requiredFields?: string[];
}

class AdminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new AdminApiError(body?.error?.message ?? `Request failed: HTTP ${res.status}`, res.status);
  }
  return body.data as T;
}

export { AdminApiError };

export interface AdminSettings {
  signupApprovalRequired: boolean;
  /** Phase 19: members only see the projects and teams they were put on. */
  projectAccessEnforced: boolean;
}

export const adminApi = {
  getSettings: () => request<AdminSettings>("/admin/settings"),
  updateSettings: (input: Partial<AdminSettings>) =>
    request<Partial<AdminSettings>>("/admin/settings", { method: "PATCH", body: JSON.stringify(input) }),
  listAttributes: () => request<AdminAttribute[]>("/admin/attributes"),
  listRoles: () => request<AdminRole[]>("/admin/roles"),
  createRole: (input: { name: string; description?: string; attributeKeys: string[] }) =>
    request<AdminRole>("/admin/roles", { method: "POST", body: JSON.stringify(input) }),
  updateRole: (id: string, input: { name?: string; description?: string; attributeKeys?: string[] }) =>
    request<AdminRole>(`/admin/roles/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  deleteRole: (id: string) => request<{ deleted: boolean }>(`/admin/roles/${id}`, { method: "DELETE" }),
  /** Turns someone's access off (membership `removed`, sessions ended); nothing is deleted. */
  deactivateMember: (userId: string) =>
    request<{ userId: string; status: string }>(`/admin/members/${userId}/deactivate`, { method: "POST" }),
  /** Gives a deactivated person their access back, with the roles and places they had. */
  reactivateMember: (userId: string) =>
    request<{ userId: string; status: string }>(`/admin/members/${userId}/reactivate`, { method: "POST" }),
  /**
   * The only way a member's role changes. `UserData.role` is a read-only mirror of the server's
   * role assignment; the backend drops it from any sync update. The new label arrives back through
   * the sync stream as a normal User update.
   */
  setMemberRole: (userId: string, role: "admin" | "member" | "guest") =>
    request<{ userId: string; role: string }>(`/admin/members/${userId}/role`, {
      method: "POST",
      body: JSON.stringify({ role }),
    }),
  getUserRoles: (userId: string) =>
    request<
      { roleId: string; roleName: string; isSystem: boolean; scopeTeamId?: string; scopeProjectId?: string }[]
    >(`/admin/users/${userId}/roles`),
  assignUserRole: (userId: string, roleId: string, scope?: { scopeTeamId?: string; scopeProjectId?: string }) =>
    request<{ assigned: boolean }>(`/admin/users/${userId}/roles/${roleId}`, {
      method: "POST",
      body: JSON.stringify(scope ?? {}),
    }),
  revokeUserRole: (userId: string, roleId: string, scope?: { scopeTeamId?: string; scopeProjectId?: string }) => {
    const query = new URLSearchParams(scope as Record<string, string>).toString();
    return request<{ revoked: boolean }>(
      `/admin/users/${userId}/roles/${roleId}${query ? `?${query}` : ""}`,
      { method: "DELETE" },
    );
  },

  listPendingMembers: (status: "pending" | "active" | "rejected" | "removed" = "pending") =>
    request<AdminMember[]>(`/admin/members?status=${status}`),
  approveMember: (userId: string, role?: "admin" | "member" | "guest") =>
    request<{ userId: string; status: string; role: string }>(`/admin/members/${userId}/approve`, {
      method: "POST",
      body: JSON.stringify(role ? { role } : {}),
    }),
  rejectMember: (userId: string) =>
    request<{ userId: string; status: string }>(`/admin/members/${userId}/reject`, { method: "POST" }),

  listTransitionRules: (teamId: string) =>
    request<AdminTransitionRule[]>(`/admin/teams/${teamId}/transition-rules`),
  createTransitionRule: (
    teamId: string,
    input: { fromCategory: string; toCategory: string; requiredAttribute?: string; requiredFields?: string[] },
  ) =>
    request<AdminTransitionRule>(`/admin/teams/${teamId}/transition-rules`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  deleteTransitionRule: (teamId: string, ruleId: string) =>
    request<{ deleted: boolean }>(`/admin/teams/${teamId}/transition-rules/${ruleId}`, { method: "DELETE" }),
};
