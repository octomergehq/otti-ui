/**
 * The search page's state, all of it in its address (`/search?q=…`), so that Back, a reload and a shared link show the
 * same search: `q` the search, `kind` one kind of match (a tab; none is All), `time` how far back, `from=me` only the
 * user's own messages (with All or Messages), `whose=mine` only the user's own sessions, `project` one of the user's
 * projects (its ID), `subagents=exclude` no sub-agents, `sort=newest` the newest first (else the best match first) and
 * `page` from 2. Values the page doesn't know read as their default.
 */
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import {
  CONVERSATION_SEARCH_MAX_QUERY_LENGTH,
  SESSION_SEARCH_MAX_PAGE,
  type ConversationSearchKind,
  type SessionSearchSort,
} from "../../../shared/conversation-search";

/** The kinds the index holds, as the page's tabs name them; All is no kind. */
export const SEARCH_KIND_TABS = [
  { kind: null, label: "All" },
  { kind: "message", label: "Messages" },
  { kind: "tool", label: "Tool calls" },
  { kind: "error", label: "Errors" },
] as const satisfies ReadonlyArray<{ kind: ConversationSearchKind | null; label: string }>;
export type SearchKind = NonNullable<(typeof SEARCH_KIND_TABS)[number]["kind"]>;

/** How far back a search looks, as the API's `since` takes it. */
export const SEARCH_TIMES = {
  hour: { label: "Past hour", since: "1h" },
  day: { label: "Past 24 hours", since: "24h" },
  week: { label: "Past week", since: "7d" },
  month: { label: "Past month", since: "30d" },
  year: { label: "Past year", since: "365d" },
} as const;
export type SearchTime = keyof typeof SEARCH_TIMES;

export const SEARCH_SORT_LABELS: Record<SessionSearchSort, string> = { best: "Best match", newest: "Newest" };

export type SearchState = {
  q: string;
  kind: SearchKind | null;
  time: SearchTime | null;
  /** Only the user's own messages: what they typed or answered. */
  fromMe: boolean;
  mine: boolean;
  project: string | null;
  /** Sub-agents too (the default), or top-level sessions only. */
  subagents: boolean;
  sort: SessionSearchSort;
  page: number;
};

export const EMPTY_SEARCH: SearchState = { q: "", kind: null, time: null, fromMe: false, mine: false, project: null, subagents: true, sort: "best", page: 1 };

const isKind = (value: string | null): value is SearchKind => SEARCH_KIND_TABS.some((tab) => tab.kind !== null && tab.kind === value);
const isTime = (value: string | null): value is SearchTime => value !== null && Object.hasOwn(SEARCH_TIMES, value);

/** Whether a kind of match can be the user's message: All and Messages can, a tool call or an error can't. */
export const kindHasMessages = (kind: SearchKind | null) => kind === null || kind === "message";

/** The search an address's query names. */
export function readSearchState(searchStr: string): SearchState {
  const params = new URLSearchParams(searchStr);
  const kind = params.get("kind");
  const time = params.get("time");
  const page = Number(params.get("page") ?? "1");
  const known = isKind(kind) ? kind : null;
  return {
    q: (params.get("q") ?? "").slice(0, CONVERSATION_SEARCH_MAX_QUERY_LENGTH),
    kind: known,
    time: isTime(time) ? time : null,
    fromMe: params.get("from") === "me" && kindHasMessages(known),
    mine: params.get("whose") === "mine",
    project: params.get("project")?.trim() || null,
    subagents: params.get("subagents") !== "exclude",
    sort: params.get("sort") === "newest" ? "newest" : "best",
    page: Number.isInteger(page) && page >= 1 && page <= SESSION_SEARCH_MAX_PAGE ? page : 1,
  };
}

/** A search as its address's query, defaults left out. */
export function searchRecord(state: SearchState): Record<string, string> {
  return {
    ...(state.q.trim() ? { q: state.q.trim() } : {}),
    ...(state.kind ? { kind: state.kind } : {}),
    ...(state.time ? { time: state.time } : {}),
    ...(state.fromMe && kindHasMessages(state.kind) ? { from: "me" } : {}),
    ...(state.mine ? { whose: "mine" } : {}),
    ...(state.project ? { project: state.project } : {}),
    ...(state.subagents ? {} : { subagents: "exclude" }),
    ...(state.sort !== "best" ? { sort: state.sort } : {}),
    ...(state.page > 1 ? { page: String(state.page) } : {}),
  };
}

/** The page's address for a search. */
export function searchHref(state: SearchState): string {
  const query = new URLSearchParams(searchRecord(state)).toString();
  return query ? `${APP_ROUTE_PATHS.search}?${query}` : APP_ROUTE_PATHS.search;
}

/** Whether a search narrows by more than its words (the filters a \"no results\" page offers to clear). */
export const hasFilters = (state: SearchState) => !!(state.kind || state.time || state.fromMe || state.mine || state.project || !state.subagents);

/** The filters every search of a session's matches shares with the search page (its kind, its time, whose). */
export function matchFilters(state: SearchState) {
  return {
    ...(state.kind ? { kind: state.kind } : {}),
    ...(state.time ? { since: SEARCH_TIMES[state.time].since } : {}),
    ...(state.fromMe && kindHasMessages(state.kind) ? { from: "me" as const } : {}),
    ...(state.mine ? { mine: "true" as const } : {}),
  };
}

/** The search as `searchSessions` takes it. */
export function sessionSearchQuery(state: SearchState) {
  return {
    q: state.q.trim(),
    ...matchFilters(state),
    ...(state.project ? { project: state.project } : {}),
    ...(state.subagents ? {} : { subagents: "false" as const }),
    ...(state.sort !== "best" ? { sort: state.sort } : {}),
    ...(state.page > 1 ? { page: state.page } : {}),
  };
}
