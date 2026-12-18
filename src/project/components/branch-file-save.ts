import { client, isErrorResponse, queryClient } from "@/api/client";
import { requestOutcomeUnknown } from "@/api/request-outcome";
import { z } from "zod";
import {
  branchCodeFileConflictSchema,
  branchCodeFilePathSchema,
  branchCodeFileVersionSchema,
  type BranchCodeFileConflict,
  type BranchCodeFileSave,
} from "../../../shared/branch-code-files";

/**
 * The code editor's saves: one file of a branch's checkout per request, which answers the
 * save's outcome. The exact save (its requestId and the content it writes) is kept, in memory and in this tab's
 * session storage, from before it is sent until a definite answer arrives. A lost answer (a network error, the edge's
 * 502 or 504, a 503 for a save that did not finish in its request) keeps it, and the next save of the same file
 * repeats that save, with its requestId and its content, whatever content it is given: the server answers that
 * save's outcome and never writes twice. Only the outcome or a definite refusal (a 4xx, or a 5xx that recorded
 * nothing: request-outcome.ts) releases it.
 */
const pendingSchema = z
  .object({
    userId: z.string().min(1),
    requestId: z.string().uuid(),
    path: branchCodeFilePathSchema,
    expectedSha256: branchCodeFileVersionSchema,
    content: z.string(),
  })
  .strict();
type PendingSave = z.infer<typeof pendingSchema>;

/** The key of one file's saves: the account, the branch and the file. */
export const branchFileKey = (userId: string | null, projectId: string, branchName: string, path: string) => JSON.stringify([userId, projectId, branchName, path]);

const memory = new Map<string, PendingSave>();
const storageKey = (key: string) => `r5d:branch-file-save:${key}`;
function load(key: string): PendingSave | undefined {
  if (memory.has(key)) return memory.get(key);
  try {
    const value = sessionStorage.getItem(storageKey(key));
    if (!value) return undefined;
    const parsed = pendingSchema.safeParse(JSON.parse(value));
    if (parsed.success) return parsed.data;
    sessionStorage.removeItem(storageKey(key));
  } catch {
    /* Storage denied: the in-memory receipt still survives navigation. */
  }
  return undefined;
}
function keep(key: string, pending?: PendingSave) {
  if (pending) memory.set(key, pending);
  else memory.delete(key);
  try {
    if (pending) sessionStorage.setItem(storageKey(key), JSON.stringify(pending));
    else sessionStorage.removeItem(storageKey(key));
  } catch {
    /* Keep the in-memory receipt. */
  }
}

/** The content of a save of this file whose answer was lost (also before a reload), which the next save repeats: the
 * editor shows it as the draft rather than the file. Null when no save is unanswered. */
export function unansweredBranchFileSave(key: string): { content: string; expectedSha256: string } | null {
  const pending = load(key);
  return pending ? { content: pending.content, expectedSha256: pending.expectedSha256 } : null;
}

/** A save refused because the file changed since the editor loaded it (409 `file_changed`); nothing was written.
 * `currentSha256` is the file's version now (`absent` once it is gone) when the server could read it. */
export function branchFileConflict(error: unknown): BranchCodeFileConflict | null {
  if (!isErrorResponse(error) || error.status !== 409) return null;
  const parsed = branchCodeFileConflictSchema.safeParse(error.payload);
  return parsed.success ? parsed.data : null;
}

/**
 * Saves `content` over the version `expectedSha256` of the file, or repeats an earlier save of it whose answer was
 * lost. Answers the outcome with the content that save wrote (an unanswered earlier save's, when it repeated one).
 * Throws the request's error: a conflict (`branchFileConflict`), another refusal, or a lost answer, which stays to be
 * repeated by the next call.
 */
export async function saveBranchFile(input: {
  key: string;
  userId: string | null;
  projectId: string;
  branchName: string;
  path: string;
  expectedSha256: string;
  content: string;
}): Promise<{ save: BranchCodeFileSave; content: string; repeated: boolean }> {
  if (!input.userId || (await client.getCurrentUser({})).payload.id !== input.userId) throw new Error("Account changed. Reload this page before saving.");
  const previous = load(input.key);
  if (previous && previous.userId !== input.userId) throw new Error("This save belongs to another account. Reload this page.");
  const pending =
    previous ??
    pendingSchema.parse({ userId: input.userId, requestId: crypto.randomUUID(), path: input.path, expectedSha256: input.expectedSha256, content: input.content });
  keep(input.key, pending);
  try {
    const { payload } = await client.writeBranchCodeFile({
      params: { projectId: input.projectId, branchName: input.branchName },
      body: { requestId: pending.requestId, path: pending.path, expectedSha256: pending.expectedSha256, content: pending.content },
    });
    keep(input.key);
    // Share in the Code panel's head says which version each team opens, measured against the file as it is saved now
    // (src/app/chat/file-share.tsx): it measures again, also when it measured while this save was on its way.
    void queryClient.invalidateQueries({ queryKey: ["getSessionFileSharing"] });
    return { save: payload, content: pending.content, repeated: previous !== undefined };
  } catch (error) {
    if (!requestOutcomeUnknown(error)) keep(input.key);
    throw error;
  }
}
