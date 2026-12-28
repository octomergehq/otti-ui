/**
 * Chat State Management
 *
 * Pure TypeScript reducer for managing chat session state.
 * Used by both React frontend (via useReducer) and CLI (via ChatSessionClient).
 */

import type { ChatMode, Conversation, ResponseNode } from "./conversation";
import type { QueueVersion, QueuedMessages, StreamingState } from "./chat-queue";
import type { AgentStatus, ChatSession } from "./chat-session";
import { sessionTargetEquals } from "./session-target";

// Re-export shared types and functions
export type { AnsweredQuestion, Message, MessageGroup, MessageMeta, RealNodes } from "./chat-messages";
export { extractMessagesFromConversation } from "./chat-messages";

/** The statuses of a chat that waits for something outside it: an agent slot, its worker (also one that stopped for want
 * of it), a release, maintenance. The server reads what it waits for anew for every snapshot, and that changes without
 * the conversation's `statusVersion` moving (its worker disconnects while it waits, or is back after it stopped). */
const waitsOutside = (status: AgentStatus) => status.status === "starting" || status.status === "synchronizing" || (status.status === "stopped" && !!status.cause);

export type HeroChatAction =
  | { type: "SYNC_SERVER"; payload: ChatSession }
  | {
      type: "ADD_RESPONSE";
      response: ResponseNode;
      optimisticResponseId?: string;
      conversationRevision?: number;
      conversationHead?: string;
    }
  | { type: "APPEND_STREAMING_TEXT"; text: string }
  | { type: "APPEND_STREAMING_THINKING"; thinking: string }
  | { type: "SET_STREAMING_TOOL_META"; toolCallId: string; toolName: string }
  | { type: "APPEND_STREAMING_TOOL_JSON"; toolJson: string; toolCallId: string }
  | { type: "CLEAR_STREAMING" }
  | { type: "AGENT_DONE" }
  | { type: "SET_AGENT_RUNNING"; running: boolean; mode?: ChatMode }
  | { type: "SET_STATUS"; status: AgentStatus; statusVersion?: number }
  | { type: "QUEUE_UPDATED"; queue: QueuedMessages; queueVersion?: QueueVersion } // Queue state from server
  | { type: "SET_TOKEN_USAGE"; input: number; output: number; contextWindow?: number };

/**
 * Creates initial state from either a ChatSession or a Conversation.
 * If a session is provided, it will be used directly (with optional optimistic message applied).
 * If a conversation is provided, a new session will be created from it.
 */
export const initialState = (
  session: ChatSession,
  optimisticUserMessage?: { prompt: string; optimisticResponseId: string },
): ChatSession => {
  const conversation = {
    ...session.conversation,
    revision: session.conversation.revision ?? 0,
  };

  let initialMessage: ResponseNode | undefined;
  if (optimisticUserMessage && Object.keys(conversation.responses).length === 0) {
    // Optimistic initial message; the server replaces it by response ID.
    initialMessage = {
      id: optimisticUserMessage?.optimisticResponseId ?? "",
      parent: null,
      timestamp: new Date().toISOString(),
      context: { mode: "agent" },
      content: optimisticUserMessage?.prompt ?? "",
      type: "user_message",
    };
  }

  const updatedConversation = initialMessage
    ? {
        ...conversation,
        head: initialMessage.id,
        responses: {
          ...conversation.responses,
          [initialMessage.id]: initialMessage,
        },
      }
    : conversation;

  // If a session was provided, use its values as base (with possible optimistic message update)
  return {
    ...session,
    conversation: updatedConversation,
    // If we added an optimistic message, the agent should be considered running
    agentRunning: initialMessage ? true : session.agentRunning,
  };
};

function isIncomingQueueVersionNewer(current: QueueVersion, incoming: QueueVersion): boolean {
  if (incoming.epoch !== current.epoch) return true;
  return incoming.revision > current.revision;
}

