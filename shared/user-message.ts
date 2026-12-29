/** Product message DTO. This module does not host WebSockets or execution. */
import type { MessageContext, UserAnswer, SubagentFinishedSignal } from "./conversation";
import type { MessageModelChange, MessageOrigin, MessageWorkerMove } from "./message-origin";
import type { AgentMessageKind } from "@ricsam/r5d-api/message-kind";
export type MessageDelivery = "queue" | "steer" | "force";
export type UserMessagePayload = {
  message: string;
  attachments?: import("./message-attachments").MessageAttachment[];
  context: MessageContext;
  answers?: UserAnswer[];
  envResponse?: import("./agent-tool-results").PendingEnvResponse;
  /** The request to the user this message replies to: answers to its
   * questions, environment values, or `dismissed`. Only the user replies. */
  reply?: import("./user-requests").UserRequestReply;
  optimisticResponseId?: string;
  /** Present only on platform-generated sub-agent completion notices. */
  subagentFinished?: SubagentFinishedSignal;
  /** Optional sender title displayed above the message. Caller-supplied; never an identity. */
  sender?: string;
  /** What the message asks of its recipient, as its sender says (r5dctl's
   * `--kind`). Only r5dctl's prompt route records one. */
  messageKind?: AgentMessageKind;
  /** Server-derived provenance. Every entrypoint overwrites whatever a client supplied. */
  origin?: MessageOrigin;
  /** Server-derived: the move to another worker the message made before it
   * was accepted (r5dctl's `--move-to`; a chat message or reply that
   * named another worker for a chat that isn't running), which the
   * recipient reads in its header. */
  workerMove?: MessageWorkerMove;
  /** Server-derived, in a team's own chat: the member the chat works for once its agent has the message. That is whoever
   * wrote it, or whom the agent that sent it works for. */
  worksFor?: string;
  /** Server-derived when the message is delivered, never accepted from a
   * client: the model, effort and provider its conversation runs on from the
   * message on and before it, when the message changed them, which the
   * recipient reads in its header. */
  modelChange?: MessageModelChange;
  /** Attach this message to a recorded node instead of the current head. Null creates a new root branch. */
  parentNodeId?: string | null;
  /** What continuing the chat decides where that is a choice: whether the sessions
   * stopped together with it continue too, what becomes of the subagents an edit leaves behind, and whether an edit
   * switches the conversation back to the branch it was on at `parentNodeId`. The request's, never recorded. */
  choices?: import("./session-choices").ContinueChoices;
  /**
   * How the message reaches a busy agent: `queue` after the current turn
   * (default), `steer` after the next tool results, `force` in place of the
   * current tool round.
   */
  delivery?: MessageDelivery;
  /** The worker this input runs on: one that isn't the chat's moves a
   * chat that isn't running there before the input is accepted, and a
   * running chat when its agent reads the input. */
  workerLabel?: string;
};
