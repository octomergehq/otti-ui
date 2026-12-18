import type { ChatMessageAckState, SessionMessageBlocker } from "./chat-session";
export type SendChatSessionMessageResult = {
  delivery: "immediate" | "queued";
  /**
   * `queued`/`steered` name the delivery a queued item waits with; `forced`
   * means the message replaced the agent's current tool round and is starting.
   * `blocked` means nothing can hear the message yet: it is retained for the
   * continuation its recipient still needs (an explicit resume of a stopped
   * session, the user's confirmation of interrupted tools, or a pending answer).
   * `quiet`: a quiet dismissal, which closes its request and reaches no one.
   */
  execution: "started" | "starting" | "blocked" | "queued" | "steered" | "forced" | "quiet";
  optimisticResponseId: string;
  /** Diagnostic only: never used to authorize a start or change delivery. */
  blocker?: SessionMessageBlocker;
  /** An idempotent retry found its durable node and did not request a new start. */
  alreadyRecorded?: boolean;
  error?: string;
};

export type SendChatSessionMessageAck = SendChatSessionMessageResult & ChatMessageAckState & { requestHash?:string };
