/**
 * The session table's data (contract.ts; the server answers it):
 *
 * - `getSessionTable`, a page of the tree: its top-level rows and the rows of its open groups (`useSessionTableQuery`).
 *   The open groups (`open`) are sent but left out of the query's key, as the sidebar's `keep` is: opening a group
 *   doesn't ask for the whole page again.
 * - `getSessionTableGroup`, a group opened, or listed further, since the page was read (`useTableGroups`): only that
 *   group's sessions are read, so it opens at once; the page's next refresh holds it. Alt-click and Expand all read a
 *   group, or the page, with every level under it (`fetchDeepGroup`, `fetchDeepPage`) and open its groups once that
 *   answer is there: a single request each.
 * - `getSessionTableRuns`, the timeline's runs and the waits between them (`useTableRuns`), keyed by the top-level rows
 *   as a set: a new order of the same rows reads nothing; and those of a session's Details (`useDetailsRuns`), the
 *   sessions its timeline draws.
 * - `getSessionTableRunEvents`, what started the runs of a stretch of a bar and what reached them while they ran
 *   (`useRunEvents`), and `getSessionTableWait`, what a wait waited for and what ended it (`useWait`): read while the
 *   card of the run or the wait the pointer rests on shows, and by a click on one (`fetchTimelineLink`), for where its
 *   chat shows it.
 *
 * Every query is keyed under the sidebar's list (`["getRecentChats", "seen", "list", "table", …]`), so everything that
 * refreshes the list refreshes them too: the change feed's families (sessions, what the user has seen, drafts,
 * teammates' sessions, branches, projects) and the app's own invalidations after a rename, a deletion or a new chat.
 * Nothing polls. The page stays on screen while another page, order or filter loads (`keepPreviousData`).
 */
import { keepPreviousData, useQueries, useQuery, type QueryClient } from "@tanstack/react-query";
import { api, client } from "@/api/client";
import type { SessionTableGroupResponse, SessionTableResponse, SessionTableRunEventsResponse, SessionTableRunsResponse, SessionTableWaitResponse } from "../../../contract";
import type { TranscriptLink } from "../../../shared/transcript-link";
import {
  SESSION_TABLE_GROUP_PAGE,
  SESSION_TIMELINE_RANGE_MS,
  SESSION_TIMELINE_ROOTS_MAX,
  type SessionTableDirection,
  type SessionTableKind,
  type SessionTableSort,
  type SessionTimelineRange,
} from "../../../shared/session-table";

export type { SessionTableGroupResponse, SessionTableResponse, SessionTableRunEventsResponse, SessionTableRunsResponse, SessionTableWaitResponse };

/** What decides the table's rows, but its page's size and its open groups. */
export type SessionTableScope = {
  /** A project's sessions; undefined: All chats. */
  project?: string;
  whose: string;
  search: string;
  /** The filter's JSON (`tableFilterText`); empty for none. */
  filter: string;
  sort: SessionTableSort;
  direction: SessionTableDirection;
};

/** The scope as the API takes it. */
function scopeQuery(scope: SessionTableScope) {
  return {
    project: scope.project,
    whose: scope.whose === "all" ? undefined : scope.whose,
    search: scope.search.trim() || undefined,
    filter: scope.filter || undefined,
    sort: scope.sort,
    direction: scope.direction,
  };
}

const TABLE_KEY = ["getRecentChats", "seen", "list", "table"] as const;
const RESULT_PROPS = ["data", "isPending", "isError", "isPlaceholderData", "isFetching"] as const;

/** The page: `limit` top-level rows of `kind` (the tree, or the flat Sub-agents list), with the open groups' rows. */
export function useSessionTableQuery(scope: SessionTableScope, kind: SessionTableKind, limit: number, open: string) {
  const query = { ...scopeQuery(scope), kind, limit };
  return api.getSessionTable.useQuery({
    // Without `open`: opening a group asks for that group alone (`useTableGroups`); the page's next read holds it.
    queryKey: [...TABLE_KEY, query],
    queryData: { query: { ...query, open: open || undefined } },
    placeholderData: keepPreviousData,
    notifyOnChangeProps: [...RESULT_PROPS],
  });
}

