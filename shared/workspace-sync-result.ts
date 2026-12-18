/** Pure workspace result metadata used by historical conversation rendering. */
export type WorkerMissingProjectCheckout = {
  projectId: string;
  branchName: string;
  reason: "missing" | "not_a_worktree";
};

/** The single source of truth for recorded sync triggers. The published
 * contract's own enum is asserted against this list, so a value the API cannot
 * describe cannot be written in the first place. */
export const WORKER_WORKSPACE_SYNC_TRIGGER_TYPES = [
  "connect",
  "inbound_head",
  "write",
  "edit",
  "shell_inline",
  "process_terminal",
  "process_cancel",
  "periodic",
  "manual",
  "remediation",
  "remediation_confirm",
  "remediation_retry",
  "remediation_reset",
] as const;
export type WorkerWorkspaceSyncTrigger = {
  type: (typeof WORKER_WORKSPACE_SYNC_TRIGGER_TYPES)[number];
  sessionId?: string;
  processRunId?: string;
  toolCallId?: string;
  projectId?: string;
  branchName?: string;
  detail?: string;
};

export type WorkerWorkspaceConflictKind = "integration_rebase" | "projection_merge";

export type WorkerWorkspaceHydrationRecovery = {
  transactionId: string;
  transactionPath: string;
  mountIds: string[];
  previousHeads: Record<string, string>;
  retainedPaths?: string[];
};

export type WorkerWorkspaceSyncResult = {
  hydrationRecovery?: WorkerWorkspaceHydrationRecovery;
  mountSkipReasons?: Record<
    string,
    {
      reason: "hydration_merge_conflict" | "hydration_target_changed" | "stale_rewrite_detected" | "projection_conflict_deferred";
      paths: string[];
      retainedPaths?: string[];
    }
  >;
  type: "workspace_sync";
  attemptId: string;
  workerLabel: string;
  trigger: WorkerWorkspaceSyncTrigger;
  outcome: "no_change" | "published" | "updated" | "conflict_reset" | "large_diff_blocked" | "conflict_blocked" | "reset" | "failed";
  startingHead: string | null;
  localHead?: string;
  publishedHead?: string;
  rebaseCount: number;
  diffSizeBytes: number;
  gitStatus: string;
  affectedProjects: string[];
  affectedPaths: string[];
  /** Mounts actually mirrored before this result's tree-first publication. */
  activeMountIds?: string[];
  skippedMountIds?: string[];
  /** Configured checkouts this cycle excluded; present (possibly empty) whenever the worker inventoried them. */
  missingCheckouts?: WorkerMissingProjectCheckout[];
  /** Exact durable branch-row incarnations represented by active project mounts. */
  activeProjectBranchPublications?: Array<{
    branchId: string;
    projectId: string;
    branchName: string;
  }>;
  conflictKind?: WorkerWorkspaceConflictKind;
  conflictPaths?: string[];
  conflictSnapshotRefs?: { local: string; remote: string };
  /** Commit ancestry the worker verified before a guarded remediation could publish or hydrate. */
  verifiedAncestorHeads?: string[];
  discardedPaths: string[];
  localChangesDiscarded: boolean;
  dirtyGeneration?: number;
  telemetry?: {
    totalMs: number;
    queueMs: number;
    prepareMs: number;
    synchronizeMs: number;
  };
  error?: string;
  /** Typed reason for a failed outcome that must be surfaced loudly. */
  failureReason?: "unsafe_hydration" | "hydration_recovery_required";
  /** Consecutive in-process recovery bounces the worker has taken for unsafe hydration failures. */
  recoveryAttempt?: number;
};
