/**
 * Windowed conversation protocol.
 *
 * The chat page renders one root-to-leaf path of the conversation tree. The
 * server sends only a window of that path's items and later only the items
 * that changed, instead of the whole transcript on every request. A client
 * keeps a sparse, depth-indexed view of the path: loaded items plus the path
 * length, so the history virtualizer can reserve rows for the rest and load
 * them when they scroll into view.
 *
 * Request: `GET /api/sessions/:id?window=N` with optional
 * - `since=R&leaf=L`: the revision and path leaf the client holds; the
 *   response is a delta relative to them;
 * - `through=X&head=H`: display the path through item X (a branch the user
 *   selected) while the conversation head is still H;
 * - `viewHead=H`: instead of `head`, the head the view was made under, when
 *   the client keeps its branch while the head moves (a search destination);
 * - `outline=full`: the client holds no current outline; with `held=D`, one
 *   that describes the leading D items as they were under the head `viewHead`;
 * - `around=X`: display the path through X with the window centered on it;
 * - `keep=X`, up to `MAX_KEPT_ITEMS` times, in the order of the path after one
 *   that is edited: items the client can't do without, because its reader has
 *   them in view or edits them: a response that takes the place of what the
 *   client holds has them, too, with the path around the first two and the last;
 * - `sections=1`: the client takes a long path in sections: its outline can
 *   have gaps (`ChatOutlineGap`), which the client fills section by section.
 * `GET .../history?leaf=L&from=D&limit=N` returns the path items at depths
 * [D, D+N) above leaf L, fewer where a section ends, and with `outline=1` the
 * outline of the section that holds them; `GET .../items/:itemId` one full
 * item body, and `GET .../calls/:toolCallId` the id of the item holding a
 * tool call.
 */
import type { Conversation, MessageContext, ResponseNode } from "./conversation";
import { buildChatOutline, fillOutlineGap, mergeChatOutline, outlineFacts, type ChatOutline, type ChatOutlineSection } from "./chat-outline";

export const CHAT_WINDOW_VERSION = 1;
/** Items a client requests per window or history page. */
export const DEFAULT_CHAT_WINDOW_SIZE = 40;
export const MAX_CHAT_WINDOW_SIZE = 200;
/** How many items a client can name to keep. */
export const MAX_KEPT_ITEMS = 48;
/** What a page that shows a chat asks for with it. */
export const CHAT_WINDOW_QUERY = { window: DEFAULT_CHAT_WINDOW_SIZE, sections: 1 } as const;

export type ChatWindowItemMeta = {
  /** 0-based position on the displayed path. */
  depth: number;
  /** Children of this item's parent in display order, when there is more than one (branch alternatives). */
  siblings?: string[];
  /** Hidden bodies (tool results and inputs, reasoning) are truncated; `GET .../items/:id` returns the full item. */
  summary?: true;
  /** 1-based launch order of the subagent a completion notice reports. */
  ordinal?: number;
  /**
   * Added and removed lines of the item's edit and write calls whose input
   * the summary shortened, by tool call id (`toolCallLineStats` of the
   * complete input): a row reads "+12 −3" without the complete body.
   */
  lines?: Record<string, [added: number, removed: number]>;
  /**
   * The worker the conversation ran on at this item, for items that carry no
   * `fileOrigin` of their own (messages and notices): resolved from the item's
   * move, its turn's recorded step worker, or the active tail's worker.
   */
  worker?: string;
};

export type ChatWindowPath = {
  /** The item the displayed path is pinned through; null follows the conversation head. */
  through: string | null;
  /** Last item of the path; null for an empty conversation. */
  leaf: string | null;
  /** Number of items on the path. */
  length: number;
  /** Leading path items that are also on the head's branch; deeper items are detached. */
  active: number;
};

