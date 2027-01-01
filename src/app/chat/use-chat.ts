import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parse as parsePartialJson } from "partial-json";
import type { AIQuestion, ResponseNode, ToolCall } from "../../../shared/conversation";
import type { ChatSession } from "../../../shared/chat-session";
import type { ChatRecoveryRequest } from "../../../shared/chat-recovery";
import type { ChatResumeTarget } from "../../../shared/session-resume";
import type { ChatStopOptions } from "../../../shared/session-stop";
import type { ContinueChoices, ContinueInput } from "../../../shared/session-choices";
import type { ChatDeletion } from "../../../shared/chat-deletion";
import { choiceRefusalOf, isBlockedRefusal } from "../../../shared/chat-session-client";
import type { WebResearchProgress } from "../../../shared/agent-tool-results";
import {
  ChatSessionClient,
  extractMessagesFromConversation,
  type Message,
  type MessageGroup,
  type MessageMeta,
  type WindowedChatSession,
  type RealNodes,
} from "../../../shared";
import type { SendChatSessionMessageAck } from "../../../shared/chat-send";
import type { UserMessagePayload } from "../../../shared/user-message";
import type { QueuedMessageUpdate, SaveSessionDraft, SendSessionDraft } from "../../../shared/session-draft";
import type { QueuedMessageHold } from "../../../shared/queued-message-hold";
import type { MessageAttachment } from "../../../shared/message-attachments";
import { buildUserAnswers } from "./questions-panel";
import { reconcileAcceptedInteractiveDrafts, type QuestionResponses } from "./interactive-draft-storage";
import { client as apiClient, queryClient } from "@/api/client";
import { sessionTargetEquals, sessionTargetScopeKey, type SessionTarget } from "../../../shared/session-target";
import { createLatestFrameCoalescer } from "./frame-coalescer";
import { followChatTabState } from "./chat-tab-title";
import { buildEditedUserMessagePayload, type MessageEdit } from "./edited-message";
import { forgetNewChatMessage } from "./new-chat-queue";
import { forgetStartedChats } from "./started-chats";
import { forgetSentPrompt } from "./prompt-history";
import { promptTargetFields, type PromptTarget } from "./prompt-target";
import { acquireChatSessionClient, chatSessionQueryKey, teamChatSessionQueryKey } from "./chat-session-registry";
import { isChatGone } from "./deleted-chats";
import { flagAnswered } from "@/app/needs-you/needs-you";
import { isBlockedStatus, useBlockedFailureEnds } from "./chat-blocked";
import { apiErrorMessage } from "@/api/api-error";
import { PRODUCT_NAME } from "@/app/product-name";
import { CHAT_WINDOW_QUERY } from "../../../shared/chat-window";
import { useReloadHold } from "@/platform-hooks/use-frontend-release";
import { transcriptItems } from "./transcript-model";

type NestedPartial<T> = {
  [K in keyof T]?: T[K] extends Record<string, unknown> ? NestedPartial<T[K]> : T[K];
};

type PartialInput<T extends { id: string; name: string; input: Record<string, unknown> }> = {
  [K in T["name"]]: Omit<Extract<T, { name: K }>, "input"> & {
    input: NestedPartial<Extract<T, { name: K }>["input"]>;
  };
}[T["name"]];

/**
 * Represents a streaming tool call with parsed input
 */
export type StreamingToolCall = PartialInput<ToolCall>;

/**
 * What the conversation's error banner shows. `messageId` is the
 * `optimisticResponseId` of a message whose send failed and which r5d has not
 * answered: r5d accepting it ends the banner. `blocked` marks a message
 * refused because the chat took none then: the chat taking messages again ends
 * it. `pinning` marks a message that couldn't be pinned or unpinned: trying
 * again ends it. A banner of any other failure stays until it is dismissed or
 * replaced.
 */
type ErrorBanner = { message: string; messageId?: string; blocked?: true; pinning?: true };

