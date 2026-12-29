/**
 * Shared message types and utilities for conversation processing.
 * Used by both the CLI and frontend to extract and display messages.
 */

import { toolEntries, isToolRecord, isQuestionToolCall, isQuestionReplyResult, isEnvToolCall, replySentBy, requestAnswerer } from "./tool-display-data";
import type { RequestAnswerer, ToolResultNode } from "./agent-tool-results";
import type {
  AIQuestion,
  ChatMode,
  Conversation,
  InjectedContextFilesMetadata,
  ResponseNode,
  SubagentFinishedSignal,
  ToolCall,
} from "./conversation";
import { parseRequestedEnvVariables, type RequestedEnvVariable } from "./env-requests";
import { isWindowedConversation, loadedPathItems } from "./chat-window";
import { messageAttachmentsSchema, type MessageAttachment } from "./message-attachments";
import type { MessageOrigin, MessageSentBy, MessageWorkerMove } from "./message-origin";
import { normalizeMessageWorkerMove } from "./message-origin";
import { normalizeAgentMessageKind, type AgentMessageKind } from "@ricsam/r5d-api/message-kind";
import { shownSelectionOf } from "./model-selection";
import type { ModelProviderFailureNotice, ModelProviderUnavailableNotice } from "./model-provider-unavailable";

export interface AnsweredQuestion {
  question: string;
  selectedOptions: string[];
  customAnswer?: string;
  /** The question's id and the chosen options' ids, as the reply recorded them: the questions' read-only panel marks the chosen options by them. */
  questionId?: string;
  selectedOptionIds?: string[];
}

/** The ids a reply recorded with an answer, when they are well formed: a recorded result is display data. */
function recordedAnswerIds(answer: unknown): Pick<AnsweredQuestion, "questionId" | "selectedOptionIds"> {
  if (!isToolRecord(answer)) return {};
  const ids = answer.selectedOptionIds;
  return {
    ...(typeof answer.questionId === "string" ? { questionId: answer.questionId } : {}),
    ...(Array.isArray(ids) && ids.every((id) => typeof id === "string") ? { selectedOptionIds: ids as string[] } : {}),
  };
}

export type MessageMeta = {
  mode: ChatMode;
  /** The provider, model and options the message ran on; absent: the default. The provider is null for a reader who
   * isn't told it. */
  connection?: import("./model-selection").ModelConnectionRef | null;
  model?: string;
} & import("@ricsam/r5d-api/model-options").ModelRunOptions;

export type MessageGroup = {
  startTime: string;
  messages: Message[];
  /** The conversation node this group belongs to. */
  nodeId: string;
  /** The mode the agent used while processing this conversation node. */
  mode: ChatMode;
  fileOrigin?: import("./worker-file-reference").WorkerFileOrigin;
};

interface SharedNodeProps {
  id: string;
  timestamp: string;
  meta: MessageMeta;
}

interface NormalMessage extends SharedNodeProps {
  type: "message";
  role: "user" | "assistant";
  content: string;
  sender?: string;
  origin?: MessageOrigin;
  /** An r5dctl message that moved the conversation to another worker before it was accepted. */
  workerMove?: MessageWorkerMove;
  /** What an r5dctl message asks of its recipient, as its sender says. */
  messageKind?: AgentMessageKind;
  toolCalls?: ToolCall[];
  /** The agent ended its turn without a reply: the message is empty and shows a note. */
  noReply?: true;
  /** On a platform notice that a file transfer ended. */
  artifactTransferFinished?: import("./conversation").ArtifactTransferFinishedSignal;
}

interface InjectedContextMessage extends SharedNodeProps {
  type: "injected_context";
  content: string;
  injectedContextFiles: InjectedContextFilesMetadata;
}

interface FreshContextMessage extends SharedNodeProps {
  type: "fresh_context";
  /** Exact continuation prompt; the chat timeline exposes it in an expandable divider. */
  content: string;
}