export type ChatWindow = {
  v: typeof CHAT_WINDOW_VERSION;
  /**
   * `window`: the included items replace everything a client holds.
   * `delta`: a client keeps its items with depth < `retain`, drops deeper
   * ones, then adds the included items.
   */
  kind: "window" | "delta";
  path: ChatWindowPath;
  retain?: number;
  /** Metadata for every item in `conversation.responses`. */
  items: Record<string, ChatWindowItemMeta>;
  /** Context of the head item, for composer defaults when the head is not loaded. */
  headContext?: MessageContext;
  /**
   * The outline of the whole displayed path: which items stay visible
   * and how tool work folds (`shared/chat-outline.ts`). A `window` carries it
   * whole, with a gap for the sections of a long path that are not loaded; a
   * `delta` carries it from the first changed depth (`outline.from`), or not at
   * all when it did not change. A client's merged view holds it whole.
   */
  outline?: ChatOutline;
};

export type WindowedConversation = Conversation & { window: ChatWindow };

/** A history page: path items above `leaf`. */
export type ChatHistoryPage = {
  id: string;
  revision: number;
  leaf: string;
  leafDepth: number;
  responses: Record<string, ResponseNode>;
  items: Record<string, ChatWindowItemMeta>;
  /** The outline of the section of the path that holds the page, for a client that holds a gap there. */
  outline?: ChatOutlineSection;
};

/** One full (unsummarized) item. */
export type ChatItemBody = { id: string; revision: number; item: ResponseNode };

export function isWindowedConversation(conversation: Conversation | undefined | null): conversation is WindowedConversation {
  return !!conversation && typeof (conversation as Partial<WindowedConversation>).window === "object" && conversation.window !== null;
}

/** Tree navigation shared by the server projector and the client's fallback for full snapshots. */
export interface ConversationTree {
  /** Parent item id; undefined when the item is unknown. */
  parentOf(id: string): string | null | undefined;
  /** Children in display order (timestamp, then insertion). */
  childrenOf(id: string | null): readonly string[];
}

/** Items from the path root to `id` inclusive; stops at an unknown parent or a cycle. */
export function ancestryOf(tree: ConversationTree, id: string): string[] {
  const path: string[] = [];
  const visited = new Set<string>();
  for (let current: string | null | undefined = id; current && !visited.has(current);) {
    const parent = tree.parentOf(current);
    if (parent === undefined) break;
    visited.add(current);
    path.push(current);
    current = parent;
  }
  return path.reverse();
}

function isAncestorOrSelf(tree: ConversationTree, ancestor: string, id: string): boolean {
  const visited = new Set<string>();
  for (let current: string | null | undefined = id; current && !visited.has(current); current = tree.parentOf(current)) {
    if (current === ancestor) return true;
    visited.add(current);
  }
  return false;
}

/**
 * The displayed path, as the history carousel selects it: the ancestry of the
 * pinned item (or of the head), then below it the child on the head's branch,
 * else the earliest child, down to a leaf.
 */
export function displayPath(tree: ConversationTree, head: string | null, through: string | null): string[] {
  const knownHead = head && tree.parentOf(head) !== undefined ? head : null;
  const anchor = through && tree.parentOf(through) !== undefined ? through : knownHead;
  let path: string[];
  if (!anchor) {
    const root = tree.childrenOf(null)[0];
    path = root ? [root] : [];
  } else if (knownHead && isAncestorOrSelf(tree, anchor, knownHead)) {
    path = ancestryOf(tree, knownHead);
  } else {
    path = ancestryOf(tree, anchor);
  }
  const visited = new Set(path);
  for (let current = path.at(-1); current !== undefined;) {
    const next = tree.childrenOf(current)[0];
    if (next === undefined || visited.has(next)) break;
    visited.add(next);
    path.push(next);
    current = next;
  }
  return path;
}

/** Number of leading path items on the head's branch. */
export function activePathLength(tree: ConversationTree, path: readonly string[], indexById: ReadonlyMap<string, number>, head: string | null): number {
  const visited = new Set<string>();
  for (let current: string | null | undefined = head; current && !visited.has(current); current = tree.parentOf(current)) {
    visited.add(current);
    const index = indexById.get(current);
    if (index !== undefined && path[index] === current) return index + 1;
  }
  return 0;
}

