import type { WorkerCapacityView, WorkerLoadView } from "../../../contract";
import { estimatedServerNow, lastSeenText, observedLiveness, type ResourceLiveness } from "../../../shared/external-freshness";
import { reportAge } from "./worker-capacity-text";

export type PromptWorker = {
  id: string;
  label: string;
  /** The owner's one-line description of what the machine is for. */
  description?: string | null;
  live: boolean;
  socketConnected?: boolean;
  activity?: {
    phase: "starting" | "recovering" | "configuring" | "syncing" | "ready" | "failed";
    detail?: string;
  } | null;
  aheadOfOriginBranches: Array<{
    projectId: string;
    branchName: string;
    ahead: number;
  }>;
  /** Liveness at the estimated server clock; absent for older server responses. */
  liveness?: ResourceLiveness;
  /** For example "last seen 40 s ago", once the worker is stale or disconnected. */
  lastSeen?: string | null;
  /** Why the server refuses this worker new work: it is below the
   * declared minimum. Null or absent when it accepts it. */
  updateRequired?: string | null;
  /** A remote: it runs shells but holds no workspace, so it is offered
   * only where a shell is opened, never for a conversation. */
  remote?: boolean;
  /** A remote that signed in without Full access: its shells get none
   * of the owner's credentials. */
  restricted?: boolean;
  /** A remote's access level, as `GET /user/workers` reports it
   * (`remote.access`): its badge comes from the levels' table
   * (components/machine-settings/remote-access.ts). Null for a worker. */
  remoteAccess?: string | null;
  /** Its command and terminal slots in use and the owner's choice of command
   * slots; absent from older servers. */
  capacity?: WorkerCapacityView | null;
  /** The load of its host as it last reported it; null or absent without a report. */
  load?: WorkerLoadView | null;
  /** How old that report is at the estimated server clock, such as "20 s ago". */
  reportAge?: string | null;
};

type WorkerView = Omit<PromptWorker, "liveness" | "lastSeen" | "updateRequired" | "remote" | "restricted" | "remoteAccess" | "reportAge"> & {
  remote?: { cwd: string | null; access?: string } | null;
  liveness?: ResourceLiveness;
  heartbeatAt?: string | null;
  expiresAt?: string | null;
  lastSeenAt?: string | null;
  compatibility?: { state: "current" | "behind" | "update_required"; reasons: Array<{ message: string }> } | null;
};

/**
 * Workers as pickers and gates present them. Liveness is the server's read-time
 * verdict, aged locally at the estimated server clock between polls. A stale
 * worker stays `live` and selectable, flagged with when it was last seen.
 */
export function promptWorkers(
  response: { workers: WorkerView[]; serverTime?: string } | undefined,
  receivedAt?: number,
  clientNow = Date.now(),
  /** Remotes are listed only where a shell opens on them. */
  options: { remotes?: boolean } = {},
): PromptWorker[] {
  if (!response) return [];
  const now = estimatedServerNow(response.serverTime, receivedAt, clientNow);
  return response.workers.filter((worker) => options.remotes || !worker.remote).map((worker) => {
    const liveness = observedLiveness(worker, now);
    return {
      id: worker.id,
      label: worker.label,
      description: worker.description ?? null,
      live: liveness !== "disconnected",
      liveness,
      lastSeen: liveness === "connected" ? null : lastSeenText(worker.heartbeatAt ?? worker.lastSeenAt, now),
      socketConnected: worker.socketConnected,
      activity: worker.activity,
      aheadOfOriginBranches: worker.aheadOfOriginBranches,
      updateRequired: worker.compatibility?.state === "update_required"
        ? worker.compatibility.reasons.map((reason) => reason.message).join("; ") || "Below the minimum this server accepts"
        : null,
      remote: !!worker.remote,
      restricted: worker.remote?.access === "restricted",
      remoteAccess: worker.remote?.access ?? null,
      capacity: worker.capacity ?? null,
      load: worker.load ?? null,
      reportAge: reportAge(worker.capacity, worker.load, now),
    };
  });
}

/** A worker new work can be sent to: connected (a stale one still is) and
 * not below the server's declared minimum. */
