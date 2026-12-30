import type { ChatNotificationPreference, ChatSession } from "./chat-session";
import type { ResponseNode } from "./conversation";
import type { UserMessagePayload } from "./user-message";
import type { SendChatSessionMessageAck } from "./chat-send";
import { DRAFT_CHANGED, type QueuedMessageUpdate, type SaveSessionDraft, type SendSessionDraft, type SessionDraft } from "./session-draft";
import type { QueuedMessageHold } from "./queued-message-hold";
import { isPinned, type ChatPin, type ChatPins } from "./chat-pins";
import type { ChatDeletion } from "./chat-deletion";
import { chatReducer, initialState, type HeroChatAction } from "./chat-state";
import { runtimeJson } from "@ricsam/r5d-api/runtime";
import { readJsonResponse } from "./http-response";
import { ACCOUNT_DISABLED, SESSION_BLOCKED, type ChatRecoveryRequest } from "./chat-recovery";
import type { ChatResumeTarget } from "./session-resume";
import { normalizeStopReason, type ChatStopOptions } from "./session-stop";
import {
  continueChoiceRefusalSchema,
  stopChoiceRefusalSchema,
  type ContinueChoicePlan,
  type ContinueChoiceRefusal,
  type ContinueChoices,
  type ContinueInput,
  type StopChoicePlan,
  type StopChoiceRefusal,
} from "./session-choices";
import { OptimisticPreference, type PreferenceView } from "./optimistic-preference";
import { sessionTargetScopeKey } from "./session-target";
import { outlineGapAt } from "./chat-outline";
import {
  DEFAULT_CHAT_WINDOW_SIZE,
  isWindowedConversation,
  loadedIdsByDepth,
  MAX_KEPT_ITEMS,
  mergeConversationWindow,
  mergeHistoryPage,
  mergeItemBody,
  windowFromFullConversation,
  withLoadedBodies,
  type ChatHistoryPage,
  type ChatItemBody,
  type WindowedConversation,
} from "./chat-window";

class ChatSessionHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** r5d answered with its own error (`{ error }`), not an ingress or proxy with an error page of its own. */
    readonly fromServer = false,
    /** r5d's answer, for the refusals that carry more than their reason (a choice left open). */
    readonly data?: unknown,
  ) { super(message); }
}

/** Until a part of the path that didn't come is asked for again. */
const LOAD_RETRY_MS = 5_000;
/** The chat has no such message: it was deleted from it, or never was in it. */
export class MissingMessageError extends Error {}

/** A read the transport's `readGate` held back for good: the session is gone, and the server would answer 404. */
class ChatGoneError extends ChatSessionHttpError {
  constructor() { super(404, "Chat not found"); }
}

/** The server's own answer that the session doesn't exist (deleted, or not this account's), or a read held back
 * because it is gone. An ingress's or proxy's 404 (a release's routes changing) is no such answer. */
function isGoneError(error: unknown): boolean {
  return error instanceof ChatGoneError || (error instanceof ChatSessionHttpError && error.fromServer && error.status === 404);
}

/** A Stop or a continuation refused for a choice it left open, or for sessions that changed under a choice:
 * what to choose, which the chat's popovers show. Null for any other error. */
export function choiceRefusalOf(error: unknown): StopChoiceRefusal | ContinueChoiceRefusal | null {
  if (!(error instanceof ChatSessionHttpError) || error.status !== 409) return null;
  const stop = stopChoiceRefusalSchema.safeParse(error.data);
  if (stop.success) return stop.data;
  const continuation = continueChoiceRefusalSchema.safeParse(error.data);
  return continuation.success ? continuation.data : null;
}

/** Whether a draft's save, send or discard was refused because somebody changed, sent or discarded it since the chat
 * opened it. */
export function isDraftChanged(error: unknown): boolean {
  return error instanceof ChatSessionHttpError && (error.data as { code?: unknown } | null | undefined)?.code === DRAFT_CHANGED;
}

/** Whether a message was refused only because the chat took none then, whose agent paused or whose owner's account is
 * disabled: that ends once it takes messages again. */
export function isBlockedRefusal(error: unknown): boolean {
  const code = error instanceof ChatSessionHttpError ? (error.data as { code?: unknown } | null | undefined)?.code : undefined;
  return code === SESSION_BLOCKED || code === ACCOUNT_DISABLED;
}

/**
 * r5d's refusal of a message: its own answer, with a 4xx status other
 * than 408 and 429. It recorded nothing, and the same request would be refused
 * again until something changes (a connected worker, an offered model, a
 * plan), so the message is not sent again by itself. Anything else is no
 * answer: a network failure, a 5xx (503 `operation_continues` included), 408,
 * 429, or an ingress's or proxy's error page, for example a 404 while a
 * release's routes change.
 */
function isRefusal(error: unknown): boolean {
  return error instanceof ChatSessionHttpError && error.fromServer && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
}

export type WindowedChatSession = ChatSession & { conversation: WindowedConversation };

/** What an outline describes of a path that has a message since: its leading items, as they were under their head. */
type HeldOutline = { length: number; head: string };

/** The view a request was made against. Its response patches the view only while the view is unchanged. */
type Basis = {
  version: number;
  since: number;
  leaf: string | null;
  head: string;
  through: string | null;
  focus?: string;
  reset: boolean;
  /** The view's outline describes its whole path, or a part of it; or the request asks for the complete one. */
  outline: "current" | HeldOutline | "missing";
};

/** Add an accepted user message at the end of the displayed path when it extends the path. */
function appendAccepted(view: WindowedConversation, node: ResponseNode, head: string | undefined): WindowedConversation {
  if (view.window.items[node.id]) return { ...view, responses: { ...view.responses, [node.id]: node } };
  const extendsLeaf = view.window.path.length === 0 ? node.parent === null : node.parent === view.window.path.leaf;
  if (!extendsLeaf || view.window.path.through) return view;
  const depth = view.window.path.length;
  const headIsLeaf = view.window.path.active === depth;
  const nextHead = head ?? (headIsLeaf ? node.id : view.head);
  return {
    ...view,
    head: nextHead,
    responses: { ...view.responses, [node.id]: node },
    window: {
      ...view.window,
      path: { ...view.window.path, leaf: node.id, length: depth + 1, active: nextHead === node.id ? depth + 1 : view.window.path.active },
      items: { ...view.window.items, [node.id]: { depth } },
    },
  };
}

/** Raw runtime nodes from a server without the window protocol are not part of the view. */
function withoutRuntimeNodes(data: ChatSession): ChatSession {
  const { runtimeNodes: _nodes, runtimeCursor: _cursor, ...session } = data as ChatSession & { runtimeNodes?: unknown; runtimeCursor?: unknown };
  return session;
}

/**
 * `next` with every part that is as it was in `current` kept, and `current` itself when all of them are: a poll that
 * brought nothing new changes nothing for what shows the session. The conversation counts as unchanged only while it is
 * the same object, which merging such a poll keeps (`mergeConversationWindow`).
 */
function keepUnchanged(current: WindowedChatSession, next: WindowedChatSession): WindowedChatSession {
  const before = current as Record<string, unknown>;
  const kept: Record<string, unknown> = { ...next };
  let same = Object.keys(before).length === Object.keys(kept).length;
  for (const [key, value] of Object.entries(kept)) {
    if (value === before[key] && key in before) continue;
    if (key !== "conversation" && key in before && JSON.stringify(value) === JSON.stringify(before[key])) kept[key] = before[key];
    else same = false;
  }
  return same ? current : (kept as WindowedChatSession);
}

const NO_LONGER_QUEUED = "This message is no longer queued: it was delivered or removed.";

/**
 * The queue with message `id` moved right before message `before`, or last (null): a move of the queue's order
 * (shared/queued-message-hold.ts). Unchanged when either is no longer queued.
 */
function withQueuedMove(queue: ChatSession["queuedMessages"], id: string, before: string | null): ChatSession["queuedMessages"] {
  const moved = queue.find((entry) => entry.key === id);
  if (!moved || before === id) return queue;
  const rest = queue.filter((entry) => entry.key !== id);
  const at = before === null ? rest.length : rest.findIndex((entry) => entry.key === before);
  if (at < 0) return queue;
  return [...rest.slice(0, at), moved, ...rest.slice(at)];
}

/** A queued message as an edit leaves it, shown until the server's replacement arrives. */
function queuedValueWith(value: UserMessagePayload, update: QueuedMessageUpdate): UserMessagePayload {
  const { attachments, context, workerLabel, ...fields } = update;
  const next: UserMessagePayload = { ...value, ...fields };
  if (attachments !== undefined) {
    if (attachments.length) next.attachments = attachments;
    else delete next.attachments;
  }
  if (context) {
    const { connection: _connection, model: _model, effort: _effort, speed: _speed, daybreak: _daybreak, ...recorded } = value.context;
    next.context = { ...recorded, ...context };
  }
  if (workerLabel !== undefined) {
    if (workerLabel) next.workerLabel = workerLabel;
    else delete next.workerLabel;
  }
  return next;
}