/** Sibling metadata for a path item, when its parent has several children. */
export function siblingsOf(tree: ConversationTree, id: string): string[] | undefined {
  const parent = tree.parentOf(id);
  if (parent === undefined) return undefined;
  const siblings = tree.childrenOf(parent);
  return siblings.length > 1 ? [...siblings] : undefined;
}

function timestampKey(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value ?? "");
}

/** A tree over a complete `responses` map (full snapshots from a server without windows). */
export function conversationTree(responses: Record<string, ResponseNode>): ConversationTree {
  const children = new Map<string | null, string[]>();
  for (const [id, node] of Object.entries(responses)) {
    const parent = node.parent && responses[node.parent] ? node.parent : node.parent === null ? null : undefined;
    // Items whose parent is missing are unreachable, as in the full-tree view.
    if (parent === undefined) continue;
    const siblings = children.get(parent) ?? [];
    siblings.push(id);
    children.set(parent, siblings);
  }
  for (const siblings of children.values()) {
    const order = new Map(siblings.map((id, index) => [id, index]));
    siblings.sort((left, right) => {
      const a = timestampKey(responses[left]?.timestamp),
        b = timestampKey(responses[right]?.timestamp);
      return a < b ? -1 : a > b ? 1 : order.get(left)! - order.get(right)!;
    });
  }
  return {
    parentOf: (id) => {
      const node = responses[id];
      if (!node) return undefined;
      return node.parent && responses[node.parent] ? node.parent : node.parent === null ? null : undefined;
    },
    childrenOf: (id) => children.get(id) ?? [],
  };
}

/**
 * The outline of a complete path, as the server builds it from its
 * index: for a complete snapshot from a server without windows, whose items
 * carry their text. Persisted items are untrusted display data; if
 * classifying them fails, the view goes without an outline.
 */
function completePathOutline(tree: ConversationTree, responses: Record<string, ResponseNode>, path: readonly string[], active: number, head: string | null): ChatOutline | undefined {
  try {
    const facts = path.map((id) => {
      const parent = tree.parentOf(id);
      return outlineFacts(responses[id]!, parent === undefined ? 1 : Math.max(1, tree.childrenOf(parent).length));
    });
    return buildChatOutline(facts, { active, headOnPath: head !== null && active > 0 && path[active - 1] === head }).outline;
  } catch {
    return undefined;
  }
}

/**
 * Normalize a complete conversation (from a server without the window
 * protocol, during blue-green overlap) into the windowed view: the whole
 * displayed path is loaded, and the view computes the path's outline itself.
 */
export function windowFromFullConversation(conversation: Conversation, through: string | null = null): WindowedConversation {
  const tree = conversationTree(conversation.responses);
  const head = conversation.head || null;
  const pinned = through && conversation.responses[through] ? through : null;
  const path = displayPath(tree, head, pinned);
  const indexById = new Map(path.map((id, index) => [id, index]));
  const responses: Record<string, ResponseNode> = {};
  const items: Record<string, ChatWindowItemMeta> = {};
  const launches: string[] = [];
  path.forEach((id, depth) => {
    const node = conversation.responses[id]!;
    responses[id] = node;
    const siblings = siblingsOf(tree, id);
    const meta: ChatWindowItemMeta = { depth, ...(siblings ? { siblings } : {}) };
    if (node.type === "user_message" && node.subagentFinished) {
      const index = launches.indexOf(node.subagentFinished.sessionId);
      if (index !== -1) meta.ordinal = index + 1;
    }
    if (node.type === "tool_result")
      for (const entry of Array.isArray(node.toolResults) ? node.toolResults : []) {
        const result = entry?.result as { type?: string; sessionId?: unknown } | undefined;
        if (result?.type === "start_subagent" && typeof result.sessionId === "string" && !launches.includes(result.sessionId)) launches.push(result.sessionId);
      }
    items[id] = meta;
  });
  const headNode = head ? conversation.responses[head] : undefined;
  const active = activePathLength(tree, path, indexById, head);
  const outline = completePathOutline(tree, conversation.responses, path, active, head && conversation.responses[head] ? head : null);
  return {
    ...conversation,
    responses,
    window: {
      v: CHAT_WINDOW_VERSION,
      kind: "window",
      path: { through: pinned, leaf: path.at(-1) ?? null, length: path.length, active },
      items,
      ...(headNode ? { headContext: headNode.context } : {}),
      ...(outline ? { outline } : {}),
    },
  };
}

