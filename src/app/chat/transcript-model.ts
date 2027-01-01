/**
 * The transcript's rows: the outline's blocks laid out as the
 * history virtualizer's rows, for the disclosures that are open.
 *
 * - An item block is one row: a message, agent text, a question, a card, an
 *   MCP call that involves the user.
 * - A folded segment is one row (its line, "Worked for 1m 28s"); open, it
 *   adds one row per item it covers, which shows the item's parts there (tool
 *   calls, a platform notice, results without their call) and a step's
 *   thinking, indented below the line. A pinned block, and a segment of one
 *   part (folding one row saves nothing), is its item's row.
 * - While the agent works, the work after the last item block is the live
 *   segment: a "Working" header and its last three parts, with "Show N earlier".
 *   While the chat is paused the header says so; a pause without tool calls
 *   before it has none, and its notice shows alone.
 * - A divider closes each turn (a user message, or the user's answers to a
 *   question, starts one), and the part of the path the chat continues from
 *   where a later part shows below it, faded (Continue from here): that one
 *   says so. None stands between messages that the agent read together. It
 *   names what the turn ran on (`turnRun`), read from the turn's last items,
 *   and loads the one it reads next.
 *
 * Which of a step's calls are tool work the outline decides (an MCP call's
 * results do): a work or part row carries its step's item block, from
 * which `outlineStepCallRoles` reads it.
 *
 * Folded segments need none of their items. Rows whose item is not loaded
 * yet render placeholders and name the depths they need (`rowNeeds`): an item
 * row also needs the results of the calls that show with it, wherever they
 * are on the path, and an answers row the step that asked its questions,
 * which it shows again.
 *
 * A long chat's outline has gaps for the sections that are not loaded. A gap
 * is one row, about as tall as the rows it stands for: the page keeps its
 * height as a section takes its place.
 */
import { agentOfModel } from "../../../shared/agent-hosts";
import type { ResponseNode } from "../../../shared/conversation";
import { loadedIdsByDepth, type ChatWindowItemMeta, type WindowedConversation } from "../../../shared/chat-window";
import { shownSelectionOf, type ContextSelection } from "../../../shared/model-selection";
import { namesRunOption } from "@ricsam/r5d-api/model-options";
import {
  blockDepth,
  blockSpan,
  buildChatOutline,
  compareOutlineParts,
  NO_OUTLINE_ROWS,
  outlineFacts,
  outlineStepCallRoles,
  shiftBlock,
  type ChatOutline,
  type ChatOutlineBlock,
  type ChatOutlineCounts,
  type ChatOutlineFacts,
  type ChatOutlineGap,
  type ChatOutlineItem,
  type ChatOutlineWork,
} from "../../../shared/chat-outline";
import { isToolRecord, toolEntries } from "../../../shared/tool-display-data";
import { userRequestAgentDismissal } from "../../../shared/user-requests";
import type { MessageGroup } from "./chat-state";

/** A loaded item of the displayed path. */
export type TranscriptItem = {
  depth: number;
  id: string;
  node: ResponseNode;
  /** Its rendered messages; undefined for an item with nothing to show. */
  group?: MessageGroup;
  meta?: ChatWindowItemMeta;
};

/** The items of the displayed path, of which only some are loaded. */
export type TranscriptItems = {
  /** Items on the path, loaded or not. */
  length: number;
  /** The loaded ones, in path order. */
  loaded: readonly TranscriptItem[];
  /** The loaded item at this depth. */
  at: (depth: number) => TranscriptItem | undefined;
  /** The loaded item with this ID. */
  find: (id: string) => TranscriptItem | undefined;
};

export function transcriptItems(conversation: WindowedConversation, groups: ReadonlyMap<string, MessageGroup>): TranscriptItems {
  const { path, items } = conversation.window;
  const byDepth = new Map<number, TranscriptItem>();
  const byId = new Map<string, TranscriptItem>();
  for (const [depth, id] of [...loadedIdsByDepth(conversation)].sort(([left], [right]) => left - right)) {
    const item = { depth, id, node: conversation.responses[id]!, group: groups.get(id), meta: items[id] };
    byDepth.set(depth, item);
    byId.set(id, item);
  }
  return { length: path.length, loaded: [...byDepth.values()], at: (depth) => byDepth.get(depth), find: (id) => byId.get(id) };
}

