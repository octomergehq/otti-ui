/**
 * Deleting several branches at once: the project's Branches page, where bulk Archive and Delete are (the sidebar has no
 * select mode). One branch is deleted from its menu, by the list's `DeleteBranchDialog`; both use the list's deletion
 * helpers (`projects-sidebar-deletion.ts`, `showAcceptedBranchDeletions`).
 *
 * A managed branch is deleted by its incarnation, in one request per project (of at most 100 branches) that deletes
 * in the request and answers for each branch: deleted, refused with its own reason (a running conversation, the
 * primary branch, ...), failed in a storage step (its row then shows that its deletion failed, with Retry), or still
 * being deleted by another request. A lost answer is asked again with the same request, which continues the same
 * deletion. A name that only has chats left (its branch is gone) deletes exactly those chats, one at a time; nothing
 * is ever deleted by its name alone.
 */
import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { client, isErrorResponse, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { useSidebarPins } from "@/app/components/sidebar-pins";
import { markNewChatsDeleted } from "@/app/chat/new-chat-queue";
import { deleteChat, markChatGone } from "@/app/chat/deleted-chats";
import {
  branchDeletionOutcome,
  branchDeletionRequests,
  deleteOrphanedChats,
  describeBulkDeletionProgress,
  sendDeletion,
  summarizeDeletionFailures,
  type DeletionProgress,
  type SidebarBranchDeletionState,
} from "@/app/components/projects-sidebar-deletion";
import { countChatsAndSubagents, deleteLabel, deleteTitle } from "@/app/chat-counts";
import { showAcceptedBranchDeletions } from "@/app/sidebar/BranchMenu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useHeld } from "@/hooks/use-held";
import { PRODUCT_NAME } from "@/app/product-name";

/** A branch to delete: its managed incarnation, or (`branchId` null) the chats a branch that is gone left behind. */
export type BranchDeletionTarget = {
  projectId: string;
  branchName: string;
  branchId: string | null;
  /** What goes with it: the chats on it, and the sub-agents that work on it. */
  chats: number;
  subagents: number;
  /** Of a branch that is gone, the sessions it left behind: exactly these are deleted. */
  leftBehind?: ReadonlyArray<{ id: string; subagent: boolean }>;
  /** Why it can't be deleted now (a session works, a process runs, it is being deleted). */
  blockedReason?: string;
  deletion?: SidebarBranchDeletionState | null;
};

export type BranchDeletionResult = { failed: BranchDeletionTarget[]; error: string | null; errors: Record<string, string>; deletedSessionIds: string[] };

const targetKey = (target: Pick<BranchDeletionTarget, "projectId" | "branchName">) => JSON.stringify([target.projectId, target.branchName]);

/** Deletes branches of any projects; answers which failed and why, and the sessions that went with them. */
export async function deleteBranchTargets(targets: readonly BranchDeletionTarget[], onProgress: (progress: DeletionProgress) => void): Promise<BranchDeletionResult> {
  const failures = new Map<string, { target: BranchDeletionTarget; error: string }>();
  const fail = (target: BranchDeletionTarget, error: string) => failures.set(targetKey(target), { target, error });
  const deletedSessionIds: string[] = [];
  const managed = targets.filter((target): target is BranchDeletionTarget & { branchId: string } => target.branchId !== null);
  if (managed.length) {
    onProgress({ type: "branches", count: managed.length });
    const answered = new Map<string, { accepted: Set<string>; gone: Set<string> }>();
    await Promise.all(
      branchDeletionRequests(managed).map(async (request) => {
        try {
          const { payload } = await sendDeletion(
            () => client.deleteProjectBranches({ params: { projectId: request.projectId }, body: { branches: request.branches.map(({ branchName, branchId }) => ({ branchName, branchId })) } }),
            (retrying) => onProgress({ type: "branches", count: managed.length, retrying }),
          );
          for (const target of request.branches) {
            const outcome = branchDeletionOutcome(payload.results, target.branchId);
            if (!outcome.deleted && !outcome.deleting) {
              fail(target, outcome.error);
              continue;
            }
            const project = answered.get(request.projectId) ?? { accepted: new Set<string>(), gone: new Set<string>() };
            if (outcome.deleted) {
              deletedSessionIds.push(...outcome.sessionIds);
              project.gone.add(target.branchId);
            } else project.accepted.add(target.branchId);
            answered.set(request.projectId, project);
          }
        } catch (reason) {
          // No answer for the request as a whole: the branch list shows which of its branches are gone.
          const error = apiErrorMessage(reason, "Could not delete the branches. Try again.");
          for (const target of request.branches) fail(target, error);
        }
      }),
    );
    await Promise.all([...answered].map(([projectId, { accepted, gone }]) => showAcceptedBranchDeletions(projectId, accepted, gone)));
  }
  const chatsOnly = targets.filter((target) => target.branchId === null);
  const total = chatsOnly.reduce((sum, target) => sum + (target.leftBehind?.length ?? 0), 0);
  let completed = 0;
  for (const target of chatsOnly) {
    onProgress({ type: "chats", completed, total });
    const leftBehind = target.leftBehind ?? [];
    const outcome = await deleteOrphanedChats(
      leftBehind.map((session) => session.id),
      async (sessionId) => {
        try {
          await deleteChat(sessionId, () => client.deleteProjectSession({ params: { sessionId } }));
        } finally {
          completed += 1;
          onProgress({ type: "chats", completed, total });
        }
      },
      (error) => isErrorResponse(error) && error.status === 404,
    );
    deletedSessionIds.push(...outcome.deleted);
    if (outcome.error !== null) {
      const remaining = leftBehind.filter((session) => outcome.remaining.includes(session.id));
      const subagents = remaining.filter((session) => session.subagent).length;
      fail({ ...target, chats: remaining.length - subagents, subagents, leftBehind: remaining }, apiErrorMessage(outcome.error, "Could not delete the chats. Try again."));
    }
  }
  // Gone for this tab: nothing asks for them again (deleted-chats.ts). New Chat's slots of their first messages say so.
  for (const sessionId of deletedSessionIds) markChatGone(sessionId);
  markNewChatsDeleted({ sessionIds: deletedSessionIds });
  const projects = [...new Set(targets.map((target) => target.projectId))];
  const refreshes = Promise.all([
    ...projects.flatMap((projectId) => [
      queryClient.invalidateQueries({ queryKey: ["getProjectChats", projectId] }),
      queryClient.invalidateQueries({ queryKey: ["getProjectBranches", projectId] }),
    ]),
    queryClient.invalidateQueries({ queryKey: ["getRecentChats"] }),
    queryClient.invalidateQueries({ queryKey: ["getUnseenChats"] }),
    // A deleted branch's sessions that were archived on their own leave the Archived page.
    queryClient.invalidateQueries({ queryKey: ["getArchivedSessions"] }),
  ]);
  // Deleted chats leave the lists before the dialog closes; deleted branches already left them.
  if (total > 0) await refreshes;
  else void refreshes;
  const reasons = [...failures.values()].map((failure) => failure.error);
  return {
    failed: targets.flatMap((target) => {
      const failure = failures.get(targetKey(target));
      return failure ? [failure.target] : [];
    }),
    error: summarizeDeletionFailures(reasons, targets.length, "branches"),
    errors: Object.fromEntries([...failures].map(([key, failure]) => [key, failure.error])),
    deletedSessionIds,
  };
}

/**
 * Delete branch… and Delete N branches…: says what goes with each branch (its
 * chats and sub-agents) and that it can't be undone, then deletes. Branches that weren't
 * deleted stay in the dialog with their reasons, to retry.
 */
export function DeleteBranchesDialog({
  targets,
  open,
  onOpenChange,
  onDeleted,
}: {
  targets: readonly BranchDeletionTarget[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** After a deletion: the branches deleted and the sessions that went with them. */
  onDeleted?: (deleted: BranchDeletionTarget[], sessionIds: string[]) => void;
}) {
  const pins = useSidebarPins();
  const [pending, setPending] = useState<readonly BranchDeletionTarget[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [progress, setProgress] = useState<DeletionProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // The page forgets the branches as the dialog closes, which still names them on its way out.
  const shown = useHeld(pending ?? targets, !open);
  const blocked = shown.find((target) => target.blockedReason);
  const onlyChats = shown.every((target) => target.branchId === null);
  const retry = shown.length === 1 && shown[0]?.deletion?.status === "failed";
  const chats = shown.reduce((sum, target) => sum + target.chats, 0);
  const subagents = shown.reduce((sum, target) => sum + target.subagents, 0);
  const one = shown.length === 1;
  const branchLabel = retry ? "Retry deletion" : one ? "Delete branch" : `Delete ${shown.length} branches`;
  const close = (next: boolean) => {
    if (next || deleting) return;
    setPending(null);
    setError(null);
    setErrors({});
    onOpenChange(false);
  };
  const run = async () => {
    if (!open || deleting || blocked) return;
    setDeleting(true);
    setError(null);
    setErrors({});
    try {
      const result = await deleteBranchTargets(shown, setProgress);
      const failed = new Set(result.failed.map(targetKey));
      const deleted = shown.filter((target) => !failed.has(targetKey(target)));
      if (pins && result.deletedSessionIds.length) {
        const gone = new Set(result.deletedSessionIds);
        pins.setPinnedItems(pins.pinnedItems.filter((item) => item.type !== "session" || !gone.has(item.id)));
      }
      if (deleted.length) onDeleted?.(deleted, result.deletedSessionIds);
      if (!result.failed.length) {
        setPending(null);
        onOpenChange(false);
        return;
      }
      setPending(result.failed);
      setError(result.error);
      setErrors(result.errors);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not delete the branches. Try again."));
    } finally {
      setDeleting(false);
      setProgress(null);
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="break-words">{onlyChats ? deleteTitle(chats, subagents) : branchLabel}?</DialogTitle>
          <DialogDescription>
            {onlyChats
              ? `${one ? "This branch is" : "These branches are"} already gone: this permanently deletes the ${[chats ? "chats" : null, subagents ? "sub-agents" : null].filter(Boolean).join(" and ")} left on ${one ? "it" : "them"}, with their messages, tool results, images and files, and their artifacts folders on your workers.`
              : `This permanently deletes ${one ? "the branch" : "the branches"} from ${PRODUCT_NAME} and from every worker's checkout${chats + subagents ? `, with the ${countChatsAndSubagents(chats, subagents)} on ${one ? "it" : "them"} and ${chats + subagents === 1 ? "its artifacts folder" : "their artifacts folders"} on your workers` : ""}, and stops the processes still running there.${chats + subagents ? "" : ` No chat is on ${one ? "it" : "them"}.`}`}{" "}
            This can't be undone.
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-56 space-y-1 overflow-y-auto text-sm">
          {shown.map((target) => {
            const key = targetKey(target);
            // Its own reason, unless the summary says it for all of them.
            const reason = errors[key] !== error ? errors[key] : undefined;
            return (
              <li key={key} className="min-w-0">
                <span className="flex flex-wrap gap-x-2">
                  <span className="break-all font-mono text-[13px]">{target.branchName}</span>
                  <span className="text-muted-foreground">{countChatsAndSubagents(target.chats, target.subagents)}</span>
                </span>
                {target.deletion?.status === "failed" ? <span className="block text-xs text-destructive">Last attempt failed: {target.deletion.error ?? "unknown error"}</span> : null}
                {reason ? <span className="block text-xs text-destructive">{reason}</span> : null}
                {target.blockedReason ? <span className="block text-xs text-destructive">{target.blockedReason}</span> : null}
              </li>
            );
          })}
        </ul>
        {deleting ? (
          <p role="status" className="text-sm text-muted-foreground">
            {progress ? describeBulkDeletionProgress(progress) : "Deleting…"}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={deleting} onClick={() => close(false)}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={deleting || !!blocked} title={blocked?.blockedReason} onClick={() => void run()}>
            {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
            {onlyChats ? deleteLabel(chats, subagents) : branchLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
