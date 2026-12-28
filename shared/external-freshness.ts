/**
 * Freshness of external state (GitHub data, personal workers and browsers).
 *
 * Liveness is always derived from timestamps at read time; it is never stored.
 */
import { BROWSER_ACTION_DEADLINE_MS } from "@ricsam/r5d-api/browser-action-policy";

export type BrowserActionProgress = { oldestInFlight: { id: string; action: string; startedAt: string; ageMs: number } | null; lastCompletedAt: string | null };

/** Client monotonic age is authoritative; age it by elapsed server time since
 * heartbeat rather than comparing clocks on different machines. */
export function browserActionProgress(metadata: Record<string, unknown> | undefined, heartbeatAt: string | null | undefined, now: number): BrowserActionProgress | null {
  const value = metadata?.actionProgress as any;
  if (!value || typeof value !== "object") return null;
  const item = value.oldestInFlight;
  const lastCompletedAt = typeof value.lastCompletedAt === "string" && Number.isFinite(Date.parse(value.lastCompletedAt)) ? value.lastCompletedAt : null;
  if (item === null) return { oldestInFlight: null, lastCompletedAt };
  if (!item || typeof item.id !== "string" || typeof item.action !== "string" || typeof item.startedAt !== "string" || !Number.isFinite(Date.parse(item.startedAt)) || !Number.isFinite(item.ageMs) || item.ageMs < 0) return null;
  const heartbeat = heartbeatAt ? Date.parse(heartbeatAt) : NaN;
  return { oldestInFlight: { id: item.id, action: item.action, startedAt: item.startedAt, ageMs: item.ageMs + (Number.isFinite(heartbeat) ? Math.max(0, now-heartbeat) : 0) }, lastCompletedAt };
}

export type ResourceLiveness = "connected" | "stale" | "disconnected";

/** A heartbeat the relay records ends the resource's lease this much later:
 * `expires_at` is always `heartbeat_at` plus 45 s. */
export const RESOURCE_LEASE_MS = 45_000;
/**
 * The relay records a client's heartbeat (`heartbeat_at`, and with it
 * `expires_at`) once the last recorded one is this old, so when 25 of its 45 s
 * remain, and with every change of what the client reports. Polls in between
 * write nothing, so a healthy client's heartbeat is up to this old.
 */
export const RESOURCE_HEARTBEAT_INTERVAL_MS = 20_000;
/**
 * A healthy r5d-worker polls again 250 ms after each answer, which the server
 * holds for at most a few seconds while it has nothing to say; its longest
 * healthy gap is one poll timeout (10 s) plus the 250 ms retry delay. A healthy
 * r5d-browser polls alike and heartbeats at least every 10 s while a long action
 * runs. Its recorded heartbeat is therefore at most about 30 s old: the 20 s
 * recording interval plus that gap. Stale starts 5 s later, 10 s before the
 * lease expires at 45 s.
 */
export const RESOURCE_STALE_AFTER_MS = 35_000;

/** A worker or remote that `resourceLiveness` calls stale, in the words the
 * manual and Settings use ("Not responding"), for refusals: what it says is
 * true whenever the resource is stale. */
export function notRespondingText(name: string): string {
  return `${name} is not responding: its last recorded check-in is over ${RESOURCE_STALE_AFTER_MS / 1000} seconds old`;
}

const severity: Record<ResourceLiveness, number> = { connected: 0, stale: 1, disconnected: 2 };

/** Tri-state liveness at `now` (milliseconds on the server clock). */
export function resourceLiveness(
  resource: { heartbeatAt?: string | null; expiresAt?: string | null; revoked?: boolean; actionProgress?: BrowserActionProgress | null },
  now: number,
): ResourceLiveness {
  const expiresAt = resource.expiresAt ? Date.parse(resource.expiresAt) : Number.NaN;
  if (resource.revoked || !Number.isFinite(expiresAt) || expiresAt <= now) return "disconnected";
  if (resource.actionProgress?.oldestInFlight && resource.actionProgress.oldestInFlight.ageMs >= BROWSER_ACTION_DEADLINE_MS) return "stale";
  const heartbeatAt = resource.heartbeatAt ? Date.parse(resource.heartbeatAt) : Number.NaN;
  return Number.isFinite(heartbeatAt) && now - heartbeatAt <= RESOURCE_STALE_AFTER_MS ? "connected" : "stale";
}

