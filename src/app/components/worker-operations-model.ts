import type { WorkerOperation } from "../../../contract";

export type { WorkerOperation };
export type WorkerOperationWorktree = WorkerOperation["worktrees"][number];
export type WorkerOperationsResponse = { status: 200; payload: { operations: WorkerOperation[]; observedAt: string } };

// Durable worker operations are read from the server, never kept in component
// memory: a reload or another tab renders the same state from this query.
export const WORKER_OPERATIONS_QUERY_KEY = ["getUserWorkerOperations"] as const;
export const WORKER_OPERATIONS_ACTIVE_POLL_MS = 1_500;
export const WORKER_OPERATIONS_IDLE_POLL_MS = 15_000;
// A finished CLI update whose worker is still offline is polled quickly for this
// long; afterwards the card asks for the reconnect command instead of spinning.
export const CLI_UPDATE_RECONNECT_WINDOW_MS = 2 * 60_000;
/** A finished CLI update that waits for a restart. */
export const CLI_UPDATE_RESTART_REQUIRED_MESSAGE =
  "Update installed. Stop active commands, then restart the worker to use the new version. It then applies later updates by itself, unless automatic updates were turned off with --no-auto-update; restart it with --auto-update to turn them back on.";

export function isActiveWorkerOperation(operation: Pick<WorkerOperation, "status">): boolean {
  return operation.status === "pending" || operation.status === "running" || operation.status === "unknown";
}

export function isWorkspaceWorkerOperation(operation: Pick<WorkerOperation, "kind">): boolean {
  return operation.kind !== "cli-update";
}

function finishedAt(operation: WorkerOperation): number {
  const value = Date.parse(operation.completedAt ?? operation.updatedAt);
  return Number.isFinite(value) ? value : 0;
}

/** A succeeded CLI update that is still waiting for the worker to come back with the new version. */
export function isCliUpdateAwaitingWorker(operation: WorkerOperation, now = Date.now()): boolean {
  if (operation.kind !== "cli-update" || operation.status !== "succeeded") return false;
  const activation = operation.cliUpdate?.activation;
  if (activation === "installing") return true;
  return activation === "reconnecting" && now - finishedAt(operation) < CLI_UPDATE_RECONNECT_WINDOW_MS;
}

export function compareWorkerOperationsNewestFirst(first: WorkerOperation, second: WorkerOperation): number {
  const created = Date.parse(second.createdAt) - Date.parse(first.createdAt);
  if (Number.isFinite(created) && created !== 0) return created;
  return second.id.localeCompare(first.id);
}

export type WorkerOperationSelection = { workspace: WorkerOperation | null; cliUpdate: WorkerOperation | null };

function pickLatest(operations: readonly WorkerOperation[]): WorkerOperation | null {
  // An active operation is what the controls must follow, even if an older-started
  // one is still running while a newer one already finished.
  const sorted = [...operations].sort(compareWorkerOperationsNewestFirst);
  return sorted.find(isActiveWorkerOperation) ?? sorted[0] ?? null;
}

/** The latest workspace-family and CLI-update operation of one worker. */
export function selectWorkerOperations(operations: readonly WorkerOperation[], workerLabel: string): WorkerOperationSelection {
  const own = operations.filter((operation) => operation.workerLabel === workerLabel);
  return {
    workspace: pickLatest(own.filter(isWorkspaceWorkerOperation)),
    cliUpdate: pickLatest(own.filter((operation) => operation.kind === "cli-update")),
  };
}

export function groupWorkerOperations(operations: readonly WorkerOperation[]): Map<string, WorkerOperationSelection> {
  const labels = new Set(operations.map((operation) => operation.workerLabel));
  return new Map([...labels].map((label) => [label, selectWorkerOperations(operations, label)]));
}

export function hasActiveWorkerOperation(
  operations: readonly WorkerOperation[],
  workerLabel: string,
  family: "workspace" | "cli-update",
): boolean {
  return operations.some(
    (operation) =>
      operation.workerLabel === workerLabel &&
      isActiveWorkerOperation(operation) &&
      (family === "workspace" ? isWorkspaceWorkerOperation(operation) : operation.kind === "cli-update"),
  );
}

