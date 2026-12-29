import { CHECKOUT_LEAVING_CODE } from "@ricsam/r5d-api/worker-state";
import type { WorkerCapacityView, WorkerLoadView, WorkerNotSyncingYet } from "../../../contract";
import { lastSeenText, machineReadNow, observedLiveness, resourceLiveness, type MachineRead, type ResourceLiveness } from "../../../shared/external-freshness";
import { remediationNeedsYouText, type RemediationNeed } from "../../../shared/workspace-remediation";
import { reportAge } from "./worker-capacity-text";

export type PromptWorker = {
  id: string;
  label: string;
  /** The owner's one-line description of what the machine is for. */
  description?: string | null;
  live: boolean;
  /** Not live yet, but it checks in: it is starting. */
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
  /** The same in milliseconds, where the server says it. */
  silentMs?: number | null;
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
  /** The screens it reaches now, which agents can see and use: that of the macOS VM it runs in. */
  computers?: Array<{ name: string }>;
  /** Its computer is kept from going to sleep by itself now, because agents work on it. */
  keptAwake?: boolean;
  /** Its command and terminal slots in use and the owner's choice of command
   * slots; absent from older servers. */
  capacity?: WorkerCapacityView | null;
  /** The load of its host as it last reported it; null or absent without a report. */
  load?: WorkerLoadView | null;
  /** How old that report is at the estimated server clock, such as "20 s ago". */
  reportAge?: string | null;
  /** Connected but taking no work: its keeper, which runs its commands, has
   * not renewed its authority since `since` (the worker's clock), so its
   * requests are refused and the conversations on it wait until it takes work
   * again. `reasonText` says why in words. Null or absent while it takes work. */
  notTakingWork?: WorkerNotTakingWork | null;
  /** A workspace remediation repairs its copy of the workspace: it
   * synchronizes nothing until that is done, so the conversations on it wait
   * and then continue by themselves, and none moves to or from it meanwhile.
   * A new conversation may start on it: it waits as they do. Null or absent
   * otherwise. */
  remediation?: WorkerRemediation | null;
  /** What it keeps failing to publish and its owner has to do something about,
   * such as the commits of a project whose history is over its limit. It takes
   * work all the same. Empty or absent when it publishes everything. */
  refusals?: WorkerRefusal[];
  /** What new shells and the agents' next steps wait for there: that it has
   * updated or switched releases, the end of a maintenance pause, or, on a new
   * worker, its first copy of the workspace. What runs there goes on. Null or
   * absent otherwise. */
  newWorkWaitsFor?: "update" | "maintenance" | "copy" | null;
};

/** What a worker can't publish and why, as `GET /user/workers` reports it: a branch's commits (or all of the branch,
 * where a part of its folder is missing), or, without a branch, its workspace as a whole. */
export type WorkerRefusal = { projectId: string | null; projectPath: string | null; branchName: string | null; code?: string; message: string; since: string };

/** What a refusal keeps from being published, a sentence without its period. */
export function refusedText(refusal: Pick<WorkerRefusal, "projectPath" | "branchName" | "code">): string {
  if (refusal.branchName === null) return "Its changes aren't published";
  const branch = `${refusal.branchName} in ${refusal.projectPath}`;
  return refusal.code === CHECKOUT_LEAVING_CODE ? `${branch} isn't synchronized` : `Commits on ${branch} aren't published`;
}

/** All a worker can't publish, in one sentence: the worker menus say this much, and its settings why and what helps. */
export function refusedSummary([first, ...rest]: readonly WorkerRefusal[]): string | null {
  if (!first) return null;
  if (!rest.length || first.branchName === null) return refusedText(first);
  const branch = `${first.branchName} in ${first.projectPath}`, more = `${rest.length} more ${rest.length === 1 ? "branch" : "branches"}`;
  return first.code === CHECKOUT_LEAVING_CODE ? `${branch} and ${more} aren't synchronized` : `Commits on ${branch} and on ${more} aren't published`;
}

/** Why and since when a worker takes no work, as `GET /user/workers` reports it. */
export type WorkerNotTakingWork = { since: string; reasonText: string };

/** The remediation that holds a worker, as `GET /user/workers` reports it. `needsUser`: what it needs you for while no
 * agent works on it, until when it stands still; null or absent otherwise. */
export type WorkerRemediation = { incidentId: string; kind: string; since: string; needsUser?: RemediationNeed | null };

/** Where a worker's repair stands, in the words of a status. */
export function repairStatusText(remediation: Pick<WorkerRemediation, "needsUser">): string {
  return remediation.needsUser ? "Repair needs you" : "Being repaired";
}

