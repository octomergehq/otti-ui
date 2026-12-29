import { useCallback, useEffect, useRef } from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UnavailableReason } from "./repository-toolbar";

export type RepositoryPullTarget = {
  projectId: string;
  branchId: string;
  branchName: string;
  repositoryUrl: string | null;
  remoteBranch: string;
  remoteConnectionId: string | null;
  remoteConnectionGeneration: string | null;
  workspaceSessionId: string | null;
  workerLabel: string | null;
};

export type RepositoryPullOperation = {
  id: string;
  requestId?: string;
  status: "pending" | "running" | "succeeded" | "failed" | "unknown";
  message: string;
  target: RepositoryPullTarget;
  createdAt: string;
  updatedAt: string;
  head: string | null;
  previousHead: string | null;
  unchanged: boolean | null;
  /** It was cut short with the remote's files in the checkout and the branch still at this commit. */
  unfinished?: string | null;
};

export function repositoryPullIsPending(operation?: RepositoryPullOperation | null): boolean {
  return Boolean(operation && ["pending", "running", "unknown"].includes(operation.status));
}

export function buildRepositoryPullRequest(target: RepositoryPullTarget, requestId: string) {
  if (!target.repositoryUrl || !target.remoteConnectionId)
    throw new Error("This project has no remote; add one in the project's settings before pulling.");
  return {
    params: { projectId: target.projectId, branchName: target.branchName },
    body: {
      requestId,
      expectedBranchId: target.branchId,
      expectedRemoteConnectionId: target.remoteConnectionId,
      expectedRemoteConnectionGeneration: target.remoteConnectionGeneration,
      expectedRepositoryUrl: target.repositoryUrl,
      expectedRemoteBranch: target.remoteBranch,
      // Named while the server can't pull by itself yet and a worker does it.
      ...(target.workerLabel ? { expectedWorkspaceSessionId: target.workspaceSessionId, expectedWorkerLabel: target.workerLabel } : {}),
    },
  };
}

export async function refreshRepositoryGitQueries(
  invalidate: (input: { queryKey: string[] }) => Promise<unknown>,
  projectId: string,
  branchName: string,
) {
  await Promise.all(
    [
      "getProjectBranchRepositoryState",
      "getProjectBranchRepositoryDiff",
      "getProjectBranchRepositoryFileDiff",
      "getProjectBranchRepositoryHistory",
      "getProjectBranchRepositoryCompare",
    ].map((name) => invalidate({ queryKey: [name, projectId, branchName] })),
  );
}

export function RepositoryPullButton({
  pending,
  uncertain = false,
  disabledReason,
  onPull,
}: {
  pending: boolean;
  uncertain?: boolean;
  disabledReason: string | null;
  onPull: () => void;
}) {
  const disabled = pending || Boolean(disabledReason);
  const title = uncertain
    ? "The last pull's outcome isn't known: see the note above"
    : pending
      ? "Pulling: the server tracks it, so you can leave this page and come back"
      : (disabledReason ?? "Bring the branch to the remote's newest commit");
  return (
    // Why it is unavailable shows where a pointer rests on it, and a tap on it says it (the toolbar's reason).
    <UnavailableReason reason={disabled ? title : null} explain={!pending && disabledReason ? "Pull unavailable" : undefined}>
      <Button type="button" variant="outline" size="sm" className="h-11 md:h-8" onClick={onPull} disabled={disabled} title={title}>
        {pending && !uncertain ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
        {uncertain ? "Pull unconfirmed" : pending ? "Pulling…" : "Pull"}
      </Button>
    </UnavailableReason>
  );
}

/**
 * Hands a pull that ended to `onEnd`, once: one this page saw under way, or started, whose request the caller names to
 * the function this returns before it sends it (its answer can get lost). Any other that had ended before the page read it
 * isn't told. One whose outcome is unknown holds Pull back, and `RepositoryPullStatus` says so in the panel until it is
 * known.
 */
export function useRepositoryPullOutcome(operation: RepositoryPullOperation | null | undefined, onEnd: (operation: RepositoryPullOperation) => void) {
  const watching = useRef(new Set<string>());
  useEffect(() => {
    if (!operation) return;
    const { id, requestId } = operation;
    if (repositoryPullIsPending(operation)) watching.current.add(id);
    else if ([watching.current.delete(id), requestId !== undefined && watching.current.delete(requestId)].includes(true)) onEnd(operation);
  }, [operation, onEnd]);
  return useCallback((requestId: string) => void watching.current.add(requestId), []);
}

/** A pull whose outcome is unknown, which holds Pull back, or one that another pull finishes (`unfinished`): a note over the
 * bottom bar that holds Pull. */
export function RepositoryPullStatus({ operation, unfinished }: { operation?: RepositoryPullOperation | null; unfinished: boolean }) {
  if (operation?.status !== "unknown" && !unfinished) return null;
  return (
    <p role="alert" className="text-xs text-amber-700 [overflow-wrap:anywhere] dark:text-amber-300">
      {operation?.status === "unknown" ? operation.message.replace(/\.$/, "") : "The last pull was cut short. Pull again to finish it"}
      {operation?.status === "unknown" && operation.target.workerLabel ? ` (worker ${operation.target.workerLabel}).` : "."}
    </p>
  );
}
