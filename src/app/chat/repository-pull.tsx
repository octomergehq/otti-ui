import { useEffect, useRef } from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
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
  status: "pending" | "running" | "succeeded" | "failed" | "unknown";
  message: string;
  target: RepositoryPullTarget;
  createdAt: string;
  updatedAt: string;
  head: string | null;
  previousHead: string | null;
  unchanged: boolean | null;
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
      expectedWorkspaceSessionId: target.workspaceSessionId,
      expectedWorkerLabel: target.workerLabel,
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
      : (disabledReason ?? "Fetch and fast-forward the selected project checkout; never discard local work");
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
 * Says how a pull this page saw under way ended, once: "Pull completed" or "Already up to date" for a few seconds, or
 * why it failed until it is dismissed. A pull that had ended before the page read it says nothing. One whose outcome
 * is unknown holds Pull back, and `RepositoryPullStatus` says so in the panel until it is known.
 */
export function useRepositoryPullOutcome(operation: RepositoryPullOperation | null | undefined) {
  const watching = useRef<string | null>(null);
  const id = operation?.id;
  const status = operation?.status;
  const message = operation?.message;
  useEffect(() => {
    if (!id || !status) return;
    if (status === "pending" || status === "running" || status === "unknown") {
      watching.current = id;
      return;
    }
    if (watching.current !== id) return;
    watching.current = null;
    if (status === "succeeded") toast(message ?? "Pull completed");
    else toast.error("Pull failed", message);
  }, [id, status, message]);
}

/** A pull whose outcome is unknown, which holds Pull back, and a pull the server could not be shown to accept: notes over
 * the bottom bar that holds Pull. */
export function RepositoryPullStatus({ operation, error }: { operation?: RepositoryPullOperation | null; error: string | null }) {
  const unknown = operation?.status === "unknown" ? operation : null;
  if (!unknown && !error) return null;
  return (
    <div className="space-y-1 text-xs [overflow-wrap:anywhere]">
      {unknown ? (
        <p role="alert" className="text-amber-700 dark:text-amber-300">
          {unknown.message.replace(/\.$/, "")}
          {unknown.target.workerLabel ? ` (worker ${unknown.target.workerLabel}).` : "."}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