/** Poll quickly while anything is moving; the change feed can invalidate the key sooner. */
export function workerOperationsRefetchInterval(operations: readonly WorkerOperation[] | undefined, now = Date.now()): number {
  if (!operations?.length) return WORKER_OPERATIONS_IDLE_POLL_MS;
  if (operations.some(isActiveWorkerOperation)) return WORKER_OPERATIONS_ACTIVE_POLL_MS;
  for (const selection of groupWorkerOperations(operations).values()) {
    if (selection.cliUpdate && isCliUpdateAwaitingWorker(selection.cliUpdate, now)) return WORKER_OPERATIONS_ACTIVE_POLL_MS;
  }
  return WORKER_OPERATIONS_IDLE_POLL_MS;
}

/** Merge a started/joined operation into a newest-first list without regressing a newer snapshot. */
export function mergeWorkerOperation(operations: readonly WorkerOperation[], operation: WorkerOperation): WorkerOperation[] {
  const existing = operations.find((candidate) => candidate.id === operation.id);
  if (existing && existing.revision > operation.revision) return [...operations];
  return [...operations.filter((candidate) => candidate.id !== operation.id), operation].sort(compareWorkerOperationsNewestFirst);
}

export function mergeWorkerOperationIntoResponse(
  data: WorkerOperationsResponse | undefined,
  operation: WorkerOperation,
): WorkerOperationsResponse | undefined {
  if (!data || data.status !== 200) return data;
  return { ...data, payload: { ...data.payload, operations: mergeWorkerOperation(data.payload.operations, operation) } };
}

export function workerOperationTitle(kind: WorkerOperation["kind"]): string {
  switch (kind) {
    case "workspace-sync":
      return "Workspace sync";
    case "workspace-reset":
      return "Workspace reset";
    case "workspace-recover-hydration":
      return "Hydration recovery";
    case "cli-update":
      return "CLI update";
  }
}

export function workspaceProgressPercent(operation: WorkerOperation): number | null {
  const progress = operation.progress;
  if (!progress || progress.total <= 0) return null;
  return Math.min(100, Math.round((progress.completed / progress.total) * 100));
}

/** The one-line terminal summary, e.g. "Workspace sync: published at 0123456789ab." */
export function describeWorkspaceOutcome(operation: WorkerOperation): string | null {
  if (isActiveWorkerOperation(operation)) return null;
  const title = workerOperationTitle(operation.kind);
  const result = operation.result;
  if (result) {
    // The version it reached: a snapshot of the workspace, `snapshot:<number>`.
    const version = result.publishedHead?.startsWith("snapshot:") ? result.publishedHead.replace(":", " ") : result.publishedHead?.slice(0, 12);
    return `${title}: ${result.outcome.replaceAll("_", " ")}${version ? ` at ${version}` : ""}.`;
  }
  return `${title}: ${operation.status === "succeeded" ? "completed" : "failed"}.`;
}

/** The actionable error of a finished operation, if any. */
export function workerOperationErrorMessage(operation: WorkerOperation): string | null {
  if (operation.error?.message) return operation.error.message;
  if (operation.result?.error) return operation.result.error;
  return operation.status === "failed" && operation.message ? operation.message : null;
}

const worktreeAttentionStatuses = new Set<WorkerOperationWorktree["status"]>(["failed", "unknown", "skipped"]);

export function worktreeNeedsAttention(worktree: WorkerOperationWorktree): boolean {
  return worktreeAttentionStatuses.has(worktree.status);
}

/** Active operations list every worktree; finished ones only those that need
 * attention or carry a note, such as a reset that went ahead without listing
 * the changes it deleted. */
export function visibleOperationWorktrees(operation: WorkerOperation): WorkerOperationWorktree[] {
  return isActiveWorkerOperation(operation)
    ? operation.worktrees
    : operation.worktrees.filter((worktree) => worktreeNeedsAttention(worktree) || (worktree.status === "succeeded" && !!worktree.message));
}

