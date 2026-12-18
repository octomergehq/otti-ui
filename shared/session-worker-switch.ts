export type SwitchWorkerInput = { worker: string; reason: string };

export type SwitchWorkerWorkspaceOutcome = "published" | "unchanged";

export type SwitchWorkerResult = {
  type: "switch_worker";
  outcome: "switched" | "cancelled";
  previous_worker: string;
  worker: string;
  elapsed_ms: number;
  /** Host facts of the new worker, so the model can re-map absolute paths. */
  host?: { platform?: string; arch?: string; root?: string };
  /** Only for a switch that ran: what happened to each worker's workspace. */
  workspace?: { source: SwitchWorkerWorkspaceOutcome; target: SwitchWorkerWorkspaceOutcome };
  guidance?: string;
};

/** A switch_worker call whose wait for its target (offline, starting, not
 * responding, under remediation) or for the conversation's shared subagents
 * outlasted its budget: the switch runs as soon as that changes,
 * and its outcome arrives as a wake (wake_reason operation_completed). */
export type SwitchWorkerQueuedResult = {
  type: "switch_worker";
  outcome: "queued";
  worker: string;
  previous_worker: string | null;
  operationId: string;
  condition: { kind: string; message: string };
  message: string;
};

const WORKER_LABEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/;

export function parseSwitchWorkerInput(input: unknown): SwitchWorkerInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("switch_worker requires a JSON object.");
  const { worker, reason } = input as Record<string, unknown>;
  if (typeof worker !== "string" || !WORKER_LABEL_PATTERN.test(worker.trim())) {
    throw new Error("switch_worker.worker must be the label of a connected worker listed in the execution context.");
  }
  if (typeof reason !== "string" || !reason.trim() || reason.length > 2000) {
    throw new Error("switch_worker.reason must say why the task needs the other worker, in 1–2000 characters.");
  }
  return { worker: worker.trim(), reason: reason.trim() };
}

export function switchWorkerGuidance(options: {
  worker: string;
  previousWorker?: string;
  root?: string;
  activeChildSessionIds?: string[];
}): string {
  const previous = options.previousWorker ? `'${options.previousWorker}'` : "the previous worker";
  return [
    `This session now runs on worker '${options.worker}'.`,
    options.root ? `Its worker root is ${options.root}; absolute paths from ${previous} no longer apply.` : "",
    "Re-read a file before editing it: the target checkout was synchronized from the published workspace.",
    `Shell runs, r5dctl shells, browser port forwards, and sub-agents started earlier stay on ${previous}; shell_poll, shell_write and shell_cancel still reach those shell runs there while ${previous} is connected.`,
    options.activeChildSessionIds?.length
      ? `r5dctl from shells on this worker cannot reach the ${options.activeChildSessionIds.length} active sub-agent(s) still bound to ${previous} (${options.activeChildSessionIds.join(", ")}); their completion reports still arrive here.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}
