/**
 * Branch deletion's helpers (the branch's menu, `DeleteBranchDialog`; the Branches page's bulk deletion,
 * branch-deletion.tsx; Archived's deletion): requests, outcomes, retries of a lost answer, and the words of progress.
 */
import { lostAnswerReason, repeatWhileOutcomeUnknown } from "@/api/request-outcome";

/** A bulk deletion's progress: its branches' requests (`retrying`: why an answer was lost, while it is asked for
 * again), then the chats of names that only have chats left, one at a time. */
export type DeletionProgress =
  | { type: "branches"; count: number; retrying?: string }
  | { type: "chats"; completed: number; total: number };

/** Branch deletion state as the branch list reports it while a row still exists. */
export type SidebarBranchDeletionState = {
  status: "pending" | "failed";
  workerLabel: string;
  updatedAt: string;
  attempts: number;
  retryReason?: string;
  error?: string;
};

/** Branches and chats refresh independently. A cached chat from a removed
 * incarnation must not turn the deleted branch into an orphan-chat row.
 * A null branchId means the same database read found a real orphan. */
export function currentBranchChats<T extends { branchId: string | null }>(chats: readonly T[], branches: readonly { id: string }[] | undefined): T[] {
  if (!branches) return [];
  const current = new Set(branches.map(branch => branch.id));
  return chats.filter(chat => chat.branchId === null || current.has(chat.branchId));
}

/** The most branches one deletion request may name: the API's bound. */
const BRANCH_DELETION_REQUEST_LIMIT = 100;

/**
 * The deletion requests for selected branches: one per project, split into
 * requests of at most 100 branches. They can all be sent at once; the server
 * takes the requests of one project one after another.
 */
export function branchDeletionRequests<T extends { projectId: string }>(branches: readonly T[]): Array<{ projectId: string; branches: T[] }> {
  const byProject = new Map<string, T[]>();
  for (const branch of branches) {
    const projectBranches = byProject.get(branch.projectId);
    if (projectBranches) projectBranches.push(branch);
    else byProject.set(branch.projectId, [branch]);
  }
  return [...byProject].flatMap(([projectId, projectBranches]) =>
    Array.from({ length: Math.ceil(projectBranches.length / BRANCH_DELETION_REQUEST_LIMIT) }, (_, index) => ({
      projectId,
      branches: projectBranches.slice(index * BRANCH_DELETION_REQUEST_LIMIT, (index + 1) * BRANCH_DELETION_REQUEST_LIMIT),
    })),
  );
}

/** A deletion request's answer for one of its branches: the deletion runs in
 * the request. */
export type SidebarBranchDeletionResult =
  | { status: "deleted"; branchId: string; sessionIds: string[] }
  | { status: "refused"; branchId: string; error: string; code?: string }
  | { status: "failed"; branchId: string; error: string }
  | { status: "queued"; branchId: string; message: string }
  | { status: "pending"; branchId: string; error: string };

/**
 * What a deletion request's answer means for one of its branches: deleted
 * (the branch is gone, with the chats it deleted); still `deleting` when
 * another request deletes it and had not finished (its row shows
 * "deleting…"); otherwise not deleted, with the reason: a refusal (a running
 * conversation, the primary branch, ...), or a storage step that failed, after
 * which the row shows "deletion failed" with Retry.
 */
export function branchDeletionOutcome(
  results: readonly SidebarBranchDeletionResult[],
  branchId: string,
): { deleted: true; sessionIds: string[] } | { deleted: false; deleting: true } | { deleted: false; deleting?: false; error: string } {
  const result = results.find((candidate) => candidate.branchId === branchId);
  if (!result) return { deleted: false, error: "The server did not answer for this branch. Try again." };
  if (result.status === "deleted") return { deleted: true, sessionIds: result.sessionIds };
  if (result.status === "pending") return { deleted: false, deleting: true };
  return { deleted: false, error: result.status === "queued" ? result.message : result.error };
}

/**
 * Sends a deletion request, and sends it again while its answer is lost (a
 * network error, the edge's 502 or 504, a 503 whose code does not say that
 * nothing changed, such as `operation_continues` after a release switch).
 * The deletion runs in the request, and repeating it is safe: a branch
 * deletion names exact branch incarnations, so a repeat continues the same
 * deletion or answers `deleted` for a branch that is already gone; a project
 * deletion's repeat finds the project gone (the caller takes that 404 as
 * deleted). A definite refusal, also a 503 that changed nothing
 * (`storage_unavailable`, `storage_busy`, `server_handover`), is the answer at
 * once, like anything else. `onRetry` hears why an answer was lost before each
 * repeat, for the dialog's progress line.
 */
