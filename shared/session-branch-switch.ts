/**
 * switch_branch: an agent moves its own conversation
 * to another branch of its project, an existing one or one it creates first.
 * Persisted calls and results are untrusted display data: readers check the
 * shapes they rely on and fall back to the raw view otherwise.
 */

export type SwitchBranchWorkingTree = "carry" | "clean";

export type SwitchBranchInput = {
  /** The branch the conversation moves to. */
  branchName: string;
  /** Creates `branchName` first: `carry` copies this checkout's uncommitted
   * changes into it, `clean` starts it at the source's last commit. */
  workingTree?: SwitchBranchWorkingTree | null;
  /** The r5d branch a new branch starts from (default: the conversation's). */
  sourceBranch?: string | null;
  /** A clean new branch from the project's remote branch `origin/<remoteBranch>`. */
  remoteBranch?: string | null;
  reason: string;
};

/** An uncommitted change of the checkout the conversation left. */
export type SwitchBranchFile = { path: string; status: string };
/** A commit of the branch the conversation left that its new branch lacks. */
export type SwitchBranchCommit = { hash: string; subject: string };
/** A command the conversation started in the checkout it left, still running there. */
export type SwitchBranchProcess = { runId: string; command?: string };

/** The `checkout` claim on the branch it left that the move handed over
 * (`held`), or the claim another session holds there. */
export type SwitchBranchCleanupClaim =
  | { held: true; branchName: string; generation: number; expiresAt: string; releaseCommand: string }
  | { held: false; branchName: string; holderSessionId: string; expiresAt: string };

export type SwitchBranchResult = {
  type: "switch_branch";
  outcome: "moved";
  previous_branch: string;
  branch: string;
  reason?: string;
  sessionId: string;
  /** The branch the call created before it moved. */
  created?: { workingTree: SwitchBranchWorkingTree; source: { type: "worktree" | "remote"; branchName: string }; baselineCommitHash?: string | null };
  /** The new checkout on the conversation's worker. `ready: false`: the
   * worker was still installing it when the call answered. */
  checkout: { path: string; worker: string; ready: boolean; detail?: string };
  /** What stays on the branch it left. Lists are bounded; `*Total` counts all. */
  previousCheckout: {
    path: string;
    uncommittedFiles?: SwitchBranchFile[];
    uncommittedTotal?: number;
    /** Why the uncommitted changes could not be read. */
    uncommittedUnknown?: string;
    commitsNotOnBranch?: SwitchBranchCommit[];
    /** More such commits than listed, or the histories share no recent commit. */
    commitsTruncated?: boolean;
    commitsUnknown?: string;
    runningProcesses?: SwitchBranchProcess[];
  };
  cleanupClaim?: SwitchBranchCleanupClaim;
  /** The plan shown to the user lay in the checkout it left (`from`); `to`
   * is the same file's path in the new checkout. `moved`: the chat shows
   * `to` now (a carry brought the file along), else it still shows `from`. */
  shownPlan?: { from: string; to: string; moved: boolean };
  /** Forks and shared subagents that stay on the branch it left. */
  leftOnPreviousBranch?: string[];
  /** Teams that read it through the branch it left and keep reading it through a share of its own. */
  sharedWith?: Array<{ slug: string; name: string }>;
  /** Settled from its receipt after the call's own answer was lost. */
  recovered?: true;
  message: string;
};

/** A call whose new branch could not be created within its budget: the
 * creation finishes by itself and wakes the agent; nothing moved. */
export type SwitchBranchQueuedResult = {
  type: "switch_branch";
  outcome: "queued";
  branch: string;
  previous_branch: string;
  operationId: string;
  condition: { kind: string; message: string };
  message: string;
};

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/** A result the transcript can show: the fields it reads have their types. */
export function isSwitchBranchResult(value: unknown): value is SwitchBranchResult | SwitchBranchQueuedResult {
  const result = record(value);
  if (!result || result.type !== "switch_branch" || typeof result.branch !== "string" || typeof result.previous_branch !== "string") return false;
  if (result.outcome === "queued") return typeof result.message === "string";
  if (result.outcome !== "moved") return false;
  const previous = record(result.previousCheckout), checkout = record(result.checkout);
  return !!previous && !!checkout && typeof previous.path === "string" && typeof checkout.path === "string"
    && (previous.uncommittedFiles === undefined || Array.isArray(previous.uncommittedFiles))
    && (previous.commitsNotOnBranch === undefined || Array.isArray(previous.commitsNotOnBranch));
}