/** The same conversation, moved to another branch of its project
 * (switch_branch): a newer snapshot under its new
 * target is its own, and the view takes the new target with it. An older
 * snapshot under another target is not. */
function movedToBranch(state: ChatSession, session: ChatSession): boolean {
  const from = state.conversation.target, to = session.conversation.target;
  return from?.type === "project" && to?.type === "project" && from.projectId === to.projectId && from.branchName !== to.branchName
    && (session.conversation.revision ?? 0) > (state.conversation.revision ?? 0);
}

function preferLongerText(current?: string, incoming?: string): string | undefined {
  if (!current) return incoming;
  if (!incoming) return current;
  return current.length >= incoming.length ? current : incoming;
}

function mergeStreamingState(
  current: StreamingState | null,
  incoming: StreamingState | null,
  shouldAdoptIncoming: boolean,
): StreamingState | null {
  if (shouldAdoptIncoming) {
    return incoming;
  }

  if (!current) {
    return incoming;
  }

  if (!incoming) {
    return current;
  }

  const tool: Record<string, string> = { ...(incoming.tool ?? {}) };
  for (const [toolCallId, toolJson] of Object.entries(current.tool ?? {})) {
    const incomingToolJson = tool[toolCallId];
    if (!incomingToolJson || toolJson.length >= incomingToolJson.length) {
      tool[toolCallId] = toolJson;
    }
  }

  const toolMeta = {
    ...(incoming.toolMeta ?? {}),
    ...(current.toolMeta ?? {}),
  };

  const merged: StreamingState = {
    fileOrigin: incoming.fileOrigin ?? current.fileOrigin,
    text: preferLongerText(current.text, incoming.text),
    thinking: preferLongerText(current.thinking, incoming.thinking),
    tool: Object.keys(tool).length > 0 ? tool : undefined,
    toolMeta: Object.keys(toolMeta).length > 0 ? toolMeta : undefined,
  };

  if (!merged.text && !merged.thinking && !merged.tool && !merged.toolMeta) {
    return null;
  }

  return merged;
}