/** A state's start in the reader's time: "05:00" today, "Dec 18, 23:10" before. */
function startTime(since: string, now: number): string {
  const date = new Date(since);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toDateString() === new Date(now).toDateString()
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** "Not taking work since 05:00 · its keeper doesn't answer": the state in a few words, in the reader's time. */
export function notTakingWorkStatusText(stall: WorkerNotTakingWork, now = Date.now()): string {
  const start = startTime(stall.since, now);
  return `Not taking work${start ? ` since ${start}` : ""} · ${stall.reasonText}`;
}

/** What the mark on a worker with a screen means. */
export const SCREEN_MARK_TEXT = "Agents can see and use this VM's screen";

/** The state and what it means, for a worker's details and notices. */
export function notTakingWorkExplanation(label: string, stall: WorkerNotTakingWork, now = Date.now()): string {
  const start = startTime(stall.since, now);
  return `Worker '${label}' is connected but has not taken work${start ? ` since ${start}` : ""}: ${stall.reasonText}. Its requests are refused, and the chats on it wait and continue by themselves once it takes work again.`;
}

/** What a connected worker does after its start until it synchronizes everything, and what that means for its owner. `whose`
 * workspace it has, where it isn't the reader's own: "Acme's". */
export function notSyncingYetText({ since, firstCopy, branches }: WorkerNotSyncingYet, now = Date.now(), whose = "your"): { text: string; meaning: string } {
  const start = since ? startTime(since, now) : "", from = start ? ` since ${start}` : "";
  if (firstCopy) return { text: `Copying ${whose} workspace${from}. Commands on it wait until that is done.`, meaning: `A new worker copies ${whose} workspace before it runs anything.` };
  const meaning = "After each start, a worker compares all its files with what it knew before.";
  return branches
    ? { text: `Checking its files${from}: ${branches.checked} of ${branches.total} branches. The others don't sync yet.`, meaning }
    : { text: `Not syncing yet: checking its files${from}.`, meaning: `${meaning} Changes made on it go out, and others come in, once it is through.` };
}

type WorkerView = Omit<PromptWorker, "liveness" | "lastSeen" | "silentMs" | "updateRequired" | "remote" | "restricted" | "remoteAccess" | "reportAge" | "notTakingWork" | "remediation" | "refusals" | "keptAwake" | "newWorkWaitsFor"> & {
  remote?: { cwd: string | null; access?: string } | null;
  liveness?: ResourceLiveness;
  startup?: { state: string } | null;
  heartbeatAt?: string | null;
  expiresAt?: string | null;
  lastSeenAt?: string | null;
  compatibility?: { state: "current" | "behind" | "update_required"; reasons: Array<{ message: string }> } | null;
  notTakingWork?: WorkerNotTakingWork | null;
  remediation?: WorkerRemediation | null;
  refusals?: WorkerRefusal[];
  keepAwake?: { awakeSince: string | null } | null;
  drain?: { kind: string } | null;
  maintenance?: { pauseId: string } | null;
  notSyncingYet?: Pick<WorkerNotSyncingYet, "firstCopy"> | null;
};

/** Whether a worker that isn't live yet checks in: it is starting. */
export function workerIsStarting(worker: { startup?: { state: string } | null; heartbeatAt?: string | null; expiresAt?: string | null }, now: number): boolean {
  return worker.startup?.state === "initializing" && resourceLiveness(worker, now) !== "disconnected";
}

/**
 * Workers as pickers and gates present them. Liveness is the server's read-time
 * verdict, aged locally at the estimated server clock between polls, at most a
 * few seconds past the read (`machineReadNow`): that the page didn't read for a
 * while says nothing about a worker. A stale worker stays `live` and
 * selectable, flagged with when it was last seen.
 */
export function promptWorkers(
  response: { workers: WorkerView[]; serverTime?: string } | undefined,
  /** The query that read them, or one read by itself just now. */
  read: MachineRead | "now",
  /** Remotes are listed only where a shell opens on them. */
  options: { remotes?: boolean } = {},
): PromptWorker[] {
  if (!response) return [];
  const now = machineReadNow(response.serverTime, read === "now" ? { dataUpdatedAt: Date.now(), errorUpdatedAt: 0 } : read);
  return response.workers.filter((worker) => options.remotes || !worker.remote).map((worker) => {
    const liveness = observedLiveness(worker, now);
    const lastSeenAt = worker.heartbeatAt ?? worker.lastSeenAt;
    const silentMs = lastSeenAt ? now - Date.parse(lastSeenAt) : Number.NaN;
    return {
      id: worker.id,
      label: worker.label,
      description: worker.description ?? null,
      live: liveness !== "disconnected",
      liveness,
      lastSeen: liveness === "connected" ? null : lastSeenText(lastSeenAt, now),
      silentMs: liveness === "connected" || !Number.isFinite(silentMs) ? null : Math.max(0, silentMs),
      socketConnected: worker.socketConnected || workerIsStarting(worker, now),
      activity: worker.activity,
      aheadOfOriginBranches: worker.aheadOfOriginBranches,
      updateRequired: worker.compatibility?.state === "update_required"
        ? worker.compatibility.reasons.map((reason) => reason.message).join("; ") || "Below the minimum this server accepts"
        : null,
      remote: !!worker.remote,
      restricted: worker.remote?.access === "restricted",
      remoteAccess: worker.remote?.access ?? null,
      computers: worker.computers ?? [],
      keptAwake: !!worker.keepAwake?.awakeSince,
      capacity: worker.capacity ?? null,
      load: worker.load ?? null,
      reportAge: reportAge(worker.capacity, worker.load, now),
      // Only a connected worker can be one that takes no work: a disconnected one is offline.
      notTakingWork: liveness !== "disconnected" && worker.notTakingWork ? { since: worker.notTakingWork.since, reasonText: worker.notTakingWork.reasonText } : null,
      remediation: worker.remediation ?? null,
      // Of a connected worker only: what a disconnected one last reported may be over.
      refusals: liveness === "disconnected" ? [] : (worker.refusals ?? []),
      newWorkWaitsFor: worker.drain ? "update" : worker.maintenance ? "maintenance" : worker.notSyncingYet?.firstCopy ? "copy" : null,
    };
  });
}

/** A worker new work can be sent to: connected (a stale one still is), not
 * below the server's declared minimum, and taking work: one whose keeper
 * doesn't answer refuses it, a conversation's move there included. One that
 * is being repaired takes it, and it waits there; only a move is refused
 * (`workerMoveRefusal`). */
export function workerSelectable(worker: PromptWorker): boolean {
  return worker.live && !worker.updateRequired && !worker.notTakingWork;
}

/** Why no conversation moves to this worker now, though a new one may start
 * on it: null while one can. */
export function workerMoveRefusal(worker: PromptWorker): string | null {
  return worker.live && worker.remediation ? `${repairStatusText(worker.remediation)}: a chat can move here once that is done` : null;
}

export function workerStatusText(worker: PromptWorker): string {
  if (worker.live && worker.updateRequired) return "Update required";
  if (worker.live && worker.notTakingWork) return notTakingWorkStatusText(worker.notTakingWork);
  if (worker.live)
    return worker.liveness === "stale" ? `Not responding${worker.lastSeen ? ` · ${worker.lastSeen}` : ""}` : worker.remediation ? repairStatusText(worker.remediation) : worker.refusals?.length ? "Attention needed" : "Ready";
  if (worker.socketConnected) return worker.activity?.detail ?? worker.activity?.phase ?? "Starting";
  return worker.lastSeen ? `Disconnected · ${worker.lastSeen}` : "Disconnected";
}

/** A stale worker may be used; work sent to it waits for it (see the operation contract). */
export function staleWorkerNotice(worker: PromptWorker | null | undefined): string | null {
  if (!worker?.live || worker.liveness !== "stale") return null;
  return `Worker '${worker.label}' is not responding${worker.lastSeen ? ` (${worker.lastSeen})` : ""}. You can still use it; work waits until it responds or its connection expires.`;
}

/** A worker that is connected but takes no work: the chat's worker keeps its
 * conversation, which waits for it; nothing new is sent to it meanwhile. */
export function notTakingWorkWorkerNotice(worker: PromptWorker | null | undefined): string | null {
  if (!worker?.live || !worker.notTakingWork) return null;
  return notTakingWorkExplanation(worker.label, worker.notTakingWork);
}

/**
 * What sending does while the worker it goes to is being repaired; null while
 * that worker isn't. `new`: a new chat starts there, and `elsewhere` says
 * whether another worker could start it now; `here`: a message to a chat on
 * that worker; `move`: one that would move its chat there. A repair that needs
 * you says that instead of when it is done.
 */
export function repairedWorkerNotice(worker: PromptWorker | null | undefined, sending: "new" | "here" | "move", elsewhere = false): string | null {
  if (!worker?.live || !worker.remediation) return null;
  const another = elsewhere ? " To start it now, choose another worker." : "";
  const { needsUser } = worker.remediation;
  if (needsUser) {
    const needs = remediationNeedsYouText(`'${worker.label}'`, needsUser);
    if (sending === "move") return `${needs} This chat can move there once it is done.`;
    return sending === "here" ? `${needs} What you send waits until it is done.` : `${needs} This chat starts by itself once it is done.${another}`;
  }
  const repaired = `Worker '${worker.label}' is being repaired`;
  if (sending === "move") return `${repaired}: this chat can move there once that is done.`;
  if (sending === "here") return `${repaired}. What you send waits for it and is answered once that is done, usually within minutes.`;
  return `${repaired}. This chat waits for it and starts by itself once that is done, usually within minutes.${another}`;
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