export const sendDeletion = <T>(send: () => Promise<T>, onRetry?: (reason: string) => void) =>
  repeatWhileOutcomeUnknown(send, onRetry ? { onRepeat: (error) => onRetry(lostAnswerReason(error)) } : {});

/** The progress line while a deletion whose answer was lost is asked for again. */
export const deletionRetryText = (reason: string) => `No answer yet (${reason}). Asking again with the same request, which continues the same deletion.`;

/** A branch list row, as far as a deletion's answer changes it. */
type BranchListRow = { id: string; deletion: (SidebarBranchDeletionState & { requestedAt: string }) | null };

/**
 * The branch list as the server reports it once deletions answered: branches
 * still being deleted by another request show "deleting…", and deleted ones
 * are left out. The sidebar shows it at once instead of waiting for the list
 * to reload.
 */
export function withAcceptedBranchDeletions<T extends BranchListRow>(branches: readonly T[], accepted: ReadonlySet<string>, gone: ReadonlySet<string>, now: string): T[] {
  return branches.flatMap((branch) => {
    if (gone.has(branch.id)) return [];
    if (!accepted.has(branch.id) || branch.deletion?.status === "pending") return [branch];
    return [{ ...branch, deletion: { status: "pending" as const, workerLabel: "", requestedAt: now, updatedAt: now, attempts: 0 } }];
  });
}

/**
 * Delete the chats of a row that has no managed branch any more, one by one.
 * A chat that is already gone (404) counts as deleted, so a retry after a
 * partial failure moves on to the chats that still exist instead of tripping
 * over the first one again. `remaining` holds exactly the ids still to delete.
 */
export async function deleteOrphanedChats(
  sessionIds: readonly string[],
  deleteChat: (sessionId: string) => Promise<void>,
  isAlreadyGone: (error: unknown) => boolean,
): Promise<{ deleted: string[]; remaining: string[]; error: unknown | null }> {
  const deleted: string[] = [];
  for (const [index, sessionId] of sessionIds.entries()) {
    try {
      await deleteChat(sessionId);
      deleted.push(sessionId);
    } catch (error) {
      if (isAlreadyGone(error)) {
        deleted.push(sessionId);
        continue;
      }
      return { deleted, remaining: sessionIds.slice(index), error };
    }
  }
  return { deleted, remaining: [], error: null };
}

/** Short row label and its explanatory title for a branch with a deletion state. */
export function describeBranchDeletion(deletion: SidebarBranchDeletionState | null | undefined): { label: string; title: string } | null {
  if (!deletion) return null;
  if (deletion.status === "failed") {
    return { label: "deletion failed", title: `Deleting this branch failed: ${deletion.error ?? "unknown error"}. Retry the deletion from the branch menu.` };
  }
  const retrying = deletion.retryReason ? ` Still retrying: ${deletion.retryReason}` : "";
  return { label: "deleting…", title: `This branch and its chats are being deleted. Connected workers remove its checkout when they next synchronize.${retrying}` };
}

/** Text shown in the bulk dialog while deletions are in flight. */
export function describeBulkDeletionProgress(progress: DeletionProgress): string {
  if (progress.type === "branches") {
    const deleting = progress.count === 1 ? "Deleting the branch…" : `Deleting ${progress.count} branches…`;
    return progress.retrying ? `${deleting} ${deletionRetryText(progress.retrying)}` : deleting;
  }
  // Chats and sub-agents alike, one after another.
  return progress.total === 1 ? "Deleting…" : `Deleting ${Math.min(progress.completed + 1, progress.total)} of ${progress.total}…`;
}

/**
 * The bulk dialog's summary of what was not deleted: the reason itself when
 * every failed item has the same one, otherwise how many failed, each of
 * them showing its own reason.
 */
export function summarizeDeletionFailures(reasons: readonly string[], total: number, noun: string): string | null {
  const [first] = reasons;
  if (first === undefined) return null;
  if (reasons.every((reason) => reason === first)) return first;
  return `Could not delete ${reasons.length === total ? "the" : `${reasons.length} of the`} ${total} ${noun}. You can retry them.`;
}
