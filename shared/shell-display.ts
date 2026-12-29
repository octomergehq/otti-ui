/** Keep identity visible without displaying only the runtime namespace. A run
 * on a remote (`remote:<label>:<operationId>`) keeps its remote's label:
 * `gpu-box:1c1b66e7`. */
export function shortShellRunId(runId: string): string {
  const remote = /^remote:([A-Za-z0-9][A-Za-z0-9_.-]{0,62}):(.+)$/.exec(runId);
  if (remote) return `${remote[1]}:${shortShellRunId(remote[2]!.replace(/^agent:/, ""))}`;
  return runId.replace(/^shell:agent:/, "").replace(/^shell:/, "").slice(0, 8);
}
/** The remote a shell run ran on, from its run id. */
export function shellRunRemote(runId: unknown): string | undefined {
  return typeof runId === "string" ? /^remote:([A-Za-z0-9][A-Za-z0-9_.-]{0,62}):/.exec(runId)?.[1] : undefined;
}
export function shellResultFailed(result: { status?: string; exitCode?: number | null; outOfMemory?: boolean }): boolean {
  return result.status === "failed" || result.outOfMemory === true || (typeof result.exitCode === "number" && result.exitCode !== 0);
}
