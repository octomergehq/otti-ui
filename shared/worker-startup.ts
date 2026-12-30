import { z } from "zod";
import { WORKER_MINIMUM_BUN_TEXT } from "@ricsam/r5d-api/worker-state";

export const workerStartupSchema = z.object({
  state: z.enum(["initializing", "ready", "failed"]),
  code: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional(),
  /** What the worker says of a failed start beyond its code: a
   * message it wrote itself (a workspace lock's holder and what to do about
   * it), or the call and path of a file system error. */
  detail: z.string().max(1000).optional(),
}).strict();
export function workerStartup(metadata: Record<string, unknown>) {
  return workerStartupSchema.safeParse(metadata.startup).data ?? null;
}
/** A failed start's code when the worker runs on a Bun older than it needs
 * (r5d-worker's bun-version.ts). */
export const BUN_TOO_OLD_STARTUP_CODE = "bun_too_old";
export function workerStartupMessage(metadata: Record<string, unknown>): string | null {
  const startup = workerStartup(metadata);
  if (startup?.state === "initializing") return "Worker is initializing its retained workspace and receipts. Actions wait until startup completes.";
  if (startup?.state !== "failed") return null;
  // The worker's own words name the process, the path and what to do.
  if (startup.code === "authority_busy")
    return startup.detail
      ? `Worker did not start: ${startup.detail} It tries again by itself.`
      : "Worker did not start: another worker process holds its workspace lock (it runs with the same --root and label). Stop one of the two; this one tries again by itself.";
  // A program has a file of the worker's deleted folder open (r5d-worker's deleted-root.ts).
  if (startup.code === "worker_folder_in_use" && startup.detail) return `Worker did not start: ${startup.detail}`;
  if (startup.code === "workspace_lock_unverified")
    return startup.detail
      ? `Worker did not start: ${startup.detail}`
      : "Worker did not start: its workspace lock cannot tell whether the worker that took it still runs. If no other worker process runs with this worker's --root and label, start it once with --archive-workspace-lock, or start it from a terminal, which asks.";
  // A Bun older than the worker's minimum: its words name the Bun, where it
  // runs from and what to do (r5d-worker's bun-version.ts).
  if (startup.code === BUN_TOO_OLD_STARTUP_CODE)
    return startup.detail
      ? `Worker did not start: ${startup.detail}`
      : `Worker did not start: it runs on a Bun older than ${WORKER_MINIMUM_BUN_TEXT}, which it needs. Upgrade Bun on its machine, then start the worker again.`;
  return `Worker initialization failed (${startup.code ?? "initialization_failed"}${startup.detail ? `: ${startup.detail}` : ""}). It tries again by itself; its log has the details.`;
}
export function workerIsReady(metadata: Record<string, unknown>) {
  // A still-running release predating startup reporting remains available during promotion.
  return !("startup" in metadata) || workerStartup(metadata)?.state === "ready";
}
