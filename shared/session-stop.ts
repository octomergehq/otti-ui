/**
 * Stopping a subagent from its chat. The Stop button of a subagent's
 * chat asks what to stop: the whole job (the conversation it belongs to, from
 * its main chat down), or only this agent and its own subagents. A reason the
 * user gives for stopping only this agent reaches the agent that started it,
 * with the subagent's stop notice.
 */

import type { StopChoices } from "./session-choices";

/** The longest reason a user can give, in characters. */
export const STOP_REASON_MAX_CHARS = 2_000;

/** What a chat's Stop stops. The chat, with its working subagents unless
 * `subagents` is `continue`, telling the agent that started it unless
 * `parent` is `quiet`; `reason` goes with that Stop to the agent that started
 * the chat. `jobRootSessionId` stops the whole job instead: the Stop goes to
 * that main chat and reaches every agent working under it, this chat
 * included. Where `subagents` and `parent` are choices, the Stop says them. */
export type ChatStopOptions = { reason?: string; jobRootSessionId?: string } & StopChoices;

/** A stop reason as it is stored and delivered: trimmed; blank is none. */
export function normalizeStopReason(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}