/**
 * Merge a window or delta response into the view a client holds. The result
 * is always a complete view (`kind: "window"`) of the loaded items, with the
 * whole outline: a delta's outline applies to the held one, and a delta
 * without one leaves it unchanged. A delta outline without a held outline
 * leaves the view without one; the client then asks for a window.
 */
export function mergeConversationWindow(current: Conversation | undefined, incoming: WindowedConversation): WindowedConversation {
  const window = incoming.window;
  const base = { ...window, kind: "window" as const, retain: undefined };
  if (window.kind === "window" || !isWindowedConversation(current)) {
    // A delta outline applies only to a held one.
    const outline = window.outline && mergeChatOutline(undefined, window.outline);
    const { outline: _outline, ...rest } = base;
    return { ...incoming, window: outline ? { ...rest, outline } : rest };
  }
  const retain = Math.min(window.retain ?? 0, window.path.length);
  const path = current.window.path;
  if (
    Object.keys(window.items).length === 0 &&
    retain >= path.length &&
    window.path.through === path.through &&
    window.path.leaf === path.leaf &&
    window.path.length === path.length &&
    window.path.active === path.active &&
    window.headContext === undefined &&
    window.outline === undefined
  ) {
    // Nothing displayed changed: keep the same view objects, so an idle poll
    // re-derives and re-renders nothing.
    const { responses: _responses, window: _window, ...facts } = incoming;
    const { responses: _currentResponses, window: _currentWindow, ...currentFacts } = current;
    if (JSON.stringify(facts) === JSON.stringify(currentFacts)) return current;
    return { ...incoming, responses: current.responses, window: current.window };
  }
  const responses: Record<string, ResponseNode> = {};
  const items: Record<string, ChatWindowItemMeta> = {};
  const idByDepth = new Map<number, string>();
  for (const [id, meta] of Object.entries(current.window.items)) {
    const response = current.responses[id];
    if (!response || meta.depth >= retain) continue;
    responses[id] = response;
    items[id] = meta;
    idByDepth.set(meta.depth, id);
  }
  for (const [id, meta] of Object.entries(window.items)) {
    const response = incoming.responses[id];
    if (!response || meta.depth >= window.path.length) continue;
    const previous = idByDepth.get(meta.depth);
    if (previous !== undefined && previous !== id) {
      delete responses[previous];
      delete items[previous];
    }
    responses[id] = response;
    items[id] = meta;
    idByDepth.set(meta.depth, id);
  }
  const { outline: _outline, ...rest } = base;
  const held = current.window.outline;
  // Absent from a delta: unchanged.
  const outline = window.outline ? mergeChatOutline(held, window.outline) : held;
  return {
    ...incoming,
    responses,
    window: {
      ...rest,
      items,
      headContext: window.headContext ?? current.window.headContext,
      ...(outline ? { outline } : {}),
    },
  };
}

/**
 * Add a history page to the view, and the outline of its section where the
 * view has a gap. The page applies only while its leaf is still on the
 * displayed path at the same depth; otherwise the path changed while it
 * loaded and the rows request it again.
 */
