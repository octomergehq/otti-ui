import { z } from "zod";

/** Bounded metadata only. Byte buffers and credentials never belong in progress. */
export const TransferProgress = z.object({
  operationId: z.string().min(1).max(200),
  sessionId: z.string().optional(),
  toolCallId: z.string().optional(),
  transferId: z.string().optional(),
  filename: z.string(),
  acknowledged: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  total: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
  state: z.enum(["running", "completed", "failed", "cancelled"]),
  direction: z.string(),
  source: z.string(),
  destination: z.string(),
  bytesPerSecond: z.number().nonnegative().nullable(),
  etaSeconds: z.number().nonnegative().nullable(),
  updatedAt: z.string(),
  cancelRequested: z.boolean().optional(),
  result: z.unknown().optional(),
  error: z.string().optional(),
  resumeOperationId: z.string().optional(),
});
export type TransferProgress = z.infer<typeof TransferProgress>;
