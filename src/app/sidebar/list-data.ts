/**
 * The list's data: `getSessionList`, the one query that holds the user's conversations and their teammates' shared
 * ones, and the shapes rows read.
 *
 * The query is keyed under `getRecentChats` and `seen` (`["getRecentChats", "seen", "list", …]`): every change
 * feed family that refreshes recent chats refreshes the list too (sessions, drafts, what the user has seen,
 * remediation, worker switches, maintenance), and so do the app's own invalidations after a rename, a deletion or a
 * new chat. The server's `teamSessions` family names the key as well, for teammates' sessions.
 *
 * `keep` (the open chat and the one open before it) is sent but left out of the key: opening another chat refreshes
 * the same list rather than starting another one, which would show the rows of the previous request until its own
 * arrived, or a copy of the list as it was the last time that chat was open. So are what moves ask for (`moves`:
 * folders.ts), which show in the answer at hand before the server knows of them.
 *
 * Another page is another key, and the answers of the last ones stay for a quick return. An answer from before a change
 * isn't one of them: shown again, it would bring back the list as it was for as long as its request takes. It goes with
 * the change (`forgetOldAnswers`), and the list shows its latest answer until the next.
 */
import { keepPreviousData } from "@tanstack/react-query";
import { api, queryClient } from "@/api/client";
import type { ReaderPlace, SessionListGroup, SessionListOwnRow, SessionListResponse, SessionListTeammateRow } from "../../../contract";
import { getDisplayChatSessionName } from "../../../shared/chat-session-display";
import type { SessionTarget } from "../../../shared/session-target";
import type { WorkItem } from "../../../shared/work-items";
import { sessionExecutionOf, sessionStatusIndicator, type IndicatorOptions, type SessionExecutionWire, type SessionStatusIndicator } from "../../../shared/session-execution";

export type { ReaderPlace, SessionListGroup, SessionListResponse };

/** The list query's parameters, as the head and the open projects make them. */
export type SessionListParams = {
  /** Per group (its key: a project's ID, `workspace`, a team project's `repo:<repository key>`, a folder's `folder:<ID>`): how many conversations
   * to list (`*` for every group not named). With `byBranch`, a group's count is how many each of its branch headings
   * lists. */
  open?: ReadonlyMap<string, number>;
  /** By branch (`byBranch`): how many branches each open group lists (`*` for every group not named), and per group
   * and branch how many conversations its heading lists where it isn't the group's count. */
  byBranch?: boolean;
  branches?: ReadonlyMap<string, number>;
  branchOpen?: ReadonlyArray<readonly [group: string, branchName: string, count: number]>;
  order: "activity" | "created" | "name";
  /** The sections the list is in (`formatSections`), and the one the open chat stays in while it is open, or that it is with
   * those that are done (`KEPT_DONE`), which is not part of the query's key: which list it is doesn't follow from it. */
  sections?: string;
  kept?: string;
  /** When the day began here, for a filter or a rule that asks what is of today. */
  today?: string;
  /** How often the list is asked again by itself, for one that asks what is of the last hours or days. */
  refreshMs?: number;
  whose: string;
  filter: string;
  /** The words of the name looked for, one space apart; empty for none. */
  search: string;
  /** The open chat and the one open before it, listed in their groups even beyond the page. Not part of the query's
   * key. */
  keep?: readonly string[];
  /** What the moves of chats ask of the pages: the chats that stay listed where they were put, and how many a group lists
   * since (`listMoves`). Not part of the query's key either. */
  moves?: { moved: readonly string[] } & Pick<SessionListParams, "open" | "branches" | "branchOpen">;
  include?: readonly string[];
  /** Only what this folder of the user's holds, with the folders and projects in it. */
  within?: string | null;
  /** The view these are pages of, named by everything that decides the list but how much of it is asked for. Part of the
   * query's key, for what looks at its pages (folders.ts). */
  view: string;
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

/** `<group>:<n>:<branch>` entries, the group's key and the branch's name URI-encoded (they may hold `,` and `:`), in one
 * order so that the same pages share a cache entry. */
const encodeBranchOpen = (entries: SessionListParams["branchOpen"]) =>
  entries?.length
    ? entries
        .map(([group, branchName, count]) => `${encodeURIComponent(group)}:${count}:${encodeURIComponent(branchName)}`)
        .sort()
        .join(",")
    : undefined;

/** A branch of a group, where pages are kept by branch. */
export const branchPageKey = (group: string, branch: string) => JSON.stringify([group, branch]);

/** How many conversations the request of a key's query (`useSessionListQuery`) lists of a group, or by branch of one of its
 * branches. */
export function pageAsked(query: { open?: string; branchOpen?: string }, group: string, branch?: string): number {
  if (branch !== undefined)
    for (const entry of query.branchOpen?.split(",") ?? []) {
      const [key, count, name] = entry.split(":");
      if (decodeURIComponent(key!) === group && decodeURIComponent(name!) === branch) return Number(count);
    }
  return countIn(query.open, group);
}
/** How many of a group's branches it lists. */
export const branchesAsked = (query: { branches?: string }, group: string) => countIn(query.branches, group);
/** A group's count in `encodeCounts`' words. */
function countIn(text: string | undefined, group: string): number {
  const counts = new Map((text?.split(",") ?? []).map((entry) => [decodeURIComponent(entry.slice(0, entry.lastIndexOf(":"))), Number(entry.slice(entry.lastIndexOf(":") + 1))]));
  return counts.get(group) ?? counts.get("*") ?? 0;
}

/** What the list renders from: the response, whether it is a previous key's (while a new filter or page loads), and
 * whether the first answer is pending or failed. Changes of anything else (a refetch starting and ending) render
 * nothing. */
const LIST_RESULT_PROPS = ["data", "isPending", "isError", "isPlaceholderData"] as const;

const LIST_KEY = ["getRecentChats", "seen", "list"] as const;
/** The sidebar's list's own answers: a table of chats keeps its pages under the same key, with a name after it. */
const isListAnswer = (key: readonly unknown[]) => LIST_KEY.every((part, index) => key[index] === part) && typeof key[LIST_KEY.length] === "object";

let forgetting = false;
/** While a list shows, its other answers go once a change makes them old. */
function forgetOldAnswers() {
  if (forgetting) return;
  forgetting = true;
  const cache = queryClient.getQueryCache();
  cache.subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "invalidate" || event.query.getObserversCount() > 0 || !isListAnswer(event.query.queryKey)) return;
    if (cache.findAll({ queryKey: LIST_KEY, type: "active" }).some((query) => isListAnswer(query.queryKey))) queueMicrotask(() => event.query.getObserversCount() === 0 && cache.remove(event.query));
  });
}

