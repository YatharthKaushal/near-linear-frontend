/**
 * Client-side mirror of the backend's per-model write rules (backend:
 * src/core/sync-engine/registry.ts `authorizationFor`), used to refuse an action BEFORE it is
 * applied optimistically - so a user without the right role sees the specific reason up front
 * instead of a "Created ..." toast followed by the row vanishing when the server says no.
 *
 * Only the rules that are purely "holds attribute X" are mirrored. Owner-based rules (your own
 * comments, favorites, settings, profile) and ownership conditions (`issue:delete:own`) still
 * depend on the row, so they are left to the server - which stays the real authority either way.
 * The permission list from GET /auth/me contains every attribute the user holds in ANY scope, so
 * this check can only ever be more permissive than the server, never stricter.
 */

import type { ModelName, TransactionKind } from "@/lib/data/types";

export class PermissionDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermissionDeniedError";
  }
}

const MANAGE_TEAM = ["team:manage"];
const MANAGE_PROJECT = ["project:manage"];

/** Models whose every write needs one of these attributes. */
const ATTRIBUTE_ONLY: Partial<Record<ModelName, string[]>> = {
  Team: MANAGE_TEAM,
  WorkflowState: MANAGE_TEAM,
  Label: MANAGE_TEAM,
  Cycle: MANAGE_TEAM,
  Project: MANAGE_PROJECT,
  ProjectUpdate: MANAGE_PROJECT,
  Milestone: MANAGE_PROJECT,
  Initiative: MANAGE_PROJECT,
  ProjectPhase: MANAGE_PROJECT,
  Stage: ["admin:pipelines:manage"],
  Invite: ["admin:invites:manage"],
};

const NOUN: Partial<Record<ModelName, string>> = {
  Team: "teams",
  WorkflowState: "workflow states",
  Label: "labels",
  Cycle: "cycles",
  Project: "projects",
  ProjectUpdate: "project updates",
  Milestone: "milestones",
  Initiative: "initiatives",
  ProjectPhase: "project phases",
  Stage: "project stages",
  Invite: "invites",
  Issue: "issues",
  Comment: "comments",
};

function verb(kind: TransactionKind): string {
  if (kind === "create") return "create";
  if (kind === "delete") return "delete";
  return "change";
}

/** Attributes of which the user must hold at least one, or `null` when the server alone decides. */
function requiredAttributes(model: ModelName, kind: TransactionKind): string[] | null {
  const fixed = ATTRIBUTE_ONLY[model];
  if (fixed !== undefined) return fixed;
  if (model === "Issue") {
    if (kind === "create") return ["issue:create"];
    if (kind === "update" || kind === "archive" || kind === "unarchive") return ["issue:update"];
    return null; // delete: `issue:delete:any` or own-and-creator - needs the row
  }
  if (model === "Comment" && kind === "create") return ["comment:create"];
  return null;
}

/**
 * The user-facing reason this write is not allowed, or `null` if it may proceed. `permissions` is
 * `null` while unknown (not signed in / not loaded yet) - never block in that case.
 */
export function permissionDenial(
  model: ModelName,
  kind: TransactionKind,
  permissions: readonly string[] | null,
): string | null {
  if (permissions === null) return null;
  const needed = requiredAttributes(model, kind);
  if (needed === null || needed.some((key) => permissions.includes(key))) return null;
  const noun = NOUN[model] ?? "this";
  return `You don't have permission to ${verb(kind)} ${noun}. Ask a workspace admin.`;
}
