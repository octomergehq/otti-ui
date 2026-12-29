/**
 * How a published chat opens. Whoever follows its link doesn't know it yet, so it starts at its first message rather
 * than at its end, and beside it stands what has something to show, never an empty panel: the plan it shows, else its
 * branch's changes where its owner shows the code, else only the sidebar's strip. A chat whose agent works opens at its
 * end, which its reader then follows, and a link to one of its messages (`?item=…`) shows that message.
 */
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/api/client";
import { isAgentStartupStatus, isRecoveringStatus } from "@/app/chat/agent-start-status";
import { acquireChatSessionClient } from "@/app/chat/chat-session-registry";
import { readPanelRequest, useChatSidePanel } from "@/app/chat/chat-side-panel";
import type { ChatSidebarTab } from "@/app/chat/chat-sidebar/types";
import { loadFirstRows } from "@/app/chat/first-rows";
import { teamRepositoryFactsRead } from "@/app/chat/repository-source";
import { readsBranch, type ReaderSessionInfo } from "@/app/teams/shared-session-info";
import type { ChatSession } from "../../../shared/chat-session";
import { PUBLIC_READ_TEAM } from "../../../shared/public-sessions";
import { readTranscriptLink } from "../../../shared/transcript-link";

export type PublishedChatOpening = {
  /** The chat, with the items of its first rows where it opens at them. */
  session: ChatSession;
  atStart: boolean;
  /** The tab its sidebar opens at by itself; null, and only the strip shows (`setDefaultTab`). */
  sidebarTab: ChatSidebarTab | null;
};

/** The page waits at most this long for what it opens with. */
const OPENING_WAIT_MS = 2_000;

/** Its agent works, or goes on by itself. */
const isAtWork = ({ agentRunning, status }: ChatSession) => agentRunning || isAgentStartupStatus(status) || isRecoveringStatus(status) || status.status === "waiting";

/** Whether its branch has work of its own to show, as the server last compared it with the primary branch. */
async function branchHasWork(sessionId: string): Promise<boolean> {
  const { select, ...read } = teamRepositoryFactsRead(PUBLIC_READ_TEAM, sessionId);
  const { ownWork } = select(await queryClient.fetchQuery({ ...read, retry: false })).state;
  return (ownWork.commits ?? 0) > 0 || ownWork.uncommitted === true;
}

/** `work`'s result, or `otherwise` when it fails or takes too long. */
const inTime = <T>(work: Promise<T>, otherwise: T): Promise<T> =>
  Promise.race([work.catch(() => otherwise), new Promise<T>((resolve) => setTimeout(() => resolve(otherwise), OPENING_WAIT_MS))]);

async function openPublishedChat(sessionId: string, session: ChatSession, info: ReaderSessionInfo, hasSidebar: boolean): Promise<PublishedChatOpening> {
  const { search } = window.location;
  const atStart = !isAtWork(session) && !readTranscriptLink(search);
  const readsChanges = hasSidebar && !session.shownPlan && !readPanelRequest(search) && readsBranch(info);
  const client = atStart ? acquireChatSessionClient({ sessionId, session, team: PUBLIC_READ_TEAM }) : null;
  const [hasChanges] = await Promise.all([readsChanges && inTime(branchHasWork(sessionId), false), client && inTime(loadFirstRows(client), undefined)]);
  return { session: client?.getState() ?? session, atStart, sidebarTab: session.shownPlan ? "plan" : hasChanges ? "git" : null };
}

/** How the published chat opens, once `session` and `info` have come; null until then, and while what it opens with
 * loads. */
export function usePublishedChatOpening(sessionId: string, session: ChatSession | null, info: ReaderSessionInfo | null): PublishedChatOpening | null {
  const hasSidebar = useChatSidePanel().large === true;
  const opening = useQuery({
    queryKey: ["publishedChatOpening", sessionId],
    queryFn: () => openPublishedChat(sessionId, session!, info!, hasSidebar),
    enabled: session !== null && info !== null,
    // Asked once as the page opens, and again when it opens anew.
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
  });
  return opening.data ?? null;
}