export function workerSelectable(worker: PromptWorker): boolean {
  return worker.live && !worker.updateRequired;
}

export function workerStatusText(worker: PromptWorker): string {
  if (worker.live && worker.updateRequired) return "Update required";
  if (worker.live) return worker.liveness === "stale" ? `Not responding${worker.lastSeen ? ` · ${worker.lastSeen}` : ""}` : "Ready";
  if (worker.socketConnected) return worker.activity?.detail ?? worker.activity?.phase ?? "Starting";
  return worker.lastSeen ? `Disconnected · ${worker.lastSeen}` : "Disconnected";
}

/** A stale worker may be used; work sent to it waits for it (see the operation contract). */
export function staleWorkerNotice(worker: PromptWorker | null | undefined): string | null {
  if (!worker?.live || worker.liveness !== "stale") return null;
  return `Worker '${worker.label}' is not responding${worker.lastSeen ? ` (${worker.lastSeen})` : ""}. You can still use it; work waits until it responds or its connection expires.`;
}

/** A worker below the declared minimum stays bound to its conversations, but
 * refuses new shells and workspace operations until it updates. */
export function updateRequiredWorkerNotice(worker: PromptWorker | null | undefined): string | null {
  if (!worker?.updateRequired) return null;
  return `Worker '${worker.label}' needs an update: ${worker.updateRequired}. It refuses new shells and workspace operations until it updates; Settings → Workers shows how.`;
}

export type PromptWorkerSelection = {
  label: string | null;
  worker: PromptWorker | null;
  requiresExplicitSelection: boolean;
};

/** Explicit choices and existing bindings win, even if they disconnect or
 * need an update: never silently move work. Only an eligible saved default (or
 * the one eligible worker) may supply an initial choice. */
export function resolvePromptWorkerSelection(
  workers: PromptWorker[],
  persistedLabel: string | null,
  defaultWorkerLabel: string | null = null,
): PromptWorkerSelection {
  if (persistedLabel) {
    return {
      label: persistedLabel,
      worker: workers.find((worker) => worker.label === persistedLabel) ?? null,
      requiresExplicitSelection: false,
    };
  }

  const liveWorkers = workers.filter(workerSelectable);
  const defaultWorker = liveWorkers.find((worker) => worker.label === defaultWorkerLabel);
  if (defaultWorker) {
    return { label: defaultWorker.label, worker: defaultWorker, requiresExplicitSelection: false };
  }
  if (liveWorkers.length === 1) {
    return {
      label: liveWorkers[0]!.label,
      worker: liveWorkers[0]!,
      requiresExplicitSelection: false,
    };
  }

  return {
    label: null,
    worker: null,
    requiresExplicitSelection: liveWorkers.length > 1,
  };
}

/** A displayed default is not yet a persisted execution binding. Establish it
 * before sending (the composer's send pipeline sends only after this resolves),
 * and never silently move an existing or active conversation. */
export async function bindPromptWorker(options: {
  selectedLabel: string | null;
  persistedLabel: string | null;
  canBind: boolean;
  bind: (label: string) => Promise<string | null>;
}): Promise<void> {
  const label = options.selectedLabel;
  if (!label) throw new Error("Choose a worker before sending a message.");
  if (options.persistedLabel && options.persistedLabel !== label)
    throw new Error(`This pending message belongs to worker '${label}'. Restore that worker selection before retrying.`);
  if (!options.persistedLabel) {
    if (!options.canBind) throw new Error("Wait for the current work to stop before selecting its initial worker.");
    if (await options.bind(label) !== label) throw new Error("The worker selection was not confirmed. Retry the original message.");
  }
}

export function getWorkerBranchAheadCount(
  workers: PromptWorker[],
  workerLabel: string | null,
  projectId: string | undefined,
  branchName: string | undefined,
): number {
  if (!workerLabel || !projectId || !branchName) return 0;

  return (
    workers
      .find((worker) => worker.label === workerLabel)
      ?.aheadOfOriginBranches.find((branch) => branch.projectId === projectId && branch.branchName === branchName)?.ahead ?? 0
  );
}
