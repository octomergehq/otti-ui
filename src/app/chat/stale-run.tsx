/**
 * Commands whose worker isn't reporting now (it is disconnected, restarting or not responding). The lists still hold
 * them, as that worker last reported them, but they may have ended since: every view says when that report was instead
 * of showing them as running, doesn't count them among what runs, and offers no Stop, which couldn't reach them.
 */
import { TONE } from "@/app/sidebar/tones";
import { cn } from "@/lib/utils";
import { formatAge, useNow } from "./chat-sidebar/commands/time";
import type { ActiveProcessRun } from "./running-processes-banner";
import { isActiveProcessStatus } from "./use-process-run-output";

type ReportedRun = Pick<ActiveProcessRun, "status" | "stale" | "observedAt" | "workerLabel">;

/** Whether a command is known only as its worker last reported it. How an ended command ended stays true, whatever its
 * worker does. */
export function isStaleRun(run: Pick<ActiveProcessRun, "status" | "stale">): boolean {
  return run.stale === true && isActiveProcessStatus(run.status);
}

/** Why a stale command can't be stopped now, in Stop's place; null for any other. */
export function staleStopHint(run: ReportedRun): string | null {
  return isStaleRun(run) ? `${run.workerLabel ?? "Its worker"} isn't reporting: this command can be stopped once it does` : null;
}

/** How many of a list's commands are stale, in words, beside how many run; null for none. */
export function staleRunsText(runs: readonly ReportedRun[]): string | null {
  const stale = runs.filter(isStaleRun);
  if (!stale.length) return null;
  return `${stale.length} on ${new Set(stale.map((run) => run.workerLabel)).size === 1 ? "a worker that isn't reporting" : "workers that aren't reporting"}`;
}

/** A stale command's state in place of "Running" and how long it has run: `Last reported running 2m ago`; `short` leaves
 * the state out where there is little room. */
export function LastReported({ run, short = false, className }: { run: ReportedRun; short?: boolean; className?: string }) {
  const now = useNow(10_000);
  const age = formatAge(run.observedAt ?? undefined, now);
  const state = short ? "" : run.status === "unresolved" ? " with its stop unconfirmed" : ` ${run.status}`;
  const at = run.observedAt ? new Date(run.observedAt) : null;
  return (
    <span
      className={cn(TONE.warn, className)}
      title={`${run.workerLabel ?? "Its worker"} isn't reporting. This is how the command stood when it last did${at && Number.isFinite(at.getTime()) ? `, ${at.toLocaleString()}` : ""}; it may have ended since.`}
    >
      Last reported{state}
      {age ? ` ${age}` : ""}
    </span>
  );
}
