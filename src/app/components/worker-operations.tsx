import { useAccount } from "@/app/account-scope";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { Check, CircleAlert, CircleDashed, CircleMinus, Loader2, TriangleAlert } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  describeWorkspaceOutcome,
  groupWorkerOperations,
  hasActiveWorkerOperation,
  isActiveWorkerOperation,
  mergeWorkerOperationIntoResponse,
  visibleOperationWorktrees,
  WORKER_OPERATIONS_QUERY_KEY,
  workerOperationErrorMessage,
  workerOperationsRefetchInterval,
  workerOperationTitle,
  workspaceProgressPercent,
  worktreeStatusLabel,
  type CliUpdateStatusView,
  type WorkerOperation,
  type WorkerOperationSelection,
  type WorkerOperationsResponse,
  type WorkerOperationWorktree,
} from "./worker-operations-model";
import { apiErrorMessage } from "@/api/api-error";

export * from "./worker-operations-model";

const EMPTY_OPERATIONS: WorkerOperation[] = [];
const EMPTY_SELECTION: WorkerOperationSelection = { workspace: null, cliUpdate: null };

function operationsOf(data: WorkerOperationsResponse | undefined): WorkerOperation[] | undefined {
  return data?.status === 200 ? data.payload.operations : undefined;
}

/**
 * The account's worker operations read model. Polls every 1.5 s while an operation is
 * moving and every 15 s otherwise; invalidating WORKER_OPERATIONS_QUERY_KEY refreshes it sooner.
 */
export function useWorkerOperations(isVisible: boolean) {
  const { api, key } = useAccount();
  const query = api.getUserWorkerOperations.useQuery({
    queryKey: key(WORKER_OPERATIONS_QUERY_KEY),
    queryData: { query: {} },
    enabled: isVisible,
    staleTime: 0,
    refetchInterval: (current) => workerOperationsRefetchInterval(operationsOf(current.state.data as WorkerOperationsResponse | undefined)),
  });
  const operations = operationsOf(query.data as WorkerOperationsResponse | undefined) ?? EMPTY_OPERATIONS;
  const byWorker = useMemo(() => groupWorkerOperations(operations), [operations]);
  const forWorker = useCallback((workerLabel: string) => byWorker.get(workerLabel) ?? EMPTY_SELECTION, [byWorker]);
  const error = query.error ? apiErrorMessage(query.error, "Failed to load worker operations.") : null;
  return { operations, forWorker, error, isLoading: query.isLoading };
}

type StartResponse = { status: number; payload: { operation: WorkerOperation; deduplicated: boolean } };
type StartMutation = (input: { params: { label: string }; body: { requestId: string } }) => Promise<StartResponse>;

// The only local state is the start request itself (in flight, refused, network
// failure); the operation it starts lives on the server and is read back above.
function useWorkerOperationStarter(mutateAsync: StartMutation, family: "workspace" | "cli-update", fallbackError: string) {
  const queryClient = useQueryClient();
  const { key } = useAccount();
  const queryKey = useMemo(() => key(WORKER_OPERATIONS_QUERY_KEY), [key]);
  const inFlight = useRef(new Set<string>());
  const [startingLabels, setStartingLabels] = useState<ReadonlySet<string>>(() => new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});

  const cachedOperations = useCallback(
    () => operationsOf(queryClient.getQueryData<WorkerOperationsResponse>(queryKey)) ?? EMPTY_OPERATIONS,
    [queryClient, queryKey],
  );

  /** True while a start for this worker is in flight or the latest read model shows active work. */
  const isBlocked = useCallback(
    (workerLabel: string) => inFlight.current.has(workerLabel) || hasActiveWorkerOperation(cachedOperations(), workerLabel, family),
    [cachedOperations, family],
  );

  const start = useCallback(
    async (workerLabel: string): Promise<WorkerOperation | null> => {
      if (isBlocked(workerLabel)) return null;
      inFlight.current.add(workerLabel);
      setStartingLabels((current) => new Set(current).add(workerLabel));
      setErrors((current) => {
        if (!(workerLabel in current)) return current;
        const next = { ...current };
        delete next[workerLabel];
        return next;
      });
      try {
        const response = await mutateAsync({ params: { label: workerLabel }, body: { requestId: crypto.randomUUID() } });
        const operation = response.payload.operation;
        queryClient.setQueryData<WorkerOperationsResponse>(queryKey, (data) =>
          mergeWorkerOperationIntoResponse(data, operation),
        );
        void queryClient.invalidateQueries({ queryKey });
        return operation;
      } catch (error) {
        setErrors((current) => ({ ...current, [workerLabel]: apiErrorMessage(error, fallbackError) }));
        void queryClient.invalidateQueries({ queryKey });
        return null;
      } finally {
        inFlight.current.delete(workerLabel);
        setStartingLabels((current) => {
          const next = new Set(current);
          next.delete(workerLabel);
          return next;
        });
      }
    },
    [fallbackError, isBlocked, mutateAsync, queryClient],
  );

  const isStarting = useCallback((workerLabel: string) => startingLabels.has(workerLabel), [startingLabels]);
  const startError = useCallback((workerLabel: string) => errors[workerLabel] ?? null, [errors]);
  const clearErrors = useCallback(() => setErrors({}), []);
  return { start, isBlocked, isStarting, startError, clearErrors };
}

