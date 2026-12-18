/** Product DTOs; runtime owns all execution and durable queues. */
import type { UserMessagePayload } from "./user-message";
export type QueuedMessages = Array<{
  key: string;
  /** Server-recorded acceptance time, preserved across queued-message edits. */
  queuedAt: string;
  /**
   * Present while an editor holds the message (shared/queued-message-hold.ts):
   * when the server lets it go unless the hold is renewed. The agent receives
   * neither it nor the Queue and Steer messages after it meanwhile.
   */
  heldUntil?: string;
  /**
   * A message sent with otti keeps the worker it was accepted on, which this
   * names: an edit changes its text, files and model, never its worker, and
   * its editor shows the worker locked.
   */
  fixedWorker?: string;
  value: UserMessagePayload;
}>;
export type QueueVersion = { epoch: string; revision: number };
export interface StreamingState {
  fileOrigin?: import("./worker-file-reference").WorkerFileOrigin;
  text?: string;
  thinking?: string;
  /**
   * key is toolCallId, value is accumulated partial JSON as string
   */
  tool?: Record<string, string>;
  /**
   * key is toolCallId, value is tool metadata (name)
   */
  toolMeta?: Record<string, { name: string }>;
}
