/**
 * Which sessions' sub-agents a list shows (subagent-tree.ts has the rule): every group is
 * closed until the reader opens it, remembered on the device (`storageKey`: the sessions' IDs, the latest opened last,
 * at most SESSION_TABLE_OPEN_MAX, as the session table remembers its groups), and the open session's ancestors open by
 * themselves when it opens. While a filter is on, the groups on the way to its matches open by themselves, and what the
 * reader opens or closes holds for that filter only: nothing of it is remembered, and the groups opened before come
 * back when it is cleared (as the table's groups do). "n more" shows ten more of a group each time, for the page's life.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { withGroups } from "@/app/sessions/table-state";
import { SESSION_TABLE_OPEN_MAX } from "../../../shared/session-table";
import { SUBAGENTS_MORE } from "./subagent-tree";

/** The sidebar's list's groups, and the pages' (the branch page's list, the team page). */
export const LIST_SUBAGENTS_KEY = "r5d:list-subagents";
export const PAGE_SUBAGENTS_KEY = "r5d:page-subagents";

function readOpen(storageKey: string): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? "null") as { open?: unknown } | null;
    return Array.isArray(stored?.open) ? stored.open.filter((id): id is string => typeof id === "string" && id.length > 0).slice(-SESSION_TABLE_OPEN_MAX) : [];
  } catch {
    return [];
  }
}

function writeOpen(storageKey: string, open: readonly string[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ open }));
  } catch {
    /* Storage may be unavailable. */
  }
}

export type SubagentGroups = {
  isOpen: (sessionId: string) => boolean;
  /** While a filter is on: a group the reader closed under it (the way to its matches is open otherwise). */
  isClosed: (sessionId: string) => boolean;
  /** How many more of a group's sub-agents "n more" showed. */
  more: (sessionId: string) => number;
  /** Opens or closes groups: one, the way to work under one, or every level under one. */
  setGroups: (sessionIds: readonly string[], open: boolean) => void;
  showMore: (sessionId: string) => void;
};

type Narrowed = { key: string; opened: ReadonlySet<string>; closed: ReadonlySet<string> };
const NOTHING: ReadonlySet<string> = new Set();

/**
 * The groups open in a list. `reveal` are the open session's ancestors, which open whenever the open session
 * (`revealFor`) or they change; `narrowKey` names the filter that is on (empty without one).
 */
export function useSubagentGroups(storageKey: string, reveal: readonly string[], narrowKey: string, revealFor?: string): SubagentGroups {
  const [open, setOpen] = useState<readonly string[]>(() => readOpen(storageKey));
  const [narrowed, setNarrowed] = useState<Narrowed>({ key: narrowKey, opened: NOTHING, closed: NOTHING });
  const [more, setMore] = useState<ReadonlyMap<string, number>>(() => new Map());
  const openSet = useMemo(() => new Set(open), [open]);
  const filter = narrowKey && narrowed.key === narrowKey ? narrowed : null;

  const update = useCallback(
    (change: (open: readonly string[]) => readonly string[]) =>
      setOpen((previous) => {
        const next = change(previous);
        if (next === previous) return previous;
        writeOpen(storageKey, next);
        return next;
      }),
    [storageKey],
  );

  // The open session's ancestors open with it (a closed one opens again when another session opens).
  const revealKey = `${revealFor ?? ""}\n${reveal.join("\n")}`;
  useEffect(() => {
    const ids = revealKey.split("\n").slice(1).filter(Boolean);
    if (!ids.length) return;
    update((previous) => (ids.every((id) => previous.includes(id)) ? previous : withGroups(previous, ids.filter((id) => !previous.includes(id)), true)));
  }, [revealKey, update]);

  const setGroups = useCallback(
    (sessionIds: readonly string[], opened: boolean) => {
      if (!sessionIds.length) return;
      if (!narrowKey) return update((previous) => withGroups(previous, sessionIds, opened));
      // Under a filter, for that filter only.
      setNarrowed((previous) => {
        const current = previous.key === narrowKey ? previous : { key: narrowKey, opened: NOTHING, closed: NOTHING };
        const openedNow = new Set(current.opened), closedNow = new Set(current.closed);
        for (const id of sessionIds) {
          if (opened) {
            openedNow.add(id);
            closedNow.delete(id);
          } else {
            closedNow.add(id);
            openedNow.delete(id);
          }
        }
        return { key: narrowKey, opened: openedNow, closed: closedNow };
      });
    },
    [update, narrowKey],
  );
  const showMore = useCallback((sessionId: string) => setMore((previous) => new Map(previous).set(sessionId, (previous.get(sessionId) ?? 0) + SUBAGENTS_MORE)), []);

  const isOpen = useCallback((sessionId: string) => (filter ? !filter.closed.has(sessionId) && (filter.opened.has(sessionId) || openSet.has(sessionId)) : openSet.has(sessionId)), [filter, openSet]);
  const isClosed = useCallback((sessionId: string) => !!filter?.closed.has(sessionId), [filter]);
  const moreOf = useCallback((sessionId: string) => more.get(sessionId) ?? 0, [more]);
  return useMemo(() => ({ isOpen, isClosed, more: moreOf, setGroups, showMore }), [isOpen, isClosed, moreOf, setGroups, showMore]);
}
