/**
 * The session table: every session one row, a sub-agent as much as a main session, each filed under its own project.
 * A project's Sessions page lists the project's sessions, All sessions every project's and the workspace chats.
 *
 * The rows are a tree (`kind` all): a session's row is under its parent's (the session that started it) when that
 * session is in the table's scope, else it is a top-level row. Sub-agents (`kind` sub) is the flat list of every
 * sub-agent. A row's activity key is the latest activity of it or any session under it, so a conversation, and every
 * group within it, sorts by the latest work in it.
 *
 * What narrows it:
 *
 * - the scope, always: the project (a project's page), which sessions (`kind`), whose (everyone, mine, a team's other
 *   members') and the search, whose words must all be found in a session's name, its branch, its project or one of
 *   its tags;
 * - the filter: conditions on a session's own facts (chips on the page), all of which must match (`and`) or any of
 *   which (`or`). Each condition has its values, any of which matches, or with `not` none of which.
 *
 * While a search or a filter is on, the tree holds the matches and the sessions above them, as context.
 *
 * Shared by the page, which builds the filter, and the API (`getSessionTable`), which
 * compiles it to SQL for the user's own sessions and evaluates it here for teammates' (`sessionTableMatches`). It is
 * not the sidebar's filter language (shared/chat-filter.ts): there a conversation matches through any of its sessions,
 * here every session answers for itself, and a sub-agent is a row like any other.
 */
import { z } from "zod";

/** What a session's agent does (`STATUS_SQL` in catalog.ts, `executionChatStatuses` in chat-filter.ts), and `idle`:
 * none of them, such as a chat that never ran. */
export const SESSION_TABLE_STATUSES = ["asking", "running", "waiting", "stopped", "done", "idle"] as const;
export type SessionTableStatus = (typeof SESSION_TABLE_STATUSES)[number];
/** The statuses a session's facts hold; `idle` is having none of them. */
export type SessionTableActiveStatus = Exclude<SessionTableStatus, "idle">;

/** How recently a session was last active or created: within the last hour, day, week, 30 or 90 days. */
export const SESSION_TABLE_PERIODS = ["1h", "1d", "7d", "30d", "90d"] as const;
export type SessionTablePeriod = (typeof SESSION_TABLE_PERIODS)[number];
const HOUR = 3_600_000;
export const SESSION_TABLE_PERIOD_MS: Record<SessionTablePeriod, number> = { "1h": HOUR, "1d": 24 * HOUR, "7d": 7 * 24 * HOUR, "30d": 30 * 24 * HOUR, "90d": 90 * 24 * HOUR };

/** The table's orders, each by a column: last activity, creation, name, status, project and branch. */
export const SESSION_TABLE_SORTS = ["activity", "created", "name", "status", "project", "branch"] as const;
export type SessionTableSort = (typeof SESSION_TABLE_SORTS)[number];
export type SessionTableDirection = "asc" | "desc";
/** A column's first direction: the latest first for times, else from A (and from Asking for the status). */
export const SESSION_TABLE_FIRST_DIRECTION: Record<SessionTableSort, SessionTableDirection> = {
  activity: "desc",
  created: "desc",
  name: "asc",
  status: "asc",
  project: "asc",
  branch: "asc",
};

/** Which sessions the table holds: all of them, as a tree (sub-agents under the sessions that started them), or the
 * sub-agents alone, as a flat list. */
export const SESSION_TABLE_KINDS = ["all", "sub"] as const;
export type SessionTableKind = (typeof SESSION_TABLE_KINDS)[number];

/** How many rows a group (a session's sub-agents in the tree) lists at first, and how many more each "Show more"
 * inside it adds. */
export const SESSION_TABLE_GROUP_PAGE = 20;
export const SESSION_TABLE_GROUP_MORE = 50;
/** At most this many rows a page (or a group's answer) lists, at every level, as the flat table listed at most: with
 * every group open (Expand all) a page could otherwise list every session. The rows past it are the last in the
 * page's order (depth first), so the rows listed are still a tree. */
export const SESSION_TABLE_ROWS_MAX = 1000;
/** At most this many groups a page remembers as open, the latest opened. */
export const SESSION_TABLE_OPEN_MAX = 500;
/** A group in `open` is named by the start of its session's ID: 500 open groups fit in an address. Two sessions that
 * share a start (one in four billion for two IDs) only make the server send rows the page doesn't show. */
export const SESSION_TABLE_OPEN_PREFIX = 8;
/** At most this many characters of `open`. */
export const SESSION_TABLE_OPEN_MAX_LENGTH = 8000;

/** `open`'s entries: a group's ID prefix, and how many of its rows it lists where that isn't the first page. */
export type SessionTableOpenGroup = { id: string; count?: number };

