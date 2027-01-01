/**
 * A chat loaded before it opens. The chat page shows nothing of a chat until a window of its transcript has
 * come (`getChatSession`; the route's loading state meanwhile), and no composer until the models its project and
 * branch offer have (`getModelProviders`; "Loading composer…"): on every chat not opened in the last five minutes,
 * the page beside the sidebar went blank twice on the way, for 0.2 to 1 s. The sidebar asks for both while the pointer
 * rests on a chat's row, or the keyboard does, and at once when the row is pressed, so that opening it shows it at
 * once, and for what its header and sidebar say of its conversation (`getChatSessionJob`) and its branch
 * (`getProjectBranch`), so that these don't come in after it. The answers go where the page reads them (the same keys
 * and requests), and one still fresh isn't asked again. The iPhone app's own sidebar is a view apart from the page: there
 * the page loads it.
 */
import { client, queryClient } from "@/api/client";
import { isAppSidebar } from "@/app/phone/bridge";
import { said, tellPage } from "@/app/phone/sidebar-view";
import { projectBranchQueryKey } from "@/app/sidebar/branch-state";
import { chatJobQueryOptions } from "./chat-job";
import { chatSessionQueryOptions } from "./chat-session-registry";
import { modelProvidersQueryKey } from "./model-selection";

/** How long the pointer rests on a row before its chat loads: passing over rows on the way elsewhere loads nothing. */
const REST_MS = 100;

/** Where a chat works: its project and branch, neither for a workspace chat. */
export type ChatPlace = { projectId: string | null; branchName: string | null };

let resting: { sessionId: string; timer: ReturnType<typeof setTimeout> } | null = null;

/** What the page shows nothing without: the chat's window, and the models of its place. */
const neededKeys = (sessionId: string, place: ChatPlace) => [chatSessionQueryOptions(sessionId).queryKey, [...modelProvidersQueryKey(place.projectId, place.branchName)]] as const;

/** Loads what opening the chat waits for, now, and says when that has come. A failure is the page's to show when the chat
 * opens (it asks again). */
export function prefetchChat(sessionId: string, place: ChatPlace): Promise<unknown> {
  cancelChatPrefetch();
  if (isAppSidebar) {
    tellPage({ load: { sessionId, ...place } });
    return Promise.resolve();
  }
  const [sessionKey, modelsKey] = neededKeys(sessionId, place);
  const { queryData } = chatSessionQueryOptions(sessionId);
  const session = queryClient.prefetchQuery({ queryKey: sessionKey, queryFn: () => client.getChatSession(queryData), retry: false });
  const models = queryClient.prefetchQuery({
    queryKey: modelsKey,
    queryFn: () => client.getModelProviders({ query: { projectId: place.projectId ?? undefined, branchName: place.branchName ?? undefined } }),
    retry: false,
  });
  const job = chatJobQueryOptions(sessionId);
  void queryClient.prefetchQuery({ queryKey: job.queryKey, queryFn: () => client.getChatSessionJob(job.queryData), retry: false });
  const { projectId, branchName } = place;
  if (projectId && branchName)
    void queryClient.prefetchQuery({
      queryKey: [...projectBranchQueryKey(projectId, branchName)],
      queryFn: () => client.getProjectBranch({ params: { projectId }, query: { name: branchName } }),
      retry: false,
    });
  return Promise.all([session, models]);
}

/** The page loads the chat that this sidebar names. */
export function prefetchNamedChat(chat: unknown) {
  const [sessionId, projectId, branchName] = [said(chat, "sessionId"), said(chat, "projectId"), said(chat, "branchName")];
  if (typeof sessionId !== "string") return;
  void prefetchChat(sessionId, { projectId: typeof projectId === "string" ? projectId : null, branchName: typeof branchName === "string" ? branchName : null });
}

/** Until the chat's page has something to show: null when it has it already, also from longer ago. */
export function chatLoading(sessionId: string, place: ChatPlace): Promise<unknown> | null {
  return neededKeys(sessionId, place).every((queryKey) => queryClient.getQueryData(queryKey) !== undefined) ? null : prefetchChat(sessionId, place);
}

/** Loads it once the pointer (or the keyboard's focus) has rested on its row; resting on another row instead cancels it. */
export function prefetchChatOnRest(sessionId: string, place: ChatPlace) {
  if (resting?.sessionId === sessionId) return;
  cancelChatPrefetch();
  resting = { sessionId, timer: setTimeout(() => void prefetchChat(sessionId, place), REST_MS) };
}

/** The pointer or the focus left the row (any row's, without `sessionId`) before it rested there. */
export function cancelChatPrefetch(sessionId?: string) {
  if (!resting || (sessionId !== undefined && resting.sessionId !== sessionId)) return;
  clearTimeout(resting.timer);
  resting = null;
}
