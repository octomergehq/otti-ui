/**
 * The browser side of the revisioned user change feed, independent of
 * React so tests can drive it with a fake EventSource and fake timers.
 *
 * One EventSource follows `/api/events/user`. Every server stream opens with
 * `hello` (the current fingerprint of every family and scope) and then sends
 * `invalidate` events naming the query keys whose data changed. The shared
 * ChangeFeedLedger drops stale and duplicate events and turns each reconnect's
 * hello into exactly the keys that changed while the client was away; this
 * module only decides *when* to connect and *what* to invalidate. Invalidated
 * queries are refetched by TanStack Query, so the data shown is always read
 * after the change.
 *
 * Transport health is not data freshness: `connectionState` only says whether
 * the stream is up. While the feed is unavailable (stream down, stalled, or an
 * older server that sends no hello), every catalog query is refreshed on a slow
 * fallback cadence, which bounds staleness.
 */
import { ChangeFeedLedger, parseChangeFeedEvent, uniqueQueryKeys, type ChangeFeedQueryKey } from "../../shared/change-feed";

export type UserEventsConnectionState = "connecting" | "connected" | "disconnected";

export const USER_EVENTS_URL = "/api/events/user?legacy=0";

/** Catalog and operation query families the feed invalidates. A client's
 * first hello, and the fallback while the feed is unavailable, refresh all of
 * them. Process inventories are excluded: they inspect live workers and keep
 * their own slow poll. */
export const CATALOG_QUERY_FAMILIES = [
  "getRecentChats",
  "getProjects",
  "getProject",
  "getProjectChats",
  "getProjectBranches",
  // The heads the Git page's History and Compare are read at.
  "getProjectBranchHeads",
  "getProjectRepoConnection",
  "getWorkspaceSessions",
  "getWorkspaceRemediationStatus",
  // The plan a chat shows: the synchronized copy, read at the workspace head.
  "getSessionPlan",
  // Backend-owned operations.
  "getProjectBranchRepositoryGitOperations",
  "getUserWorkerOperations",
  // Workers switching releases; reads resource rows, not the workers.
  "getUserWorkers",
  // The server's maintenance pauses.
  "getMaintenanceStatus",
  // Shares of the user's work with teams.
  "listOwnShares",
  "listShares",
  // The chats that need the user.
  "getNeedsYou",
  // The requests that wait for the account's owner.
  "listApprovals",
  // What the model menus offer and Settings → Models lists, Your agents' included.
  "getModelProviders",
  "getAiProviderSettings",
  "getOpenLlmRouter",
  "getProjectAiProviderOverride",
  "getBranchAiProviderOverride",
  // The secrets and variables of an account and of a project.
  "getAccountWorkspaceSettings",
  "getEnv",
  // The sidebar's folders, and the account's settings with its sections, pins and orders.
  "r5dctlFoldersList",
  "getSettings",
] as const;
const ALL_CATALOG_KEYS: ChangeFeedQueryKey[] = CATALOG_QUERY_FAMILIES.map((family) => [family]);

/** Events of servers that predate the change feed (they ignore `legacy=0`). */
const LEGACY_EVENTS = ["session_created", "session_deleted", "chat_names_updated", "agent_running_updated"] as const;

/** The part of EventSource this module uses. */
export interface EventSourceLike {
  readonly readyState: number;
  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void;
  close(): void;
}
const EVENT_SOURCE_CLOSED = 2;

export type SubscriptionClock = {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};
const systemClock: SubscriptionClock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export type UserEventsSubscriptionOptions = {
  createEventSource: (url: string) => EventSourceLike;
  /** Invalidate queries whose key starts with each key (TanStack prefix match). */
  invalidate: (keys: ChangeFeedQueryKey[]) => void;
  onStateChange?: (state: UserEventsConnectionState) => void;
  clock?: SubscriptionClock;
  url?: string;
  /** While the feed is unavailable, refresh every catalog query this often. */
  fallbackPollMs?: number;
  /** A stream that delivers nothing, not even a heartbeat (5 s), for this long is dead. */
  stallMs?: number;
  /** Focus and visibility reconnect when the stream has been quiet this long. */
  resyncQuietMs?: number;
  /** A hidden tab closes its stream after this long; showing it again reconnects. */
  hiddenPauseMs?: number;
  /** Reconnect backoff for streams the browser gave up on (HTTP errors). */
  reconnectMinMs?: number;
  reconnectMaxMs?: number;
  /** Health check cadence. */
  tickMs?: number;
};

