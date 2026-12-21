/**
 * Client for the backend's access administration (backend Phase 19, `/access/*`, reached at
 * `/api/access/*` through next.config.ts): a member's teams and projects, and a project's people.
 * Like `adminApi` these are server-internal resources, not sync models - but their effects reach
 * every open client through the sync engine (a changed fingerprint makes the affected person's app
 * re-bootstrap).
 */

import { apiFetch } from "@/lib/auth/AuthContext";

export interface ProjectRole {
  id: string;
  name: string;
  description?: string;
  isSystem: boolean;
  attributes: string[];
}

export interface MemberAccess {
  userId: string;
  role: string;
  seeAll: boolean;
  permissions: { key: string }[];
  teams: { id: string; name: string; key: string; member: boolean; openToEveryone: boolean }[];
  projects: { id: string; name: string; roleId: string | null; roleName: string | null }[];
}

export interface ProjectPerson {
  userId: string;
  roleId: string;
  roleName: string;
  assignedAt?: string;
}

export class AccessApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AccessApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(`/api/access${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new AccessApiError(body?.error?.message ?? `Request failed: HTTP ${res.status}`, res.status);
  return body.data as T;
}

export const accessApi = {
  projectRoles: () => request<ProjectRole[]>("/project-roles"),

  member: (userId: string) => request<MemberAccess>(`/members/${userId}`),
  setTeams: (userId: string, teamIds: string[]) =>
    request<MemberAccess>(`/members/${userId}/teams`, { method: "PUT", body: JSON.stringify({ teamIds }) }),

  projectPeople: (projectId: string) => request<ProjectPerson[]>(`/projects/${projectId}/people`),
  setProjectPerson: (projectId: string, userId: string, roleId: string) =>
    request<ProjectPerson[]>(`/projects/${projectId}/people/${userId}`, { method: "PUT", body: JSON.stringify({ roleId }) }),
  removeProjectPerson: (projectId: string, userId: string) =>
    request<ProjectPerson[]>(`/projects/${projectId}/people/${userId}`, { method: "DELETE" }),
};
