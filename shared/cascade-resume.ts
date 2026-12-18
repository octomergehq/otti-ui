import { z } from "zod";
import { cliBindingSchema } from "./cli-binding";
import { modelSelectionSchema } from "./model-selection";

/**
 * Cascade resume: resuming an orchestrated tree of sessions that stopped
 * together — either from a cascading model failure (a child stopped, sent a
 * stop notice to its parent, and the parent also failed, recursively) or from
 * a shared manual / restore family Stop — in one atomic operation while
 * removing the cascade's child-stopped notifications so parents continue
 * cleanly without stop noise.
 */

export const CASCADE_RESUME_KINDS = ["model_failure", "family_stop", "restore_stop"] as const;
export const cascadeResumeKindSchema = z.enum(CASCADE_RESUME_KINDS);
export type CascadeResumeKind = z.infer<typeof cascadeResumeKindSchema>;

export const CASCADE_RESUME_ACTIONS = ["resume", "restore_waiting", "restore_idle"] as const;
export const cascadeResumeSessionActionSchema = z.enum(CASCADE_RESUME_ACTIONS);
export type CascadeResumeSessionAction = z.infer<typeof cascadeResumeSessionActionSchema>;

export const cascadeResumeSessionSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  branchName: z.string().nullable(),
  projectId: z.string().nullable(),
  parentSessionId: z.string().nullable(),
  /** 0 for the topmost session in the cascade, +1 per level below it. */
  depth: z.number().int().nonnegative(),
  workerLabel: z.string().nullable(),
  stopReason: cascadeResumeKindSchema,
  action: cascadeResumeSessionActionSchema,
  /** Delivered + queued child-stopped notifications that will be deleted or cleared on this session. */
  removedStopNotices: z.number().int().nonnegative(),
  requiresToolReplayConfirmation: z.boolean(),
  pendingToolNames: z.array(z.string()).optional(),
  /** Queued user messages carry their own model, so an optional switch-all model skips them. */
  hasQueuedMessages: z.boolean(),
  modelId: z.string().nullable(),
  /** Which agent of Your agents may continue this session (shared/cli-binding.ts): an override naming another can't apply to it. */
  cliBinding: cliBindingSchema.optional(),
  /** Non-null when this session currently cannot be resumed (offline worker, worker move, archived, etc.). */
  blocker: z.string().nullable(),
});
export type CascadeResumeSession = z.infer<typeof cascadeResumeSessionSchema>;

export const cascadeResumePlanSchema = z.object({
  available: z.boolean(),
  kind: cascadeResumeKindSchema.nullable(),
  rootSessionId: z.string().nullable(),
  sessions: z.array(cascadeResumeSessionSchema),
  removedStopNoticesCount: z.number().int().nonnegative(),
  requiresToolReplayConfirmation: z.boolean(),
  canResumeAll: z.boolean(),
});
export type CascadeResumePlan = z.infer<typeof cascadeResumePlanSchema>;

export const cascadeResumeRequestSchema = z.object({
  inputId: z.string().min(1).max(200).optional(),
  /** Optional model override applied to all sessions in the cascade without queued messages. */
  selection: modelSelectionSchema.optional(),
  confirmPendingToolReplay: z.literal(true).optional(),
  /** Exact session IDs reviewed by the user; refuses with 409 if cascade membership changed. */
  expectedSessionIds: z.array(z.string().min(1).max(200)).min(2).max(1001).optional(),
}).strict();
export type CascadeResumeRequest = z.infer<typeof cascadeResumeRequestSchema>;

export const cascadeResumeResultSchema = z.object({
  success: z.literal(true),
  resumedSessionIds: z.array(z.string()),
  restoredWaitingSessionIds: z.array(z.string()),
  restoredIdleSessionIds: z.array(z.string()),
  removedStopNoticesCount: z.number().int().nonnegative(),
});
export type CascadeResumeResult = z.infer<typeof cascadeResumeResultSchema>;

/** Short human-readable label for what cascade resume does to one session. */
export function cascadeSessionActionLabel(action: CascadeResumeSessionAction): string {
  switch (action) {
    case "resume":
      return "Resumes";
    case "restore_waiting":
      return "Back to waiting";
    case "restore_idle":
      return "Back to idle";
  }
}

/** Short label naming why a cascade stop occurred. */
export function cascadeStopKindLabel(kind: CascadeResumeKind): string {
  switch (kind) {
    case "model_failure":
      return "Cascade stop";
    case "family_stop":
      return "Family stop";
    case "restore_stop":
      return "Restore stop";
  }
}
