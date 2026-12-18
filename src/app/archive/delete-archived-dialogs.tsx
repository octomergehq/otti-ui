import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { client, isErrorResponse } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { ProjectDeletionRemoteNotice } from "@/app/components/SshRemoteSetup";
import { branchDeletionOutcome, deletionRetryText, sendDeletion, summarizeDeletionFailures } from "@/app/components/projects-sidebar-deletion";
import { countBranches, countConversations, refreshAfterArchiveChange, requestsByProject, type ArchivedBranchTarget, type ProjectTarget } from "./archive-model";
import { PRODUCT_NAME } from "@/app/product-name";

type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void };
/** What a deletion took away, for the pins and the page that showed it. */
export type ArchivedBranchesDeleted = { projectId: string; branchNames: string[]; sessionIds: string[] };

/**
 * Delete branch… on an archived branch: a branch deletion naming its
 * archived incarnation. Its files on r5d, its
 * history on r5d and its conversations go for good. Like a branch deletion,
 * it runs in the request; a refusal or failure keeps the branch listed here
 * with its reason, for a retry.
 */
export function DeleteArchivedBranchesDialog({
  branches,
  open,
  onOpenChange,
  onDeleted,
}: DialogProps & { branches: ArchivedBranchTarget[]; onDeleted: (deleted: ArchivedBranchesDeleted) => void }) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const [pending, setPending] = useState(branches);
  const [deleting, setDeleting] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const several = pending.length > 1;
  const conversations = pending.reduce((sum, branch) => sum + (branch.sessionCount ?? 0), 0);

  const run = async () => {
    if (deleting || !pending.length) return;
    setDeleting(true);
    setRetrying(null);
    setError(null);
    const failures = new Map<string, string>();
    const gone: ArchivedBranchesDeleted[] = [];
    await Promise.all(
      requestsByProject(pending).map(async (request) => {
        try {
          const { payload } = await sendDeletion(
            () =>
              client.deleteProjectBranches({
                params: { projectId: request.projectId },
                body: { branches: request.items.map((branch) => ({ branchName: branch.branchName, branchId: branch.archivedId })) },
              }),
            setRetrying,
          );
          const deleted: ArchivedBranchesDeleted = { projectId: request.projectId, branchNames: [], sessionIds: [] };
          for (const branch of request.items) {
            const outcome = branchDeletionOutcome(payload.results, branch.archivedId);
            if (outcome.deleted) {
              deleted.branchNames.push(branch.branchName);
              deleted.sessionIds.push(...outcome.sessionIds);
            } else failures.set(branch.archivedId, outcome.deleting ? "Another request is still deleting it." : outcome.error);
          }
          if (deleted.branchNames.length) {
            gone.push(deleted);
            onDeleted(deleted);
          }
        } catch (cause) {
          const message = apiErrorMessage(cause, "Could not delete the archived branches. Try again.");
          for (const branch of request.items) failures.set(branch.archivedId, message);
        }
      }),
    );
    // The deleted branches' own queries are not read again: a deleted branch's page may still show while it is left.
    void refreshAfterArchiveChange(pending.map((branch) => branch.projectId), gone);
    setDeleting(false);
    setRetrying(null);
    if (!failures.size) {
      onOpenChange(false);
      return;
    }
    const left = pending.filter((branch) => failures.has(branch.archivedId));
    setError(summarizeDeletionFailures([...failures.values()], pending.length, "branches"));
    setErrors(Object.fromEntries(failures));
    setPending(left);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !deleting && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="break-all">{several ? `Delete ${countBranches(pending.length)} for good?` : `Delete ${pending[0]?.branchName ?? "the branch"} for good?`}</DialogTitle>
          <DialogDescription>
            This permanently deletes {several ? "these archived branches" : "this archived branch"}: {several ? "their" : "its"} files and history on {PRODUCT_NAME} and{" "}
            {conversations ? countConversations(conversations) : `${several ? "their" : "its"} conversations`}. Commits already pushed to your remote stay there. This action
            cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-48 list-disc overflow-y-auto pl-5 text-sm">
          {pending.map((branch) => {
            const reason = errors[branch.archivedId] !== error ? errors[branch.archivedId] : undefined;
            return (
              <li key={branch.archivedId}>
                <span className="break-all">{branch.branchName}</span>
                {new Set(pending.map((item) => item.projectId)).size > 1 ? <span className="text-muted-foreground"> · {branch.projectSlug}</span> : null}
                {reason ? <span className="block text-xs text-destructive">{reason}</span> : null}
              </li>
            );
          })}
        </ul>
        {deleting ? (
          <p role="status" className="text-sm text-muted-foreground">
            {several ? `Deleting ${countBranches(pending.length)}…` : "Deleting the branch…"}
            {retrying ? ` ${deletionRetryText(retrying)}` : ""}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" disabled={deleting} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={deleting || canonicalMutationsDisabled} title={disabledReason} onClick={() => void run()}>
            {deleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
            {several ? `Delete ${countBranches(pending.length)}` : "Delete branch"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Delete project… on an archived project: the project deletion, which takes
 * its archived branches' files, history and conversations with it. A lost
 * answer asks again; a project that is gone by then was deleted.
 */
export function DeleteProjectDialog({ project, open, onOpenChange, onDeleted }: DialogProps & { project: ProjectTarget; onDeleted: (projectId: string) => void }) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const [deleting, setDeleting] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      let repeated = false;
      await sendDeletion(async () => {
        try {
          return await client.deleteProject({ params: { id: project.id } });
        } catch (cause) {
          if (repeated && isErrorResponse(cause) && cause.status === 404) return null;
          repeated = true;
          throw cause;
        }
      }, setRetrying);
      onOpenChange(false);
      onDeleted(project.id);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not delete the project"));
    } finally {
      setDeleting(false);
      setRetrying(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !deleting && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete project?</DialogTitle>
          <DialogDescription>
            This will permanently delete "{project.slug}", its archived branches and all its chats. This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <ProjectDeletionRemoteNotice projectId={project.id} enabled={open} />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {deleting ? (
          <p role="status" className="text-sm text-muted-foreground">
            Deleting {project.slug}…{retrying ? ` ${deletionRetryText(retrying)}` : ""}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" disabled={deleting} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => void run()} disabled={deleting || canonicalMutationsDisabled} title={disabledReason}>
            {deleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
            Delete
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
