import { z } from "zod";
import { isModelEffort, modelEffortSchema, type ModelEffort } from "@ricsam/r5d-api/model-efforts";

/**
 * Model providers and model selections. A provider is one of the
 * user's AI connections: an Anthropic or OpenAI API key, AWS Bedrock, or an
 * OpenAI-compatible endpoint, each with its catalog of models
 * (shared/model-catalog.ts). An account enables the connections its composer
 * and agents may choose; one of them is the default, and each scope (account,
 * project, branch) names a default model of its default connection. A message
 * records the provider, the model and, for a model that takes efforts, the
 * effort it runs on; one that names none runs on its scope's default model at
 * that model's default effort.
 */

/** The kinds of AI connection an account creates. */
export const AI_PROVIDER_TYPES = ["anthropic_api_key", "openai_api_key", "bedrock", "openai_compatible"] as const;
export type AiProviderType = (typeof AI_PROVIDER_TYPES)[number];
export const aiProviderTypeSchema = z.enum(AI_PROVIDER_TYPES);

/** One of the user's AI connections, as a message's context names the provider it runs on. */
export const modelConnectionSchema = z.object({ provider: aiProviderTypeSchema, connectionId: z.string().min(1).max(200) }).strict();
export type ModelConnectionRef = z.infer<typeof modelConnectionSchema>;

/** A catalog model's ID, as selections, r5dctl and agents name it. */
export const modelIdSchema = z.string().trim().min(1).max(200);

/**
 * A provider, one of its models and, for a model that takes efforts, an
 * effort: what the composer selects, the account remembers as its last
 * choice, a project preselects for launches and an agent starts a subagent
 * with. The effort is absent only for a model without efforts.
 */
export const modelSelectionSchema = z.object({ connection: modelConnectionSchema, model: modelIdSchema, effort: modelEffortSchema.optional() }).strict();
export type ModelSelection = { connection: ModelConnectionRef; model: string; effort?: ModelEffort };

/**
 * The selection a message context records, every field optional: a context
 * that names no model runs on its connection's (else its scope's) default
 * model, and one that names only an effort runs its inherited model at that
 * effort. A model is always named with its connection.
 */
export type ContextSelection = { connection?: ModelConnectionRef; model?: string; effort?: ModelEffort };

/** A recorded connection reference, or undefined when the value is not one (persisted contexts are display data). */
export function modelConnectionOf(value: unknown): ModelConnectionRef | undefined {
  const parsed = modelConnectionSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** A recorded selection, or undefined when the value is not a complete one. */
export function modelSelectionOf(value: unknown): ModelSelection | undefined {
  const parsed = modelSelectionSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** The selection fields a recorded context names, each kept only when it is well formed: a
 * model without a connection, or a context of another shape (a tier), names none. */
export function contextSelectionOf(context: unknown): ContextSelection {
  const record = context && typeof context === "object" ? (context as Record<string, unknown>) : {};
  const connection = modelConnectionOf(record.connection);
  const model = typeof record.model === "string" && record.model.trim() && connection ? record.model : undefined;
  const effort = isModelEffort(record.effort) ? record.effort : undefined;
  return { ...(connection ? { connection } : {}), ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
}

/**
 * The selection an input runs on when it names only part of one: a
 * provider, model and effort are one unit. A named model takes its own
 * connection and effort (none: the model's default); an effort alone keeps
 * the inherited connection and model; nothing named inherits everything.
 */
export function inheritedSelection(inherited: unknown, named: ContextSelection): ContextSelection {
  if (named.model && named.connection) return { connection: named.connection, model: named.model, ...(named.effort ? { effort: named.effort } : {}) };
  const current = contextSelectionOf(inherited);
  // A connection named without a model (no longer written) runs that connection's default model.
  if (named.connection) return { connection: named.connection, ...(named.effort ? { effort: named.effort } : {}) };
  if (named.effort) return { ...(current.connection ? { connection: current.connection } : {}), ...(current.model ? { model: current.model } : {}), effort: named.effort };
  return current;
}

export function sameConnection(left: ModelConnectionRef | null | undefined, right: ModelConnectionRef | null | undefined): boolean {
  return !!left && !!right && left.provider === right.provider && left.connectionId === right.connectionId;
}

export function sameSelection(left: ContextSelection | null | undefined, right: ContextSelection | null | undefined): boolean {
  return !!left && !!right && sameConnection(left.connection, right.connection) && left.model === right.model && left.effort === right.effort;
}