export type TranscriptPartKind = "call" | "notice" | "orphan";

export type TranscriptPartRow = {
  type: "part";
  key: string;
  depth: number;
  id: string;
  index: number;
  kind: TranscriptPartKind;
  block: ChatOutlineWork;
  /** The item block of the part's step, when it has one: which of the step's calls show with it, not as tool work. */
  itemBlock?: ChatOutlineItem;
  /** Inside an open segment: indented under its line. */
  nested: boolean;
  /** In the live segment. */
  live: boolean;
  detached: boolean;
};

export type TranscriptRow =
  /**
   * A visible item. `asked`: on the user's answers to questions, the depth of
   * the step that asked them, which the row loads too: the answers show the
   * questions again, read-only.
   */
  | { type: "item"; key: string; depth: number; id: string; block: ChatOutlineItem; detached: boolean; asked?: number }
  | { type: "segment"; key: string; openKey: string; block: ChatOutlineWork; open: boolean; detached: boolean }
  /**
   * One item of a work block: its parts there (tool calls, a notice, results
   * without their call), and its thinking before its first call. One row per
   * depth, loaded or not, so loading an item changes row sizes, never the
   * rows: the history virtualizer keeps what the reader sees in place when
   * rows change size, and when a section takes a gap's place, but not when
   * other rows appear above it. `itemBlock` as on a part.
   */
  | { type: "work"; key: string; depth: number; block: ChatOutlineWork; itemBlock?: ChatOutlineItem; nested: boolean; live: boolean; detached: boolean }
  /** A part of the folded live segment's last rows. */
  | TranscriptPartRow
  | { type: "live"; key: string; openKey: string; calls: number; start: string; open: boolean }
  | { type: "earlier"; key: string; openKey: string; count: number }
  /** A section of the chat that is not loaded, about as tall as its rows. */
  | { type: "gap"; key: string; block: ChatOutlineGap; height: number }
  /**
   * Closes a turn: when it ended and started (unless it did in a gap), and
   * what it ran on (`run`, as far as its loaded items say). `needs` is the
   * depth of the item it reads next, which is not loaded yet. `head`: the chat
   * continues from here, and leaves the later part of the path behind.
   */
  | { type: "divider"; key: string; time: string; start?: string; head: boolean; detached: boolean; run?: TurnRun; needs?: number };

/**
 * What a turn ran on, as its divider names it: the provider, model
 * and effort the context of its latest item records (a context that names no
 * model ran on its scope's default one), and the worker of its latest item
 * that records one: an agent step or a tool result (`fileOrigin`). Messages,
 * answers, cards and notices record the turn's context but no worker, and
 * steps recorded before r5d recorded their worker name none either. `ranModel`
 * is the model that gave the turn's last answer, as far as it says.
 */
export type TurnRun = { selection: ContextSelection; worker?: string; ranModel?: string };

/** The heights rows have about, before they are measured. */
export const ROW_HEIGHT = { user: 84, item: 96, divider: 60, line: 28 } as const;
/** The gaps of a chat together are no taller: a browser cuts a page off somewhere past 17 million pixels. */
const MAX_GAPS_HEIGHT = 8_000_000;

/** The height the rows between two places of the path have about (each half a pixel more, as the virtualizer takes them). */
function rowsHeight(from: ChatOutlineCounts, to: ChatOutlineCounts): number {
  return (
    (to.user - from.user) * (ROW_HEIGHT.user + ROW_HEIGHT.divider + 1) +
    (to.item - from.item) * (ROW_HEIGHT.item + 0.5) +
    (to.segment + to.work - from.segment - from.work) * (ROW_HEIGHT.line + 0.5)
  );
}

