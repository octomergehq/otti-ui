import { HTTPError, isErrorResponse } from "@richie-rpc/client";
import { ChatSessionClient } from "../../../shared/chat-session-client";
import { DEFAULT_CHAT_WINDOW_SIZE } from "../../../shared/chat-window";
import { HISTORY_MISSING_MESSAGE, HISTORY_UNAVAILABLE_CODE } from "../../../shared/history-archive";
import type { ChatSession } from "../../../shared/chat-session";
import { isPublicReadTeam, PUBLIC_SESSIONS_BASE_PATH } from "../../../shared/public-sessions";

/**
 * Chat transports outlive the chat view that shows them. Switching to
 * another chat and back shows the last observed state at once and resumes
 * polling with a small delta, instead of starting again from a cached
 * snapshot (for example the one written when a message was sent).
 */
const MAX_RETAINED_CLIENTS = 8;
const clients = new Map<string, ChatSessionClient>();

export function acquireChatSessionClient(options: {
  sessionId: string;
  session: ChatSession;
  optimisticUserMessage?: { prompt: string; optimisticResponseId: string };
  /** A team member reads the session through the team's routes, and anyone a published conversation through
   * its public routes (`PUBLIC_READ_TEAM`). */
  team?: string;
}): ChatSessionClient {
  const key = chatSessionClientKey(options.sessionId, options.team);
  const existing = clients.get(key);
  if (existing) {
    // Most recently used last.
    clients.delete(key);
    clients.set(key, existing);
    return existing;
  }
  const { team, ...rest } = options;
  const basePath = team ? teamSessionsBasePath(team) : undefined;
  const client = new ChatSessionClient({ ...rest, windowSize: DEFAULT_CHAT_WINDOW_SIZE, ...(basePath ? { basePath } : {}) });
  clients.set(key, client);
  for (const [retainedKey, retained] of clients) {
    if (clients.size <= MAX_RETAINED_CLIENTS) break;
    // Opening sidebar notification menus must not evict the live chat or a save in flight.
    if (retained === client || retained.isConnected() || retained.getNotificationPreference().pending) continue;
    clients.delete(retainedKey);
    retained.disconnect();
  }
  return client;
}

/** The owner's transport of a chat this tab shows (connected), if any: what it says of the session is the freshest
 * this tab has. Menus read it instead of asking the server again, and nudge it after a command of theirs. */
export function connectedChatSessionClient(sessionId: string): ChatSessionClient | null {
  const client = clients.get(chatSessionClientKey(sessionId));
  return client?.isConnected() ? client : null;
}

/** The owner's transport and a team member's transport of the same session are separate. */
function chatSessionClientKey(sessionId: string, team?: string) {
  return team ? `team:${team}:${sessionId}` : sessionId;
}

/** A team's read-only session routes, or a published conversation's (`PUBLIC_READ_TEAM`: its public routes). */
export function teamSessionsBasePath(team: string) {
  return isPublicReadTeam(team) ? PUBLIC_SESSIONS_BASE_PATH : `/api/teams/${encodeURIComponent(team)}/sessions`;
}

/** Forget a retained transport, e.g. after its chat was deleted. */
export function releaseChatSessionClient(sessionId: string) {
  clients.get(sessionId)?.disconnect();
  clients.delete(sessionId);
}

export const chatSessionQueryKey = (sessionId: string) => ["getChatSession", sessionId] as const;
/** A shared session as a team member reads it, or a published conversation as anyone reads it
 * (`PUBLIC_READ_TEAM`). */
export const teamChatSessionQueryKey = (team: string, sessionId: string) => ["getTeamChatSession", team, sessionId] as const;

/** The server's answer for a chat this account does not have: a stale or
 * mistyped link, or a deleted chat. The chat route shows it as not found. */
export function isChatNotFoundError(error: unknown): boolean {
  return isErrorResponse(error) && [400, 403, 404].includes(error.status);
}

/** The server's answer for an archived conversation whose history it could
 * not read (503 `history_unavailable`). */
export function isHistoryUnavailableError(error: unknown): boolean {
  return historyErrorBody(error)?.code === HISTORY_UNAVAILABLE_CODE;
}

/** Of those, the one whose stored copy is missing or damaged: not temporary,
 * it stays so until the file is restored. Any other is temporary:
 * asking again later works, and a message sent from an open chat waits. */
export function isHistoryMissingError(error: unknown): boolean {
  const body = historyErrorBody(error);
  return body?.code === HISTORY_UNAVAILABLE_CODE && body.error === HISTORY_MISSING_MESSAGE;
}

function historyErrorBody(error: unknown) {
  return (isErrorResponse(error) ? error.payload : error instanceof HTTPError ? error.body : null) as { code?: unknown; error?: unknown } | null;
}

/** The chat session query: one window of the displayed path, never the complete transcript. */
export function chatSessionQueryOptions(sessionId: string) {
  return {
    queryKey: [...chatSessionQueryKey(sessionId)],
    queryData: { params: { sessionId }, query: { window: DEFAULT_CHAT_WINDOW_SIZE } },
    // Asking again does not make a missing chat appear.
    retry: (failureCount: number, error: unknown) => !isChatNotFoundError(error) && failureCount < 1,
  };
}
