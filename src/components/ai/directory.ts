"use client";

/**
 * The workspace's people and teams, read from the local store, so the AI screens can offer pickers and
 * print names instead of asking an admin to type ids.
 *
 * The gateway knows people only by their PMS user id and teams only by a string. Team budgets use the
 * PMS team KEY (e.g. "DESIGN") as that string: readable in the gateway's own exports and audit log,
 * and stable unless someone renames the key.
 *
 * Call `useDirectory` from a component wrapped in mobx's `observer`, so it re-renders when members or
 * teams change.
 */

import { useSyncClient } from "@/lib/data/DataProvider";
import type { TeamData, UserData } from "@/lib/data/types";

export interface Directory {
  /** Everyone in the workspace, by name. */
  people: UserData[];
  /** Every team, in the order the sidebar shows them. */
  teams: TeamData[];
  /** A person's name for an id the gateway reports; the id itself if they are not in this workspace. */
  personName(userId: string): string;
  /** A team's name for the key the gateway stores; the key itself if no such team exists. */
  teamName(teamKey: string): string;
}

export function useDirectory(): Directory {
  const store = useSyncClient().store;
  const people = [...store.all("User")].sort((a, b) => a.displayName.localeCompare(b.displayName));
  const teams = [...store.all("Team")].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const personById = new Map(people.map((p) => [p.id, p]));
  const teamByKey = new Map(teams.map((t) => [t.key, t]));
  return {
    people,
    teams,
    personName: (userId) => personById.get(userId)?.displayName ?? userId,
    teamName: (teamKey) => teamByKey.get(teamKey)?.name ?? teamKey,
  };
}

/**
 * Puts everyone who has no budget team yet into the first PMS team they belong to. A team with no
 * member list is open to everyone in PMS, so it says nothing about who is on it and is skipped.
 * People who already have a team keep it. Returns the new assignments and how many people were added.
 */
export function fillFromPmsTeams(
  people: UserData[],
  teams: TeamData[],
  current: Record<string, string>,
): { assignments: Record<string, string>; added: number } {
  const assignments = { ...current };
  let added = 0;
  for (const person of people) {
    if (assignments[person.id]) continue;
    const team = teams.find((t) => t.memberIds !== undefined && t.memberIds.includes(person.id));
    if (team) {
      assignments[person.id] = team.key;
      added += 1;
    }
  }
  return { assignments, added };
}
