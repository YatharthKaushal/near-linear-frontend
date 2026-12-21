import type { SyncStore } from "@/lib/data/store";
import type { IssueData, UserData, UUID } from "@/lib/data/types";

/**
 * Everyone on an issue (SYNQ-53). `assigneeIds` lists them and the server keeps `assigneeId` as the
 * first, so code that shows or groups by one assignee keeps working. When `assigneeId` doesn't lead
 * the list, a single-assignee write (command palette, board drag, agent) changed it and hasn't
 * synced back yet, or the row predates the list: `assigneeId` wins.
 */
export function assigneesOf(issue: Pick<IssueData, "assigneeId" | "assigneeIds">): UUID[] {
  const ids = issue.assigneeIds ?? [];
  if (ids.length > 0 && ids[0] === issue.assigneeId) return ids;
  return issue.assigneeId !== undefined ? [issue.assigneeId] : [];
}

/** The fields that put exactly these people on an issue; wire `null` clears (see AssigneePicker). */
export function assigneePatch(ids: readonly UUID[]): Pick<IssueData, "assigneeId" | "assigneeIds"> {
  return ids.length > 0
    ? { assigneeIds: [...ids], assigneeId: ids[0] }
    : { assigneeIds: null as unknown as UUID[], assigneeId: null as unknown as UUID };
}

export function assigneeUsers(store: SyncStore, issue: Pick<IssueData, "assigneeId" | "assigneeIds">): UserData[] {
  return assigneesOf(issue)
    .map((id) => store.get("User", id))
    .filter((user): user is UserData => user !== undefined);
}