/** How many of a turn's last items its divider reads, at most, for the worker and the model that ran. */
const TURN_RUN_ITEMS = 4;

/** An item's recorded worker label; persisted items are untrusted display data. */
export function recordedWorkerLabel(node: ResponseNode): string | undefined {
  const label = (node.fileOrigin as { worker?: { label?: unknown } } | undefined)?.worker?.label;
  return typeof label === "string" && label.trim() ? label : undefined;
}

/** The model that gave an answer, where it says so; persisted items are untrusted display data. */
export function recordedRanModel(node: ResponseNode): string | undefined {
  const model: unknown = node.type === "assistant_message" ? node.ranModel : undefined;
  return typeof model === "string" && model.trim() ? model : undefined;
}

function movedWorkerLabel(node: ResponseNode): string | undefined {
  if (node.type === "user_message") {
    const to = (node.workerMove as { to?: unknown } | undefined)?.to;
    if (typeof to === "string" && to.trim()) return to;
  }
  return undefined;
}

/** The user's message, or their answers to the agent's questions, starts a turn. */
function isTurnStarterNode(node: ResponseNode): boolean {
  if (node.type === "user_message") {
    return (
      !node.subagentFinished &&
      !node.modelFailure &&
      !node.providerUnavailable &&
      !node.freshContext &&
      !node.workspaceRemediation &&
      node.origin?.kind !== "platform"
    );
  }
  if (node.type === "tool_result")
    return toolEntries(node.toolResults).some((entry) => {
      const result = isToolRecord(entry) && isToolRecord(entry.result) ? entry.result : undefined;
      return result?.type === "ask_user_questions" && !userRequestAgentDismissal(result);
    });
  return false;
}

/**
 * What `said` reads from the item nearest to `depth` in the same loaded turn: from a message that starts the turn on,
 * else from the items before it, then from those after it.
 */