interface SubagentFinishedMessage extends SharedNodeProps {
  type: "subagent_finished";
  /** The platform notice handed to the model; the chat timeline renders a card instead. */
  content: string;
  subagent: SubagentFinishedSignal;
  /** 1-based launch order among this conversation's start_subagent results, when known. */
  ordinal?: number;
}

interface ModelFailureMessage extends SharedNodeProps {
  type: "model_failure";
  content: string;
  notice: ModelProviderFailureNotice;
}

interface ProviderUnavailableMessage extends SharedNodeProps {
  type: "provider_unavailable";
  /** The platform notice as text; the chat timeline renders a card instead. */
  content: string;
  notice: ModelProviderUnavailableNotice;
}

/** The platform notice that a run paused for a workspace remediation, that
 * the remediation's confirmation resumed it, or the message its agent sent;
 * the chat timeline renders a card. */
interface WorkspaceRemediationMessage extends SharedNodeProps {
  type: "workspace_remediation";
  content: string;
  remediation: import("./workspace-remediation").WorkspaceRemediationNoticeRef;
}

/** What stands in the place of a message that a teammate deleted: who did, or null for a reader who isn't told. */
interface DeletedMessage extends SharedNodeProps {
  type: "deleted_message";
  content: string;
  deletedBy: MessageSentBy | null;
}

interface ToolResult extends SharedNodeProps {
  type: "tool_result";
  toolResults: ToolResultNode[];
}

interface Questions {
  type: "questions";
  id: string;
  timestamp: string;
  questions: AIQuestion[];
  toolCallId: string;
  meta: MessageMeta;
}

interface Answers extends SharedNodeProps {
  type: "answers";
  answers: AnsweredQuestion[];
  toolCallId: string;
  content?: string;
  /** The user dismissed the questions without answering them. */
  dismissed?: boolean;
  /** With `dismissed`: dismissed quietly, without telling the agent. */
  quiet?: boolean;
  /** Another agent answered them with r5dctl, not the user. */
  answeredBy?: RequestAnswerer;
  /** The teammate who answered them with the user's prompt access. */
  sentBy?: MessageSentBy;
  /** The reply moved the chat to another worker first. */
  workerMove?: MessageWorkerMove;
  /** The files the reply carries, as its message's attachments. */
  attachments?: MessageAttachment[];
  /**
   * The questions they answer, as the agent asked them, when the step that
   * asked them is loaded: View questions shows them again, read-only, with
   * every option.
   */
  questions?: AIQuestion[];
  /** The step that asked them, where the files the questions link are read: the reply's own item records no worker. */
  askedFrom?: import("./worker-file-reference").WorkerFileOrigin;
}

interface EnvInput {
  type: "env_input";
  id: string;
  timestamp: string;
  toolCallId: string;
  envVars: RequestedEnvVariable[];
  meta: MessageMeta;
}

export type RealNodes =
  | NormalMessage
  | InjectedContextMessage
  | FreshContextMessage
  | SubagentFinishedMessage
  | ProviderUnavailableMessage
  | ModelFailureMessage
  | WorkspaceRemediationMessage
  | DeletedMessage
  | Questions
  | Answers
  | ToolResult
  | EnvInput;

export type Message =
  | {
      type: "thinking";
      content: string;
      messageId: string;
    }
  | RealNodes;