/** Keys an original typed event invalidates (servers without the feed). */
function legacyKeys(data: unknown): ChangeFeedQueryKey[] {
  const target = (data as { target?: { type?: string; projectId?: unknown } } | null)?.target;
  if (target?.type === "project" && typeof target.projectId === "string")
    return [["getProjectChats", target.projectId], ["getProject", target.projectId], ["getProjects"], ["getRecentChats"]];
  return [["getWorkspaceSessions"], ["getRecentChats"]];
}

function parseData(event: { data?: unknown }): unknown {
  if (typeof event.data !== "string") return null;
  try {
    return JSON.parse(event.data);
  } catch {
    return null;
  }
}

export class UserEventsSubscription {
  private readonly clock: SubscriptionClock;
  private readonly settings: Required<Omit<UserEventsSubscriptionOptions, "createEventSource" | "invalidate" | "onStateChange" | "clock">>;
  readonly ledger = new ChangeFeedLedger();
  private source: EventSourceLike | null = null;
  private generation = 0;
  private stopped = true;
  private paused = false;
  private hidden = false;
  private state: UserEventsConnectionState = "disconnected";
  /** The current server stream sent a hello (it speaks the change feed). */
  private helloOnStream = false;
  private lastActivityAt = 0;
  private unhealthySince: number | null = null;
  private lastFallbackAt = Number.NEGATIVE_INFINITY;
  private backoffMs: number;
  private tickTimer: unknown;
  private reconnectTimer: unknown;
  private hiddenTimer: unknown;

  constructor(private readonly options: UserEventsSubscriptionOptions) {
    this.clock = options.clock ?? systemClock;
    this.settings = {
      url: options.url ?? USER_EVENTS_URL,
      fallbackPollMs: options.fallbackPollMs ?? 30_000,
      stallMs: options.stallMs ?? 40_000,
      resyncQuietMs: options.resyncQuietMs ?? 10_000,
      hiddenPauseMs: options.hiddenPauseMs ?? 5 * 60_000,
      reconnectMinMs: options.reconnectMinMs ?? 1_000,
      reconnectMaxMs: options.reconnectMaxMs ?? 30_000,
      tickMs: options.tickMs ?? 5_000,
    };
    this.backoffMs = this.settings.reconnectMinMs;
  }

  get connectionState(): UserEventsConnectionState {
    return this.state;
  }

  /** True while a live stream from a server that speaks the feed is delivering. */
  get feedHealthy(): boolean {
    return !this.paused && this.source !== null && this.helloOnStream && this.state === "connected" && this.clock.now() - this.lastActivityAt <= this.settings.stallMs;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.open();
    this.scheduleTick();
  }

  stop(): void {
    this.stopped = true;
    this.closeSource();
    for (const timer of [this.tickTimer, this.reconnectTimer, this.hiddenTimer]) if (timer !== undefined) this.clock.clearTimeout(timer);
    this.tickTimer = this.reconnectTimer = this.hiddenTimer = undefined;
  }

  /**
   * Reconcile now. `manual` and `online` always open a new stream (its hello
   * names what changed meanwhile); `focus` and `visible` do so only when the
   * stream has been quiet longer than the heartbeat cadence allows, e.g. after
   * the device slept or the browser froze the tab.
   */
  resync(reason: "manual" | "online" | "focus" | "visible"): void {
    if (this.stopped) return;
    if (this.paused) return this.resume();
    const quiet = this.clock.now() - this.lastActivityAt > this.settings.resyncQuietMs;
    if (reason === "manual" || reason === "online" || !this.source || quiet) {
      this.backoffMs = this.settings.reconnectMinMs;
      this.open();
    }
  }

  /** Page visibility: hidden tabs stop observing after a grace period. */
  setVisible(visible: boolean): void {
    if (this.stopped) return;
    this.hidden = !visible;
    if (this.hiddenTimer !== undefined) this.clock.clearTimeout(this.hiddenTimer);
    this.hiddenTimer = undefined;
    if (visible) return this.resync("visible");
    this.hiddenTimer = this.clock.setTimeout(() => {
      this.hiddenTimer = undefined;
      if (this.stopped || !this.hidden) return;
      this.paused = true;
      this.closeSource();
      this.setState("disconnected");
    }, this.settings.hiddenPauseMs);
  }