export function chatReducer(state: ChatSession, action: HeroChatAction): ChatSession {
  switch (action.type) {
    case "SYNC_SERVER": {
      const session = action.payload;
      if (
        session.conversation.id !== state.conversation.id ||
        (!sessionTargetEquals(session.conversation.target, state.conversation.target) && !movedToBranch(state, session))
      ) {
        return state;
      }

      const incomingConversationRevision = session.conversation.revision ?? 0;
      const currentConversationRevision = state.conversation.revision ?? 0;
      const shouldAdoptConversation = incomingConversationRevision > currentConversationRevision ||
        (incomingConversationRevision === currentConversationRevision &&
          isIncomingQueueVersionNewer(state.queueVersion, session.queueVersion) &&
          Object.keys(state.conversation.responses).length === 0 && Object.keys(session.conversation.responses).length > 0);
      const shouldAdoptSnapshotMetadata = incomingConversationRevision >= currentConversationRevision;

      const shouldAdoptQueue = isIncomingQueueVersionNewer(state.queueVersion, session.queueVersion);
      const queuedMessages = shouldAdoptQueue ? session.queuedMessages : state.queuedMessages;
      const queueVersion = shouldAdoptQueue ? session.queueVersion : state.queueVersion;
      const streaming = mergeStreamingState(state.streaming, session.streaming, shouldAdoptConversation);
      // Never another status of the same version: a snapshot read before the user's Stop was accepted would undo the
      // status that Stop set here.
      const shouldAdoptStatus = session.statusVersion > state.statusVersion ||
        (session.statusVersion === state.statusVersion && waitsOutside(state.status) && waitsOutside(session.status));
      const status = shouldAdoptStatus ? session.status : state.status;
      const statusVersion = shouldAdoptStatus ? session.statusVersion : state.statusVersion;
      // Ordered independently of the conversation: a snapshot read before a
      // preference write committed must not revert it. A server without
      // revisions reports 0, which keeps the previous last-snapshot-wins behaviour.
      const shouldAdoptNotification = (session.notificationRevision ?? 0) >= (state.notificationRevision ?? 0);
      const sendEmailNotification = shouldAdoptNotification ? session.sendEmailNotification : state.sendEmailNotification;
      const notificationRevision = shouldAdoptNotification ? session.notificationRevision ?? 0 : state.notificationRevision ?? 0;
      const agentRunning = shouldAdoptConversation
        ? session.agentRunning
        : shouldAdoptStatus
          ? session.agentRunning
          : session.statusVersion === state.statusVersion
            ? state.agentRunning || session.agentRunning
            : state.agentRunning;

      return {
        ...(shouldAdoptSnapshotMetadata ? { ...state, ...session } : state),
        agentRunning,
        status,
        statusVersion,
        sendEmailNotification,
        notificationRevision,
        streaming,
        queuedMessages,
        queueVersion,
        conversation: {
          ...(shouldAdoptConversation ? session.conversation : state.conversation),
        },
      };
    }

    case "APPEND_STREAMING_TEXT":
      return {
        ...state,
        streaming: {
          ...state.streaming,
          text: (state.streaming?.text ?? "") + action.text,
        },
      };

    case "APPEND_STREAMING_THINKING":
      return {
        ...state,
        streaming: {
          ...state.streaming,
          thinking: (state.streaming?.thinking ?? "") + action.thinking,
        },
      };

    case "SET_STREAMING_TOOL_META":
      return {
        ...state,
        streaming: {
          ...state.streaming,
          toolMeta: {
            ...(state.streaming?.toolMeta ?? {}),
            [action.toolCallId]: { name: action.toolName },
          },
        },
      };

    case "APPEND_STREAMING_TOOL_JSON":
      return {
        ...state,
        streaming: {
          ...state.streaming,
          tool: {
            ...(state.streaming?.tool ?? {}),
            [action.toolCallId]: (state.streaming?.tool?.[action.toolCallId] ?? "") + action.toolJson,
          },
        },
      };

    case "CLEAR_STREAMING":
      return {
        ...state,
        streaming: null,
      };

    case "AGENT_DONE":
      console.log("[ChatState] Agent done");
      return {
        ...state,
        agentRunning: false,
      };

    case "SET_AGENT_RUNNING":
      return {
        ...state,
        agentRunning: action.running,
      };

    case "SET_STATUS": {
      if (action.statusVersion !== undefined && action.statusVersion <= state.statusVersion) {
        return state;
      }
      return {
        ...state,
        status: action.status,
        statusVersion: action.statusVersion ?? state.statusVersion,
      };
    }

    case "QUEUE_UPDATED":
      if (action.queueVersion && !isIncomingQueueVersionNewer(state.queueVersion, action.queueVersion)) {
        return state;
      }
      return {
        ...state,
        queuedMessages: action.queue,
        queueVersion: action.queueVersion ?? state.queueVersion,
        resumeState:
          action.queue.length === 0 && state.resumeState.resumable && state.resumeState.reason === "queued_messages"
            ? { resumable: false }
            : state.resumeState,
      };

    case "SET_TOKEN_USAGE":
      return {
        ...state,
        conversation: {
          ...state.conversation,
          tokenUsage: {
            inputTokens: action.input,
            outputTokens: action.output,
            contextWindow: action.contextWindow,
          },
        },
      };

    case "ADD_RESPONSE": {
      const { response, optimisticResponseId, conversationRevision } = action;
      const currentConversationRevision = state.conversation.revision ?? 0;
      const queuedMessages = optimisticResponseId
        ? state.queuedMessages.filter(
            (queued) => queued.key !== optimisticResponseId && queued.value.optimisticResponseId !== optimisticResponseId,
          )
        : state.queuedMessages;

      if (typeof conversationRevision === "number") {
        if (conversationRevision < currentConversationRevision) {
          return state;
        }
        if (conversationRevision === currentConversationRevision) {
          const alreadyHasResponse = !!state.conversation.responses[response.id];
          const hasOptimisticToReplace = !!(optimisticResponseId && state.conversation.responses[optimisticResponseId]);
          if (!alreadyHasResponse && !hasOptimisticToReplace) {
            return state;
          }
        }
      }

      // Helper: normalize head for comparisons (treat "" as null)
      const normalizeParent = (p: string | null | undefined): string | null => (p === "" ? null : (p ?? null));
      const headIsEmpty = !state.conversation.head;
      const normalizedHead = normalizeParent(state.conversation.head);
      const normalizedParent = normalizeParent(response.parent);

      // If the server sends a response with a different id than the optimisticResponseId,
      // it means this response is replacing an optimistic message
      const shouldReplaceOptimistic = optimisticResponseId && response.id !== optimisticResponseId;
      console.log(
        "[ADD_RESPONSE] debug:",
        JSON.stringify({
          responseId: response.id,
          responseParent: response.parent,
          responseType: response.type,
          optimisticResponseId,
          shouldReplaceOptimistic,
          currentHead: state.conversation.head,
        }),
      );

      let responses: Conversation["responses"];
      let head = state.conversation.head;

      if (shouldReplaceOptimistic) {
        // Check if optimistic node exists and would have become head
        // (This handles cases where React batching/StrictMode causes state to not persist)
        const optimisticNode = state.conversation.responses[optimisticResponseId];
        const optimisticParent = normalizeParent(optimisticNode?.parent);
        const optimisticWouldBeHead = optimisticNode && optimisticParent === normalizedHead;

        // Replace the optimistic node and update all references to optimisticResponseId
        responses = Object.fromEntries(
          Object.entries(state.conversation.responses)
            // Remove the optimistic node
            .filter(([id]) => id !== optimisticResponseId)
            // Update any parent pointers that reference optimisticResponseId
            .map(([id, node]): [string, ResponseNode] => {
              if (node.parent === optimisticResponseId) {
                return [id, { ...node, parent: response.id }];
              }
              return [id, node];
            }),
        );
        // Add the server response
        responses[response.id] = response;

        // Update head if:
        // 1. head was pointing to the optimistic message, OR
        // 2. The optimistic node would have become head (its parent was the current head)
        // 3. The server response's parent is the current head (same condition as optimistic)
        // 4. Head is empty (first message scenario)
        if (head === optimisticResponseId || optimisticWouldBeHead || normalizedParent === normalizedHead || headIsEmpty) {
          console.log("[ADD_RESPONSE] head updated (optimistic replace):", head, "->", response.id);
          head = response.id;
        } else {
          console.log(
            "[ADD_RESPONSE] head NOT updated (optimistic replace):",
            JSON.stringify({ head, optimisticResponseId, optimisticWouldBeHead }),
          );
        }
      } else {
        // Normal add - just append the response
        responses = {
          ...state.conversation.responses,
          [response.id]: response,
        };

        // Update head if the new response extends the current head
        // (treat empty head as null for comparison)
        if (normalizedParent === normalizedHead) {
          console.log("[ADD_RESPONSE] head updated (extends current):", head, "->", response.id);
          head = response.id;
        } else {
          console.log("[ADD_RESPONSE] head NOT updated (doesn't extend):", JSON.stringify({ responseParent: response.parent, head }));
        }
      }

      // A server command can switch branches (for example, Force now replaces
      // a pending tool round). Its head is authoritative only at a newer
      // revision, so duplicate acknowledgements cannot rewind later progress.
      if (
        action.conversationHead !== undefined &&
        conversationRevision !== undefined &&
        conversationRevision > currentConversationRevision
      ) {
        head = action.conversationHead;
      }

      return {
        ...state,
        queuedMessages,
        conversation: {
          ...state.conversation,
          head,
          responses,
          revision:
            typeof conversationRevision === "number"
              ? Math.max(currentConversationRevision, conversationRevision)
              : currentConversationRevision,
        },
      };
    }

    default:
      return state;
  }
}