/** Start (or join) a workspace sync on a worker: `startUserWorkerSync`. */
export function useStartWorkerSync() {
  const { api } = useAccount();
  const mutation = api.startUserWorkerSync.useMutation();
  return useWorkerOperationStarter(mutation.mutateAsync as StartMutation, "workspace", "Failed to start the workspace sync.");
}

/** Start (or join) a CLI update on a worker: `startUserWorkerCliUpdate`. */
export function useStartWorkerCliUpdate() {
  const { api } = useAccount();
  const mutation = api.startUserWorkerCliUpdate.useMutation();
  return useWorkerOperationStarter(mutation.mutateAsync as StartMutation, "cli-update", "Failed to start the CLI update.");
}

function WorktreeStatusIcon({ status }: { status: WorkerOperationWorktree["status"] }) {
  const className = "h-3.5 w-3.5 shrink-0";
  switch (status) {
    case "running":
      return <Loader2 aria-hidden className={cn(className, "animate-spin")} />;
    case "succeeded":
      return <Check aria-hidden className={cn(className, "text-emerald-600 dark:text-emerald-400")} />;
    case "failed":
      return <CircleAlert aria-hidden className={cn(className, "text-destructive")} />;
    case "unknown":
      return <TriangleAlert aria-hidden className={cn(className, "text-amber-600 dark:text-amber-400")} />;
    case "skipped":
      return <CircleMinus aria-hidden className={className} />;
    case "pending":
      return <CircleDashed aria-hidden className={className} />;
  }
}

function OperationWorktrees({ operation }: { operation: WorkerOperation }) {
  const worktrees = visibleOperationWorktrees(operation);
  if (worktrees.length === 0) return null;
  return (
    <ul aria-label={`${workerOperationTitle(operation.kind)} worktrees`} className="max-h-48 space-y-1 overflow-y-auto">
      {worktrees.map((worktree) => (
        <li key={worktree.key} data-worktree-status={worktree.status} className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <WorktreeStatusIcon status={worktree.status} />
            <span className="min-w-0 flex-1 truncate font-mono" title={`${worktree.projectPath} ${worktree.branchName}`}>
              {worktree.projectPath} <span className="text-foreground/80">{worktree.branchName}</span>
            </span>
            <span
              className={cn(
                "shrink-0",
                worktree.status === "failed" && "text-destructive",
                worktree.status === "unknown" && "text-amber-700 dark:text-amber-300",
              )}
            >
              {worktreeStatusLabel(worktree, operation.kind)}
            </span>
          </div>
          {worktree.message ? (
            // A succeeded worktree's message is a note, not a problem.
            <p
              className={cn(
                "pl-5",
                worktree.status === "failed" && "text-destructive",
                worktree.status !== "failed" && worktree.status !== "succeeded" && "text-amber-700 dark:text-amber-300",
              )}
            >
              {worktree.message}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Workspace sync/reset/recovery progress or outcome for one worker card. */
export function WorkerWorkspaceOperationStatus({ operation }: { operation: WorkerOperation | null }) {
  if (!operation) return null;
  const active = isActiveWorkerOperation(operation);
  const title = workerOperationTitle(operation.kind);
  const percent = workspaceProgressPercent(operation);
  const progress = operation.progress;
  const error = active ? null : workerOperationErrorMessage(operation);
  return (
    <div
      role="status"
      aria-label={`${title} status`}
      data-worker-operation-id={operation.id}
      data-worker-operation-status={operation.status}
      className="space-y-1.5 text-xs text-muted-foreground"
    >
      {active ? (
        <div className="space-y-1.5 rounded-md border bg-muted/40 p-2">
          <div className="flex min-w-0 items-center gap-2">
            <Loader2 aria-hidden className="h-3.5 w-3.5 shrink-0 animate-spin" />
            <p className="min-w-0 truncate">
              <span className="font-medium text-foreground">{title}</span>
              {operation.message ? ` · ${operation.message}` : ""}
            </p>
          </div>
          {percent !== null ? (
            // The shared Progress keeps `value` for its indicator only; expose it to assistive tech.
            <Progress aria-label={`${title} progress`} aria-valuenow={percent} className="h-1.5" value={percent} />
          ) : null}
          {progress && progress.total > 0 ? (
            <p>
              {progress.completed} / {progress.total} worktrees
              {progress.failed > 0 ? <span className="text-destructive"> · {progress.failed} failed</span> : null}
            </p>
          ) : null}
          <OperationWorktrees operation={operation} />
          {operation.stalled ? <p className="text-amber-700 dark:text-amber-300">{operation.stalled.message}</p> : null}
        </div>
      ) : (
        <>
          <p>{describeWorkspaceOutcome(operation)}</p>
          {error ? <p className="text-destructive">{error}</p> : null}
          <OperationWorktrees operation={operation} />
        </>
      )}
    </div>
  );
}

/** The CLI update status line(s) for one worker card. */
export function WorkerCliUpdateStatus({ view }: { view: CliUpdateStatusView }) {
  if (!view.message && !view.stalledMessage) return null;
  return (
    <div role="status" aria-label="CLI update status" data-cli-update-state={view.state} className="space-y-1">
      {view.message ? (
        <p
          className={cn(
            view.tone === "destructive" && "text-destructive",
            view.tone === "warning" && "text-amber-700 dark:text-amber-300",
          )}
        >
          {view.message}
        </p>
      ) : null}
      {view.stalledMessage ? <p className="text-amber-700 dark:text-amber-300">{view.stalledMessage}</p> : null}
    </div>
  );
}