/**
 * The sessions of an answer read with every level open whose groups it holds: those with rows under them that list as
 * many as a group shows at first (an answer that stopped at SESSION_TABLE_ROWS_MAX holds the last ones only in part,
 * and those stay closed rather than read again one by one).
 */
function heldGroups(rows: SessionTableResponse["rows"]): string[] {
  const listed = new Map<string, number>();
  for (const entry of rows) if (entry.parent) listed.set(`${entry.kind}:${entry.parent}`, (listed.get(`${entry.kind}:${entry.parent}`) ?? 0) + 1);
  return rows.filter((entry) => entry.children > 0 && (listed.get(`${entry.kind}:${entry.id}`) ?? 0) >= Math.min(entry.children, SESSION_TABLE_GROUP_PAGE)).map((entry) => entry.id);
}

/**
 * The page with every group open, at every level (Expand all): read once and kept as the page's answer, which it is
 * once its groups are open. Returns the IDs of the sessions whose groups it holds, which the page then opens.
 */
export async function fetchDeepPage(queryClient: QueryClient, scope: SessionTableScope, kind: SessionTableKind, limit: number, open: string): Promise<string[]> {
  const query = { ...scopeQuery(scope), kind, limit };
  const response = await client.getSessionTable({ query: { ...query, open: open || undefined, deep: "true" } });
  if (response.status !== 200) throw new Error("Could not load the chats");
  queryClient.setQueryData([...TABLE_KEY, query], response);
  return heldGroups((response.payload as SessionTableResponse).rows);
}

/** A group's query key: its row and how many of its rows it lists, in the table's scope. */
const groupKey = (scope: SessionTableScope, row: string, count: number) => [...TABLE_KEY, "group", scopeQuery(scope), row, count] as const;

async function readGroup(scope: SessionTableScope, row: string, count: number, open: string, deep: boolean, signal: AbortSignal): Promise<SessionTableGroupResponse> {
  const response = await client.getSessionTableGroup({
    query: { ...scopeQuery(scope), group: row, count, open: open || undefined, ...(deep ? { deep: "true" as const } : {}) },
    abortSignal: signal,
  });
  if (response.status !== 200) throw new Error("Could not load the sub-agents");
  return response.payload as SessionTableGroupResponse;
}

/**
 * The groups the page shows open whose rows it doesn't hold (opened, or listed further, since the page was read):
 * each read alone, with the open groups under it. `groups` names each by its row's key and how many rows it lists. A
 * read ends when its group closes (its query's signal).
 */
export function useTableGroups(scope: SessionTableScope, groups: ReadonlyArray<{ key: string; count: number }>, open: string) {
  return useQueries({
    queries: groups.map(({ key, count }) => ({
      queryKey: groupKey(scope, key, count),
      queryFn: ({ signal }: { signal: AbortSignal }) => readGroup(scope, key, count, open, false, signal),
    })),
  });
}

/**
 * A group with every level under it open (Alt-click on its chevron): read once, through the group's query, so that
 * the group's reader (`useTableGroups`, which the page mounts as the group opens) waits for this read instead of
 * reading the group again; kept as the group's answer, which it is once its groups are open. Returns the IDs of the
 * sessions whose groups it holds, which the page then opens.
 */
export async function fetchDeepGroup(queryClient: QueryClient, scope: SessionTableScope, row: string, count: number, open: string): Promise<string[]> {
  const queryKey = groupKey(scope, row, count);
  // A read of the group still on its way (it closed while it was read) would answer for this one: it ends first.
  if (queryClient.isFetching({ queryKey, exact: true })) await queryClient.cancelQueries({ queryKey, exact: true });
  const data = await queryClient.fetchQuery({ queryKey, queryFn: ({ signal }) => readGroup(scope, row, count, open, true, signal), staleTime: 0 });
  return heldGroups(data.rows);
}

