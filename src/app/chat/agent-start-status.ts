import { queuedForText } from "../../../shared/agent-queue";
import type { AgentStatus } from "../../../shared/chat-session";

export type AgentStartupStatus = Extract<AgentStatus, { status: "synchronizing" | "starting" }>;
export type AgentCompactionStatus = Extract<AgentStatus, { status: "compacting" }>;
export type AgentModelStatus = Extract<AgentStatus, { status: "thinking" }>;

export function getAgentModelStatusLabel(status: AgentModelStatus, nowMs = Date.now()): string {
  const label = status.message ?? "Working…";
  return status.startedAt ? `${label} · ${formatAgentStartupDuration(nowMs - Date.parse(status.startedAt))}` : label;
}

/**
 * The status of the model request in flight: "Waiting for model
 * response", "Connected; waiting for model output" or "Receiving model
 * output", with the attempt's start. A `thinking` status without a message
 * is the time between model requests, while tools run.
 */
export type AgentModelRequestStatus = AgentModelStatus & { message: string };

function isModelRequestStatus(status: AgentStatus): status is AgentModelRequestStatus {
  return status.status === "thinking" && !!status.message;
}

/**
 * The chat is paused and goes on by itself: its worker, or the computer its agent runs on, is away, or an update,
 * maintenance or a repair holds it. Nothing works meanwhile, so nothing spins.
 */
export function isPausedStatus(status: AgentStatus): boolean {
  return status.status === "synchronizing" && status.phase !== "workspace_sync";
}

/** What the live segment's header says beside its calls: the model request that the agent waits for, or that the chat is paused. */
export type LiveHeaderStatus = AgentModelRequestStatus | "paused" | null;

export function liveHeaderStatus(status: AgentStatus): LiveHeaderStatus {
  return isModelRequestStatus(status) ? status : isPausedStatus(status) ? "paused" : null;
}

export function isAgentStartupStatus(status: AgentStatus): status is AgentStartupStatus {
  return status.status === "synchronizing" || status.status === "starting";
}

/**
 * The agent's run was interrupted and goes on by itself: its turn isn't over, so the transcript and the plan show it at
 * work, as they do while it starts or waits. The composer keeps such a chat apart (`paused`): it takes no message until
 * the run has continued, and Stop stays beside Send.
 */
export function isRecoveringStatus(status: AgentStatus): boolean {
  return status.status === "paused" && status.recovering === true;
}

/** "Compacting context · 12 s": the server-reported compaction pause with its elapsed time. */
export function getAgentCompactionStatusLabel(status: AgentCompactionStatus, nowMs = Date.now()): string {
  return `${status.message} · ${formatAgentStartupDuration(nowMs - Date.parse(status.startedAt))}`;
}

export function formatAgentStartupDuration(durationMs: number): string {
  const clampedMs = Math.max(0, durationMs);
  if (clampedMs < 1_000) return `${Math.round(clampedMs)} ms`;
  if (clampedMs < 60_000) return `${(clampedMs / 1_000).toFixed(clampedMs < 10_000 ? 1 : 0)} s`;
  const minutes = Math.floor(clampedMs / 60_000);
  const seconds = Math.floor((clampedMs % 60_000) / 1_000);
  return `${minutes}m ${seconds}s`;
}

export function getAgentStartupStatusDisplay(status: AgentStartupStatus, nowMs = Date.now()): { label: string; detail?: string } {
  if (status.status === "synchronizing") {
    const elapsed = formatAgentStartupDuration(nowMs - Date.parse(status.phaseStartedAt));
    // How long the chat is paused, or what pauses it (an update, maintenance, a repair) lasts.
    if (status.phase === "worker_switch" || status.phase === "maintenance" || status.phase === "worker_offline" || status.phase === "workspace_remediation") return { label: `${status.message} · ${elapsed}` };
    return { label: `Preparing exact workspace state · ${elapsed}` };
  }

  // At a limit it waits for its turn, and says which; without one it starts within a second.
  if (status.phase === "runner_queue" && status.queuedFor) {
    const { label, detail } = queuedForText(status.queuedFor);
    return { label: `${label} · ${formatAgentStartupDuration(nowMs - Date.parse(status.acceptedAt))}`, detail };
  }
  return {
    label: `Starting agent · ${formatAgentStartupDuration(nowMs - Date.parse(status.acceptedAt))}`,
  };
}