/**
 * Poll pacing. A poll of an unchanged conversation is cheap on the
 * server, but every open tab polled every 700 ms forever. Polls stay at
 * `active` while the agent works or the client waits for its own command;
 * otherwise they back off from `active`, doubling per poll that changed
 * nothing, up to `waiting` (a durable wait or paused run that may wake on its
 * own) or `idle`. A hidden tab polls every `hidden`. Becoming visible, going
 * online, a user command or a change-feed hint polls at once.
 */
export type ChatPollDelays = { active: number; waiting: number; idle: number; hidden: number; failed: number };
const DEFAULT_POLL_DELAYS: ChatPollDelays = { active: 700, waiting: 2_500, idle: 5_000, hidden: 30_000, failed: 2_500 };
/** How often a read without an answer is made again. */
const READS_AGAIN = 3;
const ACTIVE_STATUSES = new Set(["thinking", "running", "starting", "stopping", "compacting", "synchronizing"]);
const WAITING_STATUSES = new Set(["waiting", "paused"]);
/** Connected clients, for change-feed hints. */
const connectedClients = new Set<ChatSessionClient>();

/**
 * A hint that some chat's execution facts changed (the user change feed
 * invalidated a session list): connected chats that are backing off
 * poll now instead of at their next idle interval. Polls stay reconciled by
 * the timer when no hint arrives.
 */
export function hintChatSessionChanges() {
  for (const client of connectedClients) client.hint();
}

/**
 * Product transport observes durable runtime state. It never owns an agent or a socket.
 *
 * The client holds a windowed view of the displayed path. Polls send
 * the revision and path leaf the view holds and receive only the changes; the
 * server says when to replace the view instead. A server without the window
 * protocol answers with complete snapshots, which are normalized into the
 * same view (blue-green overlap).
 */
export class ChatSessionClient {
  readonly sessionId: string;
  /** Where the session's routes are: `/api/sessions` for its owner, or
   * `/api/teams/<team>/sessions` for a team member reading it. */
  readonly basePath: string;
  private state: WindowedChatSession;
  private listeners = new Set<(state: WindowedChatSession) => void>();
  private errors = new Set<(message: string, unansweredMessageId?: string, blocked?: boolean) => void>();
  private accepted = new Set<(optimisticResponseId: string) => void>();
  private pollingErrors = new Set<(message: string | null) => void>();
  private goneListeners = new Set<() => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private epoch = 0;
  private connected = false;
  /** The session is gone (`onGone`): nothing more is asked, and connecting again does nothing. */
  private gone = false;
  private readonly readGate?: (sessionId: string) => boolean | Promise<boolean>;
  private inFlight = false;
  private pollSoon = false;
  /**
   * The message this tab sent that r5d has not answered yet, kept in
   * sessionStorage: it is sent again after every successful poll, under its
   * own identity, until r5d accepts or refuses it.
   */
  private pending?: UserMessagePayload;
  /** Sends whose answer hasn't arrived yet: a poll meanwhile doesn't send the pending message again. */
  private sending = 0;
  private stopRequest?: Promise<void>;
  private stopRequested = false;
  private resumeIntent?: { key: string; inputId: string };
  private queueEdits = new Map<string, UserMessagePayload>();
  /** The move of a queued message in flight (one at a time): the queue shows its order until the server answers. */
  private queueMove?: { id: string; before: string | null };
  private queueMoveListeners = new Set<(moving: boolean) => void>();
  /** Counts this client's draft saves, discards and sends: a poll
   * that was in flight across one keeps the drafts the command left. */
  private draftChanges = 0;
  /** Messages being pinned (true) or unpinned (false): the chat shows them so until the server answers. */
  private pinning = new Map<string, boolean>();
  /** Counts this client's pins and unpins as they start and end: a poll that was in flight across one keeps the pins it left. */
  private pinChanges = 0;
  private notification: OptimisticPreference<boolean>;
  private notificationListeners = new Set<(view: PreferenceView<boolean>) => void>();
  /** Revision of the last server conversation applied to the view. */
  private syncRevision: number;
  /** Increases whenever a server response replaces or patches the view. */
  private viewVersion = 0;
  /** Whether a server response has been applied since construction. */
  private synced = false;
  /** The branch the view is pinned through; null follows the head. */
  private through: string | null;
  /** Item the next response centers on (a selected branch alternative). */
  private focus?: string;
  /** The next poll requests a fresh window instead of a delta. */
  private resetView = false;
  /** What the view's outline describes while the path has an accepted message that was added to it here: the next
   * delta's outline goes on from there. */
  private heldOutline: HeldOutline | null = null;
  /** The view's outline has a gap the server no longer fills: the next delta carries the complete one. */
  private outlineOutdated = false;
  /** A section of the path is loading, and until when no other is asked for, after one the server didn't have. */
  private loadingSection = false;
  private sectionsAfter = 0;
  /** The last page of the path that was asked for didn't come; and the timer after which the view looks for it again. */
  private loadFailed = false;
  private lookingAgain?: ReturnType<typeof setTimeout>;
  /**
   * The last complete conversation from a server without the window protocol
   * (blue-green overlap), or from a complete snapshot this client started from.
   * Cleared once a windowed response arrives.
   */
  private legacy?: ChatSession["conversation"];
  /** Whether polls have been answered with windows (new server) or complete snapshots (old server). */
  private protocol: "unknown" | "window" | "legacy" = "unknown";
  private readonly windowSize: number;
  private readonly pollDelays: ChatPollDelays;
  /** Consecutive polls that changed nothing while the agent was not working. */
  private quietPolls = 0;
  /** When the last poll started (for hint spacing). */
  private lastPollAt = 0;
  private readonly onVisibility = () => {
    if (!this.hidden()) this.repoll();
  };
  private readonly onOnline = () => this.repoll();
  /** Path depths requested by history pages in flight, so overlapping scroll loads request each depth once. */
  private loadingDepths = new Map<number, symbol>();
  /** A history page got no answer: the view looks for what its reader needs then once a poll gets through. */
  private missedPage = false;
  /** How often a read (a history page, an item's body) has gone without an answer (`readAgain`). */
  private unanswered = new Map<string, number>();
  private fullItems = new Set<string>();
  private loadingItems = new Set<string>();
  /** Only the latest explicit navigation may replace the displayed path. */
  private navigationVersion = 0;
  private searchPinned = false;
  /** The items the reader has in view (`watchView`). */
  private inView: () => readonly string[] = () => [];
  /** The reader goes to the latest messages: what they have in view stays behind. */
  private leavesView = false;
  /** The message that is being edited here (`keepBranch`), with the branch the reader had chosen and the head as the edit started. */
  private edited?: { itemId: string; chosen: string | null; head: string };
  /** This transport owns the session's unacknowledged message (see `observeOnly`). */
  private readonly ownsPendingInput: boolean;

