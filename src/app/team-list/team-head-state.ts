/**
 * The team page's head: Asking and Running, a member in Whose's place, More (Waiting,
 * Stopped, Done and a name) and the grouping (by repository, member, branch or status) with the order. Remembered on
 * the device for each team, as the sidebar's head is (`r5d:list-head`). There is no Unseen: what is unseen is each
 * member's own; nor drafts or tags, which are their owners' too. The filter it makes is the sidebar's
 * (`listFilter`, head-state.ts), which the server reads.
 */
import { useCallback, useState } from "react";
import type { ListOrder, MoreStatus } from "@/app/sidebar/head-state";
import type { TeamGrouping } from "./team-list-data";

export type TeamQuick = "asking" | "running";
/** More's statuses on a team page: not Draft, which is its owner's. */
export const TEAM_MORE_STATUSES = ["waiting", "stopped", "done"] as const satisfies readonly MoreStatus[];
export type TeamMoreStatus = (typeof TEAM_MORE_STATUSES)[number];

export type TeamHeadState = {
  quick: TeamQuick[];
  /** `all`, or one member's user ID. */
  member: string;
  statuses: TeamMoreStatus[];
  /** The written filter, as typed; applied while it parses. */
  text: string;
  grouping: TeamGrouping;
  order: ListOrder;
};

export const INITIAL_TEAM_HEAD: TeamHeadState = { quick: [], member: "all", statuses: [], text: "", grouping: "repository", order: "activity" };

const QUICK: readonly TeamQuick[] = ["asking", "running"];
const GROUPINGS: readonly TeamGrouping[] = ["repository", "member", "branch", "status"];
const ORDERS: readonly ListOrder[] = ["activity", "created", "name"];

const storageKey = (team: string) => `r5d:team-head:${team}`;
const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

function readHead(team: string): TeamHeadState {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey(team)) ?? "null") as Partial<Record<keyof TeamHeadState, unknown>> | null;
    if (!stored || typeof stored !== "object") return INITIAL_TEAM_HEAD;
    return {
      quick: strings(stored.quick).filter((item): item is TeamQuick => QUICK.includes(item as TeamQuick)),
      member: typeof stored.member === "string" && stored.member ? stored.member : "all",
      statuses: strings(stored.statuses).filter((item): item is TeamMoreStatus => (TEAM_MORE_STATUSES as readonly string[]).includes(item)),
      text: typeof stored.text === "string" ? stored.text.slice(0, 300) : "",
      grouping: GROUPINGS.includes(stored.grouping as TeamGrouping) ? (stored.grouping as TeamGrouping) : "repository",
      order: ORDERS.includes(stored.order as ListOrder) ? (stored.order as ListOrder) : "activity",
    };
  } catch {
    return INITIAL_TEAM_HEAD;
  }
}

/** A team page's head, remembered on the device for the team. */
export function useTeamHeadState(team: string) {
  const [state, setState] = useState<TeamHeadState>(() => readHead(team));
  const update = useCallback(
    (change: Partial<TeamHeadState> | ((state: TeamHeadState) => Partial<TeamHeadState>)) => {
      setState((previous) => {
        const next = { ...previous, ...(typeof change === "function" ? change(previous) : change) };
        try {
          localStorage.setItem(storageKey(team), JSON.stringify(next));
        } catch {
          /* Storage may be unavailable. */
        }
        return next;
      });
    },
    [team],
  );
  return [state, update] as const;
}
