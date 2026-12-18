/**
 * Cold history: the settings and the refusal shared by the runtime, the
 * deployment tooling and the web app.
 *
 * A runner archives conversations idle for `R5D_HISTORY_ARCHIVE_IDLE_DAYS`
 * days in the mode `R5D_HISTORY_ARCHIVE_MODE` gives: `off` (the default) does
 * nothing, `dry-run` logs what it would archive, with sizes, and `on`
 * archives. An installation sets both in the runner's environment. Restoring
 * never depends on the mode.
 */
export const HISTORY_ARCHIVE_MODES = ["off", "dry-run", "on"] as const;
export type HistoryArchiveMode = (typeof HISTORY_ARCHIVE_MODES)[number];
export const HISTORY_ARCHIVE_MODE_ENV = "R5D_HISTORY_ARCHIVE_MODE";
export const HISTORY_ARCHIVE_IDLE_DAYS_ENV = "R5D_HISTORY_ARCHIVE_IDLE_DAYS";
/** 30 days without a run, a new node or a view. */
export const DEFAULT_HISTORY_ARCHIVE_IDLE_DAYS = 30;
export const MAX_HISTORY_ARCHIVE_IDLE_DAYS = 3650;

/** What the chat, r5dctl and the API say when an archived conversation's
 * file cannot be read: 503 with this code, and one of two messages. A read
 * that failed for now (it timed out, an I/O error, the volume is not mounted)
 * is temporary: asking again later works, and a message sent from an open
 * chat waits. A file that is missing or damaged is not temporary: the
 * conversation stays unavailable until an administrator puts the file back. */
export const HISTORY_UNAVAILABLE_CODE = "history_unavailable";
export const HISTORY_UNAVAILABLE_MESSAGE = "This conversation's history is temporarily unavailable";
export const HISTORY_MISSING_MESSAGE = "This conversation's history is unavailable: its stored copy is missing or damaged";
/** The restore failures that may pass by themselves (`HistoryUnavailableError.reason`);
 * every other reason means the file is missing or damaged. `busy`: archived
 * again each time it was restored. */
export const TRANSIENT_HISTORY_FAILURES: readonly string[] = ["timeout", "stalled", "unreadable", "no_asset_root", "busy"];
export const historyUnavailableMessage = (reason: string) =>
  TRANSIENT_HISTORY_FAILURES.includes(reason) ? HISTORY_UNAVAILABLE_MESSAGE : HISTORY_MISSING_MESSAGE;
/** What an open chat's banner says while its polls get one of these answers
 * (a poll's error is the server's message), instead of "reconnecting"; null
 * for any other failure. */
export function historyUnavailableBanner(message: string | null | undefined): string | null {
  return message === HISTORY_UNAVAILABLE_MESSAGE || message === HISTORY_MISSING_MESSAGE ? `${message}.` : null;
}

export function isHistoryArchiveMode(value: unknown): value is HistoryArchiveMode {
  return typeof value === "string" && (HISTORY_ARCHIVE_MODES as readonly string[]).includes(value);
}

/** Days are a decimal number from 0 (a test's "archive at once") up to ten years. */
export function isHistoryArchiveIdleDays(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_HISTORY_ARCHIVE_IDLE_DAYS;
}

export type HistoryArchiveSettings = {
  mode: HistoryArchiveMode;
  idleDays: number;
  /** The variables whose values could not be read; any makes the mode `off`. */
  invalid: string[];
};

/** The runner's settings. A value it cannot read turns archiving off rather
 * than guessing a threshold. */
export function historyArchiveSettings(env: Record<string, string | undefined> = process.env): HistoryArchiveSettings {
  const invalid: string[] = [];
  const mode = env[HISTORY_ARCHIVE_MODE_ENV]?.trim();
  const days = env[HISTORY_ARCHIVE_IDLE_DAYS_ENV]?.trim();
  if (mode && !isHistoryArchiveMode(mode)) invalid.push(HISTORY_ARCHIVE_MODE_ENV);
  const idleDays = days ? Number(days) : DEFAULT_HISTORY_ARCHIVE_IDLE_DAYS;
  if (days && !isHistoryArchiveIdleDays(idleDays)) invalid.push(HISTORY_ARCHIVE_IDLE_DAYS_ENV);
  return {
    mode: invalid.length || !mode ? "off" : (mode as HistoryArchiveMode),
    idleDays: isHistoryArchiveIdleDays(idleDays) ? idleDays : DEFAULT_HISTORY_ARCHIVE_IDLE_DAYS,
    invalid,
  };
}