/** Nodes of a complete conversation in tree order (DFS), active path children first. */
function orderedTreeNodes(conversation: Conversation): ResponseNode[] {
  // Build parent->children map
  const childrenMap = new Map<string | null, string[]>();
  for (const [nodeId, node] of Object.entries(conversation.responses)) {
    const siblings = childrenMap.get(node.parent) ?? [];
    siblings.push(nodeId);
    childrenMap.set(node.parent, siblings);
  }

  // Build set of active path node IDs (from head to root)
  const activePathIds = new Set<string>();
  let currentId: string | null = conversation.head;
  while (currentId) {
    activePathIds.add(currentId);
    currentId = conversation.responses[currentId]?.parent ?? null;
  }

  // Collect nodes in tree order (DFS), processing active path children first.
  // A long agent session is one chain thousands of nodes deep, so this walks
  // with an explicit stack: recursing once per node overflowed the call stack.
  const orderedNodes: ResponseNode[] = [];

  // Get children and sort: active path children first
  const sortedChildren = (nodeId: string | null): string[] =>
    [...(childrenMap.get(nodeId) ?? [])].sort((a, b) => {
      const aActive = activePathIds.has(a);
      const bActive = activePathIds.has(b);
      if (aActive && !bActive) return -1;
      if (!aActive && bActive) return 1;
      return 0;
    });

  // Start from root nodes (nodes with no parent), keeping their existing order
  const visitedNodeIds = new Set<string>();
  const pendingNodeIds = [...(childrenMap.get(null) ?? [])].reverse();

  while (pendingNodeIds.length > 0) {
    const nodeId = pendingNodeIds.pop();
    if (nodeId === undefined) break;
    // Parent pointers should form a tree; skip repeats so malformed data cannot loop forever
    if (visitedNodeIds.has(nodeId)) continue;
    const node = conversation.responses[nodeId];
    if (!node) continue;

    visitedNodeIds.add(nodeId);
    orderedNodes.push(node);

    // Reversed, so the stack pops children back in sorted order
    const children = sortedChildren(nodeId);
    for (let index = children.length - 1; index >= 0; index--) {
      const childId = children[index];
      if (childId !== undefined) pendingNodeIds.push(childId);
    }
  }

  return orderedNodes;
}

/**
 * Extract messages from conversation including all branches.
 * Builds a complete tree with active path first, then detached branches.
 */
