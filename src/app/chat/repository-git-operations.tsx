import { useEffect, useRef } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "@/components/ui/toast";
import type { RepositoryPullTarget } from "./repository-pull";

// Durable Git page commit and push. The server owns every accepted
// intent; this module only renders its state and builds pinned requests.

export type RepositoryGitOperationPhaseOutcome = {
  status: "pending" | "running" | "succeeded" | "failed" | "unknown" | "skipped";
  head: string | null;
  unchanged: boolean | null;
  receiptId: string | null;
  message: string | null;
  settledAt: string | null;
};

export type RepositoryGitOperation = {
  id: string;
  requestId: string;
  kind: "commit" | "push";
  status: "pending" | "running" | "succeeded" | "failed" | "unknown";
  phase: "queued" | "committing" | "pushing";
  waitingFor: "worker" | "remote" | null;
  blocking: boolean;
  stalled: boolean;
  stalledReason: string | null;
  revision: number;
  message: string;
  target: RepositoryPullTarget;
  input: {
    commitMessage: string | null;
    push: boolean;
    expectedMirrorHead: string;
    expectedWorkspaceHead: string;
    expectedTreeHash: string | null;
    expectedRemoteHead: string | null;
  };
  commit: RepositoryGitOperationPhaseOutcome | null;
  push: RepositoryGitOperationPhaseOutcome | null;
  createdAt: string;
  updatedAt: string;
  heartbeatAt: string;
  completedAt: string | null;
};

export type RepositoryGitOperationsState = {
  target: RepositoryPullTarget;
  unavailableReason: string | null;
  pushUnavailableReason: string | null;
  operations: RepositoryGitOperation[];
  latest: RepositoryGitOperation | null;
  checkedAt: string;
};

/** Client cache key of the branch's operation read model. Invalidating the
 * prefix `["getProjectBranchRepositoryGitOperations", projectId, branchName]`
 * refreshes every worktree view of the branch. */
export function repositoryGitOperationsQueryKey(projectId: string, branchName: string, sessionId?: string) {
  return ["getProjectBranchRepositoryGitOperations", projectId, branchName, sessionId];
}

export const REPOSITORY_GIT_OPERATIONS_ACTIVE_POLL_MS = 2_000;
export const REPOSITORY_GIT_OPERATIONS_IDLE_POLL_MS = 15_000;
/** Poll quickly while the server reports active work, slowly otherwise. */
export function repositoryGitOperationsPollInterval(state: RepositoryGitOperationsState | undefined) {
  return state?.operations.length ? REPOSITORY_GIT_OPERATIONS_ACTIVE_POLL_MS : REPOSITORY_GIT_OPERATIONS_IDLE_POLL_MS;
}

type RemoteToken = { connectionId: string | null; connectionGeneration: string | null; head: string | null; mappedBranch: string };
type SnapshotToken = { branchId: string; mirrorHead: string; workspaceHead: string; remote: RemoteToken };

/** A pinned commit or push intent: the reviewed snapshot, the remote lease and
 * the exact worktree/worker the page shows. The request ID deduplicates retries. */
export function buildRepositoryGitOperationRequest(
  input: { requestId: string; target: RepositoryPullTarget; state: SnapshotToken } & (
    | { kind: "commit"; message: string; push: boolean; diff: { mirrorHead: string; workspaceHead: string; treeHash: string } }
    | { kind: "push" }
  ),
) {
  const reviewed = input.kind === "commit" ? input.diff : input.state;
  const pinned = {
    requestId: input.requestId,
    expectedBranchId: input.state.branchId,
    expectedRemoteConnectionId: input.state.remote.connectionId,
    expectedRemoteConnectionGeneration: input.state.remote.connectionGeneration,
    expectedRepositoryUrl: input.target.repositoryUrl,
    expectedRemoteBranch: input.state.remote.mappedBranch,
    expectedWorkspaceSessionId: input.target.workspaceSessionId,
    expectedWorkerLabel: input.target.workerLabel,
    expectedMirrorHead: reviewed.mirrorHead,
    expectedWorkspaceHead: reviewed.workspaceHead,
    expectedRemoteHead: input.state.remote.head,
  };
  return {
    params: { projectId: input.target.projectId, branchName: input.target.branchName },
    body:
      input.kind === "commit"
        ? { kind: "commit" as const, message: input.message.trim(), push: input.push, expectedTreeHash: input.diff.treeHash, ...pinned }
        : { kind: "push" as const, ...pinned },
  };
}

/** Everything that identifies an intent except its request ID: a retry after
 * an uncertain response reuses the ID only for the same intent. */
export function repositoryGitOperationIntentKey(request: ReturnType<typeof buildRepositoryGitOperationRequest>) {
  const { requestId: _requestId, ...intent } = request.body;
  return JSON.stringify([request.params, intent]);
}

export function repositoryGitOperationTitle(operation: Pick<RepositoryGitOperation, "kind" | "input">) {
  return operation.kind === "push" ? "Push" : operation.input.push ? "Commit & push" : "Commit";
}

export function repositoryGitOperationPhaseLabel(operation: RepositoryGitOperation) {
  if (operation.status === "succeeded") return "Completed";
  if (operation.status === "failed") return "Failed";
  if (operation.status === "unknown")
    return operation.waitingFor === "remote"
      ? "Confirming on the remote"
      : operation.waitingFor === "worker"
        ? "Confirming on the worker"
        : "Outcome unknown";
  if (operation.waitingFor === "worker") return "Waiting for the worker";
  return operation.phase === "committing" ? "Committing" : operation.phase === "pushing" ? "Pushing" : "Queued";
}