export function mergeHistoryPage(current: WindowedConversation, page: ChatHistoryPage): WindowedConversation | null {
  const leafMeta = current.window.items[page.leaf];
  const leafOnPath = current.window.path.leaf === page.leaf ? page.leafDepth === current.window.path.length - 1 : leafMeta?.depth === page.leafDepth;
  if (!leafOnPath) return null;
  const responses = { ...current.responses };
  const items = { ...current.window.items };
  const idByDepth = new Map(Object.entries(items).map(([id, meta]) => [meta.depth, id]));
  for (const [id, meta] of Object.entries(page.items)) {
    const response = page.responses[id];
    if (!response || meta.depth >= current.window.path.length) continue;
    const previous = idByDepth.get(meta.depth);
    // Loaded items are at least as new as the page; keep them.
    if (previous !== undefined) continue;
    responses[id] = response;
    items[id] = meta;
    idByDepth.set(meta.depth, id);
  }
  const held = current.window.outline;
  const outline = held && page.outline ? fillOutlineGap(held, page.outline) : held;
  return { ...current, responses, window: { ...current.window, items, ...(outline ? { outline } : {}) } };
}

/** Replace one item with its full body, keeping its window metadata. Its
 * calls' line counts (`lines`) stay: they were counted from the complete inputs. */
export function mergeItemBody(current: WindowedConversation, body: ChatItemBody): WindowedConversation | null {
  const meta = current.window.items[body.id];
  if (!meta || !current.responses[body.id]) return null;
  const { summary: _summary, ...full } = meta;
  return {
    ...current,
    responses: { ...current.responses, [body.id]: body.item },
    window: { ...current.window, items: { ...current.window.items, [body.id]: full } },
  };
}

/**
 * What takes the place of loaded items (all of them after a deletion or on another branch, the changed ones of a delta)
 * brings them shortened again. Open rows go on showing the full bodies that were loaded for them until those are loaded
 * again: with the short ones they would shrink for that moment and move what is below them. An item that has changed
 * otherwise, for example by the deletion of one of its calls, shows as it came.
 */
export function withLoadedBodies(view: WindowedConversation, before: Conversation): WindowedConversation {
  let responses: Record<string, ResponseNode> | undefined;
  for (const [id, meta] of Object.entries(view.window.items)) {
    const loaded = meta.summary && before.responses[id];
    if (!loaded || loaded === view.responses[id] || !isShortened(view.responses[id], loaded)) continue;
    responses ??= { ...view.responses };
    responses[id] = loaded;
  }
  return responses ? { ...view, responses } : view;
}

/** Whether `short` is `full` with long texts and lists cut inside its calls and results (the server's summaries). A list
 * of the item's own, such as its calls, is never cut: one that is shorter has lost something. */
function isShortened(short: unknown, full: unknown, depth = 0): boolean {
  if (Object.is(short, full)) return true;
  if (typeof short === "string") return typeof full === "string" && short.endsWith("…") && full.startsWith(short.slice(0, -1));
  if (!short || !full || typeof short !== "object" || typeof full !== "object" || Array.isArray(short) !== Array.isArray(full)) return false;
  const fields = Object.keys(short), whole = Object.keys(full);
  if (Array.isArray(short) && depth > 2 ? fields.length > whole.length : fields.length !== whole.length) return false;
  return fields.every((field) => field in full && isShortened((short as Record<string, unknown>)[field], (full as Record<string, unknown>)[field], depth + 1));
}

/** Loaded path items in depth order. */
export function loadedPathItems(conversation: WindowedConversation): ResponseNode[] {
  return Object.entries(conversation.window.items)
    .filter(([id, meta]) => conversation.responses[id] && meta.depth < conversation.window.path.length)
    .sort((left, right) => left[1].depth - right[1].depth)
    .map(([id]) => conversation.responses[id]!);
}

/** The loaded items of the path, by depth. */
export function loadedIdsByDepth(conversation: WindowedConversation): Map<number, string> {
  const ids = new Map<number, string>();
  for (const [id, meta] of Object.entries(conversation.window.items)) {
    if (meta.depth < conversation.window.path.length && conversation.responses[id]) ids.set(meta.depth, id);
  }
  return ids;
}
