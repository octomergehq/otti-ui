/**
 * The list's data: `getSessionList`, the one query that holds the user's conversations and their teammates' shared
 * ones, and the shapes rows read.
 *
 * The query is keyed under `getRecentChats` and `seen` (`["getRecentChats", "seen", "list", …]`): every change
 * feed family that refreshes recent chats refreshes the list too (sessions, drafts, tags, what the user has seen,
 * remediation, worker switches, maintenance), and so do the app's own invalidations after a rename, a deletion or a
 * new chat. The server's `teamSessions` family names the key as well, for teammates' sessions.
 *
 * `keep` (the open chat and the one open before it) is sent but left out of the key: opening another chat refreshes
 * the same list rather than starting another one, which would show the rows of the previous request until its own
 * arrived, or a copy of the list as it was the last time that chat was open.
 */
import { keepPreviousData } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { ReaderPlace, SessionListGroup, SessionListOwnRow, SessionListResponse, SessionListTeammateRow } from "../../../contract";
import { getDisplayChatSessionName } from "../../../shared/chat-session-display";
import type { SessionTarget } from "../../../shared/session-target";
import type { WorkItem } from "../../../shared/work-items";
import type { SessionExecutionWire } from "../../../shared/session-execution";

export type { ReaderPlace, SessionListGroup, SessionListResponse };

/** The list query's parameters, as the head and the open projects make them. */
export type SessionListParams = {
  /** Per group (its key: a project's ID, `workspace`, a team project's `repo:<repository key>`): how many conversations
   * to list (`*` for every group not named). With `byBranch`, a group's count is how many each of its branch headings
   * lists. */
  open?: ReadonlyMap<string, number>;
  /** By branch (`byBranch`): how many branches each open group lists (`*` for every group not named), and per group
   * and branch how many conversations its heading lists where it isn't the group's count. */
  byBranch?: boolean;
  branches?: ReadonlyMap<string, number>;
  branchOpen?: ReadonlyArray<readonly [group: string, branchName: string, count: number]>;
  /** By tag (`byTag`), as by branch with tags for branches: how many tags each open group lists, and per group and tag
   * name how many conversations its heading lists where it isn't the group's count (the empty name: the conversations
   * with none of the user's tags). */
  byTag?: boolean;
  tags?: ReadonlyMap<string, number>;
  tagOpen?: ReadonlyArray<readonly [group: string, tagName: string, count: number]>;
  /** The whole list's page, for the groupings without project rows. */
  limit?: number;
  order: "activity" | "created" | "name";
  statusFirst?: boolean;
  whose: string;
  filter: string;
  /** The open chat and the one open before it, listed in their groups even beyond the page. Not part of the query's
   * key. */
  keep?: readonly string[];
  include?: readonly string[];
};

/** `<group>:<n>` entries, the group's key URI-encoded (a team project's holds its repository key), in one order so that
 * the same pages share a cache entry. */
const encodeCounts = (open: ReadonlyMap<string, number> | undefined) =>
  open && open.size
    ? [...open]
        .sort(([left], [right]) => (left === "*" ? -1 : right === "*" ? 1 : left.localeCompare(right)))
        .map(([group, count]) => `${encodeURIComponent(group)}:${count}`)
        .join(",")
    : undefined;

/** `<group>:<n>:<name>` entries, the group's key and the branch's or tag's name URI-encoded (they may hold `,` and `:`;
 * a tag heading with no name is the conversations with no tag), in one order so that the same pages share a cache
 * entry. */
const encodeBranchOpen = (entries: SessionListParams["branchOpen"]) =>
  entries?.length
    ? entries
        .map(([group, branchName, count]) => `${encodeURIComponent(group)}:${count}:${encodeURIComponent(branchName)}`)
        .sort()
        .join(",")
    : undefined;

/** What the list renders from: the response, whether it is a previous key's (while a new filter or page loads), and
 * whether the first answer is pending or failed. Changes of anything else (a refetch starting and ending) render
 * nothing. */
const LIST_RESULT_PROPS = ["data", "isPending", "isError", "isPlaceholderData"] as const;

