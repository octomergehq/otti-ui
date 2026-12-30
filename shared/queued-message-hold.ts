import { z } from "zod";
import { RuntimeId } from "./runtime/protocol";

/**
 * Holding a queued message while it is edited, and moving it in the queue
 * ("Queued-message edits").
 *
 * The editor of a queued message holds it on the server: the agent doesn't
 * receive it, nor the messages (Queue or Steer) queued after it, until the edit
 * is saved or cancelled. Stop and send, Stop and notices still act at once. The
 * hold follows activity in the editor: after `QUEUED_EDIT_IDLE_MS` without any,
 * the editor cancels the edit and the message goes as it was; a countdown says
 * when. The editor renews the hold on activity, at most every
 * `QUEUED_EDIT_RENEW_MS`, and the server keeps it `QUEUED_EDIT_HOLD_MS` after
 * the last renewal, a little longer than the countdown, so a tab that went away
 * (closed, crashed, offline, a phone put away) lets the message go soon after.
 */
export const QUEUED_EDIT_IDLE_MS = 120_000;
/** The server's hold after its last renewal; longer than `QUEUED_EDIT_IDLE_MS` by more than a renewal interval. */
export const QUEUED_EDIT_HOLD_MS = 150_000;
/** The editor renews its hold at most this often while there is activity (and once after the last activity). */
export const QUEUED_EDIT_RENEW_MS = 15_000;

/** `POST /api/sessions/:id/queue/:key/hold`: the hold taken or renewed. */
export type QueuedMessageHold = {
  /** When the server lets the message go unless the hold is renewed (server time). */
  heldUntil: string;
  /** `QUEUED_EDIT_HOLD_MS`, as the server applied it. */
  expiresInMs: number;
};

/**
 * `POST /api/sessions/:id/queue/:key/move`: put the queued message right
 * before the queued message `before`, or last (`null`). It takes the place in
 * the agent's delivery order, which the queue shows.
 */
export const queuedMessageMoveSchema = z.object({ before: RuntimeId.nullable() }).strict();
export type QueuedMessageMove = z.infer<typeof queuedMessageMoveSchema>;