/** The open groups as `getSessionTable` takes them: `<prefix>` or `<prefix>:<count>`, comma-separated, sorted, each
 * once (the largest count), so that the same groups make the same request. */
export function formatSessionTableOpen(groups: Iterable<SessionTableOpenGroup>): string {
  const counts = new Map<string, number>();
  for (const { id, count } of groups) {
    const prefix = id.slice(0, SESSION_TABLE_OPEN_PREFIX);
    if (!prefix || /[,:]/.test(prefix)) continue;
    counts.set(prefix, Math.max(counts.get(prefix) ?? 0, count ?? 0));
  }
  return [...counts]
    .sort(([left], [right]) => compareCodePoints(left, right))
    .map(([prefix, count]) => (count > SESSION_TABLE_GROUP_PAGE ? `${prefix}:${count}` : prefix))
    .join(",");
}

/** `open` read back: each group's prefix with how many of its rows it lists. Entries that don't read are left out. */
export function parseSessionTableOpen(text: string | undefined): Map<string, number> {
  const groups = new Map<string, number>();
  for (const entry of (text ?? "").split(",")) {
    const [prefix = "", count] = entry.trim().split(":");
    if (!prefix || prefix.length > SESSION_TABLE_OPEN_PREFIX) continue;
    const listed = count === undefined ? SESSION_TABLE_GROUP_PAGE : Number(count);
    if (!Number.isInteger(listed) || listed < 1) continue;
    groups.set(prefix, Math.min(Math.max(listed, groups.get(prefix) ?? 0), 1000));
  }
  return groups;
}

/** The page's views: the table with sub-rows, the tree (the only view on a phone) and the timeline. */
export const SESSION_TABLE_VIEWS = ["table", "tree", "timeline"] as const;
export type SessionTableView = (typeof SESSION_TABLE_VIEWS)[number];

/** The timeline's ranges: the last 24 hours, 2 days, 7 days, or the rows shown (`fit`). */
export const SESSION_TIMELINE_RANGES = ["24h", "2d", "7d", "fit"] as const;
export type SessionTimelineRange = (typeof SESSION_TIMELINE_RANGES)[number];
export const SESSION_TIMELINE_RANGE_MS: Record<Exclude<SessionTimelineRange, "fit">, number> = { "24h": 24 * 3_600_000, "2d": 48 * 3_600_000, "7d": 7 * 24 * 3_600_000 };
/** At most this many top-level rows a request for the timeline's runs names (`getSessionTableRuns`), and this many
 * runs it answers per session, nearby ones merged. */
export const SESSION_TIMELINE_ROOTS_MAX = 60;
export const SESSION_TIMELINE_RUNS_MAX = 120;
/** What pointing at a run of the timeline shows (`getSessionTableRunEvents`): the runs that started in its stretch
 * (the runs its segment merged), at most this many, each with at most this many of the inputs it took (what started
 * it first), each input's words cut to this many characters. */
export const SESSION_TIMELINE_EVENT_RUNS_MAX = 5;
export const SESSION_TIMELINE_RUN_EVENTS_MAX = 4;
export const SESSION_TIMELINE_EVENT_TEXT_MAX = 400;

/** A project condition's value for the workspace chats, which have no project. */
export const WORKSPACE_PROJECT = "workspace";

export const SESSION_TABLE_MAX_CONDITIONS = 16;
export const SESSION_TABLE_FILTER_MAX_LENGTH = 8000;
export const SESSION_TABLE_SEARCH_MAX_LENGTH = 200;
/** At most this many words of a search count. */
const SEARCH_MAX_WORDS = 8;

const value = z.string().trim().min(1).max(200);
const not = z.boolean().optional();
/**
 * One condition, a chip on the page:
 *
 * - `status`: what the session's agent does, any of `values`;
 * - `unseen`: a main chat whose result or question the user hasn't seen (a sub-agent never is);
 * - `draft`: the user saved a draft in it;
 * - `tag`: it carries one of the user's tags named in `values`;
 * - `project`: it works in one of the projects (IDs; `workspace` for the workspace chats);
 * - `branch`: its branch's name contains one of `values`, ignoring case;
 * - `parent`: a sub-agent, at any depth, of one of the sessions in `values` (a main session's sub-agents count shows it);
 * - `family`: one of the sessions in `values` or a sub-agent of it at any depth, a session with its sub-agents (the
 *   sub-agents menus' Open in All sessions shows it);
 * - `active`, `created`: last active, or created, within the last `within`;
 * - `archived`: in a conversation the user archived. The table leaves archived
 *   conversations out unless a condition names this field: then they are in its scope, and this one matches them.
 *
 * `not` turns it around: none of the values, seen, no draft, not within the period, live.
 */