export function useChat({
  sessionId,
  session,
  optimisticUserMessage,
  team,
  ownerDisabled = false,
}: {
  sessionId: string;
  session: ChatSession;
  optimisticUserMessage?: { prompt: string; optimisticResponseId: string };
  /** A team member reading a shared session: its read-only team routes; anyone reading a published
   * conversation (`PUBLIC_READ_TEAM`): its read-only public routes. */
  team?: string;
  /** The account of the chat's owner is disabled, so that a teammate with prompt access can't send either. */
  ownerDisabled?: boolean;
}) {
  /** Someone other than the owner reads it: nothing here writes the owner's cached state. */
  const reader = !!team;
  const target = session.target;
  const clientRef = useRef<ChatSessionClient | null>(null);
  if (!clientRef.current || clientRef.current.sessionId !== sessionId) {
    clientRef.current = acquireChatSessionClient({
      sessionId,
      session,
      optimisticUserMessage,
      ...(team ? { team } : {}),
    });
  }
  const client = clientRef.current;

  // State from ChatSessionClient: a retained client shows its last observed state at once.
  const [state, setState] = useState<WindowedChatSession>(() => {
    return client.getState();
  });

  const [isConnecting, setIsConnecting] = useState(true);
  // A poll has answered since this view opened the chat: until then it may show the chat as it was last read here.
  const [caughtUp, setCaughtUp] = useState(false);
  const [errorBanner, setErrorBanner] = useState<ErrorBanner | null>(null);
  const error = errorBanner?.message ?? null;
  /** Show a failure in the banner (null empties it); `messageId`: the unanswered message whose send failed; `blocked`:
   * the chat took no message. */
  const setError = useCallback(
    (message: string | null, messageId?: string, blocked?: boolean) =>
      setErrorBanner(message ? { message, ...(messageId ? { messageId } : {}), ...(blocked ? { blocked: true } : {}) } : null),
    [],
  );
  useBlockedFailureEnds(isBlockedStatus(state.status) || ownerDisabled, setErrorBanner);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [errorEventCount, setErrorEventCount] = useState(0);
  const [freshContextFailure, setFreshContextFailure] = useState<string | null>(null);
  const [toolProgressByCallId, setToolProgressByCallId] = useState<Record<string, WebResearchProgress>>({});
  const [branchActionPending, setBranchActionPending] = useState(false);

  useEffect(() => {
    client.syncSession(session);
  }, [client, session]);

  // The tab's mark follows this transport, which keeps polling while the tab is hidden; the chat renders its states only
  // at animation frames, which a hidden tab doesn't have (chat-tab-title.ts).
  useEffect(() => followChatTabState(client, reader), [client, reader]);

  // Derived from conversation
  const derivedFromConversation = useMemo(() => {
    return extractMessagesFromConversation(state.conversation);
  }, [state.conversation]);

  const { messages } = derivedFromConversation;

  // Destructure commonly used state
  const { streaming, agentRunning } = state;
  // A new release reloads this tab only once the response on screen has ended:
  // the agent's whole turn, tools included, as the Stop button shows it.
  useReloadHold((agentRunning || streaming !== null) && "responding");

  // Streaming text from state
  const streamingText = streaming?.text ?? "";

  // Transform streaming tool data into structured ToolCall objects
  const streamingToolCalls = useMemo((): StreamingToolCall[] => {
    const toolJson = streaming?.tool ?? {};
    const toolMeta = streaming?.toolMeta ?? {};

    return Object.entries(toolJson)
      .filter(([, json]) => json.trim() !== "")
      .map(([toolCallId, json]) => {
        const meta = toolMeta[toolCallId];
        let parsedInput: Record<string, unknown> = {};
        try {
          parsedInput = parsePartialJson(json) ?? {};
        } catch {
          // If parsing fails, leave input empty
        }
        return {
          id: toolCallId,
          name: meta?.name ?? "unknown",
          input: parsedInput,
        } as StreamingToolCall;
      })
      .filter((toolCall) => toolCall.name !== "report_platform_bug");
  }, [streaming?.tool, streaming?.toolMeta]);

  // Connect to the session event stream on mount
  useEffect(() => {
    setFreshContextFailure(null);
    setConnectionError(null);
    setCaughtUp(false);
    let polled = false;
    const stateCoalescer = createLatestFrameCoalescer<WindowedChatSession>(
      { request: window.requestAnimationFrame.bind(window), cancel: window.cancelAnimationFrame.bind(window) },
      (next) => {
        setState(next);
        setCaughtUp(polled);
      },
    );

    // Provider streams can emit several deltas in one frame. Keep the session
    // client lossless, but render at most once per animation frame.
    const unsubscribe = client.subscribe((newState) => {
      stateCoalescer.schedule(newState);
    });

    // Set up error handling
    const unsubscribeErrors=client.onError((errorMsg, unansweredMessageId, blocked) => {
      setError(errorMsg, unansweredMessageId, blocked);
      setErrorEventCount((count) => count + 1);
    });
    // r5d accepted a message this tab sent, by its send or by the automatic
    // resend of one it had not answered: the banner of that message's failed
    // send goes, the conversation shows it as sent.
    const unsubscribeAccepted = client.onMessageAccepted((messageId) => {
      setErrorBanner((banner) => (banner?.messageId === messageId ? null : banner));
    });
    const unsubscribePollingErrors = client.onPollingError((message) => {
      setConnectionError(message);
      if (message !== null || polled) return;
      // The first answered poll: the chat is caught up in the frame that shows what it brought.
      polled = true;
      stateCoalescer.schedule(client.getState());
    });

    client.connect();
    setIsConnecting(false);

    return () => {
      stateCoalescer.cancel();
      unsubscribe();
      unsubscribeErrors();
      unsubscribeAccepted();
      unsubscribePollingErrors();
      client.disconnect();
      // Opening this chat again starts from what was last observed, not from
      // an older cached snapshot such as the one from when a message was sent.
      // A chat that is gone keeps nothing to open again (deleted-chats.ts).
      if (!isChatGone(sessionId)) queryClient.setQueryData(team ? teamChatSessionQueryKey(team, sessionId) : chatSessionQueryKey(sessionId), { status: 200, payload: client.getState() });
    };
  }, [client, sessionId, setError, team]);

  const targetScopeKey = sessionTargetScopeKey(target);

  // The chat header reads the cached session: keep its worker in step with
  // the live one when a delivered message moves the conversation (a queued
  // message sent to, or edited to, another worker), and its branch when its
  // agent moves it to another branch (switch_branch): the chat page then
  // follows it to that branch's address.
  const liveTargetKey = `${JSON.stringify(state.target)}:${state.branchName ?? ""}`;
  useEffect(() => {
    if (reader) return;
    queryClient.setQueryData(chatSessionQueryKey(sessionId), (cached: unknown) => {
      const value = cached as { status?: number; payload?: ChatSession } | undefined;
      if (value?.status !== 200 || !value.payload) return cached;
      const sameTarget = sessionTargetEquals(value.payload.target, state.target) && value.payload.branchName === state.branchName;
      if (value.payload.workerLabel === state.workerLabel && sameTarget) return cached;
      return { ...value, payload: { ...value.payload, workerLabel: state.workerLabel, target: state.target, branchName: state.branchName } };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the target by its key: a poll replaces its object.
  }, [sessionId, state.workerLabel, liveTargetKey, reader]);

  useEffect(() => {
    reconcileAcceptedInteractiveDrafts(targetScopeKey, sessionId, state.conversation.responses, state.queuedMessages);
  }, [sessionId, state.conversation.responses, state.queuedMessages, targetScopeKey]);

  const submitChatMessage = useCallback(
    async (payload: UserMessagePayload): Promise<SendChatSessionMessageAck> => {
      setError(null);
      try {
        const response = {status: 200, payload: await client.sendMessage(payload)};
        if (response.status !== 200) {
          throw new Error("Failed to send message");
        }

        client.applyMessageAcknowledgement(response.payload);
        setError(response.payload.error ?? null);
        // What they write takes the chat's flag off; a request they close without the agent hearing of it doesn't.
        if (!(payload.reply && "quiet" in payload.reply && payload.reply.quiet)) flagAnswered(sessionId);
        return response.payload;
      } catch (sendError) {
        // A continuation that left a choice open: the control that sent it asks.
        if (choiceRefusalOf(sendError)) throw sendError;
        setErrorEventCount((count) => count + 1);
        if (!payload.reply) {
          // A message r5d has not answered is sent again by the connection (the
          // one just sent, or the earlier one this send waits for): the banner
          // ends when r5d accepts it. A refused message is no longer pending.
          setError(apiErrorMessage(sendError, "Failed to send message"), client.getUnansweredMessageId(), isBlockedRefusal(sendError));
          throw sendError;
        }
        // The form that replies to a request of the agent's shows its failure itself. Without the network it would be the
        // browser's own words for it ("Failed to fetch").
        const unsent = sendError instanceof TypeError && client.getUnansweredMessageId() !== undefined;
        throw unsent ? new Error(`Can't reach ${PRODUCT_NAME}. This goes out by itself as soon as it can.`, { cause: sendError }) : sendError;
      }
    },
    [client, sessionId, setError],
  );

  /** Dismiss the conversation's error banner; a later failure shows it again. */
  const clearError = useCallback(() => setError(null), [setError]);

  /**
   * Point the conversation at another recorded node, optionally switching the
   * conversation's branch in the same transaction. Files on disk are untouched.
   */
  const moveConversationHead = useCallback(
    async (nodeId: string, choices?: ContinueChoices): Promise<boolean> => {
      setError(null);
      setBranchActionPending(true);
      try {
        await client.moveHead(nodeId, choices);
        return true;
      } catch (moveError) {
        // A choice that appeared meanwhile: the rollback asks it again.
        if (choiceRefusalOf(moveError)) throw moveError;
        setError(apiErrorMessage(moveError, "Failed to move the chat's head"));
        setErrorEventCount((count) => count + 1);
        return false;
      } finally {
        setBranchActionPending(false);
      }
    },
    [client, setError],
  );

  const goBack = useCallback((work: () => Promise<boolean>) => client.goBack(work), [client]);

  /** Erase something of the chat for good, a message also from what this browser remembers of what it sent. Rejects with
   * why it wasn't, which the confirmation that asked for it shows. */
  const deleteContent = useCallback(
    async (deletion: ChatDeletion): Promise<void> => {
      await client.deleteContent(deletion);
      if (deletion.kind !== "item") return;
      forgetSentPrompt(deletion.itemId);
      forgetNewChatMessage(deletion.itemId);
      forgetStartedChats();
    },
    [client],
  );

  /** Copy the branch ending at a node into a new session, leaving this one untouched.
   * When `branchName` is given, binds the fork to that branch of the same project. */
  const forkConversation = useCallback(
    async (nodeId: string, branchName?: string): Promise<{ sessionId: string; target: SessionTarget } | null> => {
      setError(null);
      setBranchActionPending(true);
      try {
        const response = await apiClient.forkChatSession({
          params: { sessionId },
          query: CHAT_WINDOW_QUERY,
          body: { nodeId, ...(branchName ? { branchName } : {}) },
        });
        if (response.status !== 201) {
          throw new Error("Failed to fork the chat");
        }
        queryClient.setQueryData(chatSessionQueryKey(response.payload.sessionId), {
          status: 200,
          payload: response.payload.session,
        });
        return { sessionId: response.payload.sessionId, target: response.payload.session.target as SessionTarget };
      } catch (forkError) {
        setError(apiErrorMessage(forkError, "Failed to fork the chat"));
        setErrorEventCount((count) => count + 1);
        return null;
      } finally {
        setBranchActionPending(false);
      }
    },
    [sessionId, setError],
  );

  // Answer the agent's questions: a reply that names the call it
  // answers, delivered as a steer whatever the agent is doing. It runs on the
  // model and worker its box shows (the composer's until the user picks
  // another there); another worker moves the chat as a message does.
  // The files its panel uploaded go with it as the message's
  // attachments.
  const handleSubmitAnswers = useCallback(
    async (options: {
      pendingQuestions: AIQuestion[];
      responses: QuestionResponses;
      toolCallId: string;
      additionalNotes?: string;
      attachments?: MessageAttachment[];
      /** The model and worker the reply runs on: the composer's; null: the scope's default model on the chat's worker. */
      target: PromptTarget | null;
      optimisticResponseId: string;
      /** Whether the sessions stopped together with the chat continue too. */
      choices?: ContinueChoices;
    }) => {
      const { pendingQuestions, responses, toolCallId, additionalNotes, attachments, target, optimisticResponseId, choices } = options;
      const answers = buildUserAnswers(pendingQuestions, responses);
      await submitChatMessage({
        message: additionalNotes?.trim() ?? "",
        ...(attachments?.length ? { attachments } : {}),
        // Agent is the one mode a message is sent with; a remediation session's fixed mode wins on the server.
        ...promptTargetFields(target),
        answers,
        reply: { toolCallId },
        delivery: "steer",
        optimisticResponseId,
        ...(choices ? { choices } : {}),
      });
    },
    [submitChatMessage],
  );

  // Dismiss a question or an environment request without answering it.
  // Quietly: it closes the request without telling the agent, so
  // nothing runs, and it names no model or worker and carries no note. Else
  // the agent learns that the user will not answer it, on the model and
  // worker the request's form sends with, like an answer.
  const handleDismissRequest = useCallback(
    async (options: { toolCallId: string; quiet: boolean; note?: string; target: PromptTarget | null; optimisticResponseId: string; choices?: ContinueChoices }) => {
      await submitChatMessage(
        options.quiet
          ? {
              message: "",
              ...promptTargetFields(null),
              reply: { toolCallId: options.toolCallId, dismissed: true, quiet: true },
              delivery: "steer",
              optimisticResponseId: options.optimisticResponseId,
            }
          : {
              message: options.note?.trim() ?? "",
              ...promptTargetFields(options.target),
              reply: { toolCallId: options.toolCallId, dismissed: true },
              delivery: "steer",
              optimisticResponseId: options.optimisticResponseId,
              ...(options.choices ? { choices: options.choices } : {}),
            },
      );
    },
    [submitChatMessage],
  );

  // Deliver a message composed in the shared prompt (see composer-send.ts). The
  // session connection records it as pending and resends it until r5d answers:
  // a message r5d refused is not sent again by itself.
  const handleSendMessage = useCallback(
    (payload: UserMessagePayload): Promise<SendChatSessionMessageAck> => submitChatMessage(payload),
    [submitChatMessage],
  );

  const editUserMessage = useCallback(
    async (nodeId: string, edit: MessageEdit, choices?: ContinueChoices): Promise<boolean> => {
      const node = state.conversation.responses[nodeId];
      if (!node || node.type !== "user_message") {
        setError("The message is no longer available to edit");
        setErrorEventCount((count) => count + 1);
        return false;
      }

      setBranchActionPending(true);
      try {
        // The edit runs on the model, worker and files chosen in the editor, with what it decides where
        // continuing the chat is a choice.
        await submitChatMessage(buildEditedUserMessagePayload(node, edit, crypto.randomUUID(), choices));
        client.leaveSearchResult();
        return true;
      } catch (editError) {
        if (choiceRefusalOf(editError)) throw editError;
        return false;
      } finally {
        setBranchActionPending(false);
      }
    },
    [client, setError, state.conversation.responses, submitChatMessage],
  );

  const reportError = useCallback(
    (message: string) => {
      setError(message);
      setErrorEventCount((count) => count + 1);
    },
    [setError],
  );

  // The conversation's draft of its next message. Each rejects with
  // the server's refusal (for example another device's change), which the
  // caller shows where the user acted.
  const saveDraft = useCallback((draft: SaveSessionDraft) => client.saveDraft(draft), [client]);
  const discardDraft = useCallback((draft: { id: string; revision: number }) => client.discardDraft(draft), [client]);
  const sendDraft = useCallback(
    async (request: SendSessionDraft) => {
      setError(null);
      const ack = await client.sendDraft(request);
      setError(ack.error ?? null);
      return ack;
    },
    [client, setError],
  );

  // Handle a partial response to a pending project environment request: on
  // the model and worker its panel shows.
  const handleSubmitEnvValues = useCallback(
    async (options: {
      /** The model and worker chosen in the panel; null: the scope's default model on the chat's worker. */
      target: PromptTarget | null;
      response: import("../../../shared/agent-tool-results").PendingEnvResponse;
      envVars?: Array<{ name: string; description: string }>;
      toolCallId: string;
      optimisticResponseId: string;
      choices?: ContinueChoices;
    }) => {
      await submitChatMessage({
        message: "",
        // Agent is the one mode a message is sent with; a remediation session's fixed mode wins on the server.
        ...promptTargetFields(options.target),
        envResponse: options.response,
        reply: { toolCallId: options.toolCallId },
        delivery: "steer",
        optimisticResponseId: options.optimisticResponseId,
        ...(options.choices ? { choices: options.choices } : {}),
      });
    },
    [submitChatMessage],
  );

  // Pin a message, or unpin it: shown in this event. A failure shows in the error banner until the next try.
  const setMessagePinned = useCallback(
    (itemId: string, pinned: boolean) => {
      setErrorBanner((banner) => (banner?.pinning ? null : banner));
      client.setPinned(itemId, pinned).catch((error: unknown) => {
        setErrorBanner({ message: error instanceof Error ? error.message : String(error), pinning: true });
        setErrorEventCount((count) => count + 1);
      });
      setState(client.getState());
    },
    [client],
  );

  // What continuing this chat and a Stop of it ask, for the controls that ask them.
  const readContinueChoices = useCallback((input: ContinueInput, node?: string | null) => client.continueChoices(input, node), [client]);
  const readStopChoices = useCallback(() => client.stopChoices(), [client]);

  // Dequeue a message
  const dequeueMessage = useCallback(
    (queueId: string) => {
      client.dequeueMessage(queueId);
    },
    [client],
  );

  // Edit a queued message's text, delivery, files, model or worker.
  // Rejects when the edit was refused; the session's error banner says why too.
  const editQueuedMessage = useCallback(
    (queueId: string, update: QueuedMessageUpdate, choices?: ContinueChoices) => {
      const result = client.editQueuedMessage(queueId, update, choices);
      setState(client.getState());
      return result;
    },
    [client],
  );

  // Send a queued message immediately. Rejects with a choice refusal, which the queue's control asks about.
  const sendNowMessage = useCallback(
    (queueId: string, choices?: ContinueChoices) => client.sendNow(queueId, choices),
    [client],
  );

  // Hold a queued message while its editor is open, renew the hold, and release it (shared/queued-message-hold.ts).
  // A failure of the first hold goes to the error banner; a renewal's (`report: false`) doesn't.
  const holdQueuedMessage = useCallback(
    (queueId: string, options?: { report?: boolean }): Promise<QueuedMessageHold> => client.holdQueuedMessage(queueId, options),
    [client],
  );
  const releaseQueuedMessage = useCallback(
    (queueId: string, options?: { keepalive?: boolean }) => client.releaseQueuedMessage(queueId, options),
    [client],
  );

  // Move a queued message in the order the agent receives the queue: shown at once, one move at a time.
  // Rejects when the move was refused; the session's error banner says why too.
  const [movingQueuedMessage, setMovingQueuedMessage] = useState(() => client.isMovingQueuedMessage());
  useEffect(() => {
    setMovingQueuedMessage(client.isMovingQueuedMessage());
    return client.onQueuedMessageMoving(setMovingQueuedMessage);
  }, [client]);
  const moveQueuedMessage = useCallback(
    (queueId: string, before: string | null) => {
      const result = client.moveQueuedMessage(queueId, before);
      // The new order renders in this event, not at the next animation frame.
      setState(client.getState());
      return result;
    },
    [client],
  );

  // Stop the running agent: this chat and its working subagents unless they keep working, or the whole job. Rejects
  // when the Stop is refused: for a choice left open, the Stop asks it.
  const handleStop = useCallback((options?: ChatStopOptions) => {
    const result = client.stop(options);
    // A user control must render in this event, even if streaming updates are
    // waiting for an animation frame (for example in a throttled tab).
    setState(client.getState());
    return result;
  }, [client]);

  // Resume from stopped/interrupted state; confirming runs pending tool calls
  // again, and a target continues on another model or worker.
  const handleResume = useCallback(
    (recovery?: ChatRecoveryRequest, confirmPendingToolReplay?: boolean, target?: ChatResumeTarget,
      /** Whether the sessions stopped together with it continue too. */
      choices?: Pick<ContinueChoices, "group" | "groupSessionIds" | "confirmPendingToolReplay">,
      outcome?: { onAccepted?: () => void; onRefused?: (error: unknown) => void }) => {
      setError(null);
      void client.resume(recovery, confirmPendingToolReplay === true, target, choices)
        .then(() => outcome?.onAccepted?.())
        .catch((error) => outcome?.onRefused?.(error));
      return true;
    },
    [client, setError],
  );

  // The displayed path is chosen by the server: branch alternatives come
  // with each item, and the leading `active` items are on the head's branch.
  const windowView = state.conversation.window;

  // Group messages by nodeId for timeline display (each node = one group)
  const messageGroups = useMemo(() => {
    const groups: MessageGroup[] = [];

    // Build a lookup for RealNodes by id
    const messageDict: Record<string, RealNodes> = {};
    for (const msg of messages) {
      if ("id" in msg) {
        messageDict[msg.id] = msg;
      }
    }

    // Get nodeId for any message type
    const getNodeId = (msg: Message): string | undefined => {
      if ("id" in msg) return msg.id;
      if ("messageId" in msg) return msg.messageId;
      return undefined;
    };

    for (const msg of messages) {
      // Skip empty messages (but keep messages with tool calls, and a turn's end without a reply, which shows a note)
      if (msg.type === "message" && !msg.content.trim() && (!msg.toolCalls || msg.toolCalls.length === 0) && !msg.noReply) continue;

      const nodeId = getNodeId(msg);
      if (!nodeId) continue;

      const lastGroup = groups[groups.length - 1];
      const nodeMessage = "id" in msg ? msg : messageDict[msg.messageId];
      if (!nodeMessage) continue;
      const { timestamp } = nodeMessage;

      // Group by nodeId - if same nodeId as last group, add to it
      if (lastGroup && lastGroup.nodeId === nodeId) {
        lastGroup.messages.push(msg);
      } else {
        groups.push({
          nodeId,
          startTime: timestamp,
          messages: [msg],
          mode: nodeMessage.meta.mode,
          fileOrigin: state.conversation.responses[nodeId]?.fileOrigin,
        });
      }
    }
    return groups;
  }, [messages, state.conversation.responses]);

  // The loaded items of the displayed path; the others load as the reader comes near them.
  const items = useMemo(() => transcriptItems(state.conversation, new Map(messageGroups.map((group) => [group.nodeId, group]))), [messageGroups, state.conversation]);

  const showSearchResult = useCallback((itemId: string, signal: AbortSignal) => client.showSearchResult(itemId, signal), [client]);
  const selectBranch = useCallback((itemId: string) => client.selectBranch(itemId), [client]);
  const keepBranch = useCallback((itemId: string | null) => client.keepBranch(itemId), [client]);
  const loadHistoryRange = useCallback((from: number, to: number) => void client.loadRange(from, to), [client]);
  const loadHistorySection = useCallback((depth: number) => void client.loadSection(depth), [client]);
  const watchView = useCallback((inView: (() => string[]) | null) => client.watchView(inView), [client]);
  const loadItemBodies = useCallback((ids: string[]) => client.loadItemBodies(ids), [client]);
  const findToolCallItem = useCallback((toolCallId: string) => client.findToolCallItem(toolCallId), [client]);
  const findNodeItem = useCallback((nodeId: string) => client.findNodeItem(nodeId), [client]);
  const loadToolCallItem = useCallback((toolCallId: string) => client.loadToolCallItem(toolCallId), [client]);
  const followHead = useCallback(() => client.followHead(), [client]);

  // The head item, or its context when the head is not loaded (another branch is shown).
  const resolvedHeadNode = useMemo((): ResponseNode | undefined => {
    const head = state.conversation.head;
    if (!head) return undefined;
    const loaded = state.conversation.responses[head];
    if (loaded) return loaded;
    const context = windowView.headContext;
    return context ? { id: head, parent: null, type: "user_message", content: "", timestamp: "", context } : undefined;
  }, [state.conversation.head, state.conversation.responses, windowView.headContext]);

  // Dispatch action (for compatibility)
  const dispatch = useCallback(
    (action: Parameters<ChatSessionClient["dispatch"]>[0]) => {
      client.dispatch(action);
    },
    [client],
  );

  return {
    messageGroups,
    streamingText,
    streamingToolCalls,
    toolProgressByCallId,
    agentRunning,
    error,
    clearError,
    reportError,
    connectionError,
    errorEventCount,
    freshContextFailure,
    state,
    target,
    sendMessage: handleSendMessage,
    handleSubmitAnswers,
    handleSubmitEnvValues,
    handleDismissRequest,
    dispatch,
    editQueuedMessage,
    dequeueMessage,
    sendNowMessage,
    holdQueuedMessage,
    releaseQueuedMessage,
    moveQueuedMessage,
    movingQueuedMessage,
    readContinueChoices,
    readStopChoices,
    handleSendMessage,
    handleStop,
    handleResume,
    isConnecting,
    caughtUp,
    headNode: resolvedHeadNode,
    // Windowed history
    items,
    pathLeafId: windowView.path.leaf,
    pathPinned: windowView.path.through !== null,
    pathActive: windowView.path.active,
    // The transcript shows another branch than the one the chat goes on from: an alternative the reader chose, or what a
    // search result, a link or a pinned message led to.
    showsOtherBranch: windowView.path.through !== null && windowView.path.active < windowView.path.length,
    // The outline of the displayed path and the loaded items as recorded.
    outline: windowView.outline,
    responses: state.conversation.responses,
    loadHistoryRange,
    loadHistorySection,
    watchView,
    loadItemBodies,
    findToolCallItem,
    findNodeItem,
    loadToolCallItem,
    selectBranch,
    keepBranch,
    showSearchResult,
    followHead,
    // Branch navigation
    moveConversationHead,
    goBack,
    deleteContent,
    forkConversation,
    editUserMessage,
    branchActionPending,
    saveDraft,
    discardDraft,
    sendDraft,
    setMessagePinned,
  };
}