/** The list, kept on screen while a new filter or page loads (the rows stay until theirs arrive). */
export function useSessionListQuery(params: SessionListParams, enabled = true) {
  const query = {
    open: encodeCounts(params.open),
    byBranch: params.byBranch ? ("true" as const) : undefined,
    branches: params.byBranch ? encodeCounts(params.branches) : undefined,
    branchOpen: params.byBranch ? encodeBranchOpen(params.branchOpen) : undefined,
    byTag: params.byTag ? ("true" as const) : undefined,
    tags: params.byTag ? encodeCounts(params.tags) : undefined,
    tagOpen: params.byTag ? encodeBranchOpen(params.tagOpen) : undefined,
    limit: params.limit,
    order: params.order,
    statusFirst: params.statusFirst ? ("true" as const) : undefined,
    whose: params.whose === "all" ? undefined : params.whose,
    filter: params.filter || undefined,
    include: params.include?.length ? [...params.include].sort().join(",") : undefined,
  };
  return api.getSessionList.useQuery({
    // Without `keep`: the open chat changes what the request asks, not which list it is.
    queryKey: ["getRecentChats", "seen", "list", query],
    queryData: { query: { ...query, keep: params.keep?.length ? params.keep.join(",") : undefined } },
    placeholderData: keepPreviousData,
    notifyOnChangeProps: [...LIST_RESULT_PROPS],
    enabled,
  });
}

/** A row's session: the user's own, or a teammate's shared one. */
export type ListSession = OwnListSession | TeammateListSession;
/** One of the user's sessions. `activeAt` is optional for callers that list sessions from elsewhere (the branch page). */
export type OwnListSession = { kind: "own" } & Omit<SessionListOwnRow, "activeAt"> & { activeAt?: string; branchId?: string | null };
/** A teammate's shared session, with where it is for the reader (`place`: live, kept against a team archive, or
 * archived for them) and the teams the reader may archive its conversation for
 * (`manageSession`: as their admin). Every page that lists one gives both, from its response, else `LIVE_PLACE` and
 * no team. */
export type TeammateListSession = { kind: "teammate" } & Omit<SessionListTeammateRow, "activeAt" | "readerProjectId" | "group" | "manage" | "review"> & {
  activeAt?: string;
  /** The user's project for its repository, where it is listed; null outside one (a team page, or a team project in the
   * sidebar's list). */
  readerProjectId: string | null;
  /** The sidebar's group its conversation is in: the user's project, or a team project's `repo:<repository key>`.
   * Absent outside the list. */
  group?: string;
  manage?: string[];
  /** Its branch's review, as the list carries it: the row's git mark. Absent outside the list. */
  review?: SessionListTeammateRow["review"];
};

/** A place that says nothing: live in the reader's lists, by no choice of theirs, no team's archive covering it. */
export const LIVE_PLACE: ReaderPlace = { archived: false, reason: null, choice: null, kept: false, teamArchives: [] };

/** Names as a sentence lists them: "Acme", "Acme and Beta", "Acme, Beta and Gamma". */
export function namesInWords(names: readonly string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
}

export const ownSession = (row: SessionListOwnRow | Omit<OwnListSession, "kind">): OwnListSession => ({ kind: "own", ...row });
export const teammateSession = (row: SessionListTeammateRow | Omit<TeammateListSession, "kind">): TeammateListSession => ({ kind: "teammate", ...row });

/** The name a row shows: the chat header's ("New Chat" for a chat without a name or mode). */
export function sessionDisplayName(session: Pick<ListSession, "id" | "name" | "fixedMode" | "updatedAt">): string {
  return session.name?.trim() || session.fixedMode ? getDisplayChatSessionName(session) : "New Chat";
}

/** Where a session works, as its rows and menus need it: a teammate's, the user's project it is listed in (none in a
 * team project). */
export function sessionPlace(session: ListSession): { projectId: string | null; branchName: string | null } {
  if (session.kind === "teammate") return { projectId: session.readerProjectId, branchName: session.branchName };
  return session.target.type === "project" ? { projectId: session.target.projectId, branchName: session.target.branchName } : { projectId: null, branchName: null };
}

/** When a session was last active: its conversation's on a main session's row. */
export const sessionActiveAt = (session: Pick<ListSession, "activeAt" | "updatedAt">) => session.activeAt ?? session.updatedAt;

/** The fields every row reads, whichever kind it is. */
export type SessionRowFacts = {
  id: string;
  name: string | null;
  fixedMode?: string | null;
  parentSessionId?: string | null;
  execution?: SessionExecutionWire | null;
  agentRunning?: boolean;
  agentWaiting?: boolean;
  workItems?: WorkItem[];
  target?: SessionTarget;
  createdAt?: string | null;
  updatedAt: string;
};