export function worktreeStatusLabel(worktree: WorkerOperationWorktree, kind: WorkerOperation["kind"]): string {
  switch (worktree.status) {
    case "pending":
      return "Queued";
    case "running":
      return kind === "workspace-sync" ? "Publishing" : "Resetting";
    case "succeeded":
      return "Done";
    case "failed":
      return "Failed";
    case "unknown":
      return "Unconfirmed";
    case "skipped":
      return "Skipped";
  }
}

export type CliUpdateStatusView = {
  state: "idle" | "installing" | "reconnecting" | "reconnect-overdue" | "restart-required" | "failed";
  buttonLabel: "Update CLIs" | "Installing..." | "Reconnecting..." | "Reconnect worker" | "Restart required";
  /** Show a spinner on the button. */
  busy: boolean;
  /** A new update must not be started while this is true. */
  blocksStart: boolean;
  message: string | null;
  tone: "muted" | "warning" | "destructive";
  stalledMessage: string | null;
};

const idleCliUpdate: CliUpdateStatusView = {
  state: "idle",
  buttonLabel: "Update CLIs",
  busy: false,
  blocksStart: false,
  message: null,
  tone: "muted",
  stalledMessage: null,
};

/**
 * Derive the CLI-update controls from the latest cli-update operation. Installing can
 * take minutes: it stays progress (never an error) until the server reports otherwise.
 * `targetVersion`/`updateAvailable` hide finished operations the worker has moved past.
 * `worker` is the worker's command, which a restart runs.
 */
export function describeCliUpdate(
  operation: WorkerOperation | null,
  options: { targetVersion?: string | null; updateAvailable?: boolean; now?: number } = {},
): CliUpdateStatusView {
  if (!operation || operation.kind !== "cli-update") return idleCliUpdate;
  const active = isActiveWorkerOperation(operation);
  const stalledMessage = active ? (operation.stalled?.message ?? null) : null;
  if (active) {
    const reconnecting = operation.phase === "reconnecting";
    return {
      state: reconnecting ? "reconnecting" : "installing",
      buttonLabel: reconnecting ? "Reconnecting..." : "Installing...",
      busy: true,
      blocksStart: true,
      message: operation.message || "Installing the target CLIs...",
      tone: "muted",
      stalledMessage,
    };
  }
  const operationTarget = operation.cliUpdate?.targetVersion;
  if (options.targetVersion && operationTarget && operationTarget !== options.targetVersion) return idleCliUpdate;
  if (operation.status === "failed") {
    if (options.updateAvailable === false) return idleCliUpdate;
    return {
      ...idleCliUpdate,
      state: "failed",
      message: workerOperationErrorMessage(operation) ?? "The CLI update failed.",
      tone: "destructive",
    };
  }
  switch (operation.cliUpdate?.activation) {
    case "installing":
      return { ...idleCliUpdate, state: "installing", buttonLabel: "Installing...", busy: true, blocksStart: true, message: operation.message || null };
    case "reconnecting":
      return isCliUpdateAwaitingWorker(operation, options.now)
        ? { ...idleCliUpdate, state: "reconnecting", buttonLabel: "Reconnecting...", busy: true, blocksStart: true, message: operation.message || null }
        : {
            ...idleCliUpdate,
            state: "reconnect-overdue",
            buttonLabel: "Reconnect worker",
            blocksStart: true,
            message: `The CLIs were installed, but worker '${operation.workerLabel}' has not reconnected. Run the reconnect command on that machine.`,
            tone: "warning",
          };
    case "restart-required":
      return {
        ...idleCliUpdate,
        state: "restart-required",
        buttonLabel: "Restart required",
        blocksStart: true,
        message: CLI_UPDATE_RESTART_REQUIRED_MESSAGE,
        tone: "warning",
      };
    default:
      return idleCliUpdate;
  }
}