/** The runs of the timeline's rows: its top-level rows' (`roots`, row keys, read as a set: sorted, so that a new order
 * of the same rows reads nothing), a request per SESSION_TIMELINE_ROOTS_MAX, over the range (for Fit, from `fitFrom`),
 * with a margin. */
export function useTableRuns(project: string | undefined, roots: readonly string[], range: SessionTimelineRange, fitFrom: number | null, enabled: boolean) {
  const sorted = [...roots].sort();
  const chunks: string[][] = [];
  for (let index = 0; index < sorted.length; index += SESSION_TIMELINE_ROOTS_MAX) chunks.push(sorted.slice(index, index + SESSION_TIMELINE_ROOTS_MAX));
  // Fit reads from the earliest row shown, to the hour, so that the key changes only when that does.
  const fitHour = fitFrom === null ? null : Math.floor(fitFrom / 3_600_000) * 3_600_000;
  return useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: [...TABLE_KEY, "runs", project ?? null, chunk.join(","), range, range === "fit" ? fitHour : null],
      enabled,
      queryFn: async (): Promise<SessionTableRunsResponse> => {
        const now = Date.now();
        // A margin on both sides: the axis moves on with the minute between reads.
        const from = range === "fit" ? (fitHour ?? now - SESSION_TIMELINE_RANGE_MS["7d"]) : now - SESSION_TIMELINE_RANGE_MS[range] - 6 * 3_600_000;
        const response = await client.getSessionTableRuns({ query: { project, roots: chunk.join(","), from: Math.max(0, from), to: now + 3_600_000 } });
        if (response.status !== 200) throw new Error("Could not load the runs");
        return response.payload as SessionTableRunsResponse;
      },
      placeholderData: keepPreviousData,
    })),
  });
}

/**
 * The runs of the sessions the timeline in a session's Details draws (DetailsTimeline.tsx: the session and its 5 latest
 * sub-agents, by their row keys, `own:<id>` or `teammate:<id>`, read alone: `depth` 0), read when Details opens (it
 * mounts only while it shows) and ended when it closes (the query's signal), refreshed as the table's are, by the change
 * feed. A teammate's are read through the team that reads them (`team`), wherever their repository is. Fit reads from the
 * earliest of them, to the hour, so that the key changes only when that does.
 */
export function useDetailsRuns(keys: readonly string[], range: SessionTimelineRange, earliest: number | null, team?: string) {
  const fitHour = range === "fit" && earliest !== null ? Math.floor(earliest / 3_600_000) * 3_600_000 : null;
  return useQuery({
    queryKey: [...TABLE_KEY, "runs", "details", keys.join(","), team ?? "", range, fitHour],
    queryFn: async ({ signal }): Promise<SessionTableRunsResponse> => {
      const now = Date.now();
      // A margin on both sides, as the table's: the axis moves on with the minute between reads.
      const from = range === "fit" ? (fitHour ?? now - SESSION_TIMELINE_RANGE_MS["24h"]) : now - SESSION_TIMELINE_RANGE_MS[range] - 6 * 3_600_000;
      const response = await client.getSessionTableRuns({
        query: { roots: keys.join(","), depth: 0, ...(team ? { team } : {}), from: Math.max(0, from), to: now + 3_600_000 },
        abortSignal: signal,
      });
      if (response.status !== 200) throw new Error("Could not load the runs");
      return response.payload as SessionTableRunsResponse;
    },
    placeholderData: keepPreviousData,
  });
}

/** The query of what started the runs of a stretch of a session's bar (`from` to `to`, null while it runs on). */
const runEventsQuery = (rowKey: string, from: number, to: number | null) => ({
  queryKey: [...TABLE_KEY, "run-events", rowKey, from, to] as const,
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<SessionTableRunEventsResponse> => {
    const response = await client.getSessionTableRunEvents({ query: { session: rowKey, from, ...(to === null ? {} : { to }) }, abortSignal: signal });
    if (response.status !== 200) throw new Error("Could not load the run");
    return response.payload as SessionTableRunEventsResponse;
  },
  staleTime: 30_000,
});

