/**
 * Last use of r5dctl devices and API keys: lists sort by it, and badge
 * the entries nobody used, or nobody used lately, so Revoke unused can clear
 * the ones nothing used for `STALE_AFTER_DAYS` days.
 */
import { formatDateTime, formatRelativeTime, StatusBadge } from "../settings-ui";

/** An entry is stale once nothing used it for this many days. */
export const STALE_AFTER_DAYS = 30;
const STALE_AFTER_MS = STALE_AFTER_DAYS * 24 * 60 * 60 * 1000;

export type UsedCredential = { id: string; createdAt: string; lastUsedAt: string | null };
export type CredentialUsage = "never" | "stale" | "recent";

const timeOf = (value: string | null) => {
  const time = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(time) ? time : null;
};

export function credentialUsage(item: UsedCredential, now = Date.now()): CredentialUsage {
  const lastUsed = timeOf(item.lastUsedAt);
  if (lastUsed === null) return "never";
  return now - lastUsed > STALE_AFTER_MS ? "stale" : "recent";
}

/**
 * Nothing used it in the last `STALE_AFTER_DAYS` days. A never-used entry
 * counts from its creation, so a key created today for a script not yet
 * deployed is not offered for revocation.
 */
export function isUnusedCredential(item: UsedCredential, now = Date.now()): boolean {
  const since = timeOf(item.lastUsedAt) ?? timeOf(item.createdAt);
  return since !== null && now - since > STALE_AFTER_MS;
}

/** Most recently used first; never-used entries last, newest first. */
export function sortByLastUse<T extends UsedCredential>(items: readonly T[]): T[] {
  return [...items].sort((first, second) => {
    const a = timeOf(first.lastUsedAt);
    const b = timeOf(second.lastUsedAt);
    if (a !== null && b !== null) return b - a;
    if (a !== null) return -1;
    if (b !== null) return 1;
    return (timeOf(second.createdAt) ?? 0) - (timeOf(first.createdAt) ?? 0);
  });
}

/** "Oct 2", with the year when it is not this year. */
export function formatShortDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const thisYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(thisYear ? {} : { year: "numeric" }) });
}

/** "Never used" or "Not used in 30+ days"; nothing for an entry used lately. */
export function CredentialUsageBadge({ item, createdVerb, now }: { item: UsedCredential; createdVerb: string; now: number }) {
  const usage = credentialUsage(item, now);
  if (usage === "never") {
    return (
      <StatusBadge tone="muted" title={`Not used since it was ${createdVerb} ${formatDateTime(item.createdAt)}`}>
        Never used
      </StatusBadge>
    );
  }
  if (usage === "stale") {
    return (
      <StatusBadge tone="warn" title={`Last used ${formatDateTime(item.lastUsedAt)}: not used in the last ${STALE_AFTER_DAYS} days`}>
        Not used in {STALE_AFTER_DAYS}+ days
      </StatusBadge>
    );
  }
  return null;
}

/** "Last used 3 days ago · authorized Oct 2", with full times as titles. */
export function CredentialUsageSummary({ item, createdVerb, now }: { item: UsedCredential; createdVerb: string; now: number }) {
  const lastUsed = item.lastUsedAt ? formatRelativeTime(item.lastUsedAt, now) : null;
  const created = `${createdVerb} ${formatShortDate(item.createdAt)}`;
  return (
    <>
      {lastUsed ? (
        <>
          <span title={formatDateTime(item.lastUsedAt)}>Last used {lastUsed}</span>
          {" · "}
        </>
      ) : null}
      <span title={formatDateTime(item.createdAt)}>{lastUsed ? created : created.charAt(0).toUpperCase() + created.slice(1)}</span>
    </>
  );
}
