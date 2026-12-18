/**
 * A chat loaded before it opens. The chat page shows nothing of a chat until a window of its transcript has
 * come (`getChatSession`; the route's loading state meanwhile), and no composer until the models its project and
 * branch offer have (`getModelProviders`; "Loading composer…"): on every chat not opened in the last five minutes,
 * the page beside the sidebar went blank twice on the way, for 0.2 to 1 s. The sidebar asks for both while the pointer
 * rests on a chat's row, or the keyboard does, and at once when the row is pressed, so that opening it shows it at
 * once. The answers go where the page reads them (the same keys and requests), and one still fresh isn't asked again.
 */
import { client, queryClient } from "@/api/client";
import { chatSessionQueryOptions } from "./chat-session-registry";
import { modelProvidersQueryKey } from "./model-selection";

/** How long the pointer rests on a row before its chat loads: passing over rows on the way elsewhere loads nothing. */
const REST_MS = 100;

/** Where a chat works: its project and branch, neither for a workspace chat. */
export type ChatPlace = { projectId: string | null; branchName: string | null };

let resting: { sessionId: string; timer: ReturnType<typeof setTimeout> } | null = null;

/** Loads what opening the chat waits for, now. A failure is the page's to show when the chat opens (it asks again). */
export function prefetchChat(sessionId: string, place: ChatPlace) {
  cancelChatPrefetch();
  const session = chatSessionQueryOptions(sessionId);
  void queryClient.prefetchQuery({ queryKey: session.queryKey, queryFn: () => client.getChatSession(session.queryData), retry: false });
  void queryClient.prefetchQuery({
    queryKey: [...modelProvidersQueryKey(place.projectId, place.branchName)],
    queryFn: () => client.getModelProviders({ query: { projectId: place.projectId ?? undefined, branchName: place.branchName ?? undefined } }),
    retry: false,
  });
}

/** Loads it once the pointer (or the keyboard's focus) has rested on its row; resting on another row instead cancels it. */
export function prefetchChatOnRest(sessionId: string, place: ChatPlace) {
  if (resting?.sessionId === sessionId) return;
  cancelChatPrefetch();
  resting = { sessionId, timer: setTimeout(() => prefetchChat(sessionId, place), REST_MS) };
}

/** The pointer or the focus left the row (any row's, without `sessionId`) before it rested there. */
export function cancelChatPrefetch(sessionId?: string) {
  if (!resting || (sessionId !== undefined && resting.sessionId !== sessionId)) return;
  clearTimeout(resting.timer);
  resting = null;
}