export const sessionTableConditionSchema = z.discriminatedUnion("field", [
  z.object({ field: z.literal("status"), not, values: z.array(z.enum(SESSION_TABLE_STATUSES)).min(1).max(SESSION_TABLE_STATUSES.length) }),
  z.object({ field: z.literal("unseen"), not }),
  z.object({ field: z.literal("draft"), not }),
  z.object({ field: z.literal("archived"), not }),
  z.object({ field: z.literal("tag"), not, values: z.array(value).min(1).max(50) }),
  z.object({ field: z.literal("project"), not, values: z.array(value).min(1).max(100) }),
  z.object({ field: z.literal("branch"), not, values: z.array(value).min(1).max(10) }),
  z.object({ field: z.literal("parent"), not, values: z.array(value).min(1).max(20) }),
  z.object({ field: z.literal("family"), not, values: z.array(value).min(1).max(20) }),
  z.object({ field: z.literal("active"), not, within: z.enum(SESSION_TABLE_PERIODS) }),
  z.object({ field: z.literal("created"), not, within: z.enum(SESSION_TABLE_PERIODS) }),
]);
export type SessionTableCondition = z.infer<typeof sessionTableConditionSchema>;
export type SessionTableField = SessionTableCondition["field"];

export const sessionTableFilterSchema = z.object({
  join: z.enum(["and", "or"]),
  conditions: z.array(sessionTableConditionSchema).max(SESSION_TABLE_MAX_CONDITIONS),
});
export type SessionTableFilter = z.infer<typeof sessionTableFilterSchema>;
export type SessionTableJoin = SessionTableFilter["join"];

export type SessionTableFilterParse = { ok: true; filter: SessionTableFilter | null } | { ok: false; error: string };

/** The filter the page sent (JSON, `formatSessionTableFilter`), or what is wrong with it. None, or no conditions, filters nothing. */
export function parseSessionTableFilter(text: string | undefined): SessionTableFilterParse {
  if (!text?.trim()) return { ok: true, filter: null };
  if (text.length > SESSION_TABLE_FILTER_MAX_LENGTH) return { ok: false, error: `Use at most ${SESSION_TABLE_FILTER_MAX_LENGTH} characters` };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "The filter is not JSON" };
  }
  const parsed = sessionTableFilterSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue ? `${issue.path.join(".") || "filter"}: ${issue.message}` : "The filter is not valid" };
  }
  return { ok: true, filter: parsed.data.conditions.length ? parsed.data : null };
}

/** The filter as the query sends it: JSON in one key order, so the same filter shares a cache entry; empty without conditions. */
export function formatSessionTableFilter(filter: SessionTableFilter | null): string {
  if (!filter?.conditions.length) return "";
  return JSON.stringify({
    join: filter.join,
    conditions: filter.conditions.map((condition) => {
      const { field, not: negated } = condition;
      const head = negated ? { field, not: true } : { field };
      if ("within" in condition) return { ...head, within: condition.within };
      if ("values" in condition) return { ...head, values: condition.values };
      return head;
    }),
  });
}

/** Whether a filter brings archived conversations into the table's scope: one of its conditions names `archived`. */
export const sessionTableIncludesArchived = (filter: SessionTableFilter | null): boolean => !!filter?.conditions.some((condition) => condition.field === "archived");

