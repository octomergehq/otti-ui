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
