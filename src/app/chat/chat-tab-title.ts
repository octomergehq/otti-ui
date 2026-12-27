/**
 * A chat's tab title: the name its header shows, and before it what the chat asks of its reader:
 * "(!) Fix login redirect loop · Octomerge" while it needs its owner,
 * "(…) Fix login redirect loop · Octomerge" while its agent is at work.
 *
 * Its mark follows the chat's own transport (useChat, `followChatTabState`), which keeps polling while the tab is
 * hidden (every 30 s): a tab in the background is where the mark matters, and there the owner's lists stop following
 * the change feed after five minutes and a reader's head stops polling at once. Until the transport has the chat, the
 * mark comes from the rows the header and the sidebar read (useOwnChatRows) or the head a reader's header reads
 * (useReaderSessionInfo), which also give the name.
 */
import { useCallback, useSyncExternalStore } from "react";
import { useDocumentTitle, type ChatTabState } from "@/app/document-title";
import { getMobileChatHeaderSessionName } from "@/app/components/MobileChatHeader";
import type { SessionExecutionRow } from "@/app/components/SessionExecutionIndicator";
import { readerSessionName, type ReaderSessionInfo } from "@/app/teams/shared-session-info";
import type { ChatSessionClient, WindowedChatSession } from "../../../shared/chat-session-client";
import { chatSessionExecution, executionIndicatorKind, sessionExecutionOf, type SessionIndicatorKind } from "../../../shared/session-execution";
import type { SessionTarget } from "../../../shared/session-target";
import { useOwnChatRows } from "./own-chat-rows";

/** An agent at work, as the Agents tab counts "working": it runs, starts, recovers or stops, waits (a timer, its
 * sub-agents, the model provider), or is paused and goes on by itself (an update, maintenance, its worker offline, a
 * workspace remediation). Not what waits for its owner: a recovery (`paused`), a remediation no agent works on
 * (`heldForUser`) or a question. */
const AT_WORK: ReadonlySet<SessionIndicatorKind> = new Set<SessionIndicatorKind>([
  "running",
  "pausing",
  "maintenancePausing",
  "starting",
  "recovering",
  "stopping",
  "waiting",
  "provider",
  "held",
  "updating",
  "offline",
  "maintenance",
]);

/**
 * What a chat's tab says of it. Its owner is needed while it asks them something (a question, an environment value,
 * an MCP server's request), also while its agent goes on working, while its recovery stopped and waits for them
 * ("Paused — action needed"), and while it waits for a remediation of its worker that needs them; otherwise its agent
 * may be at work. Idle, finished and stopped chats say nothing. A reader who isn't its owner is never needed (only the
 * owner answers): their tab says only that the agent works.
 */
export function chatTabState(row: SessionExecutionRow, reader = false): ChatTabState | null {
  const execution = sessionExecutionOf(row);
  const kind = executionIndicatorKind(execution);
  if (!reader && (execution.requests || kind === "question" || kind === "paused" || kind === "heldForUser")) return "needsYou";
  return AT_WORK.has(kind) ? "running" : null;
}

/** A chat's tab state from its transport's snapshot: its execution as the chat page shows it, with its open requests. */
function snapshotTabState(state: WindowedChatSession, reader: boolean): ChatTabState | null {
  const requests = state.pendingRequests?.length ?? 0;
  return chatTabState({ execution: { ...chatSessionExecution(state), ...(requests ? { requests } : {}) } }, reader);
}

/** The tab states the open chats' transports last saw, by session: one entry per transport that follows it. */
const liveStates = new Map<string, Map<symbol, ChatTabState | null>>();
const liveListeners = new Set<() => void>();
const notifyLive = () => {
  for (const listener of liveListeners) listener();
};
const subscribeLive = (listener: () => void) => {
  liveListeners.add(listener);
  return () => {
    liveListeners.delete(listener);
  };
};

/**
 * Follows a chat's transport for its tab's mark until the returned function stops it (useChat): from the state it
 * has now and every state it observes after, in a hidden tab too, where React applies them only once it is visible
 * (the chat renders them at animation frames).
 */
export function followChatTabState(client: Pick<ChatSessionClient, "sessionId" | "getState" | "subscribe">, reader: boolean): () => void {
  const token = Symbol(client.sessionId);
  const entries = liveStates.get(client.sessionId) ?? new Map<symbol, ChatTabState | null>();
  liveStates.set(client.sessionId, entries);
  const publish = (state: WindowedChatSession) => {
    const next = snapshotTabState(state, reader);
    if (entries.has(token) && entries.get(token) === next) return;
    entries.set(token, next);
    notifyLive();
  };
  publish(client.getState());
  const unsubscribe = client.subscribe(publish);
  return () => {
    unsubscribe();
    entries.delete(token);
    if (!entries.size && liveStates.get(client.sessionId) === entries) liveStates.delete(client.sessionId);
    notifyLive();
  };
}

/** The tab state the chat's transport last saw; undefined while none follows the chat. */
function useLiveChatTabState(sessionId: string): ChatTabState | null | undefined {
  const snapshot = useCallback(() => {
    let latest: ChatTabState | null | undefined;
    for (const state of liveStates.get(sessionId)?.values() ?? []) latest = state;
    return latest;
  }, [sessionId]);
  return useSyncExternalStore(subscribeLive, snapshot, snapshot);
}

/**
 * Names the tab of the owner's chat page: the chat in `target` (its route's project until the chat is known), by the
 * row its header shows. Signed out, it claims nothing: the page asks to sign in, which names the tab.
 */
export function useOwnChatTitle(sessionId: string, target: SessionTarget | undefined, routeProjectId: string | undefined, signedIn: boolean) {
  const projectId = target?.type === "project" ? target.projectId : target?.type === "workspace" ? undefined : routeProjectId;
  const row = useOwnChatRows(projectId, signedIn).find((candidate) => candidate.id === sessionId);
  const live = useLiveChatTabState(sessionId);
  useDocumentTitle(getMobileChatHeaderSessionName(row), { state: live !== undefined ? live : row ? chatTabState(row) : null, enabled: signedIn });
}

/** Names the tab of a reader's chat page, a teammate's shared session or a published chat, by the head its header
 * reads. A page that can't show the chat says so itself (TeamNotFound, the public page's not found). */
export function useReaderChatTitle(sessionId: string, info: ReaderSessionInfo | null) {
  const live = useLiveChatTabState(sessionId);
  useDocumentTitle(readerSessionName(info), { state: live !== undefined ? live : info ? chatTabState(info.session, true) : null });
}
