import type { AIProvider, AIProviderSource } from "./ai-provider";
import type { ChatMode, Conversation } from "./conversation";
import type { QueueVersion, QueuedMessages, StreamingState } from "./chat-queue";
import type { SessionTarget } from "./session-target";
import type { RemediationNeed, RemediationNeedingUser } from "./workspace-remediation";
import type { QueuedFor } from "./agent-queue";
import type { AgentKind } from "./agent-hosts";

export type SessionResumeState =
  | { resumable: false }
  | {
      resumable: true;
      reason: "recovery" | "model_failure" | "stopped" | "interrupted" | "unprocessed_input" | "pending_tool_results" | "pending_tool_calls" | "queued_messages";
      requiresConfirmation: boolean;
      pendingToolNames?: string[];
      recovery?: { runId: string; revision: number; epoch: number };
      /** `model_failure`: the model provider's safety check stopped the last
       * response, the model of a team's own chat went with the member it
       * worked for (`teamModelGone`), or an agent of Your agents could not
       * take the turn, such as one whose computer is away (`agentRefused`). A
       * message continues each of them by itself; after any other failure
       * messages wait for a Resume (`messageContinues`). */
      safetyRefusal?: true;
      teamModelGone?: true;
      agentRefused?: true;
    };

/** Whether a message continues the stopped chat by itself, without a Resume. */
export const messageContinues = (state: SessionResumeState): boolean =>
  state.resumable && (state.safetyRefusal === true || state.teamModelGone === true || state.agentRefused === true);

/** Why a message cannot currently continue its recipient. No continuation authority is implied. */
export type SessionMessageBlocker =
  | { reason: "pending_tool_replay"; pendingToolNames: string[] }
  | { reason: "manual_stop" }
  | { reason: "model_failure" }
  | { reason: "worker_recovery" }
  | { reason: "interactive_input"; questionIds: string[]; environmentRequest: boolean }
  | { reason: "explicit_continuation_required" }
  | { reason: "workspace_remediation"; needsUser?: RemediationNeed | null }
  | { reason: "superseded_message" };

export type SessionMessageDelivery = {
  /** Original request ID, unchanged when an existing queued item is dispatched. */
  messageId: string;
  /** Current queue key, or null after the message leaves the queue. */
  queueId: string | null;
  status: "started" | "starting" | "blocked" | "queued" | "steered" | "forced" | "recorded" | "quiet";
  blocker: SessionMessageBlocker | null;
};

export type ChatMutePreference = { muted: boolean; revision: number };

export type ChatSession = {
  pendingWorker?: import("./session-transfer").SessionTransfer | null;
  target: SessionTarget;
  conversation: Conversation;
  agentRunning: boolean;
  /** Transient status for display only - do not derive state from this */
  status: AgentStatus;
  /** Server-issued monotonic version for ordering transient status snapshots and events. */
  statusVersion: number;
  streaming: StreamingState | null;
  /** Mute chat: nothing of the chat and its sub-agents reaches its owner by email or on their phones. */
  muted?: boolean;
  /**
   * Increases with every persisted change of `muted` and orders PUT receipts against
   * snapshots. Additive for blue-green overlap: absent from an older server (0).
   */
  muteRevision?: number;
  queuedMessages: QueuedMessages;
  queueVersion: QueueVersion;
  /** Derived from conversation - true if there are pending tool calls (excluding ask_user_questions) */
  hasPendingTools: boolean;
  /** Server-derived durable recovery state. Transient status must not be used to infer resumability. */
  resumeState: SessionResumeState;
  /** Requests to the user open on the selected path: questions,
   * environment requests and MCP servers' requests for input. They stay
   * answerable whatever the agent does, until the user answers or dismisses
   * them or another agent answers them with r5dctl. Oldest first.
   * Absent from an older server. */
  pendingRequests?: import("./user-requests").UserRequestSummary[];
  /** Current AI provider type */
  provider: AIProvider | null;
  providerSource?: AIProviderSource;
  fixedMode?: ChatMode | null;
  workerLabel: string | null;
  branchName: string | null;
  /** True when this project conversation has switched branches (or copied a branch move in its history), so fork/rollback/edit may offer switching back to the branch in effect at an earlier node. */
  hasBranchHistory?: boolean;
  /**
   * The plan file the session's agent shows the user: a portable
   * `$OTTI_ROOT/…` path, or null. The chat renders its synchronized copy.
   */
  shownPlan?: string | null;
  /**
   * The model step the composer's context panel describes: the one
   * whose response measured `conversation.tokenUsage`, else the latest
   * request of the current context segment. Null before the first request.
   */
  contextStepId?: string | null;
  /**
   * The context reset whose fresh context's first request the panel shows,
   * as the runner recorded it at the reset, while no request of that
   * context exists yet (`contextStepId` null): until the next message after
   * an idle compaction, for example. Null otherwise, and for a reset recorded
   * before resets kept their next request.
   */
  contextResetId?: string | null;
  /**
   * Which agent of Your agents may run the next turn (shared/cli-binding.ts):
   * any (`fresh`), only the one whose own session holds the conversation
   * (`bound`, which also can't move its head), or none (`none`: API models
   * only). A team member's read has it only while `bound`, without the
   * computer: a teammate with prompt access can't go back in such a chat either.
   */
  cliBinding?: import("./cli-binding").CliBinding;
  /** It goes on with an agent of Your agents, whose own session has its context: nobody else can compact it
   * (`cliCompactionRefusal`, shared/cli-binding.ts). Only the owner's read has it. */
  agentKeepsContext?: boolean;
  /**
   * The teammate with prompt access who took the conversation back to the
   * point it continues from, until its next message; null when its owner did,
   * or nobody. Absent for a published conversation's readers.
   */
  headMovedBy?: import("./message-origin").MessageSentBy | null;
  /**
   * The drafts saved in the conversation instead of sent, newest first: by its
   * owner on any device, a teammate with prompt access or an agent with otti.
   * A team member's read has them too, a published conversation's hasn't.
   */
  drafts?: import("./session-draft").SessionDraft[];
  /**
   * The messages pinned in the conversation (shared/chat-pins.ts), in the order they were pinned: the transcript marks
   * them and the Pinned list leads to them, for everyone who reads the conversation.
   */
  pins?: import("./chat-pins").ChatPin[];
  /**
   * Its conversation's archive: the conversation's main session, when and by whom. An
   * archived conversation is read-only and out of its owner's lists until it is unarchived. Null while it is live.
   */
  archive?: { sessionId: string; archivedAt: string; archivedBy: string } | null;
};

