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

export function isModelRequestStatus(status: AgentStatus): status is AgentModelRequestStatus {
  return status.status === "thinking" && !!status.message;
}

export function isAgentStartupStatus(status: AgentStatus): status is AgentStartupStatus {
  return status.status === "synchronizing" || status.status === "starting";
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
    // The worker went offline before the phase began: the time since it was last seen.
    if (status.phase === "worker_switch" || status.phase === "maintenance" || status.phase === "worker_offline" || status.phase === "workspace_remediation") return { label: `${status.message} · ${elapsed}` };
    return { label: `Preparing exact workspace state · ${elapsed}` };
  }

  if (status.phase === "runner_queue") return {
    label: `Queued for agent capacity · ${formatAgentStartupDuration(nowMs - Date.parse(status.acceptedAt))}`,
    detail: status.message,
  };
  return {
    label: `Starting agent · ${formatAgentStartupDuration(nowMs - Date.parse(status.acceptedAt))}`,
  };
}
