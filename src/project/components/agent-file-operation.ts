import { client, isErrorResponse } from "@/api/client";
import { requestOutcomeUnknown } from "@/api/request-outcome";
import { useEffect, useState } from "react";
import { z } from "zod";
import { agentFileConflictSchema, agentFileScopeSchema, agentFilePathSchema, writeAgentFilesSchema, type AgentFileOperation } from "../../../shared/agent-files";

const mutationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("write"), scope: agentFileScopeSchema, files: writeAgentFilesSchema.shape.files }).strict(),
  z.object({ kind: z.literal("delete"), scope: agentFileScopeSchema, path: agentFilePathSchema }).strict(),
]);
const pendingSchema = z.object({ userId: z.string().min(1), requestId: z.string().uuid(), mutation: mutationSchema }).strict();
type Mutation = z.infer<typeof mutationSchema>;
type PendingMutation = z.infer<typeof pendingSchema>;
export function useAgentFileUser(): string | null {
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => { let active = true; void client.getCurrentUser({}).then(({ payload }) => { if (active) setUserId(payload.id); }).catch(() => {}); return () => { active = false; }; }, []);
  return userId;
}
export const agentMutationKey = (userId: string | null, key: string) => JSON.stringify([userId, key]);
const memory = new Map<string, PendingMutation>();
const storageKey = (key: string) => `r5d:agent-file-operation:${key}`;
function load(key: string): PendingMutation | undefined {
  if (memory.has(key)) return memory.get(key);
  try { const value = sessionStorage.getItem(storageKey(key)); if (value) { const parsed = pendingSchema.safeParse(JSON.parse(value)); if (parsed.success) return parsed.data; sessionStorage.removeItem(storageKey(key)); } } catch { /* Storage denied: in-memory receipt still survives navigation. */ }
}
function save(key: string, pending?: PendingMutation) {
  if (pending) memory.set(key, pending); else memory.delete(key);
  try { if (pending) sessionStorage.setItem(storageKey(key), JSON.stringify(pending)); else sessionStorage.removeItem(storageKey(key)); } catch { /* Keep the in-memory receipt. */ }
}
/** A save or deletion whose answer was lost: its outcome is unknown until it is repeated. */
export const hasPendingAgentMutation = (key: string) => !!load(key);
/** The content an unanswered save of `path` writes, so an editor opened again
 * (after a reload) shows the draft that save carries rather than the file. */
export function pendingAgentWrite(key: string, path: string): string | null {
  const pending = load(key);
  return pending?.mutation.kind === "write" ? pending.mutation.files.find((file) => file.path === path)?.content ?? null : null;
}

/** A save refused because a file changed since the editor loaded it (409
 * `file_changed`); nothing of it was written. `currentSha256` is the file's
 * current version (`absent` once it is gone) when the server could read it. */
export type AgentFileConflict = z.infer<typeof agentFileConflictSchema>;
export function agentFileConflict(error: unknown): AgentFileConflict | null {
  if (!isErrorResponse(error) || error.status !== 409) return null;
  const parsed = agentFileConflictSchema.safeParse(error.payload);
  return parsed.success ? parsed.data : null;
}

/**
 * Saves files, or deletes a skill, in one request: the answer is
 * its outcome, the saved state or a refusal. The exact intent is kept, in
 * memory and in this tab's session storage, from before it is sent until a
 * definite answer arrives. A lost answer (a network error, the edge's 502 or
 * 504, a 503 for a save that did not finish in its request) keeps it, and the
 * next call repeats the same requestId, whatever `mutation` it is given: the
 * server answers that operation's outcome and never applies it twice. Only
 * the outcome or a definite refusal releases it for a new identity: a 4xx, or
 * a 503 that recorded nothing (storage_unavailable, storage_busy,
 * server_handover: request-outcome.ts). Answers the outcome with the mutation
 * that was sent.
 */
export async function runAgentFileMutation(key: string, userId: string | null, mutation: Mutation): Promise<{ operation: AgentFileOperation; mutation: Mutation }> {
  if (!userId || (await client.getCurrentUser({})).payload.id !== userId) throw new Error("Account changed. Reload this page before saving.");
  const previous = load(key);
  if (previous && previous.userId !== userId) throw new Error("This operation belongs to another account. Reload this page.");
  const pending = previous ?? pendingSchema.parse({ userId, requestId: crypto.randomUUID(), mutation });
  save(key, pending);
  const { mutation: input, requestId } = pending;
  try {
    const operation = input.kind === "write"
      ? (await client.writeAgentFiles({ body: { requestId, scope: input.scope, files: input.files } })).payload
      : (await client.deleteAgentSkill({ body: { requestId, scope: input.scope, path: input.path } })).payload;
    save(key);
    return { operation, mutation: input };
  } catch (error) {
    if (!requestOutcomeUnknown(error)) save(key);
    throw error;
  }
}