/** A search's words, in lower case: each must be found somewhere in a session for it to match. */
export function sessionTableSearchWords(search: string | undefined): string[] {
  const words = (search ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return [...new Set(words)].slice(0, SEARCH_MAX_WORDS).map((word) => word.slice(0, SESSION_TABLE_SEARCH_MAX_LENGTH));
}

/** A word as found in a tag's name, which has dashes for spaces and underscores (as the sidebar's filter finds tags). */
export const tagSearchWord = (word: string) => word.replace(/[\s_]+/g, "-");

/** What the filter and the search read of a session outside SQL: a teammate's, which the server evaluates here. */
export type SessionTableFacts = {
  id: string;
  /** The sessions above it, nearest first: the one that started it, …, its conversation's main session; none for a
   * main session. */
  ancestors: readonly string[];
  statuses: ReadonlySet<SessionTableActiveStatus>;
  unseen: boolean;
  draft: boolean;
  /** In a conversation the user archived (a teammate's never is: its owner's archive is the owner's own). */
  archived: boolean;
  /** The user's tags on it, by name. */
  tags: readonly string[];
  /** Its project in the user's projects; null for a workspace chat. */
  projectId: string | null;
  branchName: string | null;
  /** Epoch milliseconds. */
  activeAt: number;
  createdAt: number;
};

function conditionMatches(condition: SessionTableCondition, facts: SessionTableFacts, now: number): boolean {
  switch (condition.field) {
    case "status":
      return condition.values.some((status) => (status === "idle" ? facts.statuses.size === 0 : facts.statuses.has(status)));
    case "unseen":
      return facts.unseen;
    case "draft":
      return facts.draft;
    case "archived":
      return facts.archived;
    case "tag":
      return condition.values.some((name) => facts.tags.includes(name));
    case "project":
      return condition.values.includes(facts.projectId ?? WORKSPACE_PROJECT);
    case "branch": {
      const branch = facts.branchName?.toLowerCase();
      return !!branch && condition.values.some((text) => branch.includes(text.toLowerCase()));
    }
    case "parent":
      return condition.values.some((id) => facts.ancestors.includes(id));
    case "family":
      return condition.values.includes(facts.id) || condition.values.some((id) => facts.ancestors.includes(id));
    case "active":
      return facts.activeAt >= now - SESSION_TABLE_PERIOD_MS[condition.within];
    case "created":
      return facts.createdAt >= now - SESSION_TABLE_PERIOD_MS[condition.within];
  }
}

/** Whether a session matches the filter (`now` in epoch milliseconds). No filter matches everything. */
export function sessionTableMatches(filter: SessionTableFilter | null, facts: SessionTableFacts, now: number): boolean {
  if (!filter?.conditions.length) return true;
  const matches = (condition: SessionTableCondition) => conditionMatches(condition, facts, now) !== !!condition.not;
  return filter.join === "and" ? filter.conditions.every(matches) : filter.conditions.some(matches);
}

/** Whether every word of a search is found in one of `texts` (name, branch, project) or in a tag's name. */
export function sessionTableSearchMatches(words: readonly string[], texts: ReadonlyArray<string | null | undefined>, tags: readonly string[]): boolean {
  const haystacks = texts.flatMap((text) => (text ? [text.toLowerCase()] : []));
  const tagNames = tags.map((tag) => tag.toLowerCase());
  return words.every((word) => haystacks.some((text) => text.includes(word)) || tagNames.some((tag) => tag.includes(tagSearchWord(word))));
}

/** The order of statuses in the Status column: what needs the user first, then what works, then what rests. A session
 * with several (asking while it works) sorts by the first of them. */
const STATUS_ORDER: readonly SessionTableActiveStatus[] = ["asking", "running", "waiting", "stopped", "done"];
export function sessionTableStatusRank(statuses: ReadonlySet<SessionTableActiveStatus>): number {
  const index = STATUS_ORDER.findIndex((status) => statuses.has(status));
  return index === -1 ? STATUS_ORDER.length : index;
}

/**
 * What the table orders a session by: its ID, activity and creation (epoch microseconds, Postgres's precision), and
 * per column its name (in lower case), its status's rank, its project's name (in lower case; null for a workspace
 * chat) and its branch's name (null for a workspace chat). In the tree its activity is its subtree's latest; in the
 * flat Sub-agents list its own.
 */
export type SessionTableKey = { id: string; active: number; created: number; name: string | null; status: number; project: string | null; branch: string | null };

/** Strings in code point order, which is UTF-8's byte order (Postgres's COLLATE "C"). */
export function compareCodePoints(left: string, right: string): number {
  let index = 0;
  while (index < left.length && index < right.length) {
    const a = left.codePointAt(index)!, b = right.codePointAt(index)!;
    if (a !== b) return a < b ? -1 : 1;
    index += a > 0xffff ? 2 : 1;
  }
  return left.length - right.length;
}

/**
 * The table's order, as the server's SQL has it (`orderSql` in session-table.ts), so that the user's own sessions,
 * ordered by the statement, and teammates', ordered here, merge into one order: the column in its direction, the
 * names nulls last whatever the direction, then the latest activity first and the ID, for times by the column alone.
 * The tree orders the top-level rows, and the rows of every group within their group, this way.
 */
export function compareSessionTableKeys(sort: SessionTableSort, direction: SessionTableDirection) {
  const sign = direction === "asc" ? 1 : -1;
  const byId = (left: SessionTableKey, right: SessionTableKey) => compareCodePoints(left.id, right.id);
  const latestFirst = (left: SessionTableKey, right: SessionTableKey) => right.active - left.active || -byId(left, right);
  const text = (left: string | null, right: string | null) => (left === null || right === null ? (left === null ? 1 : 0) - (right === null ? 1 : 0) : sign * compareCodePoints(left, right));
  return (left: SessionTableKey, right: SessionTableKey): number => {
    switch (sort) {
      case "activity":
        return sign * (left.active - right.active) || sign * byId(left, right);
      case "created":
        return sign * (left.created - right.created) || sign * byId(left, right);
      case "status":
        return sign * (left.status - right.status) || latestFirst(left, right);
      case "name":
        return text(left.name, right.name) || latestFirst(left, right);
      case "project":
        return text(left.project, right.project) || latestFirst(left, right);
      case "branch":
        return text(left.branch, right.branch) || latestFirst(left, right);
    }
  };
}