export function extractMessagesFromConversation(conversation: Conversation): {
  messages: Message[];
  headNode: ResponseNode | undefined;
} {
  const messages: Message[] = [];
  const isVisibleToolCall = (toolCall: ToolCall): boolean => toolCall?.name !== "report_platform_bug";
  const isVisibleToolResult = (toolResult: ToolResultNode): boolean => toolResult?.result?.type !== "report_platform_bug";
  // Launch order of sub-agents seen so far, numbering their finish notices.
  const subagentSessionIds: string[] = [];
  // The questions of each ask_user_questions call seen so far and the step that asked them, for the answers to them.
  const askedQuestions = new Map<string, { questions: AIQuestion[]; askedFrom: ResponseNode["fileOrigin"] }>();

  // A windowed view holds part of one displayed path, in depth order.
  const orderedNodes: ResponseNode[] = isWindowedConversation(conversation) ? loadedPathItems(conversation) : orderedTreeNodes(conversation);
  const windowItems = isWindowedConversation(conversation) ? conversation.window.items : undefined;

  for (const node of orderedNodes) {
    if (node.type === "tool_result") {
      const visibleToolResults = toolEntries(node.toolResults).filter(isVisibleToolResult);
      for (const toolResult of toolEntries(node.toolResults)) {
        const result = toolResult?.result;
        if (result?.type !== "start_subagent" || subagentSessionIds.includes(result.sessionId)) continue;
        subagentSessionIds.push(result.sessionId);
      }
      for (const toolResult of visibleToolResults) {
        if (toolResult?.toolError) {
          const envInputIdx = messages.findIndex((m) => m.type === "env_input" && m.toolCallId === toolResult.toolCallId);
          if (envInputIdx !== -1) {
            messages.splice(envInputIdx, 1);
          }
        }
      }
      // The user's answers, or their dismissal: the agent's own dismissal of
      // its questions is no answer, and shows on the questions instead.
      const answersResult = toolEntries(node.toolResults).map((tr) => tr?.result).find(isQuestionReplyResult);
      const envRequestToolResults = toolEntries(node.toolResults).filter((tr) => tr?.result?.type === "request_env_variables");
      const envRequestToolResult = envRequestToolResults[0];
      const envRequestResult = envRequestToolResult?.result;

      if (answersResult) {
        const answers = answersResult.answers?.map((a) => ({
          question: a.question,
          selectedOptions: a.selectedLabels,
          ...(a.customAnswer ? { customAnswer: a.customAnswer } : {}),
          ...recordedAnswerIds(a),
        }));

        if (answers && (answers.length > 0 || answersResult.dismissed === true)) {
          const questionsMessage = messages.findIndex((m) => m.type === "questions" && m.toolCallId === answersResult.toolCallId);
          if (questionsMessage !== -1) {
            messages.splice(questionsMessage, 1);
          }
          // The questions as the agent asked them, when the step that asked them is loaded.
          const { questions, askedFrom } = askedQuestions.get(answersResult.toolCallId) ?? {};
          const answeredBy = requestAnswerer((answersResult as { answeredBy?: unknown }).answeredBy);
          const sentBy = replySentBy((answersResult as { sentBy?: unknown }).sentBy);
          const workerMove = normalizeMessageWorkerMove((answersResult as { workerMove?: unknown }).workerMove);
          // Persisted display data: files that are not a valid attachment list show none.
          const attachments = messageAttachmentsSchema.safeParse((answersResult as { attachments?: unknown }).attachments);
          messages.push({
            type: "answers",
            answers,
            content: answersResult.content,
            ...(answersResult.dismissed === true ? { dismissed: true } : {}),
            ...(answersResult.dismissed === true && (answersResult as { quiet?: unknown }).quiet === true ? { quiet: true } : {}),
            ...(answeredBy ? { answeredBy } : {}),
            ...(sentBy ? { sentBy } : {}),
            ...(workerMove ? { workerMove } : {}),
            ...(attachments.success && attachments.data.length ? { attachments: attachments.data } : {}),
            ...(questions ? { questions } : {}),
            ...(askedFrom ? { askedFrom } : {}),
            id: node.id,
            timestamp: node.timestamp,
            toolCallId: answersResult.toolCallId,
            meta: node.context,
          });
        }
      }
      if (envRequestResult) {
        // Remove the env_input messages (they have been resolved): one
        // dismissal by the agent can close several requests.
        for (const entry of envRequestToolResults) {
          const envInputIdx = messages.findIndex((m) => m.type === "env_input" && m.toolCallId === entry.toolCallId);
          if (envInputIdx !== -1) {
            messages.splice(envInputIdx, 1);
          }
        }
        // Show the resolved result as a regular tool_result
        if (visibleToolResults.length > 0) {
          messages.push({
            type: "tool_result",
            toolResults: visibleToolResults.filter((tr) => tr?.result !== answersResult || !answersResult),
            id: node.id,
            timestamp: node.timestamp,
            meta: node.context,
          });
        }
      } else if (visibleToolResults.some((tr) => tr?.result !== answersResult || !answersResult)) {
        messages.push({
          type: "tool_result",
          toolResults: visibleToolResults.filter((tr) => tr?.result !== answersResult || !answersResult),
          id: node.id,
          timestamp: node.timestamp,
          meta: node.context,
        });
      }
    }

    if (node.type === "user_message" && node.modelFailure) {
      messages.push({ type: "model_failure", content: node.content, notice: node.modelFailure,
        timestamp: node.timestamp, id: node.id, meta: node.context });
    } else if (node.type === "user_message" && node.providerUnavailable) {
      messages.push({
        type: "provider_unavailable",
        content: node.content,
        notice: node.providerUnavailable,
        timestamp: node.timestamp,
        id: node.id,
        meta: node.context,
      });
    } else if (node.type === "user_message" && node.subagentFinished) {
      // A window may not hold the launch; the server numbers the notice.
      const windowOrdinal = windowItems?.[node.id]?.ordinal;
      const launchIndex = windowOrdinal !== undefined ? windowOrdinal - 1 : subagentSessionIds.indexOf(node.subagentFinished.sessionId);
      messages.push({
        type: "subagent_finished",
        content: node.content,
        subagent: node.subagentFinished,
        ...(launchIndex === -1 ? {} : { ordinal: launchIndex + 1 }),
        timestamp: node.timestamp,
        id: node.id,
        meta: node.context,
      });
    } else if (node.type === "user_message" && node.workspaceRemediation) {
      messages.push({
        type: "workspace_remediation",
        content: node.content,
        remediation: node.workspaceRemediation,
        timestamp: node.timestamp,
        id: node.id,
        meta: node.context,
      });
    } else if (node.type === "user_message" && node.deletedBy !== undefined) {
      messages.push({ type: "deleted_message", content: node.content, deletedBy: node.deletedBy, timestamp: node.timestamp, id: node.id, meta: node.context });
    } else if (node.type === "user_message") {
      messages.push(
        node.freshContext
          ? {
              type: "fresh_context",
              content: node.content,
              timestamp: node.timestamp,
              id: node.id,
              meta: node.context,
            }
          : {
              type: "message",
              role: "user",
              content: node.content,
              ...(node.sender ? { sender: node.sender } : {}),
              ...(node.origin ? { origin: node.origin } : {}),
              ...(node.workerMove ? { workerMove: node.workerMove } : {}),
              // Recorded display data: an unknown kind shows as none.
              ...(normalizeAgentMessageKind(node.messageKind) ? { messageKind: normalizeAgentMessageKind(node.messageKind) } : {}),
              ...(node.artifactTransferFinished ? { artifactTransferFinished: node.artifactTransferFinished } : {}),
              timestamp: node.timestamp,
              id: node.id,
              meta: node.context,
            },
      );
    } else if (node.type === "injected_context") {
      messages.push({
        type: "injected_context",
        content: node.content,
        injectedContextFiles: node.injectedContextFiles,
        timestamp: node.timestamp,
        id: node.id,
        meta: node.context,
      });
    } else if (node.type === "assistant_message") {
      const visibleToolCalls = toolEntries(node.toolCalls).filter(isVisibleToolCall);
      if (node.thinking) {
        messages.push({
          type: "thinking",
          content: node.thinking.content,
          messageId: node.id,
        });
      }

      messages.push({
        type: "message",
        role: "assistant",
        content: node.content,
        toolCalls: visibleToolCalls && visibleToolCalls.length > 0 ? visibleToolCalls : undefined,
        ...(node.noReply === true ? { noReply: true as const } : {}),
        timestamp: node.timestamp,
        id: node.id,
        meta: node.context,
      });

      for (const call of toolEntries(node.toolCalls)) if (isQuestionToolCall(call)) askedQuestions.set(call.id, { questions: call.input.questions, askedFrom: node.fileOrigin });
      const askQuestionsCall = toolEntries(node.toolCalls).find(isQuestionToolCall);
      if (askQuestionsCall) {
        const questions = askQuestionsCall.input.questions;
        if (questions && questions.length > 0) {
          messages.push({
            type: "questions",
            questions,
            id: node.id,
            timestamp: node.timestamp,
            toolCallId: askQuestionsCall.id,
            meta: {
              mode: node.context.mode,
              ...shownSelectionOf(node.context),
            },
          });
        }
      }

      const envRequestCall = toolEntries(node.toolCalls).find(isEnvToolCall);
      if (envRequestCall) {
        const envVars = parseRequestedEnvVariables(envRequestCall.input);
        if (envVars.length > 0) {
          messages.push({
            type: "env_input",
            id: node.id,
            timestamp: node.timestamp,
            toolCallId: envRequestCall.id,
            envVars,
            meta: {
              mode: node.context.mode,
              ...shownSelectionOf(node.context),
            },
          });
        }
      }
    }
  }

  // Get plan state from head node
  const headNode = conversation.responses[conversation.head];

  return {
    messages,
    headNode,
  };
}
