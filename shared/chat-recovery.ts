import { z } from "zod";

/** The user's request to check the receipts of the exact pause they saw
 * again (Reconcile and resume). It schedules recovery and never permits a
 * replay; an outcome the receipts cannot tell reaches the agent as a tool
 * result instead. */
export const chatRecoveryRequestSchema = z.object({
  runId: z.string().min(1).max(200),
  revision: z.number().int().nonnegative(),
  epoch: z.number().int().positive(),
}).strict();
export type ChatRecoveryRequest = z.infer<typeof chatRecoveryRequestSchema>;

/** The code of a message's refusal while its chat takes none: the chat recovers, or waits for the user's Reconcile and
 * resume. Once it has continued or was stopped, it takes messages again. */
export const SESSION_BLOCKED = "session_blocked";

/** The code of a refusal while the account is disabled. A chat of it takes no teammate's message until it is enabled
 * again. */
export const ACCOUNT_DISABLED = "account_disabled";
