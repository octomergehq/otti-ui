import type { SwitchWorkerResult } from "./session-worker-switch";

/** Events that end a durable wait early with a notice for the model. */
export const SESSION_WAKE_EVENT_REASONS = [
  "subagent_finished",
  "subagent_needs_input",
  // The user or another agent detached one of this agent's subagents.
  "subagent_detached",
  "transfer_completed",
  "shell_finished",
  "shell_output",
  "browser_event",
  "worker_disconnected",
  "worker_reconnected",
  "claim_released",
  // The user, who had taken over a computer's screen, gave it back.
  "computer_returned",
  "remediation_completed",
  // A workspace operation the agent waited for ran once its condition cleared.
  "operation_completed",
  // A work queue's job: its turn came, or its lease passed, or someone else marked it done or removed it.
  "queue_turn",
  "queue_job",
  // The user approved or denied a request of the agent's that waited for them, or it ended undecided.
  "approval_decided",
] as const;
export type SessionWakeEventReason = (typeof SESSION_WAKE_EVENT_REASONS)[number];
/** `user_reply`: the user answered or dismissed one of the agent's requests. */
export type SessionWaitReason = "timer" | "user_message" | "user_reply" | SessionWakeEventReason;
export type SessionWaitStatus = "waiting" | "ready" | "completed" | "cancelled";
/** A timer parks the task until a deadline; a worker switch parks it only long enough to rebind the session. */
export type SessionWaitKind = "timer" | "worker_switch";
/** Tool names whose lone call parks the generation in a durable wait. */
export type SessionWaitToolName = "wait" | "switch_worker";

export type SessionWaitInput = { timeout_ms: number; reason: string };
export type SessionWaitResult = {
  type: "wait";
  wake_reason: SessionWaitReason | "cancelled" | "waiting" | "resumed";
  reason?: string;
  waitUntil?: string;
  elapsed_ms: number;
  /** An excerpt of the event's notice when an event ended the wait. */
  wake_notice?: string;
};

/**
 * The durable outcome of a worker switch handoff, recorded on the wait row
 * before the transcript learns of it so a replay projects the same result.
 */
export type SessionWorkerSwitchHandoffResult = { ok: true; result: SwitchWorkerResult } | { ok: false; error: string };

export const MAX_SESSION_WAIT_MS = 7 * 24 * 60 * 60 * 1000;

export function isSessionWaitToolCall(name: string): name is SessionWaitToolName {
  return name === "wait" || name === "switch_worker";
}

export function sessionWaitKindForTool(name: SessionWaitToolName): SessionWaitKind {
  return name === "wait" ? "timer" : "worker_switch";
}

export function parseSessionWaitInput(input: unknown): SessionWaitInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("wait requires a JSON object.");
  const { timeout_ms, reason } = input as Record<string, unknown>;
  if (typeof timeout_ms !== "number" || !Number.isSafeInteger(timeout_ms) || timeout_ms < 1000 || timeout_ms > MAX_SESSION_WAIT_MS) {
    throw new Error(`wait.timeout_ms must be an integer between 1000 and ${MAX_SESSION_WAIT_MS} (seven days).`);
  }
  if (typeof reason !== "string" || !reason.trim() || reason.length > 2000) {
    throw new Error("wait.reason must describe what to check after waking, in 1–2000 characters.");
  }
  return { timeout_ms, reason: reason.trim() };
}

/** A control-flow outcome, caught by the worker entry point instead of completing the task. */
export class SessionWaitSuspended extends Error {
  constructor(readonly waitId: string) {
    super("Agent suspended for a durable wait");
    this.name = "SessionWaitSuspended";
  }
}