/** Without new evidence a resource can only age, so keep the less healthy state. */
export function worseLiveness(left: ResourceLiveness, right: ResourceLiveness): ResourceLiveness {
  return severity[left] >= severity[right] ? left : right;
}

/**
 * Client view of a worker or browser between polls: the server's read-time
 * verdict, aged by the same thresholds at the estimated server clock. Responses
 * from older servers carry only `live`.
 */
export function observedLiveness(
  resource: { live: boolean; liveness?: ResourceLiveness; heartbeatAt?: string | null; expiresAt?: string | null },
  serverNow: number,
): ResourceLiveness {
  if (!resource.liveness) return resource.live ? "connected" : "disconnected";
  return worseLiveness(resource.liveness, resourceLiveness(resource, serverNow));
}

/**
 * Estimate the server clock from a response's `serverTime`, received at the
 * client time `receivedAt`, so relative ages do not depend on the client clock.
 */
export function estimatedServerNow(serverTime: string | null | undefined, receivedAt: number | null | undefined, clientNow: number): number {
  const server = serverTime ? Date.parse(serverTime) : Number.NaN;
  if (!Number.isFinite(server) || !receivedAt) return clientNow;
  return server + Math.max(0, clientNow - receivedAt);
}

/**
 * How far past a read of the account's workers or browsers the client ages it
 * while no later read failed: as long as an open page waits at most before it
 * reads them again. A read that is older only because the page did not read
 * again (a hidden tab, a page Chrome throttled or froze, a cached read a view
 * shows again when it mounts) says nothing new about the machine, so it keeps
 * the state it read rather than ageing into "disconnected"; the views read
 * again whenever they show (`browserPolling`, and for workers
 * `src/api/client.ts`).
 */
export const MACHINE_READ_AGING_MS = 10_000;

/** When the account's workers or browsers were read, and when a read of them
 * last failed (0: never), as the query that reads them says. */
export type MachineRead = { dataUpdatedAt: number; errorUpdatedAt: number };

/**
 * The server clock to judge a read of the account's workers or browsers at:
 * `estimatedServerNow`, running at most `MACHINE_READ_AGING_MS` past the read,
 * unless a read since it failed: a failing poll ages its last read as before,
 * so it can't keep showing a machine as connected.
 */
export function machineReadNow(serverTime: string | null | undefined, read: MachineRead, clientNow = Date.now()): number {
  const { dataUpdatedAt: receivedAt, errorUpdatedAt: failedAt } = read;
  if (!receivedAt) return estimatedServerNow(serverTime, receivedAt, clientNow);
  return estimatedServerNow(serverTime, receivedAt, failedAt > receivedAt ? clientNow : Math.min(clientNow, receivedAt + MACHINE_READ_AGING_MS));
}

/**
 * A browser whose lease ended this recently shows as reconnecting rather than
 * disconnected: a restart that outlasts its lease (an update, Chrome
 * starting again, a network gap, a computer waking up) is usually back well
 * within it. It shows as disconnected only after this; browser tools refuse
 * it from the lease's end either way.
 */
export const BROWSER_RECONNECT_GRACE_MS = 60_000;

/** Whether a browser that is disconnected at `now` (server clock) lost its
 * lease less than `BROWSER_RECONNECT_GRACE_MS` ago. A disconnected browser
 * whose lease has not ended was revoked: that is no reconnect. */
export function browserReconnecting(resource: { expiresAt?: string | null }, now: number): boolean {
  const expiresAt = resource.expiresAt ? Date.parse(resource.expiresAt) : Number.NaN;
  return Number.isFinite(expiresAt) && expiresAt <= now && now - expiresAt < BROWSER_RECONNECT_GRACE_MS;
}

/** Age of observed data, such as "20 s ago". */
export function formatAge(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  if (seconds < 5) return "just now";
  if (seconds < 60) return `${seconds} s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** "last seen 40 s ago" for a heartbeat timestamp, or null when never seen. */
export function lastSeenText(heartbeatAt: string | null | undefined, now: number): string | null {
  const seen = heartbeatAt ? Date.parse(heartbeatAt) : Number.NaN;
  return Number.isFinite(seen) ? `last seen ${formatAge(now - seen)}` : null;
}