/** The list, kept on screen while a new filter or page loads (the rows stay until theirs arrive). */
export function useSessionListQuery(params: SessionListParams, enabled = true) {
  forgetOldAnswers();
  const query = {
    open: encodeCounts(params.open),
    // The chats that are done are a group of their own in every layout.
    done: "true" as const,
    byBranch: params.byBranch ? ("true" as const) : undefined,
    branches: params.byBranch ? encodeCounts(params.branches) : undefined,
    branchOpen: params.byBranch ? encodeBranchOpen(params.branchOpen) : undefined,
    order: params.order,
    sections: params.sections,
    today: params.today,
    whose: params.whose === "all" ? undefined : params.whose,
    filter: params.filter || undefined,
    search: params.search || undefined,
    include: params.include?.length ? [...params.include].sort().join(",") : undefined,
    within: params.within ?? undefined,
  };
  return api.getSessionList.useQuery({
    // Without `keep`, `kept` and `moves`: they change what the request asks, not which list it is.
    queryKey: [...LIST_KEY, query, params.view],
    queryData: {
      query: {
        ...query,
        open: encodeCounts(params.moves?.open ?? params.open),
        branches: params.byBranch ? encodeCounts(params.moves?.branches ?? params.branches) : undefined,
        branchOpen: params.byBranch ? encodeBranchOpen(params.moves?.branchOpen ?? params.branchOpen) : undefined,
        keep: params.keep?.length ? params.keep.join(",") : undefined,
        kept: params.kept,
        moved: params.moves?.moved.length ? params.moves.moved.join(",") : undefined,
      },
    },
    placeholderData: keepPreviousData,
    refetchInterval: params.refreshMs ?? false,
    notifyOnChangeProps: [...LIST_RESULT_PROPS],
    enabled,
  });
}

/** A row's session: the user's own, or a teammate's shared one. */
export type ListSession = OwnListSession | TeammateListSession;
/** One of the user's sessions, or of a team's own workers (`teamChat`). `activeAt` is optional for callers that list sessions from elsewhere (the branch page). */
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

/** Whether what a session asks is the user's to answer, and its news theirs to see: their own chats', and of a team's own
 * those that work for them. */
export const isYours = (session: ListSession): boolean => session.kind === "own" && session.teamChat?.yours !== false;
/** Whom one of a team's own chats works for, where that isn't the user: a list names them. */
export const worksForOther = (session: Pick<OwnListSession, "teamChat">) => (session.teamChat?.yours === false ? session.teamChat.worksFor : null);
/** Who reads the status of a row: the user or, of a team's own chat, a member of that team, who reads whom it works for
 * where that isn't them. */
export function statusReader(session: Pick<OwnListSession, "teamChat">): Pick<IndicatorOptions, "ownerName" | "member"> {
  const other = worksForOther(session);
  return session.teamChat ? { member: true, ...(other ? { ownerName: other.name } : {}) } : {};
}

/** A place that says nothing: live in the reader's lists, by no choice of theirs, no team's archive covering it. */
export const LIVE_PLACE: ReaderPlace = { archived: false, reason: null, choice: null, kept: false, teamArchives: [] };

/** Names as a sentence lists them: "Acme", "Acme and Beta", "Acme, Beta and Gamma". */
export function namesInWords(names: readonly string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
}

export const ownSession = (row: SessionListOwnRow | Omit<OwnListSession, "kind">): OwnListSession => ({ kind: "own", ...row });
export const teammateSession = (row: SessionListTeammateRow | Omit<TeammateListSession, "kind">): TeammateListSession => ({ kind: "teammate", ...row });

/** What a row of one of the user's own sessions, or of a team's, shows it as: what its agent does or asks and, once that is at
 * rest, what the user has to do in the chat (`todos`, src/app/todos). */
export const ownStatusIndicator = (session: Pick<OwnListSession, "teamChat"> & Parameters<typeof sessionExecutionOf>[0], todos?: Pick<IndicatorOptions, "todo" | "snoozed">): SessionStatusIndicator =>
  sessionStatusIndicator(sessionExecutionOf(session), { finished: true, ...statusReader(session), ...todos });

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