/** Phases whose outcome is settled; a change means the branch may have moved. */
export function repositoryGitOperationsSettledKey(state: Pick<RepositoryGitOperationsState, "operations" | "latest"> | undefined) {
  if (!state) return null;
  const settled = new Set(["succeeded", "failed", "unknown", "skipped"]);
  const operations = [...state.operations, ...(state.latest ? [state.latest] : [])];
  return [
    ...new Set(
      operations.flatMap((operation) => [
        ...(operation.commit && settled.has(operation.commit.status) ? [`${operation.id}:commit:${operation.commit.status}`] : []),
        ...(operation.push && settled.has(operation.push.status) ? [`${operation.id}:push:${operation.push.status}`] : []),
        ...(!operation.blocking ? [`${operation.id}:${operation.status}`] : []),
      ]),
    ),
  ]
    .sort()
    .join("|");
}

/** The head the operation pushed or would have pushed. */
function pushedHead(operation: RepositoryGitOperation) {
  return operation.kind === "push" ? operation.input.expectedWorkspaceHead : (operation.commit?.head ?? null);
}

/** Folds an acknowledged operation into the cached read model so the page
 * shows the server's state right away instead of a local result marker. */
export function withRepositoryGitOperation(
  state: RepositoryGitOperationsState,
  operation: RepositoryGitOperation,
): RepositoryGitOperationsState {
  const others = state.operations.filter(({ id }) => id !== operation.id);
  const newest = !state.latest || state.latest.id === operation.id || state.latest.createdAt <= operation.createdAt;
  return { ...state, operations: operation.blocking ? [operation, ...others] : others, latest: newest ? operation : state.latest };
}

/** Offer "Retry push" only for the same commit on the same branch incarnation
 * and remote connection whose push failed or could not be confirmed. */
export function repositoryGitOperationPushRetryAvailable(
  latest: RepositoryGitOperation | null | undefined,
  state: SnapshotToken | undefined,
) {
  if (!latest || latest.blocking || !state || !latest.push) return false;
  if (latest.push.status !== "failed" && latest.push.status !== "unknown") return false;
  if (latest.kind === "commit" && latest.commit?.status !== "succeeded") return false;
  return (
    latest.target.branchId === state.branchId &&
    pushedHead(latest) === state.workspaceHead &&
    latest.target.remoteConnectionId === state.remote.connectionId &&
    latest.target.remoteConnectionGeneration === state.remote.connectionGeneration &&
    latest.target.remoteBranch === state.remote.mappedBranch
  );
}

/**
 * Says how a commit or push this page saw under way ended, once, in a toast: the server's words for it ("Committed
 * abc1234 and pushed it to main") for a few seconds, or why it failed until dismissed. One that had ended before the
 * page read it says nothing; one whose outcome is unknown stays in the panel (`RepositoryGitOperationNotes`).
 */
export function useRepositoryGitOperationOutcome(state: RepositoryGitOperationsState | undefined) {
  const watching = useRef(new Set<string>());
  useEffect(() => {
    if (!state) return;
    for (const { id } of state.operations) watching.current.add(id);
    const latest = state.latest;
    if (!latest || latest.blocking || !watching.current.has(latest.id)) return;
    watching.current.delete(latest.id);
    if (latest.status === "succeeded") toast(latest.message);
    else if (latest.status === "failed")
      // A commit that went through before its push failed: the push failed (Retry push pushes the same commit).
      toast.error(
        latest.kind === "commit" && latest.commit?.status === "succeeded" ? "Push failed" : `${repositoryGitOperationTitle(latest)} failed`,
        latest.message,
      );
  }, [state]);
}

/**
 * The branch's commits and pushes where they need words, over the panel's bottom bar: each one under way in a line
 * ("Commit & push · Pushing", its buttons spin too) with why it stalls, and the last one's outcome while it is
 * unknown, which says what to check. A finished one says nothing here (`useRepositoryGitOperationOutcome` toasts it).
 */
export function RepositoryGitOperationNotes({
  operations,
  latest,
}: {
  operations: RepositoryGitOperation[];
  latest: RepositoryGitOperation | null;
}) {
  const unknown = latest && !latest.blocking && latest.status === "unknown" ? latest : null;
  if (!operations.length && !unknown) return null;
  return (
    <div id="repository-git-operations" className="space-y-1 text-xs [overflow-wrap:anywhere]">
      {operations.map((operation) => (
        <div key={operation.id} role="status" className="space-y-0.5 text-muted-foreground">
          <p className="flex items-center gap-1.5">
            {operation.stalled ? (
              <AlertTriangle className="size-3.5 shrink-0 text-amber-600" aria-hidden="true" />
            ) : (
              <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
            )}
            <span>
              {repositoryGitOperationTitle(operation)} · {repositoryGitOperationPhaseLabel(operation)}
            </span>
          </p>
          {operation.stalled && operation.stalledReason ? (
            <p role="alert" className="text-amber-700 dark:text-amber-300">
              {operation.stalledReason}
            </p>
          ) : null}
        </div>
      ))}
      {unknown ? (
        <p role="alert" className="text-amber-700 dark:text-amber-300">
          {repositoryGitOperationTitle(unknown)}: {unknown.message}
        </p>
      ) : null}
    </div>
  );
}
