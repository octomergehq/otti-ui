import { useMemo } from "react";
import { api } from "@/api/client";
import { failedReadInterval, isChatNotFoundError } from "@/app/chat/chat-session-registry";
import type { BranchReview } from "../../../shared/branch-state";
import { isPublicReadTeam } from "../../../shared/public-sessions";
import { usePublicSessionInfo, type PublicSessionInfo } from "../public/public-session-info";
import type { TeamPerson, TeamSession } from "./team-ui";

type ShareView = { kind: "session" | "branch" | "project"; team: { slug: string; name: string }; sharedSessionId: string | null; sharedSessionName: string | null; branchName: string | null; depth: number; sharedBy: TeamPerson | null };
/** Its share with the reader, a member of the team it isn't shared with: who made it, and the session it is of, this one
 * (`depth` 0) or one above it. */
type SharedWithYou = { sharedSessionId: string; sharedSessionName: string | null; depth: number; sharedBy: TeamPerson; createdAt: string };
export type SharedSessionInfo = {
  team: { slug: string; name: string };
  session: TeamSession;
  /** The team's shares that cover it; none for one shared there with specific members. */
  shares: ShareView[];
  sharedWithYou: SharedWithYou | null;
  /** The branch's team page; none for an account workspace chat, which is on no branch, nor for a chat the team doesn't
   * read. */
  branchPath: string | null;
  /** The writable view, returned only to the authenticated session owner. */
  sourceSessionPath: string | null;
  /** The reader's own project for the session's repository, whose sidebar lists it under its branch. */
  readerProjectId: string | null;
  parent: TeamSession | null;
  subagents: TeamSession[];
  /** Direct subagents the reader can't read: only counted. */
  unreadableSubagents: number;
  /** Its branch's review record; none for a primary branch. */
  review: BranchReview | null;
};

export const teamSessionInfoQueryKey = (team: string, sessionId: string) => ["getTeamSessionInfo", team, sessionId] as const;

/** The page and its top bar share the same team-scoped metadata, never owner
 * APIs; so does the sidebar, which opens the reader's project for the
 * session's repository. */
export function useSharedSessionInfo(team: string, sessionId: string, enabled = true) {
  return api.getTeamSessionInfo.useQuery({
    queryKey: [...teamSessionInfoQueryKey(team, sessionId)],
    queryData: { params: { team, sessionId } },
    refetchInterval: failedReadInterval(15_000),
    retry: false,
    enabled,
  });
}

/** A session's head as its reader reads it: a team's shared session's, or a published conversation's
 * (`PUBLIC_READ_TEAM`), in the team's shape, with the publication that publishes it. A published one has no team,
 * shares or branch page (`team` names the web), and no writable view: its page finds its owner by the signed-in
 * visitor. */
export type ReaderSessionInfo = SharedSessionInfo & {
  publication: PublicSessionInfo["publication"] | null;
  /** The address a reader reports a published chat's page to; null for a team's, and where there is none. */
  reportTo: string | null;
};

/** Whether its reader reads the branch's Git and Code: not for an account workspace chat, which has no branch, nor for a
 * published chat whose owner didn't turn them on. */
export const readsBranch = (info: ReaderSessionInfo | null | undefined): boolean =>
  !!info && info.session.branchName !== null && (info.publication === null || info.publication.code);

/** The team a published conversation's head names: the web, which every reader of it reads it through. */
const THE_WEB = { slug: "", name: "the web" };

/** A session's name as its reader's header shows it (shared-session-header.tsx) and its tab too (chat-tab-title.ts),
 * with a placeholder until its head comes. One without a name yet, before its first message, is "New Chat" to a team's
 * reader, as in their sidebar and in its owner's header; a published one is "Untitled chat", as the server names its
 * page. */
export function readerSessionName(info: ReaderSessionInfo | null): string {
  if (!info) return "Shared chat";
  return info.session.name?.trim() || (info.publication ? "Untitled chat" : "New Chat");
}

/**
 * The head of a session its reader reads by its team (`team`, `PUBLIC_READ_TEAM` for a published conversation): a
 * team's info (`getTeamSessionInfo`) or the public one (`getPublicSessionInfo`), in one shape. `info` is null while
 * it hasn't come, and once the server answers that the reader can't read the session (`error`). A read that fails for
 * now, while the server or the network is away, leaves the last one.
 */
export function useReaderSessionInfo(team: string, sessionId: string, enabled = true) {
  const publicRead = isPublicReadTeam(team);
  const shared = useSharedSessionInfo(team, sessionId, enabled && !publicRead);
  const published = usePublicSessionInfo(sessionId, enabled && publicRead);
  const query = publicRead ? published : shared;
  const data = isChatNotFoundError(query.error) ? null : query.data;
  const info = useMemo((): ReaderSessionInfo | null => {
    if (data?.status !== 200) return null;
    if (!publicRead) return { ...(data.payload as SharedSessionInfo), publication: null, reportTo: null };
    const head = data.payload as PublicSessionInfo;
    return {
      team: THE_WEB,
      session: head.session,
      shares: [],
      sharedWithYou: null,
      branchPath: null,
      sourceSessionPath: null,
      readerProjectId: null,
      parent: head.parent,
      subagents: head.subagents,
      unreadableSubagents: head.unreadableSubagents,
      review: head.review,
      publication: head.publication,
      reportTo: head.reportTo,
    };
  }, [data, publicRead]);
  return { info, isLoading: query.isLoading, error: info ? null : query.error, refetch: query.refetch };
}