  private resume() {
    this.paused = false;
    this.backoffMs = this.settings.reconnectMinMs;
    this.open();
  }

  private setState(state: UserEventsConnectionState) {
    if (this.state === state) return;
    this.state = state;
    this.options.onStateChange?.(state);
  }

  private invalidate(keys: ChangeFeedQueryKey[]) {
    const unique = uniqueQueryKeys(keys);
    if (unique.length) this.options.invalidate(unique);
  }

  private markUnhealthy() {
    this.unhealthySince ??= this.clock.now();
  }

  private closeSource() {
    if (this.reconnectTimer !== undefined) this.clock.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.generation++;
    this.source?.close();
    this.source = null;
    this.helloOnStream = false;
  }

  private open() {
    this.closeSource();
    const generation = this.generation;
    const current = () => !this.stopped && generation === this.generation;
    const source = this.options.createEventSource(this.settings.url);
    this.source = source;
    this.lastActivityAt = this.clock.now();
    this.markUnhealthy();
    this.setState("connecting");
    const activity = () => {
      this.lastActivityAt = this.clock.now();
      this.setState("connected");
    };
    source.addEventListener("open", () => current() && activity());
    source.addEventListener("heartbeat", () => current() && activity());
    source.addEventListener("hello", (message) => {
      if (!current()) return;
      const event = parseChangeFeedEvent(parseData(message));
      if (event?.type !== "hello") return;
      activity();
      this.helloOnStream = true;
      this.unhealthySince = null;
      this.backoffMs = this.settings.reconnectMinMs;
      const { initial, keys } = this.ledger.hello(event);
      // The first hello has no baseline: queries fetched before it may predate
      // its observation, so every catalog query is read again once.
      this.invalidate(initial ? ALL_CATALOG_KEYS : keys);
    });
    source.addEventListener("invalidate", (message) => {
      if (!current()) return;
      const event = parseChangeFeedEvent(parseData(message));
      if (event?.type !== "invalidate") return;
      activity();
      this.invalidate(this.ledger.invalidate(event));
    });
    for (const type of LEGACY_EVENTS)
      source.addEventListener(type, (message) => {
        // A server that speaks the feed never needs these; an older one does.
        if (!current() || this.helloOnStream) return;
        activity();
        this.invalidate(legacyKeys(parseData(message)));
      });
    source.addEventListener("error", () => {
      if (!current()) return;
      // The server ends every stream after its bounded lifetime; the browser
      // reconnects by itself (readyState CONNECTING) and the next hello
      // reconciles. A stream the browser gave up on is reopened with backoff.
      this.helloOnStream = false;
      this.markUnhealthy();
      if (source.readyState === EVENT_SOURCE_CLOSED) {
        this.source = null;
        this.setState("disconnected");
        this.scheduleReconnect();
      } else this.setState("connecting");
    });
  }

  private scheduleReconnect() {
    if (this.stopped || this.paused) return;
    const delay = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, this.settings.reconnectMaxMs);
    this.reconnectTimer = this.clock.setTimeout(() => {
      this.reconnectTimer = undefined;
      if (!this.stopped && !this.paused) this.open();
    }, delay);
  }

  private scheduleTick() {
    this.tickTimer = this.clock.setTimeout(() => {
      this.tickTimer = undefined;
      if (this.stopped) return;
      this.tick();
      this.scheduleTick();
    }, this.settings.tickMs);
  }

  private tick() {
    if (this.paused) return;
    const now = this.clock.now();
    // Silence longer than the heartbeat and stream lifetime allow: the
    // connection died without an error (a sleeping laptop, a stale proxy).
    if (this.source && now - this.lastActivityAt > this.settings.stallMs) {
      this.open();
      return;
    }
    if (this.feedHealthy) {
      this.unhealthySince = null;
      return;
    }
    this.markUnhealthy();
    if (now - this.unhealthySince! >= this.settings.fallbackPollMs && now - this.lastFallbackAt >= this.settings.fallbackPollMs) {
      this.lastFallbackAt = now;
      this.invalidate(ALL_CATALOG_KEYS);
    }
  }
}
