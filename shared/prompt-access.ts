/**
 * Prompt access to a conversation (https://docs.octomerge.dev/platform/teams#prompt-access): its owner lets a team
 * that reads it, or one member of such a team, send it messages as the owner, stop its agent and answer its questions,
 * on a model and worker the owner chose, and pin its messages, for a while the owner chose. Shared by the server and the
 * app.
 */

/** How long prompt access lasts, as the owner chooses it each time (one day
 * preselected, or until revoked). */
export const PROMPT_ACCESS_DURATIONS = ["1h", "8h", "1d", "7d", "revoked"] as const;
export type PromptAccessDuration = (typeof PROMPT_ACCESS_DURATIONS)[number];
export const DEFAULT_PROMPT_ACCESS_DURATION: PromptAccessDuration = "1d";

const HOUR_MS = 60 * 60_000;
/** Each duration's length; null: until the owner revokes it. */
export const PROMPT_ACCESS_DURATION_MS: Readonly<Record<PromptAccessDuration, number | null>> = {
  "1h": HOUR_MS,
  "8h": 8 * HOUR_MS,
  "1d": 24 * HOUR_MS,
  "7d": 7 * 24 * HOUR_MS,
  revoked: null,
};

export const PROMPT_ACCESS_DURATION_LABELS: Readonly<Record<PromptAccessDuration, string>> = {
  "1h": "1 hour",
  "8h": "8 hours",
  "1d": "1 day",
  "7d": "7 days",
  revoked: "Until I revoke it",
};

/** The longest note a request for prompt access carries. */
export const PROMPT_REQUEST_NOTE_MAX = 500;

/** When prompt access ends, in words: "until 18:05", "until Dec 12, 18:05", or "until you revoke it". */
export function promptAccessUntil(expiresAt: string | null, revoker = "you", now = new Date()): string {
  if (!expiresAt) return `until ${revoker} revoke${revoker === "you" ? "" : "s"} it`;
  const end = new Date(expiresAt);
  const time = end.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const sameDay = end.toDateString() === now.toDateString();
  return sameDay ? `until ${time}` : `until ${end.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${time}`;
}