  constructor(options: {
    sessionId: string;
    session: ChatSession;
    optimisticUserMessage?: { prompt: string; optimisticResponseId: string };
    /** Test seam for the duplicate-change guard clock. */
    now?: () => number;
    /** Items per window and history page. */
    windowSize?: number;
    /** Test seam: poll pacing (see `ChatPollDelays`). */
    pollDelays?: Partial<ChatPollDelays>;
    /** The session routes' base path (default `/api/sessions`). */
    basePath?: string;
    /**
     * A second, read-only view of an owner's session (Latest's preview)
     * beside the chat's own transport: it never reads, resends, stores
     * or clears the unacknowledged message that transport keeps.
     */
    observeOnly?: boolean;
    /**
     * What every read of the session (a poll, a history page, an item, a
     * lookup) waits for before it goes out: false holds it back for good, as
     * the session is gone. A tab deleting the chat holds its reads until the
     * deletion's outcome.
     */
    readGate?: (sessionId: string) => boolean | Promise<boolean>;
  }) {
    this.sessionId = options.sessionId;
    this.basePath = options.basePath ?? "/api/sessions";
    this.readGate = options.readGate;
    this.ownsPendingInput = this.basePath === "/api/sessions" && !options.observeOnly;
    this.windowSize = options.windowSize ?? DEFAULT_CHAT_WINDOW_SIZE;
    this.pollDelays = { ...DEFAULT_POLL_DELAYS, ...options.pollDelays };
    const session = withoutRuntimeNodes(options.session);
    const initial = initialState(session, options.optimisticUserMessage);
    if (!isWindowedConversation(session.conversation)) this.legacy = initial.conversation;
    this.state = { ...initial, conversation: this.normalize(initial.conversation) };
    this.through = this.state.conversation.window.path.through;
    this.syncRevision = session.conversation.revision ?? 0;
    this.notification = new OptimisticPreference<boolean>({
      confirmed: { value: this.state.sendEmailNotification, revision: this.state.notificationRevision ?? 0 },
      now: options.now,
      write: async (enabled) => {
        const receipt = await this.request("/notification", "PUT", { enabled }) as Partial<ChatNotificationPreference>;
        // A server from before revisioned receipts answers `{ success: true }`
        // during blue-green overlap: its success still confirms the absolute value.
        return typeof receipt.enabled === "boolean" && typeof receipt.revision === "number"
          ? { value: receipt.enabled, revision: receipt.revision }
          : { value: enabled, revision: this.notification.view().revision };
      },
      onChange: (view) => {
        this.set({ ...this.state, sendEmailNotification: view.value, notificationRevision: view.revision });
        for (const listener of this.notificationListeners) listener(view);
      },
      onError: (error, attempted) => this.fail(new Error(
        `Could not ${attempted ? "turn on" : "turn off"} completion notifications: ${error instanceof Error ? error.message : String(error)}. The switch shows the saved setting; try again.`,
      )),
    });
    // Only the owner's transport resends an unacknowledged message; a team
    // member's read-only view of the same session never sends one.
    if (this.ownsPendingInput) {
      try {
        this.pending = JSON.parse(sessionStorage.getItem(this.key()) ?? "null") ?? undefined;
      } catch {}
    }
  }
  /** A windowed view of a complete or windowed conversation, including an optimistic first message. */
  private normalize(conversation: ChatSession["conversation"]): WindowedConversation {
    if (!isWindowedConversation(conversation)) return windowFromFullConversation(conversation, null);
    let view = mergeConversationWindow(undefined, conversation);
    for (const node of Object.values(conversation.responses)) {
      if (!view.window.items[node.id] && node.parent === null && view.window.path.length === 0) {
        view = appendAccepted(view, node, node.id);
        this.heldOutline = { length: 0, head: "" };
      }
    }
    return view;
  }
  /** The project, not the branch: a conversation that moves to another
   * branch (switch_branch) keeps the message it is sending. */
  private key() {
    return `r5d:input:${sessionTargetScopeKey(this.state.target)}:${this.sessionId}`;
  }
  private save() {
    if (!this.ownsPendingInput) return;
    try {
      this.pending ? sessionStorage.setItem(this.key(), JSON.stringify(this.pending)) : sessionStorage.removeItem(this.key());
    } catch {}
  }
  /**
   * Report a failure to `onError`. With `resending`, it is the failure of
   * sending the pending message again: the report names that message, unless
   * r5d refused it and it is no longer pending.
   */
  private fail(error: unknown, resending = false) {
    const unanswered = resending ? this.getUnansweredMessageId() : undefined;
    for (const listener of this.errors) listener(error instanceof Error ? error.message : String(error), unanswered, isBlockedRefusal(error));
  }
  private set(state: WindowedChatSession) {
    this.state = state;
    for (const listener of this.listeners) listener(state);
  }
  getState(): WindowedChatSession {
    return this.state;
  }
  isConnected(): boolean {
    return this.connected;
  }
  private basis(): Basis {
    const { head, window } = this.state.conversation;
    // A state kept from before may have an outline of only a part of its path, too.
    const describes = window.outline && !this.outlineOutdated ? (this.heldOutline ?? (window.outline.length === window.path.length ? "current" : "missing")) : "missing";
    return {
      version: this.viewVersion,
      since: this.syncRevision,
      leaf: window.path.leaf,
      head,
      through: this.through,
      focus: this.focus,
      reset: this.resetView,
      outline: describes,
    };
  }
  /** What the view can't do without: the message that is edited, and what the reader has in view. */
  private kept(): string[] {
    const kept = [...new Set([...(this.edited ? [this.edited.itemId] : []), ...(this.leavesView ? [] : this.inView())])];
    return kept.length > MAX_KEPT_ITEMS ? [...kept.slice(0, MAX_KEPT_ITEMS - 1), kept.at(-1)!] : kept;
  }
  /** Whether an answer takes some of that away: a window, or a whole outline with gaps, takes the place of what the view
   * holds. */
  private takesAway(answer: ChatSession["conversation"]): boolean {
    if (!isWindowedConversation(answer)) return false;
    const { kind, items, outline } = answer.window;
    if (kind === "delta" && (!outline || outline.from !== undefined)) return false;
    const held = kind === "delta" ? this.state.conversation.window.items : items;
    return this.kept().some((id) => {
      const item = items[id] ?? held[id];
      return !item || !!outlineGapAt(outline, item.depth);
    });
  }
  private windowQuery(basis: Basis, keep: readonly string[] = this.kept()) {
    const query = new URLSearchParams({ window: String(this.windowSize), sections: "1" });
    if (!basis.reset && (this.synced || basis.since > 0)) {
      query.set("since", String(basis.since));
      if (basis.leaf) query.set("leaf", basis.leaf);
      // An explicit search destination must not disappear when the agent
      // appends a message, nor a message being edited when somebody else moves the
      // head; the outline still needs the head the view was made under.
      query.set(this.searchPinned || this.edited ? "viewHead" : "head", basis.head);
      if (basis.outline !== "current") query.set("outline", "full");
      if (typeof basis.outline === "object") {
        query.set("held", String(basis.outline.length));
        query.set("viewHead", basis.outline.head);
      }
    }
    if (basis.through) query.set("through", basis.through);
    if (basis.focus) query.set("around", basis.focus);
    for (const itemId of keep) query.append("keep", itemId);
    // A server without the window protocol pages raw nodes after this cursor;
    // the complete snapshot it also returns is all this client needs.
    query.set("after", String(basis.since));
    return `?${query}`;
  }
  /**
   * Apply a server session. With a basis, the conversation part applies only
   * if the view is still the one the request was made against: a delta for an
   * older view would patch the wrong one, and the next poll repeats from the
   * current view. Without a basis (a cached query or a command result from
   * elsewhere), the conversation applies only before the first poll: the poll
   * keeps it current afterwards. Status, queue and notification facts carry
   * their own versions and always merge.
   */
  private applyServerSession(raw: ChatSession, basis: Basis | null): { next: WindowedChatSession; applied: boolean } {
    const data = withoutRuntimeNodes(raw);
    const incoming = data.conversation;
    let view: WindowedConversation | undefined;
    // Depths the view keeps; history pages in flight for deeper ones may be for another path.
    let kept = 0;
    // A delta's outline arrived for a view without one: ask for a window.
    let outlineLost = false;
    if (isWindowedConversation(incoming)) {
      if (basis ? basis.version === this.viewVersion : !this.synced && incoming.revision >= this.syncRevision) {
        const patch = basis && !basis.reset && incoming.window.kind === "delta";
        view = withLoadedBodies(mergeConversationWindow(patch ? this.state.conversation : undefined, incoming), this.state.conversation);
        kept = patch ? (incoming.window.retain ?? 0) : 0;
        outlineLost = !!patch && !!incoming.window.outline && !view.window.outline;
        // The view is the server's now, and so is its outline: a delta goes on from what the request said of it.
        this.heldOutline = null;
        if (incoming.window.outline && incoming.window.outline.from === undefined) this.outlineOutdated = false;
        this.protocol = "window";
        this.legacy = undefined;
      }
    } else if ((basis || this.protocol !== "window") && (incoming.revision >= this.syncRevision || !this.synced)) {
      // A server without the window protocol: its snapshot is complete, so any
      // snapshot at least as new as the view replaces it. A complete snapshot
      // from elsewhere (a request without window parameters) cannot patch a
      // windowed view; the next poll brings its changes.
      if (basis) this.protocol = "legacy";
      // As on the server, a selected branch holds only until the head moves.
      if (incoming.head !== this.state.conversation.head) this.through = null;
      this.legacy = incoming;
      view = windowFromFullConversation(incoming, this.through);
      this.heldOutline = null;
      this.outlineOutdated = false;
    }
    // Without a view to take, the session counts by its own revision: what an older one says never takes a newer one's
    // place, such as a question that was answered since.
    const current = this.state.conversation;
    const next = chatReducer(this.state, { type: "SYNC_SERVER", payload: { ...data, conversation: view ?? { ...current, revision: Math.min(incoming.revision, current.revision) } } });
    if (!view) return { next: { ...next, conversation: this.state.conversation }, applied: false };
    this.syncRevision = incoming.revision;
    this.viewVersion += 1;
    this.synced = true;
    this.through = view.window.path.through;
    if (basis?.focus === this.focus) this.focus = undefined;
    if (basis?.reset) this.resetView = this.leavesView = false;
    if (outlineLost) {
      this.resetView = true;
      this.repoll();
    }
    for (const depth of [...this.loadingDepths.keys()]) if (depth >= kept) this.loadingDepths.delete(depth);
    this.refreshFullItems(view);
    return { next: { ...next, conversation: view }, applied: true };
  }
  /** Apply a complete or windowed session from outside the poll loop (cached queries, command results). Its drafts and
   * pins carry no version: a connected transport keeps its own, which its polls and commands brought, since a session
   * cached earlier would bring back what has changed since. */
  syncSession(state: ChatSession) {
    const { next } = this.applyServerSession(state, null);
    this.publish(this.connected ? { ...next, drafts: this.state.drafts, pins: this.state.pins } : next, state);
  }
  private publish(next: WindowedChatSession, source: ChatSession) {
    if (!this.stopRequest && !next.agentRunning && ["idle", "stopped", "aborted", "error", "paused"].includes(next.status?.status ?? "")) this.stopRequested = false;
    // Confirmed state follows the snapshot only if it is not older; pending intent keeps overlaying it.
    this.notification.observe({ value: source.sendEmailNotification, revision: source.notificationRevision ?? 0 });
    const preference = this.notification.view();
    const visible = { ...next, sendEmailNotification: preference.value, notificationRevision: preference.revision, queuedMessages: this.queuedView(next.queuedMessages), pins: this.pinsView(next.pins) };
    const shown = keepUnchanged(this.state, this.stopRequested ? { ...visible, status: { status: "stopping" } } : visible);
    if (shown !== this.state) this.set(shown);
  }
  /** The queue as this tab shows it: an edit being saved shows its new value, a move being saved its new order. */
  private queuedView(queue: ChatSession["queuedMessages"]): ChatSession["queuedMessages"] {
    const edited = queue.map(entry => this.queueEdits.has(entry.key) ? { ...entry, value: this.queueEdits.get(entry.key)! } : entry);
    return this.queueMove ? withQueuedMove(edited, this.queueMove.id, this.queueMove.before) : edited;
  }
  /** The pins as this tab shows them: with the messages it is pinning, without those it is unpinning. */
  private pinsView(pins: readonly ChatPin[] | undefined): ChatPin[] {
    const kept = (pins ?? []).filter((pin) => this.pinning.get(pin.itemId) !== false);
    return [...kept, ...[...this.pinning].flatMap(([itemId, pinned]) => (pinned && !isPinned(kept, itemId) ? [{ itemId }] : []))];
  }
  subscribe(listener: (state: WindowedChatSession) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  /**
   * Failures the client reports, which the chat shows in its error banner.
   * `unansweredMessageId`: the failure is that of sending the message with
   * this `optimisticResponseId`, which r5d has not answered. r5d accepting it
   * (`onMessageAccepted`) ends the failure. `blocked`: r5d refused a message
   * because the chat took none then, which ends once it takes them again.
   */
  onError(listener: (message: string, unansweredMessageId?: string, blocked?: boolean) => void) {
    this.errors.add(listener);
    return () => {
      this.errors.delete(listener);
    };
  }
  /**
   * r5d accepted a message this tab sent: by its send, or by the automatic
   * resend of a message that had no answer. The failures of sending it,
   * reported by `onError` with its `optimisticResponseId`, no longer stand.
   */
  onMessageAccepted(listener: (optimisticResponseId: string) => void) {
    this.accepted.add(listener);
    return () => {
      this.accepted.delete(listener);
    };
  }
  /** The `optimisticResponseId` of the message this tab sent that r5d has not answered yet, if any. */
  getUnansweredMessageId(): string | undefined {
    return this.pending?.optimisticResponseId;
  }
  /** Transport failures recover with the next poll; command errors do not. */
  onPollingError(listener: (message: string | null) => void) {
    this.pollingErrors.add(listener);
    return () => { this.pollingErrors.delete(listener); };
  }
  /**
   * The session is gone: a poll was answered by the server that it doesn't
   * exist (deleted, or not this account's), or `readGate` held it back for
   * good. Polling stops for good, and listeners learn it once; the failure
   * goes to `onError` too.
   */
  onGone(listener: () => void) {
    this.goneListeners.add(listener);
    return () => { this.goneListeners.delete(listener); };
  }
  dispatch(action: HeroChatAction) {
    // Command results are complete or windowed sessions: merge them like any other server session.
    if (action.type === "SYNC_SERVER") return this.syncSession(action.payload);
    const next = chatReducer(this.state, action);
    this.set({ ...next, conversation: isWindowedConversation(next.conversation) ? next.conversation : this.state.conversation });
  }
  private async request(path: string, method = "GET", body?: unknown, signal?: AbortSignal) {
    return this.requestFor(this.sessionId, path, method, body, signal);
  }
  /** A request to another chat of this conversation: the job's main chat, which a Stop of the whole job goes to. */
  private async requestFor(sessionId: string, path: string, method = "GET", body?: unknown, signal?: AbortSignal) {
    if (method === "GET" && this.readGate && !(await this.readGate(sessionId))) throw new ChatGoneError();
    const response = await fetch(`${this.basePath}/${encodeURIComponent(sessionId)}${path}`, {
      method,
      credentials: "same-origin",
      signal,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await readJsonResponse<any>(response).catch(error => {
      if (!response.ok) throw new ChatSessionHttpError(response.status, error instanceof Error ? error.message : String(error));
      throw error;
    });
    if (!response.ok) {
      const reason = typeof data?.error === "string" ? data.error : undefined;
      throw new ChatSessionHttpError(response.status, reason ?? `Request failed (${response.status})`, reason !== undefined, data);
    }
    return data;
  }
  connect() {
    if (this.gone) return;
    const epoch = ++this.epoch;
    this.connected = true;
    this.quietPolls = 0;
    connectedClients.add(this);
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onVisibility);
    if (typeof window !== "undefined") window.addEventListener("online", this.onOnline);
    void this.poll(epoch);
  }
  disconnect() {
    ++this.navigationVersion;
    ++this.epoch;
    this.connected = false;
    clearTimeout(this.timer);
    clearTimeout(this.lookingAgain);
    connectedClients.delete(this);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onVisibility);
    if (typeof window !== "undefined") window.removeEventListener("online", this.onOnline);
    this.save();
  }
  private hidden() {
    return typeof document !== "undefined" && document.visibilityState === "hidden";
  }
  /** A change-feed hint: a backing-off visible chat polls now (at most once a second). */
  hint() {
    if (!this.connected || this.hidden() || this.quietPolls === 0 || Date.now() - this.lastPollAt < 1_000) return;
    this.repoll();
  }
  /** A command sent outside this transport changed the session (the chat menu's Compact context…): poll now,
   * and at the active pace again, as after the transport's own commands. */
  refresh() {
    this.repoll();
  }
  /** The pause before the next poll, from the state the last poll left. */
  private nextDelay(): number {
    if (this.hidden()) return this.pollDelays.hidden;
    const state = this.state;
    const status = state.status?.status ?? "";
    if (state.agentRunning || ACTIVE_STATUSES.has(status) || state.queuedMessages.length > 0 || this.pending || this.stopRequested || this.stopRequest) {
      this.quietPolls = 0;
      return this.pollDelays.active;
    }
    const ceiling = WAITING_STATUSES.has(status) ? this.pollDelays.waiting : this.pollDelays.idle;
    return Math.min(ceiling, this.pollDelays.active * 2 ** Math.min(this.quietPolls, 16));
  }
  /** Poll as soon as the current poll (if any) completes, and pace from `active`
   * again: a command, a navigation, regained visibility or a hint expects news. */
  private repoll() {
    if (!this.connected) return;
    this.quietPolls = 0;
    if (this.inFlight) {
      this.pollSoon = true;
      return;
    }
    clearTimeout(this.timer);
    const epoch = this.epoch;
    this.timer = setTimeout(() => void this.poll(epoch), 0);
  }
  private async poll(epoch: number) {
    let delay: number | undefined;
    let received = false;
    let resending = false;
    let gone = false;
    this.inFlight = true;
    this.lastPollAt = Date.now();
    try {
      const basis = this.basis();
      const before = this.changeMark();
      const draftChanges = this.draftChanges;
      const pinChanges = this.pinChanges;
      // The readers of a published chat make the same poll, which the server answers once for all of them: it doesn't say what
      // this one has in view. Only when its answer would take that away it is made again with it.
      const answer = await this.request(this.windowQuery(basis, []));
      if (epoch !== this.epoch) return;
      const data = this.takesAway(answer.conversation) ? await this.request(this.windowQuery(basis)).catch(() => answer) : answer;
      if (epoch !== this.epoch) return;
      received = true;
      if (data.conversation?.id !== this.sessionId) throw new Error("The chat's identity changed");
      const next = this.applyServerSession(data, basis).next;
      // A draft command, or a pin, answered meanwhile is newer than what this poll read.
      this.publish({
        ...next,
        ...(draftChanges === this.draftChanges ? {} : { drafts: this.state.drafts }),
        ...(pinChanges === this.pinChanges ? {} : { pins: this.state.pins }),
      }, data);
      this.quietPolls = this.changeMark() === before ? this.quietPolls + 1 : 0;
      for (const listener of this.pollingErrors) listener(null);
      if (this.missedPage) this.lookAgain(0);
      this.missedPage = false;
      // A message without r5d's answer goes again, unless a send of it still
      // waits for one; one r5d refused is no longer pending.
      if (this.pending && this.sending === 0) {
        resending = true;
        await this.sendMessage(this.pending);
      }
    } catch (error) {
      if (epoch === this.epoch) {
        // The poll's own read was answered that the session doesn't exist: asking again changes nothing.
        gone = !received && isGoneError(error);
        if (received || gone || isRefusal(error)) this.fail(error, resending);
        else for (const listener of this.pollingErrors) listener(error instanceof Error ? error.message : String(error));
        delay = this.pollDelays.failed;
      }
    } finally {
      if (epoch === this.epoch) this.inFlight = false;
    }
    if (epoch !== this.epoch) return;
    if (gone) return this.markGone();
    delay ??= this.nextDelay();
    if (this.pollSoon) delay = 0;
    this.pollSoon = false;
    this.timer = setTimeout(() => void this.poll(epoch), delay);
  }
  /** The session is gone (`onGone`): the transport disconnects and never connects again. */
  private markGone() {
    if (this.gone) return;
    this.gone = true;
    this.disconnect();
    for (const listener of [...this.goneListeners]) listener();
  }
  /** What a poll can change: the view's revision and the versioned session facts. */
  private changeMark() {
    const state = this.state;
    return `${this.syncRevision}:${state.statusVersion ?? ""}:${state.queueVersion?.revision ?? ""}:${state.notificationRevision ?? ""}:${state.status?.status ?? ""}:${state.workerLabel ?? ""}:${(state.drafts ?? []).map((draft) => `${draft.id}.${draft.revision}`).join(",")}:${(state.pins ?? []).map((pin) => pin.itemId).join(",")}`;
  }
  /**
   * Show the branch through `itemId` (a branch alternative), keeping the shared
   * history. Responses already in flight were computed for the previous
   * selection and are discarded.
   */
  selectBranch(itemId: string) {
    this.searchPinned = false;
    ++this.navigationVersion;
    this.through = itemId;
    this.viewVersion += 1;
    if (this.legacy) {
      this.set({ ...this.state, conversation: windowFromFullConversation(this.legacy, itemId) });
      return;
    }
    this.focus = itemId;
    this.repoll();
  }
  /**
   * A message of the displayed path is being edited: its branch stays in view while others move the head, with an edit
   * of the same message or a message sent from an earlier point. What comes after it on the head's branch shows as
   * ever. Null once no edit is open: the view follows the head again. A branch the reader had chosen before holds
   * until the head moves, as ever.
   */
  keepBranch(itemId: string | null) {
    const before = this.edited;
    if (itemId) {
      this.edited = { itemId, chosen: this.through, head: this.state.conversation.head };
      this.through ??= itemId;
    } else {
      this.edited = undefined;
      const holds = before?.chosen && (this.searchPinned || before.head === this.state.conversation.head);
      // Not where the reader has gone elsewhere since.
      if (before && !holds && this.through === (before.chosen ?? before.itemId)) this.through = null;
    }
    // A poll in flight was computed under the other rule.
    this.viewVersion += 1;
    this.repoll();
  }
  /** `inView`: the items the reader has in view, in their order, which stay there while the chat changes elsewhere. Null
   * once nothing shows them. */
  watchView(inView: (() => readonly string[]) | null) {
    this.inView = inView ?? (() => []);
  }
  /**
   * The edit of a message was sent from here: the view goes on with the branch it starts, also where a search, a link or a
   * pin had led to the message. A branch chosen with ‹ 1/2 › lets go by itself, since the edit moves the head.
   */
  leaveSearchResult() {
    if (!this.searchPinned) return;
    this.searchPinned = false;
    this.viewVersion += 1;
    this.repoll();
  }
  /** Load a search hit and its surrounding branch without moving the conversation head. */
  async showSearchResult(itemId: string, signal?: AbortSignal): Promise<boolean> {
    const navigation = ++this.navigationVersion;
    const query = new URLSearchParams({ window: String(this.windowSize), around: itemId, sections: "1", ...(this.edited ? { keep: this.edited.itemId } : {}) });
    const data = await this.request(`?${query}`, "GET", undefined, signal) as ChatSession;
    if (signal?.aborted || navigation !== this.navigationVersion) return false;
    if (data.conversation.id !== this.sessionId || !data.conversation.responses[itemId]) {
      throw new MissingMessageError("This message is no longer available. Search again to refresh the results.");
    }
    if (data.conversation.revision < this.syncRevision) {
      throw new Error("The chat changed while loading this message. Select the result again.");
    }
    this.searchPinned = true;
    const result = this.applyServerSession(data, { ...this.basis(), reset: true });
    this.publish(result.next, data);
    return result.applied;
  }
  /** Whether the view follows the head with the head's latest items loaded. */
  atLiveEnd(): boolean {
    const view = this.state.conversation;
    const { through, active, length } = view.window.path;
    if (through) return false;
    const ids = loadedIdsByDepth(view);
    // After a rewind the displayed path continues below the head; its window ends at the head.
    const end = active > 0 ? active : length;
    for (let depth = Math.max(0, end - this.windowSize); depth < end; depth++) if (!ids.has(depth)) return false;
    return true;
  }
  /** Return to the live branch at the head with its latest items. */
  followHead() {
    this.searchPinned = false;
    ++this.navigationVersion;
    if (this.atLiveEnd()) return;
    this.through = null;
    this.focus = undefined;
    this.viewVersion += 1;
    if (this.legacy) {
      this.set({ ...this.state, conversation: windowFromFullConversation(this.legacy, null) });
      return;
    }
    this.resetView = this.leavesView = true;
    this.repoll();
  }
  /** Load the path items at depths [from, to) that the view neither holds nor is loading. */
  async loadRange(from: number, to: number) {
    const { leaf, length } = this.state.conversation.window.path;
    if (!leaf || this.legacy) return;
    const ids = loadedIdsByDepth(this.state.conversation);
    const pages: Array<[number, number]> = [];
    for (let depth = Math.max(0, from); depth < Math.min(to, length); depth++) {
      if (ids.has(depth) || this.loadingDepths.has(depth)) continue;
      const last = pages.at(-1);
      if (last && last[1] === depth && depth - last[0] < this.windowSize) last[1] = depth + 1;
      else pages.push([depth, depth + 1]);
    }
    await Promise.all(pages.map(([start, end]) => this.loadPage(leaf, start, end)));
  }
  /**
   * Load the section of the path that holds `depth`, in a gap of the outline:
   * its blocks, and its items from `depth` on. One at a time, as a reader who
   * has moved on meanwhile needs another one.
   */
  async loadSection(depth: number) {
    const view = this.state.conversation;
    const leaf = view.window.path.leaf;
    const gap = outlineGapAt(view.window.outline, depth);
    if (!leaf || !gap || this.loadingSection) return;
    if (Date.now() < this.sectionsAfter) return this.lookAgain(this.sectionsAfter - Date.now());
    this.loadingSection = true;
    try {
      const applied = await this.loadPage(leaf, depth, Math.min(gap.to + 1, depth + this.windowSize), true);
      if (!applied || !outlineGapAt(this.state.conversation.window.outline, depth)) return;
      // The server divides the chat otherwise by now, or takes no request for a section: a release came or went.
      this.sectionsAfter = Date.now() + LOAD_RETRY_MS;
      this.outlineOutdated = true;
      this.repoll();
    } finally {
      this.loadingSection = false;
    }
  }
  /**
   * Whether a read that failed is made again with the next poll that gets
   * through: when it got no answer, as while the server or the network is away,
   * which the failing polls say. Its failure is reported when the server refused
   * it, or when it still gets no answer although the polls do.
   */
  private readAgain(read: string, error: unknown): boolean {
    const times = (this.unanswered.get(read) ?? 0) + 1;
    if (!isRefusal(error) && times <= READS_AGAIN) {
      this.unanswered.set(read, times);
      return true;
    }
    this.unanswered.delete(read);
    return false;
  }
  /** Loads one page of the path, with the outline of its section for `section`. Returns whether the view took it. */
  private async loadPage(leaf: string, start: number, end: number, section = false): Promise<boolean> {
    const read = `history ${start}-${end}`;
    const token = Symbol("history page");
    const epoch = this.epoch;
    for (let depth = start; depth < end; depth++) this.loadingDepths.set(depth, token);
    try {
      const query = new URLSearchParams({ leaf, from: String(start), limit: String(end - start), ...(section ? { outline: "1" } : {}) });
      const page = (await this.request(`/history?${query}`)) as ChatHistoryPage;
      this.unanswered.delete(read);
      if (page.id !== this.sessionId) return false;
      this.loadFailed = false;
      // Applies only while the page's leaf is still on the displayed path.
      const merged = mergeHistoryPage(this.state.conversation, page);
      if (!merged) return false;
      this.set({ ...this.state, conversation: merged });
      this.refreshFullItems(merged);
      return true;
    } catch (error) {
      if (this.readAgain(read, error)) {
        this.missedPage = true;
        return false;
      }
      // A path that changed while the page loaded is shown by the next poll. Of failures in a row the first is told.
      if (!(error instanceof ChatSessionHttpError && error.status === 409)) {
        if (!this.loadFailed) this.fail(error);
        this.loadFailed = true;
      }
      if (epoch === this.epoch) this.lookAgain(LOAD_RETRY_MS);
      return false;
    } finally {
      for (let depth = start; depth < end; depth++) if (this.loadingDepths.get(depth) === token) this.loadingDepths.delete(depth);
    }
  }
  /** A part of the path didn't come, and nothing the view shows changed, so nothing would ask for it again: in a moment
   * the view looks once more for what its reader needs then. */
  private lookAgain(after: number) {
    clearTimeout(this.lookingAgain);
    this.lookingAgain = setTimeout(() => this.set({ ...this.state, conversation: { ...this.state.conversation } }), after);
  }
  /** Replace summarized items with their full bodies (expanded tool panels, reasoning). */
  loadItemBodies(ids: string[]) {
    for (const id of ids) {
      this.fullItems.add(id);
      if (!this.state.conversation.window.items[id]?.summary || this.loadingItems.has(id)) continue;
      this.loadingItems.add(id);
      void this.request(`/items/${encodeURIComponent(id)}`)
        .then((body: ChatItemBody) => {
          this.unanswered.delete(id);
          const merged = mergeItemBody(this.state.conversation, body);
          if (merged) this.set({ ...this.state, conversation: merged });
        })
        .catch((error) => {
          // The next poll asks for it again (`refreshFullItems`), or nothing does.
          if (this.readAgain(id, error)) return;
          this.fullItems.delete(id);
          this.fail(error);
        })
        .finally(() => this.loadingItems.delete(id));
    }
  }
  /**
   * The id of the item holding tool call `toolCallId`, for scrolling to a
   * call that is not loaded (such as a transfer's starting call). Null when
   * the conversation has no such call.
   */
  async findToolCallItem(toolCallId: string): Promise<string | null> {
    try {
      const found = (await this.request(`/calls/${encodeURIComponent(toolCallId)}`)) as { itemId?: unknown };
      return typeof found.itemId === "string" ? found.itemId : null;
    } catch (error) {
      if (error instanceof ChatSessionHttpError && error.status === 404) return null;
      throw error;
    }
  }
  /**
   * The id of the item that shows conversation node `nodeId`, for a search
   * match the search page knows only by its node (`?match=`, a history that
   * was in cold storage when it was searched). Null when the conversation
   * has no such node.
   */
  async findNodeItem(nodeId: string): Promise<string | null> {
    try {
      const found = (await this.request(`/nodes/${encodeURIComponent(nodeId)}`)) as { itemId?: unknown };
      return typeof found.itemId === "string" ? found.itemId : null;
    } catch (error) {
      if (error instanceof ChatSessionHttpError && error.status === 404) return null;
      throw error;
    }
  }
  /**
   * The full item holding tool call `toolCallId`, loaded on its own, whether
   * the view holds it or not: the Questions tab reads an open request's
   * questions from it when the transcript has not loaded the step that asked
   * them. Null when the conversation has no such call.
   */
  async loadToolCallItem(toolCallId: string): Promise<ResponseNode | null> {
    const itemId = await this.findToolCallItem(toolCallId);
    if (!itemId) return null;
    const body = (await this.request(`/items/${encodeURIComponent(itemId)}`)) as ChatItemBody;
    return body.item ?? null;
  }
  /** An expanded item that changed arrives summarized again: load its body again. Until then its row shows the one it
   * had, unless more changed (`withLoadedBodies`). */
  private refreshFullItems(view: WindowedConversation) {
    const stale = [...this.fullItems].filter((id) => view.window.items[id]?.summary && !this.loadingItems.has(id));
    if (stale.length) queueMicrotask(() => this.loadItemBodies(stale));
  }
  /**
   * Send a message under its identity. Until r5d answers it, it is pending:
   * each successful poll sends it again while no send of it is in flight, and
   * this tab sends no other message. Rejects with r5d's refusal or with an
   * acknowledgement that doesn't match the message, which both end that,
   * or with the failure that left it without an answer. Accepted by
   * the send or by a later resend, it is reported to `onMessageAccepted`.
   */
  async sendMessage(payload: UserMessagePayload): Promise<SendChatSessionMessageAck> {
    await this.wentBack();
    // Product DTOs contain ordinary optional properties (e.g. no active plan).
    // Freeze the same JSON wire shape that fetch sends before canonical hashing;
    // the strict native serializer continues rejecting non-JSON runtime inputs.
    const wire = JSON.parse(JSON.stringify({ ...payload, optimisticResponseId: payload.optimisticResponseId ?? crypto.randomUUID() }));
    const input = JSON.parse(runtimeJson(wire)) as UserMessagePayload;
    if (this.pending && runtimeJson(this.pending) !== runtimeJson(input))
      throw new Error("Your previous message has no answer from the server yet: this tab sends it again until the server answers it. Send this one after that.");
    this.pending = input;
    this.save();
    this.sending += 1;
    try {
      let result: SendChatSessionMessageAck;
      try {
        result = (await this.request("/messages", "POST", input)) as SendChatSessionMessageAck;
      } catch (error) {
        // Refused, for example 402 `storage_full` or a
        // worker that is not connected: it is not sent again by itself. The
        // composer, or the panel of a reply, keeps it to change and send again.
        if (isRefusal(error)) this.settle(input);
        throw error;
      }
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(runtimeJson(input)))))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
      if (result.optimisticResponseId !== input.optimisticResponseId || result.requestHash !== hash) {
        // An answer this tab can't match to what it sent. r5d answers the same
        // request with the same receipt, so sending it again can't confirm it
        // either: the next poll shows what r5d accepted.
        this.settle(input);
        this.repoll();
        throw new Error("The server's receipt doesn't match the message this tab sent, so it isn't sent again. The chat shows what the server accepted.");
      }
      this.settle(input);
      this.applyMessageAcknowledgement(result);
      for (const listener of this.accepted) listener(result.optimisticResponseId);
      return result;
    } finally {
      this.sending -= 1;
    }
  }
  /** r5d answered `input`: it is no longer pending. A message sent since then (after a refusal) stays pending. */
  private settle(input: UserMessagePayload) {
    if (!this.pending || runtimeJson(this.pending) !== runtimeJson(input)) return;
    this.pending = undefined;
    this.save();
  }
  applyMessageAcknowledgement(ack: SendChatSessionMessageAck) {
    const accepted = ack.acceptedResponse;
    // The accepted message shows at once when it extends the displayed path;
    // one on another branch (an edit) arrives with the next poll. The poll
    // basis stays the same, so the next delta still covers everything after it.
    const conversation = accepted ? appendAccepted(this.state.conversation, accepted.node, accepted.conversationHead) : this.state.conversation;
    // The held outline describes the path without the accepted message.
    const before = this.state.conversation;
    if (conversation.window.path !== before.window.path) this.heldOutline ??= { length: before.window.path.length, head: before.head };
    this.set({
      ...this.state,
      conversation,
      queuedMessages: this.queuedView(accepted
        ? ack.queuedMessages.filter((queued) => queued.key !== accepted.optimisticResponseId && queued.value.optimisticResponseId !== accepted.optimisticResponseId)
        : ack.queuedMessages),
      queueVersion: ack.queueVersion,
      agentRunning: ack.agentRunning,
      status: ack.status,
      statusVersion: ack.statusVersion,
    });
    this.repoll();
  }
  /** A command whose response is a session: patch the view like a poll would. */
  private mutate(path: string, method: string, body?: unknown, options: { report?: boolean } = {}) {
    const basis = this.basis();
    return this.request(`${path}${this.windowQuery(basis)}`, method, body)
      .then((data) => {
        if (data.conversation?.id !== this.sessionId) return;
        const result = this.applyServerSession(data, basis);
        this.publish(result.next, data);
        if (!result.applied) this.repoll();
      })
      .catch((error) => {
        if (options.report !== false) this.fail(error);
        throw error;
      });
  }
  dequeueMessage(id: string) {
    void this.mutate(`/queue/${encodeURIComponent(id)}`, "DELETE").catch(() => {});
  }
  editQueuedMessage(id: string, update: QueuedMessageUpdate, choices?: ContinueChoices): Promise<void> {
    const previous = this.state.queuedMessages.find(entry => entry.key === id);
    if (!previous) return Promise.reject(new Error(NO_LONGER_QUEUED));
    if (this.queueEdits.has(id)) return Promise.reject(new Error("The previous change of this message is still being saved."));
    const value = queuedValueWith(previous.value, update);
    this.queueEdits.set(id, value);
    this.set({ ...this.state, queuedMessages: this.state.queuedMessages.map(entry => entry.key === id ? { ...entry, value } : entry) });
    const basis = this.basis();
    return this.request(`/queue/${encodeURIComponent(id)}${this.windowQuery(basis)}`, "PATCH", { ...update, ...(choices ? { choices } : {}) }).then(data => {
      this.queueEdits.delete(id);
      const result = this.applyServerSession(data, basis);
      this.publish(result.next, data);
      if (!result.applied) this.repoll();
    }).catch(error => {
      this.queueEdits.delete(id);
      this.set({ ...this.state, queuedMessages: this.state.queuedMessages.map(entry => entry.key === id ? previous : entry) });
      if (!choiceRefusalOf(error)) this.fail(error);
      throw error;
    });
  }
  /**
   * Hold a queued message while its editor is open, or renew the hold (shared/queued-message-hold.ts): the agent
   * receives neither it nor the Queue and Steer messages after it until the hold is released or lapses. The queue
   * shows it held at once. A failure goes to the error banner too, unless `report` is false: a renewal's failure is
   * only the promise's, and the queue shows what became of the message.
   */
  async holdQueuedMessage(id: string, options: { report?: boolean } = {}): Promise<QueuedMessageHold> {
    try {
      const hold = (await this.request(`/queue/${encodeURIComponent(id)}/hold`, "POST")) as QueuedMessageHold;
      this.markQueuedHold(id, hold.heldUntil);
      return hold;
    } catch (error) {
      // 404 and 409: delivered, removed or replaced (an edit or a delivery change from another device) meanwhile.
      const gone = error instanceof ChatSessionHttpError && error.fromServer && (error.status === 404 || error.status === 409);
      const failure = gone
        ? new Error(NO_LONGER_QUEUED)
        : new Error(`This message couldn't be held while you edit it: ${error instanceof Error ? error.message : String(error)}. Edit it again to try once more.`);
      if (options.report !== false) this.fail(failure);
      throw failure;
    }
  }
  /**
   * Release this tab's hold of a queued message: its editor closed without saving (a saved edit replaces the
   * message, and the hold with it). Nothing to release is fine. `keepalive`: the page is going away (`pagehide`),
   * so the request outlives it. A failure is only the promise's: the server lets the message go
   * `QUEUED_EDIT_HOLD_MS` after the last renewal anyway.
   */
  async releaseQueuedMessage(id: string, options: { keepalive?: boolean } = {}): Promise<void> {
    this.markQueuedHold(id, null);
    const path = `/queue/${encodeURIComponent(id)}/hold`;
    if (!options.keepalive) {
      await this.request(path, "DELETE");
      return;
    }
    const response = await fetch(`${this.basePath}/${encodeURIComponent(this.sessionId)}${path}`, { method: "DELETE", credentials: "same-origin", keepalive: true });
    if (!response.ok) throw new ChatSessionHttpError(response.status, `Request failed (${response.status})`);
  }
  /**
   * Show a queued message held or not, until the server's queue says so too: its next revision, which a hold taken
   * or released brings. Only whether it is held shows, so a renewal changes nothing here.
   */
  private markQueuedHold(id: string, heldUntil: string | null) {
    const queue = this.state.queuedMessages;
    if (!queue.some(entry => entry.key === id && !entry.heldUntil !== !heldUntil)) return;
    this.set({ ...this.state, queuedMessages: queue.map(entry => {
      if (entry.key !== id) return entry;
      const { heldUntil: _held, ...rest } = entry;
      return heldUntil ? { ...rest, heldUntil } : rest;
    }) });
  }
  /**
   * Move a queued message right before the queued message `before`, or last (null): its place in the order the
   * agent receives the queue (shared/queued-message-hold.ts). The queue shows the new order at once and keeps it
   * while the request is in flight, polls included; then the server's answer shows. Refused, the move is undone,
   * the error banner says why and the queue is polled again. One move at a time: another is refused while one is
   * in flight, which `isMovingQueuedMessage` and `onQueuedMessageMoving` tell.
   */
  moveQueuedMessage(id: string, before: string | null): Promise<void> {
    if (this.queueMove) return Promise.reject(new Error("The previous move in the queue is still being saved."));
    const queue = this.state.queuedMessages;
    const index = queue.findIndex(entry => entry.key === id);
    if (index < 0 || (before !== null && !queue.some(entry => entry.key === before))) {
      const error = new Error(NO_LONGER_QUEUED);
      this.fail(error);
      return Promise.reject(error);
    }
    // Where it is now: right before the message after it, or last.
    const was = queue[index + 1]?.key ?? null;
    if (before === id || before === was) return Promise.resolve();
    this.setQueueMove({ id, before });
    this.set({ ...this.state, queuedMessages: withQueuedMove(queue, id, before) });
    const basis = this.basis();
    return this.request(`/queue/${encodeURIComponent(id)}/move${this.windowQuery(basis)}`, "POST", { before }).then(data => {
      this.setQueueMove(undefined);
      if (data.conversation?.id !== this.sessionId) return this.repoll();
      const result = this.applyServerSession(data, basis);
      this.publish(result.next, data);
      if (!result.applied) this.repoll();
    }).catch(error => {
      this.setQueueMove(undefined);
      // Undone on the queue as it is now. The server may have moved it all the same (its answer lost on the way), and
      // a view keeps its queue until a newer revision arrives: the view forgets its queue's revision, so that the next
      // queue from the server replaces it.
      this.set({
        ...this.state,
        queuedMessages: withQueuedMove(this.state.queuedMessages, id, was),
        queueVersion: this.state.queueVersion ? { ...this.state.queueVersion, revision: -1 } : this.state.queueVersion,
      });
      this.fail(error);
      this.repoll();
      throw error;
    });
  }
  private setQueueMove(move: { id: string; before: string | null } | undefined) {
    this.queueMove = move;
    for (const listener of this.queueMoveListeners) listener(!!move);
  }
  /** Whether a move of a queued message is in flight (`moveQueuedMessage`). */
  isMovingQueuedMessage(): boolean {
    return !!this.queueMove;
  }
  /** Told when a move of a queued message starts (true) and ends (false). */
  onQueuedMessageMoving(listener: (moving: boolean) => void) {
    this.queueMoveListeners.add(listener);
    return () => { this.queueMoveListeners.delete(listener); };
  }
  /** A draft command: its response is the session with the drafts it left. */
  private async draftCommand(path: string, method: string, body: unknown) {
    this.draftChanges += 1;
    const basis = this.basis();
    try {
      const data = await this.request(`${path}${this.windowQuery(basis)}`, method, body);
      if (data.conversation?.id !== this.sessionId) return;
      const result = this.applyServerSession(data, basis);
      this.publish({ ...result.next, drafts: data.drafts ?? [] }, data);
      if (!result.applied) this.repoll();
    } catch (error) {
      // Refused for another device's change: the next poll shows the draft as it is now.
      this.repoll();
      throw error;
    } finally {
      this.draftChanges += 1;
    }
  }
  /** Save one of the conversation's drafts (a new one with `expectedRevision` null); resolves with the draft as saved. */
  async saveDraft(draft: SaveSessionDraft): Promise<SessionDraft | null> {
    await this.draftCommand("/draft", "PUT", draft);
    return this.state.drafts?.find((saved) => saved.id === draft.id) ?? null;
  }
  /** Discard exactly the draft revision shown. */
  async discardDraft(draft: { id: string; revision: number }): Promise<void> {
    await this.draftCommand("/draft", "DELETE", draft);
  }
  /** Send exactly the draft revision shown as an ordinary message; it is a message from then on. */
  async sendDraft(request: SendSessionDraft): Promise<SendChatSessionMessageAck> {
    await this.wentBack();
    this.draftChanges += 1;
    try {
      const ack = (await this.request("/draft/send", "POST", request)) as SendChatSessionMessageAck;
      if (this.state.drafts?.some((draft) => draft.id === request.id)) this.set({ ...this.state, drafts: this.state.drafts.filter((draft) => draft.id !== request.id) });
      this.applyMessageAcknowledgement(ack);
      return ack;
    } catch (error) {
      this.repoll();
      throw error;
    } finally {
      this.draftChanges += 1;
    }
  }
  /** Pins a message of the chat, or unpins it: shown at once. Refused, it shows as it was again, and the failure is
   * thrown. */
  async setPinned(itemId: string, pinned: boolean): Promise<void> {
    if (this.pinning.has(itemId) || isPinned(this.state.pins, itemId) === pinned) return;
    const same = (pin: ChatPin) => pin.itemId === itemId;
    let own = (this.state.pins ?? []).filter(same);
    let failure: Error | undefined;
    this.pinning.set(itemId, pinned);
    this.pinChanges += 1;
    this.set({ ...this.state, pins: this.pinsView(this.state.pins) });
    try {
      own = ((await this.request(`/pins/${encodeURIComponent(itemId)}`, pinned ? "PUT" : "DELETE")) as ChatPins).pins.filter(same);
    } catch (error) {
      // The server says why it refuses; without an answer, the browser's words name neither what failed nor what to do.
      failure = error instanceof ChatSessionHttpError && error.fromServer ? error : new Error(`The message couldn't be ${pinned ? "pinned" : "unpinned"}. Check your connection and try again.`);
    }
    // Only this message's pin is taken from the answer: another one's may have been answered later and arrived before.
    this.pinning.delete(itemId);
    this.pinChanges += 1;
    this.set({ ...this.state, pins: this.pinsView([...(this.state.pins ?? []).filter((pin) => !same(pin)), ...own]) });
    this.repoll();
    if (failure) throw failure;
  }
  /** What a Stop of this chat asks: its working subagents and the agent that started it. */
  stopChoices(): Promise<StopChoicePlan> {
    return this.request("/stop-choices") as Promise<StopChoicePlan>;
  }
  /** What continuing this chat with `input` asks: the sessions stopped together with it and, for an edit or a rollback
   * to `node` (null: a new root branch), the subagents started after it and the branch it was on there. */
  continueChoices(input: ContinueInput, node?: string | null): Promise<ContinueChoicePlan> {
    const query = new URLSearchParams({ input });
    if (node !== undefined) query.set("node", node ?? "");
    return this.request(`/continue-choices?${query}`) as Promise<ContinueChoicePlan>;
  }
  /** Send a queued message now (Force). It continues a stopped chat: `choices` says whether the sessions stopped
   * together with it continue too. Rejects with a choice refusal the caller asks about; other failures show. */
  sendNow(id: string, choices?: ContinueChoices): Promise<void> {
    return this.mutate(`/queue/${encodeURIComponent(id)}/send-now`, "POST", choices ? { choices } : {}, { report: false }).catch((error) => {
      if (!choiceRefusalOf(error)) this.fail(error);
      throw error;
    });
  }
  /**
   * Point the conversation at another recorded node (rewind or continue a
   * branch). `choices` says what becomes of the subagents started after the
   * node and whether the project conversation switches back to the branch it
   * was on there, where those are choices.
   * Rejects with the server error; the caller reports it.
   */
  /**
   * Runs what takes the chat back to an older message (Continue from here), from its first question to the server on. It
   * says whether the chat continues from there. A message sent meanwhile belongs there, and waits for it.
   */
  goBack(work: () => Promise<boolean>): Promise<boolean> {
    this.headRefusal = "";
    const going = work().finally(() => { if (this.goingBack === going) this.goingBack = null; });
    this.goingBack = going;
    return going;
  }
  private goingBack: Promise<boolean> | null = null;
  /** Why the server refused the last way back. */
  private headRefusal = "";
  private async wentBack(): Promise<void> {
    if (this.goingBack && !(await this.goingBack.catch(() => false))) throw new Error(`Not sent: the chat didn't go back to that message. ${this.headRefusal}`.trimEnd());
  }
  moveHead(nodeId: string, choices?: Pick<ContinueChoices, "subagents" | "subagentSessionIds" | "branch" | "confirmPendingToolReplay">) {
    ++this.navigationVersion;
    this.searchPinned = false;
    this.through = null;
    this.focus = undefined;
    // A poll in flight was computed for the previous head and selection.
    this.viewVersion += 1;
    return this.mutate("/conversation/head", "POST", { nodeId, ...(choices && Object.keys(choices).length ? { choices } : {}) }, { report: false }).catch((error: unknown) => {
      this.headRefusal = error instanceof Error ? error.message : "";
      throw error;
    });
  }
  /**
   * Erase a message, a tool call or a fold of tool calls from the chat, for good. The view stays on the branch it
   * shows. Rejects with why it wasn't, which the caller reports.
   */
  async deleteContent(deletion: ChatDeletion): Promise<void> {
    // A poll in flight was computed with what goes.
    this.viewVersion += 1;
    try {
      await this.mutate("/conversation/delete", "POST", deletion, { report: false });
    } catch (error) {
      if (error instanceof ChatSessionHttpError && error.fromServer) throw error;
      // It may be gone all the same: the next poll shows it.
      this.repoll();
      throw new Error("The server didn't answer. Check your connection and try again.");
    }
  }
  /** Stop this chat, with its working subagents unless `subagents` is
   * `continue`, and the user's optional reason for the agent that started it
   * unless `parent` is `quiet`; or, with `jobRootSessionId`, the whole job this
   * chat works in. Either way this
   * chat shows stopping at once. Resolves once the Stop is accepted; rejects
   * when it isn't, with a choice refusal the caller asks about (no banner). */
  stop(options: ChatStopOptions = {}): Promise<void> {
    if (this.stopRequest || this.stopRequested) return this.stopRequest ?? Promise.resolve();
    const previous = this.state.status;
    this.stopRequested = true;
    this.set({ ...this.state, status: { status: "stopping" } });
    const whole = !!options.jobRootSessionId;
    const reason = whole || options.parent === "quiet" ? undefined : normalizeStopReason(options.reason);
    const body = {
      inputId: crypto.randomUUID(),
      ...(reason ? { reason } : {}),
      // The whole job: its main chat stops with every agent working under it, and has no parent to tell.
      ...(whole ? { subagents: "stop" as const } : {
        ...(options.subagents ? { subagents: options.subagents } : {}),
        ...(options.parent ? { parent: options.parent } : {}),
      }),
    };
    const request = this.requestFor(options.jobRootSessionId ?? this.sessionId, "/stop", "POST", body)
      .then(() => this.repoll())
      .catch((error) => {
        if (!choiceRefusalOf(error)) this.fail(error);
        this.stopRequested = false;
        this.set({ ...this.state, status: previous });
        throw error;
      })
      .finally(() => { this.stopRequest = undefined; });
    this.stopRequest = request.catch(() => undefined);
    return request;
  }
  /** Resume the session. `confirmPendingToolReplay` is the user's confirmation
   * that the conversation's pending tool calls run again; `target`
   * the model and worker it continues on, never with a recovery. */
  resume(recovery?: ChatRecoveryRequest, confirmPendingToolReplay = false, target: ChatResumeTarget = {},
    /** Whether the sessions stopped together with this chat continue too. */
    choices?: Pick<ContinueChoices, "group" | "groupSessionIds" | "confirmPendingToolReplay">) {
    const continuation = recovery ? {} : {
      ...(target.selection ? { selection: target.selection } : {}),
      ...(target.workerLabel ? { workerLabel: target.workerLabel } : {}),
      ...(choices && Object.keys(choices).length ? { choices } : {}),
    };
    // Another model or worker is another decision, under its own input identity.
    const key = JSON.stringify(recovery ?? { head: this.state.conversation.head, version: this.state.statusVersion, confirmPendingToolReplay, ...continuation });
    if (this.resumeIntent?.key !== key) this.resumeIntent = { key, inputId: crypto.randomUUID() };
    return this.request("/resume", "POST", { inputId: this.resumeIntent.inputId, ...(recovery ? { recovery } : {}),
      ...(confirmPendingToolReplay ? { confirmPendingToolReplay: true } : {}), ...continuation })
      .then(() => this.repoll())
      .catch((error) => {
        if (!choiceRefusalOf(error)) this.fail(error);
        throw error;
      });
  }
  /**
   * Optimistic, latest-intent-wins completion-email preference: the
   * switch changes immediately, writes are serialized absolute values, an
   * immediate revert is treated as an accidental double-click, and a failed
   * write rolls back to the last confirmed server state with an error.
   */
  setSendEmailNotification(enabled: boolean) {
    this.notification.set(enabled);
  }
  getNotificationPreference(): PreferenceView<boolean> {
    return this.notification.view();
  }
  onNotificationPreference(listener: (view: PreferenceView<boolean>) => void) {
    this.notificationListeners.add(listener);
    return () => { this.notificationListeners.delete(listener); };
  }
}
