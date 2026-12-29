/**
 * What the public site's texts say of prices and limits, made from the plan configuration that the plan picker and every
 * account's limits come from: no figure of a plan is typed in a text. The plans' cards are src/landing/pricing.ts.
 */
import { formatUsd, FREE_PLAN, FREE_TEAM_SHARED_SESSIONS, TEAM_PLAN } from "../../shared/billing-plans";

/** The figures the texts name in braces (`{team price}`), and whether plans are sold here at all. */
export type SiteFigures = { billing: boolean; values: Readonly<Record<string, string>> };

/** "10 GB", "1 GB": a limit's size in the words people use. The limits count in binary (10 GiB), so each holds a little
 * more than it says. */
export function formatSize(bytes: number): string {
  const gigabytes = bytes / 1024 ** 3;
  return gigabytes >= 1 ? `${Number.isInteger(gigabytes) ? gigabytes : gigabytes.toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

export const siteFigures = (hosted: object | null): SiteFigures => ({
  billing: hosted !== null,
  values: {
    "free chats": String(FREE_TEAM_SHARED_SESSIONS),
    "free agents": String(FREE_PLAN.limits.maxParallelRuns),
    "free storage": formatSize(FREE_PLAN.limits.workspaceMaxBytes ?? 0),
    "team price": `${formatUsd(TEAM_PLAN.seatPrices.month)} per person per month`,
  },
});