/**
 * What started the runs of a stretch of a session's bar (a segment: `from` to `to`, null while it runs on) and what
 * reached them while they ran, for the card of the run the pointer rests on (TimelineEvents.tsx): read when the card
 * shows (it mounts only then) and ended when it closes (the query's signal); kept a while, so that pointing at the run
 * again shows it at once, and a click on it opens it at once; refreshed as the table's queries are, by the change feed.
 */
export function useRunEvents(rowKey: string, from: number, to: number | null) {
  return useQuery(runEventsQuery(rowKey, from, to));
}

/** The query of a session's wait that started at `at`. */
const waitQuery = (rowKey: string, at: number) => ({
  queryKey: [...TABLE_KEY, "wait", rowKey, at] as const,
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<SessionTableWaitResponse> => {
    const response = await client.getSessionTableWait({ query: { session: rowKey, at }, abortSignal: signal });
    if (response.status !== 200) throw new Error("Could not load the wait");
    return response.payload as SessionTableWaitResponse;
  },
  staleTime: 30_000,
});

/** A session's wait that started at `at` (epoch milliseconds): what it waited for and what ended it, for the card of
 * the wait the pointer rests on, read and kept as a run's (`useRunEvents`). */
export function useWait(rowKey: string, at: number) {
  return useQuery(waitQuery(rowKey, at));
}

/** An event of a session's bar that links into its chat: a stretch of its runs (`from` to `to`), or a wait (from
 * `from`). */
export type TimelineLinkSource = { kind: "run"; from: number; to: number | null } | { kind: "wait"; from: number };

/** Where an event's chat shows it: the first run's link (what started it) for a stretch of runs, the `wait` call for
 * a wait; null where there is none. */
function eventLink(source: TimelineLinkSource, data: LinkData): TranscriptLink | null {
  if (source.kind === "wait") return (data as SessionTableWaitResponse).wait?.link ?? null;
  return (data as SessionTableRunEventsResponse).runs.find((run) => run.link)?.link ?? null;
}

type LinkData = SessionTableRunEventsResponse | SessionTableWaitResponse;
const linkQuery = (rowKey: string, source: TimelineLinkSource): { queryKey: readonly unknown[]; queryFn: (context: { signal: AbortSignal }) => Promise<LinkData>; staleTime: number } =>
  source.kind === "wait" ? waitQuery(rowKey, source.from) : runEventsQuery(rowKey, source.from, source.to);
const NO_LINK_KEY = [...TABLE_KEY, "no-link"] as const;

/** Where the event the pointer rests on links, as far as its card has read it: undefined until then (nothing is read
 * for it here). */
export function useTimelineLink(rowKey: string, source: TimelineLinkSource | null): TranscriptLink | null | undefined {
  const query = source ? linkQuery(rowKey, source) : null;
  const { data } = useQuery({ queryKey: query?.queryKey ?? NO_LINK_KEY, queryFn: query?.queryFn ?? (async (): Promise<LinkData> => ({ wait: null })), enabled: false });
  return source && data ? eventLink(source, data) : undefined;
}

/**
 * Where an event links, for a click before its card read it: what the card's query holds, else read on its own. Not
 * through that query: the click takes the event pointed at away, and with it the query's last observer
 * (`useTimelineLink`), which would cancel a read of it (a read that uses its signal stops when nothing observes it).
 */
export async function fetchTimelineLink(queryClient: QueryClient, rowKey: string, source: TimelineLinkSource): Promise<TranscriptLink | null> {
  const query = linkQuery(rowKey, source);
  const held = queryClient.getQueryData<LinkData>(query.queryKey);
  if (held) return eventLink(source, held);
  const data = await query.queryFn({ signal: new AbortController().signal });
  queryClient.setQueryData(query.queryKey, data);
  return eventLink(source, data);
}