function nearestInTurn<T>(items: TranscriptItems, depth: number, said: (node: ResponseNode) => T | undefined): T | undefined {
  const node = items.at(depth)?.node;
  if (!node) return undefined;
  if (!isTurnStarterNode(node)) {
    for (let i = depth - 1; i >= 0; i--) {
      const candidate = items.at(i)?.node;
      if (!candidate) break;
      const found = said(candidate);
      if (found !== undefined) return found;
      if (isTurnStarterNode(candidate)) break;
    }
  }
  for (let i = depth + 1; i < items.length; i++) {
    const candidate = items.at(i)?.node;
    if (!candidate || isTurnStarterNode(candidate)) return undefined;
    const found = said(candidate);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** Whether two items ran on the same model, as their contexts name it: a Resume may go on with a turn on another one. */
const onSameModel = (one: ResponseNode, other: ResponseNode) => one.context?.model === other.context?.model;

/** The model that answered at `depth`: the item's own, else that of the nearest answer on the same model in the same loaded
 * turn. Messages right behind one another have the same answer: the agent read them together. */
export function itemRanModel(items: TranscriptItems, depth: number): string | undefined {
  const node = items.at(depth)?.node;
  if (!node) return undefined;
  const startsTurnAt = (at: number) => {
    const candidate = items.at(at)?.node;
    return !!candidate && isTurnStarterNode(candidate);
  };
  let from = depth;
  while (startsTurnAt(from) && startsTurnAt(from + 1)) from++;
  return recordedRanModel(node) ?? nearestInTurn(items, from, (candidate) => (onSameModel(candidate, node) ? recordedRanModel(candidate) : undefined));
}

/**
 * The worker the conversation ran on at `depth`: the item's own
 * recorded `fileOrigin` worker (steps and tool results), an explicit move on
 * the message, the server-resolved `meta.worker` (which sees folded work and
 * model requests), or—for unwindowed snapshots without `meta.worker`—the
 * nearest recorded worker in the same loaded turn.
 */
export function itemWorkerLabel(items: TranscriptItems, depth: number): string | undefined {
  const item = items.at(depth);
  if (!item) return undefined;
  const node = item.node;
  const direct = recordedWorkerLabel(node);
  if (direct) return direct;
  const moved = movedWorkerLabel(node);
  if (moved) return moved;
  const metaWorker = item.meta?.worker;
  if (typeof metaWorker === "string" && metaWorker.trim()) return metaWorker;
  return nearestInTurn(items, depth, (candidate) => recordedWorkerLabel(candidate) ?? movedWorkerLabel(candidate));
}

/**
 * What the turn whose items are at depths `first`…`last` ran on, from its
 * last items, latest first: the selection of the latest loaded item, the
 * worker of the latest one that records a worker and, for Claude Code, the
 * model of the latest answer on that selection's model that says it. Reading
 * stops at an item that is not loaded, which the divider needs (`needs`) only
 * while it has no worker, and after `TURN_RUN_ITEMS` items, so a turn whose
 * items record no worker never loads more than those.
 */
export function turnRun(items: TranscriptItems, first: number, last: number): { run?: TurnRun; needs?: number } {
  let latest: ResponseNode | undefined;
  let selection: ContextSelection | undefined;
  let worker: string | undefined;
  let ranModel: string | undefined;
  const known = (): { run?: TurnRun } =>
    selection && (worker || selection.model || namesRunOption(selection)) ? { run: { selection, ...(worker ? { worker } : {}), ...(ranModel ? { ranModel } : {}) } } : {};
  for (let depth = last; depth >= Math.max(first, last - TURN_RUN_ITEMS + 1); depth--) {
    const item = items.at(depth);
    if (!item) return { ...known(), ...(worker ? {} : { needs: depth }) };
    const node = item.node;
    latest ??= node;
    selection ??= shownSelectionOf(node.context);
    const metaWorker = item.meta?.worker;
    worker ??= recordedWorkerLabel(node) ?? (typeof metaWorker === "string" && metaWorker.trim() ? metaWorker : undefined);
    if (onSameModel(node, latest)) ranModel ??= recordedRanModel(node);
    // Only a Claude Code alias needs the model that ran to be named.
    if (worker && (ranModel || agentOfModel(selection.model ?? "") !== "claude-code")) break;
  }
  return known();
}

function itemFacts(item: TranscriptItem): ChatOutlineFacts {
  return outlineFacts(item.node, item.meta?.siblings?.length ?? 1);
}

/** The facts of the items from depth `from` on. An unloaded one stands in as a step of unknown text: shown, never a turn's start. */
function pathFacts(items: TranscriptItems, from: number): ChatOutlineFacts[] {
  return Array.from({ length: items.length - from }, (_, index) => {
    const item = items.at(from + index);
    return item ? itemFacts(item) : { id: `depth:${from + index}`, time: "", siblings: 1, type: "step", text: null, calls: [] };
  });
}

/**
 * The outline to lay out: the server's, extended over items it does not
 * cover yet (an accepted message shown before the next poll), or one built
 * from the items themselves when there is none (a complete snapshot).
 */
export function resolveTranscriptOutline(items: TranscriptItems, outline: ChatOutline | undefined, path: { active: number; headOnPath: boolean }): ChatOutline {
  const length = items.length;
  if (!outline) return buildChatOutline(pathFacts(items, 0), path).outline;
  if (outline.length >= length) {
    return outline.length === length ? outline : { length, blocks: outline.blocks.filter((block) => blockSpan(block)[1] < length) };
  }
  const covered = outline.length;
  const tail = buildChatOutline(pathFacts(items, covered), {
    active: Math.max(0, path.active - covered),
    headOnPath: path.headOnPath && path.active > covered,
  }).outline;
  return { length, blocks: [...outline.blocks, ...tail.blocks.flatMap((block) => (block.type === "gap" ? [] : [shiftBlock(block, covered)]))] };
}

export function blockStartTime(block: ChatOutlineItem | ChatOutlineWork): string {
  return block.type === "item" ? block.time : block.start;
}

export function blockEndTime(block: ChatOutlineItem | ChatOutlineWork): string {
  return block.type === "item" ? block.time : block.end;
}

export function hasStepText(node: ResponseNode | undefined): boolean {
  return node?.type === "assistant_message" && typeof node.content === "string" && node.content.trim() !== "";
}

export function stepThinking(node: ResponseNode | undefined): string | undefined {
  if (node?.type !== "assistant_message") return undefined;
  const content = node.thinking?.content;
  return typeof content === "string" && content.trim() ? content : undefined;
}

/** Index of a step's first tool call that shows as tool work; `itemBlock` is the step's item block. */
function firstWorkCall(node: ResponseNode, itemBlock: ChatOutlineItem | undefined): number {
  if (node.type !== "assistant_message") return -1;
  return outlineStepCallRoles(node.toolCalls, itemBlock).indexOf("work");
}

/** A loaded item's parts in a work block, in order; `itemBlock` is its step's item block. */
export function blockParts(item: TranscriptItem, block: ChatOutlineWork, itemBlock: ChatOutlineItem | undefined): Array<{ index: number; kind: TranscriptPartKind }> {
  const node = item.node;
  let parts: Array<{ index: number; kind: TranscriptPartKind }>;
  if (node.type === "assistant_message") {
    parts = outlineStepCallRoles(node.toolCalls, itemBlock).flatMap((role, index) => (role === "work" ? [{ index, kind: "call" as const }] : []));
  } else if (node.type === "tool_result") {
    parts = (block.orphans ?? []).filter(([depth]) => depth === item.depth).map(([, index]) => ({ index, kind: "orphan" as const }));
  } else {
    const facts = itemFacts(item);
    parts = facts.type === "user" && facts.role === "notice" ? [{ index: 0, kind: "notice" }] : [];
  }
  return parts.filter(
    (part) =>
      compareOutlineParts({ depth: item.depth, index: part.index }, block.first) >= 0 &&
      compareOutlineParts({ depth: item.depth, index: part.index }, block.last) <= 0,
  );
}

export function segmentOpenKey(block: ChatOutlineWork): string {
  return `seg:${block.first.id}:${block.first.index}`;
}

/** A work block of one part: a call, a platform notice or a result without its call. */
export function singlePart(block: ChatOutlineWork): boolean {
  return compareOutlineParts(block.first, block.last) === 0;
}

const gapRowKey = (gap: ChatOutlineGap) => `g:${gap.from}:${gap.to}`;

/** The row of an item in a work block, by its place in the block: a deletion changes the depths of all that follows it, and
 * rows with other keys would be measured anew and push what is above them. */
export function workRowKey(block: ChatOutlineWork, depth: number): string {
  return `w:${block.first.id}:${block.first.index}:${depth - block.first.depth}`;
}

/** The work after the last visible item: what the live segment shows while the agent works. */
export function trailingWork(outline: ChatOutline): ChatOutlineWork[] {
  const last = outline.blocks.findLastIndex((block) => block.type !== "work");
  return outline.blocks.slice(last + 1) as ChatOutlineWork[];
}

/** Depth of the current turn's first item: the user's last message or answers, else 0. A turn that started in a gap has the
 * items after it. */
export function currentTurnDepth(outline: ChatOutline): number {
  for (let index = outline.blocks.length - 1; index >= 0; index--) {
    const block = outline.blocks[index]!;
    if (block.type === "item" && (block.kind === "user" || block.kind === "answers")) return block.depth;
    if (block.type === "gap" && block.end.user > block.start.user) return block.to + 1;
  }
  return 0;
}

/** The live segment's disclosure key (its earlier rows), for the trailing work. */
export function liveOpenKey(trailing: ChatOutlineWork[]): string | null {
  const first = trailing[0];
  return first ? `live:${first.first.id}:${first.first.index}` : null;
}

/** What a loaded item shows in a work block: its parts, and whether its thinking shows before them (the step has no text, and its first call is here). */
export function workRowContent(
  item: TranscriptItem,
  block: ChatOutlineWork,
  itemBlock: ChatOutlineItem | undefined,
): { parts: Array<{ index: number; kind: TranscriptPartKind }>; thinking: boolean } {
  const parts = blockParts(item, block, itemBlock);
  const node = item.node;
  const thinking =
    !hasStepText(node) && !!stepThinking(node) && parts.some((part) => part.kind === "call" && part.index === firstWorkCall(node, itemBlock));
  return { parts, thinking };
}

export type TranscriptLayout = {
  rows: TranscriptRow[];
  /** The live segment was laid out (it takes the streaming calls as its own). */
  live: boolean;
  /** Item depth of each row, for loading and for jumping to items. */
  rowOfItem: Map<string, number>;
};

/** The user's message, or their answers to the agent's questions, starts a turn. */
const startsTurn = (block: ChatOutlineBlock) => block.type === "item" && (block.kind === "user" || block.kind === "answers");

export function buildTranscriptRows(input: {
  items: TranscriptItems;
  outline: ChatOutline;
  active: number;
  /** Depth of the head on the path, or -1. */
  headDepth: number;
  /** The agent works: trailing tool work is the live segment. */
  running: boolean;
  /** The chat is paused in the middle of that, and goes on by itself. */
  paused: boolean;
  /** The model is writing text: the recorded work above it is no longer live. */
  streamingText: boolean;
  streamingCalls: number;
  isOpen: (key: string) => boolean;
}): TranscriptLayout {
  const { items, outline, active, headDepth, running, paused, streamingText, streamingCalls, isOpen } = input;
  const blocks = outline.blocks;
  const rows: TranscriptRow[] = [];
  const rowOfItem = new Map<string, number>();
  const detachedAt = (depth: number) => depth >= active;
  // Each step's item block, which says which of its calls are not tool work.
  const itemBlocks = new Map<number, ChatOutlineItem>();
  for (const block of blocks) if (block.type === "item") itemBlocks.set(block.depth, block);
  // The step that asked the questions of each answers item: the reverse of
  // the question item's `results`. One in an earlier section the answers name (`asked`).
  const askedAt = new Map<number, number>();
  for (const block of blocks) {
    if (block.type !== "item" || block.kind !== "question") continue;
    for (const [, depth] of block.results ?? []) if (!askedAt.has(depth)) askedAt.set(depth, block.depth);
  }

  const partRow = (item: TranscriptItem, part: { index: number; kind: TranscriptPartKind }, block: ChatOutlineWork, nested: boolean, live: boolean): TranscriptPartRow => ({
    type: "part",
    key: `r:${item.id}:${part.index}`,
    depth: item.depth,
    id: item.id,
    index: part.index,
    kind: part.kind,
    block,
    itemBlock: itemBlocks.get(item.depth),
    nested,
    live,
    detached: detachedAt(item.depth),
  });

  /** A work block's rows: one per item depth, loaded or not. */
  const blockRows = (block: ChatOutlineWork, nested: boolean, live: boolean): TranscriptRow[] => {
    const out: TranscriptRow[] = [];
    for (let depth = block.first.depth; depth <= block.last.depth; depth++) {
      out.push({ type: "work", key: workRowKey(block, depth), depth, block, itemBlock: itemBlocks.get(depth), nested, live, detached: detachedAt(depth) });
    }
    return out;
  };

  /** The last `limit` part rows of the live blocks, as far back as items are loaded. */
  const liveTail = (live: ChatOutlineWork[], limit: number): TranscriptRow[] => {
    const out: TranscriptRow[] = [];
    for (let b = live.length - 1; b >= 0; b--) {
      const block = live[b]!;
      for (let depth = block.last.depth; depth >= block.first.depth; depth--) {
        const item = items.at(depth);
        if (!item) return out;
        const parts = blockParts(item, block, itemBlocks.get(depth));
        for (let p = parts.length - 1; p >= 0; p--) {
          out.unshift(partRow(item, parts[p]!, block, true, true));
          if (out.length >= limit) return out;
        }
      }
    }
    return out;
  };

  const trailing = trailingWork(outline);
  const trailingCalls = trailing.reduce((sum, block) => sum + Object.values(block.calls).reduce((total, count) => total + count, 0), 0);
  const live = running && !streamingText && trailing.length > 0 && (!paused || trailingCalls > 0);
  const end = live ? blocks.length - trailing.length : blocks.length;
  const lastGap = blocks.findLast((block): block is ChatOutlineGap => block.type === "gap");
  const gapScale = lastGap ? Math.min(1, MAX_GAPS_HEIGHT / rowsHeight(NO_OUTLINE_ROWS, lastGap.end)) : 1;

  // A turn starts at a user message; a divider follows its last block. Where
  // the head's part of the path ends and a later part shows below it, faded
  // (Continue from here), a divider closes the head's part and says that the
  // chat continues from there, whatever the head is: a message, a call or a
  // result. At the end of the path the chat continues from there anyway.
  let turnStart = 0;
  // The turn started in the gap before: when is not known.
  let startedInGap = false;
  const leavesBehind = headDepth >= 0 && active < items.length;
  // From `turnStart` on there is no gap.
  const divider = (from: number, to: number, key: string, head: boolean): TranscriptRow => {
    const first = blocks[from] as ChatOutlineItem | ChatOutlineWork;
    const last = blocks[to] as ChatOutlineItem | ChatOutlineWork;
    // The turn's last item: an item block's, or the item of a work block's
    // last part (a call's step, a notice, a result without its call).
    const lastDepth = last.type === "item" ? last.depth : last.last.depth;
    const { run, needs } = turnRun(items, blockDepth(first), lastDepth);
    // A call the chat went back to has its old result below: its part ends with the head, not with that result.
    const headTime = head ? items.at(headDepth)?.node.timestamp : undefined;
    return {
      type: "divider",
      key,
      time: headTime ? String(headTime) : blockEndTime(last),
      ...(startedInGap ? {} : { start: blockStartTime(first) }),
      head,
      detached: detachedAt(lastDepth),
      ...(run ? { run } : {}),
      ...(needs !== undefined ? { needs } : {}),
    };
  };

  for (let index = 0; index < end; index++) {
    const block = blocks[index]!;
    if (block.type === "gap") {
      const height = Math.max(1, Math.round(rowsHeight(block.start, block.end) * gapScale));
      rows.push({ type: "gap", key: gapRowKey(block), block, height });
      turnStart = index + 1;
      startedInGap = true;
      continue;
    }
    const previous = blocks[index - 1];
    if (leavesBehind && previous && index > turnStart && detachedAt(blockDepth(block)) && !detachedAt(blockDepth(previous))) {
      rows.push(divider(turnStart, index - 1, `d:head:${items.at(headDepth)?.id ?? headDepth}`, true));
      turnStart = index;
      startedInGap = false;
    }
    if (block.type === "item") {
      if (startsTurn(block)) {
        // Right behind another message there is no turn to close: the agent read both together, or wrote nothing in between.
        if (index > turnStart && previous && !startsTurn(previous)) rows.push(divider(turnStart, index - 1, `d:${block.id}`, false));
        turnStart = index;
        startedInGap = false;
      }
      rowOfItem.set(block.id, rows.length);
      const asked = block.kind === "answers" ? (block.asked ?? askedAt.get(block.depth)) : undefined;
      rows.push({ type: "item", key: `i:${block.id}`, depth: block.depth, id: block.id, block, detached: detachedAt(block.depth), ...(asked !== undefined ? { asked } : {}) });
      continue;
    }
    if (block.pin || singlePart(block)) {
      rows.push(...blockRows(block, false, false));
      continue;
    }
    const openKey = segmentOpenKey(block);
    const open = isOpen(openKey);
    rows.push({ type: "segment", key: `s:${block.first.id}:${block.first.index}`, openKey, block, open, detached: detachedAt(block.first.depth) });
    if (open) rows.push(...blockRows(block, true, false));
  }

  if (live) {
    const first = trailing[0]!;
    const openKey = liveOpenKey(trailing)!;
    const open = isOpen(openKey);
    const parts = trailing.reduce((sum, block) => sum + (block.notices ?? 0), trailingCalls);
    rows.push({ type: "live", key: "live", openKey, calls: trailingCalls + streamingCalls, start: first.start, open });
    if (open) for (const block of trailing) rows.push(...blockRows(block, true, true));
    else {
      const tail = liveTail(trailing, 3);
      const hidden = parts - tail.length;
      if (hidden > 0) rows.push({ type: "earlier", key: "live:earlier", openKey, count: hidden });
      rows.push(...tail);
    }
  } else if (!running && end > 0 && blocks.length > 0 && end > turnStart) {
    // What the chat left behind can be a call's old result alone, which its row shows: no block below marks it.
    rows.push(divider(turnStart, end - 1, "d:end", leavesBehind && !detachedAt(blockDepth(blocks[end - 1]!))));
  }
  return { rows, live, rowOfItem };
}

/**
 * The depths a row needs loaded to render, as ranges: its item, the results
 * its call rows show, an item's results of the calls that show with it
 * (an MCP call that involves the user, an environment request, a question),
 * which can be anywhere below it, the step that asked the questions an
 * answers item answers, anywhere above it, and the item a divider
 * reads next.
 */
export function rowNeeds(row: TranscriptRow): Array<[number, number]> {
  switch (row.type) {
    case "item":
      return [
        [row.depth, row.depth],
        ...(row.block.results ?? []).map(([, depth]): [number, number] => [depth, depth]),
        ...(row.asked !== undefined ? [[row.asked, row.asked] as [number, number]] : []),
      ];
    case "work":
    case "part":
      // A call's result follows it closely; the window loads in pages anyway.
      return [[row.depth, Math.min(row.block.to, row.depth + 40)]];
    case "divider":
      return row.needs === undefined ? [] : [[row.needs, row.needs]];
    default:
      return [];
  }
}

/** The depths of `rows`' needs that are not loaded, by `rowNeeds`, within the path. */
export function missingDepths(rows: Iterable<TranscriptRow>, items: TranscriptItems): Set<number> {
  const missing = new Set<number>();
  for (const row of rows)
    for (const [from, to] of rowNeeds(row))
      for (let depth = Math.max(0, from); depth <= to && depth < items.length; depth++) if (!items.at(depth)) missing.add(depth);
  return missing;
}

/** The loaded items that rows in view show, in their order. A fold shows none of its own: at either end of the view its
 * first one says where the reader is. */
export function itemsInView(rows: readonly TranscriptRow[], items: TranscriptItems): string[] {
  const placed = rows.filter((row) => rowDepths(row) !== null && row.type !== "gap");
  const at = (depth: number): string[] => { const item = items.at(depth); return item ? [item.id] : []; };
  return [...new Set(placed.flatMap((row, index) => {
    switch (row.type) {
      case "item":
        return rowNeeds(row).flatMap(([depth]) => at(depth));
      case "work":
      case "part": {
        // A step's results follow it.
        const node = items.at(row.depth)?.node;
        const results = node?.type === "assistant_message" ? toolEntries(node.toolCalls).length : 0;
        return Array.from({ length: results + 1 }, (_, offset) => at(row.depth + offset)).flat();
      }
      case "segment":
        return index === 0 || index === placed.length - 1 ? [row.block.first.id] : [];
      default:
        return [];
    }
  }))];
}

/** The item a row shows, when it shows one item (for search matches and loading states). */
export function rowDepth(row: TranscriptRow): number | null {
  return row.type === "item" || row.type === "work" || row.type === "part" ? row.depth : null;
}

/** The depths a row stands for, by which its place is found again when other rows have taken it; null for one between
 * items. */
export function rowDepths(row: TranscriptRow): [from: number, to: number] | null {
  switch (row.type) {
    case "item":
    case "work":
    case "part":
      return [row.depth, row.depth];
    case "segment":
      return [row.block.first.depth, row.block.last.depth];
    case "gap":
      return [row.block.from, row.block.to];
    default:
      return null;
  }
}
