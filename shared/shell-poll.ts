/**
 * How long a shell_poll waits for its process before reading output.
 * The host gateway waits and transcript labels show the bound. All shell and
 * shell_poll calls of one model step share a single wait of at most this long,
 * so a waiting agent gets back to a step boundary well within the minute agents
 * get to pause when their worker switches releases (WORKER_DRAIN_PAUSE_MS), and
 * within the tool budget.
 */
export const SHELL_POLL_DEFAULT_WAIT_MS = 30_000;
export const SHELL_POLL_MAX_WAIT_MS = 30_000;
/** How long a shell call waits for the command it started, by the same rules
 * and from the same shared wait: most commands then end within the call that
 * started them, without a shell_poll. */
export const SHELL_START_WAIT_MS = 30_000;

/** Why a waiting shell_poll stopped waiting and read its output. */
export type ShellPollWaitEnd =
  /** The process reached a final state. */
  | "exited"
  /** An interactive run (stdin still open) printed past the poll's cursors; it may be prompting. */
  | "output"
  /** The session has input for the next step: a steering message, Stop, Force or a finished child. */
  | "input"
  /** The wait elapsed while the process kept running. */
  | "timeout";

/** What the agent driver tells the gateway about a waiting shell_poll, or a
 * shell_cancel waiting for its process to end. */
export interface ShellPollWaitOptions {
  /** Fires when the session has input for the next model step. It only ends
   * the wait early; it never interrupts an effect. */
  wake?: AbortSignal;
  /** What remains of the wait that all polls of the current model step share. */
  maxWaitMs?: number;
}