export type ChatMessageAckState = {
  acceptedResponse?: {
    node: import("./conversation").ResponseNode;
    optimisticResponseId: string;
    conversationRevision: number;
    /** Authoritative head when accepting a message switches the active branch. */
    conversationHead?: string;
  };
  queuedMessages: QueuedMessages;
  queueVersion: QueueVersion;
  agentRunning: boolean;
  status: AgentStatus;
  statusVersion: number;
};

/**
 * A transient state - like reporting rate limited or something like that - not persisted in state only reported to the clients
 */
export type AgentStatus =
  | {
      status: "waiting";
      waitId: string;
      wakeAt: string;
      message: string;
    }
  | {
      status: "idle";
    }
  | {
      status: "synchronizing";
      /** `worker_switch`: the agent asked to continue on another worker and its workspace handoff is in progress.
       * `maintenance`: a maintenance pause holds the session; it continues by itself.
       * `worker_offline`: held for a computer that is away: the session's worker is offline, or connected but taking
       * no work, or the computer its agent of Your agents runs on isn't connected. It continues by itself once that is
       * back, and `message` says which.
       * `workspace_remediation`: the session's worker's workspace is under remediation; it continues by itself. */
      phase: "workspace_sync" | "worker_switch" | "maintenance" | "worker_offline" | "workspace_remediation";
      message: string;
      /** Wall-clock time when the durable user message was accepted. */
      acceptedAt: string;
      /** Wall-clock time when workspace synchronization began. */
      phaseStartedAt: string;
      /** `workspace_remediation`: what that remediation needs the session's owner for, with its chat, while no agent
       * works on it. Only the owner reads it: `message` says the wait to everyone. */
      remediation?: RemediationNeedingUser;
      /** `worker_offline`: the agent of Your agents whose computer is all that it waits for. A message with another model
       * goes on at once. */
      waitsForAgent?: AgentKind;
    }
  | {
      status: "starting";
      phase: "worker_start" | "runner_queue";
      message: string;
      /** Wall-clock time when the durable user message was accepted. */
      acceptedAt: string;
      /** Wall-clock time when worker creation began. */
      phaseStartedAt: string;
      /** `runner_queue`: the limit that keeps it waiting; absent while it is about to start. */
      queuedFor?: QueuedFor;
    }
  | {
      status: "thinking";
      message?: string;
      /** Beginning of the current model attempt, for a reload-stable elapsed timer. */
      startedAt?: string;
    }
  | {
      /** The agent paused at a settled tool boundary to compact its context: it
       * is requesting a handover before continuing with fresh context. */
      status: "compacting";
      message: string;
      /** Wall-clock time when the compaction pause began. */
      startedAt: string;
    }
  | {
      status: "processing";
    }
  | {
      status: "running";
      message: string;
    }
  | {
      status: "aborted";
    }
  | {
      status: "error";
      message: string;
    }
  | {
      status: "stopping";
    }
  | {
      status: "stopped";
      /** User-visible operational information, excluded from the model transcript. */
      message?: string;
      /** Set when something outside the conversation decides what continues it, which the message says as it stands now:
       * `no_worker`, the run found no worker it could run on; `remediation_over`, the workspace remediation this chat
       * worked on ended because its worker left, and nothing continues it. */
      cause?: "no_worker" | "remediation_over";
    }
  | {
      status: "paused";
      message: string;
      /** The agent's run was interrupted and goes on by itself, for example once a machine that hasn't answered it does:
       * `message` says what it waits for. Without it, recovery stopped and waits for the user (`resumeState`). */
      recovering?: true;
    };
