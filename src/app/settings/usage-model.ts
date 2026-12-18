/**
 * Settings → Usage: how the page and the Settings index word what the
 * account holds and runs against its limits. Pure
 * formatting: nothing here reads from the server.
 *
 * One storage limit: where
 * the account's workspace and conversations share its storage
 * (`usage.storage.shared`), the storage is its bytes limit, warned of from 80%
 * as the workspace's own limits are; the workspace's own meters are its files
 * and checkouts.
 *
 * Distinct content: once storage has measured
 * the account (`workspace.measured`), its limits count each file once, however
 * many branches hold it, and a branch counts what only it holds (`own`); the
 * archive quota counts what only archived branches keep. Until then, and from
 * an older server, everything counts by path and the page words it as before.
 * How files count is worded once, for the web app and the CLI:
 * packages/r5d-api/src/workspace-counting.ts.
 */
import type { ProjectUsageView, StorageView, UsageView } from "../../../contract";

/** At least this share of a limit in use is shown as close to it. */
export const NEAR_LIMIT_PERCENT = 80;

/** `full`: the limit is reached (growth past it is refused, or a new agent waits). */
export type UsageTone = "normal" | "near" | "full";

/**
 * The share of `limit` that `used` takes, in whole percent, rounded down so a
 * limit never reads as reached before it is: above 100 past a limit that
 * shrank below what the account holds. A limit of 0 is reached at once.
 */
export function usagePercent(used: number, limit: number): number {
  if (limit <= 0) return 100;
  return Math.floor((used / limit) * 100);
}

/** "69%", or "<1%" for a little that rounds down to nothing. */
export function percentText(used: number, limit: number): string {
  const percent = usagePercent(used, limit);
  return used > 0 && percent === 0 ? "<1%" : `${percent}%`;
}

export function usageTone(used: number, limit: number): UsageTone {
  const percent = usagePercent(used, limit);
  return percent >= 100 ? "full" : percent >= NEAR_LIMIT_PERCENT ? "near" : "normal";
}

/** The shared storage's tone, `normal` where the workspace holds it alone (its own meter says it). At `full` agents
 * take no new work, as the run gate refuses them (`storage_full`). */
export const storageTone = (storage: StorageView): UsageTone => (storage.shared ? usageTone(storage.usedBytes, storage.limitBytes) : "normal");

/** "1,234,567": counts as the page shows them. */
export const formatCount = (count: number) => count.toLocaleString();

/** Where a limit comes from, as a meter names it: the account's plan (whose
 * limits are the installation's defaults unless it names its own), an
 * administrator, or the installation's default. */
export function limitSourceLabel(source: UsageView["archive"]["source"], plan: UsageView["plan"]): string {
  if (source === "admin") return "Set by an administrator";
  if (plan) return `${plan.name} plan`;
  return source === "plan" ? "Your plan" : "Default";
}

/** The workspace's fullest limit: the one the account reaches first. `bytes` false leaves its bytes out: where they
 * are the shared storage's, the storage's own warning says it. */
export function workspaceFullest(workspace: UsageView["workspace"], { bytes = true }: { bytes?: boolean } = {}): { used: number; limit: number; label: "files" | "storage" | "checkouts" } {
  const candidates = [
    { used: workspace.files, limit: workspace.limits.files, label: "files" as const },
    ...(bytes ? [{ used: workspace.bytes, limit: workspace.limits.bytes, label: "storage" as const }] : []),
    { used: workspace.checkouts, limit: workspace.limits.checkouts, label: "checkouts" as const },
  ];
  return candidates.reduce((fullest, candidate) => (usagePercent(candidate.used, candidate.limit) > usagePercent(fullest.used, fullest.limit) ? candidate : fullest));
}

/** The Settings index's line for Usage: "69% of files · 22% of storage", in the tone of the fuller one. Storage is
 * what counts toward it: the workspace and, where they share it, the conversations. */
export function usageIndexStatus(usage: UsageView): { text: string; tone: "muted" | "warn" | "error" } {
  const { workspace, storage } = usage;
  const shared = storage.shared;
  const fullest = workspaceFullest(workspace, { bytes: !shared });
  const tones = [usageTone(fullest.used, fullest.limit), storageTone(storage)];
  const tone = tones.includes("full") ? "full" : tones.includes("near") ? "near" : "normal";
  const parts = [
    `${percentText(workspace.files, workspace.limits.files)} of files`,
    shared ? `${percentText(storage.usedBytes, storage.limitBytes)} of storage` : `${percentText(workspace.bytes, workspace.limits.bytes)} of storage`,
  ];
  if (fullest.label === "checkouts" && usageTone(fullest.used, fullest.limit) !== "normal") parts.push(`${percentText(workspace.checkouts, workspace.limits.checkouts)} of checkouts`);
  return { text: parts.join(" · "), tone: tone === "full" ? "error" : tone === "near" ? "warn" : "muted" };
}

/** Whether the workspace's limits count each file once: storage has measured the account. Until then, and
 * from an older server, they count every path. */
export const countedOnce = (workspace: UsageView["workspace"]): boolean => workspace.measured === true;

type Totals = { files: number; bytes: number };

/** What every branch's copy comes to (`byPath`) beside what a limit counts each file once, where it is more: the
 * context the page shows under the numbers. Null where nothing is counted once, or nothing is shared. */
export function everyCopy(counted: Totals, byPath: Totals | undefined, once: boolean): Totals | null {
  if (!once || !byPath) return null;
  return byPath.files !== counted.files || byPath.bytes !== counted.bytes ? byPath : null;
}

type BranchUsage = ProjectUsageView["branches"][number];
/** A branch's row: what it counts toward the limits (`counted`), and its checkout by path where that differs
 * (`checkout`, shown under its name). */
export type BranchUsageRow = BranchUsage & { counted: { files: number | null; bytes: number | null }; checkout: Totals | null };

/**
 * A project's branches as its rows show them. Where storage measures what each branch alone holds (`own`),
 * each row counts what it adds to the workspace's limits (its `own`: what removing or archiving it frees),
 * largest first, with its checkout by path under its name; a branch without its own holds no checkout yet. Else
 * (`adds` false) each row counts its checkout by path, in the server's order.
 */
export function branchUsageRows(branches: readonly BranchUsage[]): { adds: boolean; rows: BranchUsageRow[] } {
  const adds = branches.some((branch) => branch.own);
  const rows = branches.map((branch): BranchUsageRow => {
    const added = adds ? (branch.own ?? null) : null;
    const checkout = added && branch.files !== null && branch.bytes !== null && (branch.files !== added.files || branch.bytes !== added.bytes) ? { files: branch.files, bytes: branch.bytes } : null;
    return { ...branch, counted: added ?? { files: branch.files, bytes: branch.bytes }, checkout };
  });
  if (!adds) return { adds, rows };
  // Largest first (unknown sizes last), then by name, as the server orders its totals.
  rows.sort((left, right) =>
    (right.counted.bytes ?? -1) - (left.counted.bytes ?? -1) || (right.counted.files ?? -1) - (left.counted.files ?? -1) || left.branchName.localeCompare(right.branchName));
  return { adds, rows };
}
