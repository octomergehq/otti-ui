/**
 * The user change feed: what `/api/events/user` tells a signed-in client
 * about its catalog queries, and how the client reconciles it.
 *
 * The server derives every event from committed database rows (a pull-based
 * outbox). A *family* is one kind of catalog state (sessions, branches, ...);
 * a *scope* partitions it (usually a project id; "" for account-wide state).
 * Each (family, scope) has a content fingerprint and the client query keys
 * that read it. Revisions are database clock readings in microseconds taken by
 * the observing statement, so events from different streams, instances and
 * releases (blue and green share one database) are comparable.
 *
 * Events never carry data. A client invalidates the named queries and refetches
 * them, so the data it shows is always a snapshot read after the change. The
 * ledger below only decides *which* queries to refetch: it drops stale and
 * duplicate events and turns a reconnect's hello into exactly the scopes that
 * changed while the client was away.
 *
 * Compatibility: this file only adds event types. Clients ignore event types
 * and fields they do not know; servers keep the original typed events
 * (session_created, agent_running_updated, ...) for older consumers.
 */

export const CHANGE_FEED_PROTOCOL = 1;

/** A TanStack Query key prefix, e.g. ["getProjectChats", projectId]. */
export type ChangeFeedQueryKey = readonly string[];

/** One (family, scope) as observed at a revision. */
export type ChangeFeedEntry = { family: string; scope: string; fingerprint: string; keys: ChangeFeedQueryKey[] };

/** First event of every stream: the complete current state. */
export type ChangeFeedHelloEvent = { type: "hello"; protocol: number; revision: number; entries: ChangeFeedEntry[] };

/** A change since the previous observation of the same stream. `fingerprint:
 * null` means the scope no longer exists (a deleted project, the last chat of
 * a scope removed). `keys` is the union of every change's keys. */
export type ChangeFeedInvalidateEvent = {
  type: "invalidate";
  revision: number;
  keys: ChangeFeedQueryKey[];
  changes: Array<{ family: string; scope: string; fingerprint: string | null; keys: ChangeFeedQueryKey[] }>;
};

export type ChangeFeedEvent = ChangeFeedHelloEvent | ChangeFeedInvalidateEvent;

export const changeFeedEntryId = (family: string, scope: string) => `${family}\u0000${scope}`;

/** Deduplicates keys; a key that another key prefixes is kept (it is cheap and explicit). */
export function uniqueQueryKeys(keys: Iterable<ChangeFeedQueryKey>): ChangeFeedQueryKey[] {
  const seen = new Map<string, ChangeFeedQueryKey>();
  for (const key of keys) seen.set(JSON.stringify(key), key);
  return [...seen.values()];
}

const isKey = (value: unknown): value is ChangeFeedQueryKey => Array.isArray(value) && value.length > 0 && value.every((part) => typeof part === "string");
const isRevision = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;

/** Validates an untrusted event payload; returns null for anything else. */
export function parseChangeFeedEvent(value: unknown): ChangeFeedEvent | null {
  if (!value || typeof value !== "object") return null;
  const event = value as Record<string, unknown>;
  if (!isRevision(event.revision)) return null;
  const entry = (item: unknown, nullable: boolean) => {
    if (!item || typeof item !== "object") return false;
    const record = item as Record<string, unknown>;
    return (
      typeof record.family === "string" &&
      typeof record.scope === "string" &&
      (typeof record.fingerprint === "string" || (nullable && record.fingerprint === null)) &&
      Array.isArray(record.keys) &&
      record.keys.every(isKey)
    );
  };
  if (event.type === "hello" && typeof event.protocol === "number" && Array.isArray(event.entries) && event.entries.every((item) => entry(item, false)))
    return event as ChangeFeedHelloEvent;
  if (event.type === "invalidate" && Array.isArray(event.changes) && event.changes.every((item) => entry(item, true)) && Array.isArray(event.keys) && event.keys.every(isKey))
    return event as ChangeFeedInvalidateEvent;
  return null;
}

type LedgerEntry = { fingerprint: string | null; revision: number; keys: ChangeFeedQueryKey[] };

/**
 * Client reconciliation state: per (family, scope), the newest fingerprint the
 * client has acted on and its revision. Removed scopes stay as tombstones so a
 * delayed older event cannot resurrect them. An event older than the ledger's
 * revision for a scope, or an exact duplicate, changes nothing.
 */
export class ChangeFeedLedger {
  private readonly entries = new Map<string, LedgerEntry>();
  private seeded = false;

  /** A stream's first event. The first hello a client ever sees cannot be
   * compared with anything, so the caller refetches its visible queries. */
  hello(event: ChangeFeedHelloEvent): { initial: boolean; keys: ChangeFeedQueryKey[] } {
    const initial = !this.seeded;
    this.seeded = true;
    const keys: ChangeFeedQueryKey[] = [];
    const present = new Set<string>();
    for (const entry of event.entries) {
      const id = changeFeedEntryId(entry.family, entry.scope);
      present.add(id);
      const known = this.entries.get(id);
      if (known && known.revision > event.revision) continue;
      if (!initial && known?.fingerprint !== entry.fingerprint) keys.push(...entry.keys, ...(known?.keys ?? []));
      this.entries.set(id, { fingerprint: entry.fingerprint, revision: event.revision, keys: entry.keys });
    }
    for (const [id, known] of this.entries) {
      if (present.has(id) || known.revision > event.revision) continue;
      if (known.fingerprint !== null) keys.push(...known.keys);
      this.entries.set(id, { ...known, fingerprint: null, revision: event.revision });
    }
    return { initial, keys: uniqueQueryKeys(keys) };
  }

  /** Changes since the stream's previous observation. */
  invalidate(event: ChangeFeedInvalidateEvent): ChangeFeedQueryKey[] {
    const keys: ChangeFeedQueryKey[] = [];
    for (const change of event.changes) {
      const id = changeFeedEntryId(change.family, change.scope);
      const known = this.entries.get(id);
      if (known && (known.revision > event.revision || (known.revision === event.revision && known.fingerprint === change.fingerprint))) continue;
      if (known?.fingerprint !== change.fingerprint || !known) keys.push(...change.keys, ...(known?.keys ?? []));
      this.entries.set(id, { fingerprint: change.fingerprint, revision: event.revision, keys: change.keys.length ? change.keys : (known?.keys ?? []) });
    }
    return uniqueQueryKeys(keys);
  }

  /** The newest revision acted on for a scope (tests and diagnostics). */
  revision(family: string, scope: string): number | undefined {
    return this.entries.get(changeFeedEntryId(family, scope))?.revision;
  }

  /** The fingerprints of every live scope (tests and diagnostics). */
  snapshot(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [id, entry] of this.entries) if (entry.fingerprint !== null) result[id] = entry.fingerprint;
    return result;
  }
}
