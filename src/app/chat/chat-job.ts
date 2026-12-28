import { api } from "@/api/client";
import { isChatNotFoundError } from "./chat-session-registry";
import { isChatGone } from "./deleted-chats";

/**
 * The conversation a chat belongs to: the chat it began with, first, and every sub-agent under that at any depth, in
 * whichever projects they work, each with its name, status, links and latest activity.
 *
 * What the chat's page shows around the transcript comes from this one answer: the header (the chat's name, the chat that
 * started it, its sub-agents), the tab's title, the sidebar's Agents and a sub-agent's Stop. The page read all chats of
 * the project for it before: in a large project megabytes, asked for again whenever one of those chats changed.
 *
 * Its key is under the recent chats' (`getRecentChats`), so whatever refreshes those refreshes it: the change feed, when
 * any chat changes, and the app's own renames, archives and deletions.
 */
export function chatJobQueryOptions(sessionId: string, enabled = true) {
  return {
    queryKey: ["getRecentChats", "job", sessionId],
    queryData: { params: { sessionId } },
    // Asking again does not make a missing chat appear.
    retry: (failureCount: number, error: unknown) => !isChatNotFoundError(error) && failureCount < 1,
    // A chat gone for this tab is asked for no more (deleted-chats.ts).
    enabled: () => enabled && !!sessionId && !isChatGone(sessionId),
  };
}

/** The conversation the chat belongs to; undefined until it has come. */
export function useChatJob(sessionId: string, enabled = true) {
  const query = api.getChatSessionJob.useQuery(chatJobQueryOptions(sessionId, enabled));
  return query.data?.status === 200 ? query.data.payload : undefined;
}
