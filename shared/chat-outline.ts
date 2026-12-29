/**
 * The outline of a displayed path.
 *
 * The transcript folds tool work into one line per run without loading it.
 * The server classifies every item of the displayed path from its compact
 * navigation index and sends the result with the window, as ordered blocks:
 *
 * - item blocks: what every level of detail shows. The user's messages and
 *   messages from other sessions, agent text, questions and their answers,
 *   environment requests, cards (sub-agent finished, model failure, provider
 *   unavailable, fresh context) and MCP calls that involve the user:
 *   a call whose results show a view, a request to the user or the user's
 *   answer to its server. An item whose calls show with it says where their
 *   results are on the path (`results`), as a work block's span does for its
 *   calls;
 * - work blocks: consecutive tool work, every other MCP call included. A
 *   work block without a pin is a segment, which the transcript folds into
 *   one line. The head, a branch point and a call without a result stand
 *   alone as a pinned block of one part, so a folded segment never hides a
 *   rewind, a branch alternative or a pending call. An MCP call's results
 *   decide where it shows, so until one arrives it is such a pending call;
 * - gap blocks: a section of a long path whose blocks are not here. A server
 *   sends the blocks of a long conversation's end and a gap for what comes
 *   before, and a client asks for a section when its reader gets there
 *   (`ChatOutlineSection`). A gap says how many rows it stands for, by height.
 *
 * A work block's parts are tool calls (held by the step that made them, whose
 * row also shows the call's result), platform notices, and results whose
 * call is not on the path (`orphans`). A part is addressed by the depth of
 * its item and its index there (`outlineItemParts`). Thinking is not in the
 * navigation index: the transcript shows a step's thinking with the step's
 * first call, or with its text.
 *
 * The builder is pure and shared: the server runs it over compact index
 * items, and a client runs it over complete items when it holds the whole
 * path without an outline (a complete snapshot from a server without
 * windows).
 */
import { recordedMessageOrigin, type MessageOrigin } from "./message-origin";
import type { ResponseNode } from "./conversation";
import { MCP_CALL_TOOL, mcpToolOutputInteractive } from "./mcp-apps";
import { isToolRecord, toolEntries } from "./tool-display-data";
import { userRequestAgentDismissal } from "./user-requests";

/** A part's position: the depth of its item and its index among the item's parts, and the item's id (a stable key). */
export type ChatOutlinePart = { depth: number; index: number; id: string };

/**
 * - `user`: a message from the user or from another session; it starts a turn;
 * - `answer`: agent text in a step without tool calls (a final answer);
 * - `text`: agent text in a step that also calls tools;
 * - `question`: a step that asks the user questions;
 * - `answers`: the user's answers to them; they start a turn, as a message does;
 * - `form`: a step that requests environment variables;
 * - `card`: sub-agent finished, model failure, provider unavailable or fresh context, or who deleted a message;
 * - `app`: a step with MCP calls that involve the user and no text, or such
 *   a result whose call is not on the path.
 */
export type ChatOutlineItemKind = "user" | "answer" | "text" | "question" | "answers" | "form" | "card" | "app";

/** A visible item: shown at every level of detail. */
export type ChatOutlineItem = {
  type: "item";
  depth: number;
  id: string;
  kind: ChatOutlineItemKind;
  /** The item's time (ISO). */
  time: string;
  /** On a `user` block: the message's caller-supplied sender title. */
  sender?: string;
  origin?: MessageOrigin;
  /**
   * On a step whose calls show with its item (questions, environment
   * requests, MCP calls that involve the user): where their results are on
   * the path, as `[index, depth]` (the call's index among the step's calls, a
   * result's depth). The results can be far below the item (a reply hours
   * later), so its row loads these depths. A call lists its first result
   * below it and, when it has several, its last (an MCP call continued after
   * the user answered its server); a call without an entry has no result on
   * the path. An MCP call shows with its item exactly when it has an entry:
   * its results decide that, so one without results is tool work
   * (`outlineStepCallRoles`).
   */
  results?: Array<[index: number, depth: number]>;
  /**
   * On `answers` whose question is in an earlier section of the path: the
   * depth of the step that asked it, which their row shows again.
   */
  asked?: number;
  /** On a `card` block: a fresh context started here, from a summary of what is above it. */
  freshContext?: true;
};

/** Why a work block stands alone. */
export type ChatOutlinePin = "head" | "branch" | "pending";

/** Consecutive tool work: calls with their results, platform notices and results without their call. */
export type ChatOutlineWork = {
  type: "work";
  first: ChatOutlinePart;
  last: ChatOutlinePart;
  /** Smallest and largest depth of the block's parts and of their calls' results on the path. */
  from: number;
  to: number;
  /** Tool calls by tool name. */
  calls: Record<string, number>;
  /** Platform notices and results without their call. */
  notices?: number;
  /** Calls whose result failed (a tool error, or a failed or non-zero shell exit). */
  failed?: number;
  /** Earliest and latest time of the block's items and results (ISO). */
  start: string;
  end: string;
  /** Results without their call on the path: `[depth, index]` of each. */
  orphans?: Array<[number, number]>;
  /** A block of one part that must not fold, and why. */
  pin?: ChatOutlinePin;
  /** The pinned call has no result on the head's branch (on the path, for a detached call). */
  pending?: true;
};

/**
 * How many rows a path has up to a place, by what makes their height: the
 * user's messages (each closes the turn before it, too), other visible items,
 * folded segments, and single rows of tool work; and how many of the items
 * the chat's rail marks (`outlineMark`), and of the fresh contexts. A section
 * of the path has the difference of the counts at its ends.
 */
export type ChatOutlineCounts = { user: number; item: number; segment: number; work: number; mark: number; fresh: number };
export const NO_OUTLINE_ROWS: ChatOutlineCounts = { user: 0, item: 0, segment: 0, work: 0, mark: 0, fresh: 0 };

/** The visible items the chat's rail marks: the user's messages, final answers and questions. */
export type ChatOutlineMark = Extract<ChatOutlineItemKind, "user" | "answer" | "question">;
export function outlineMark(kind: ChatOutlineItemKind): ChatOutlineMark | null {
  return kind === "user" || kind === "answer" || kind === "question" ? kind : null;
}

/** A section of the path whose blocks are not here. */
export type ChatOutlineGap = {
  type: "gap";
  /** Its first and its last depth. */
  from: number;
  to: number;
  /** The rows of the path before it, and through its end. */
  start: ChatOutlineCounts;
  end: ChatOutlineCounts;
};

export type ChatOutlineBlock = ChatOutlineItem | ChatOutlineWork | ChatOutlineGap;

/** The blocks of one section of the path, for a client that holds a gap there: `from` and `to` are its first and last
 * depth, `start` and `end` the rows of the path before it and through its end. */
export type ChatOutlineSection = Omit<ChatOutlineGap, "type"> & { blocks: Array<ChatOutlineItem | ChatOutlineWork> };

export type ChatOutline = {
  /** Length of the displayed path the blocks describe. */
  length: number;
  /**
   * Present on a delta: the client keeps its blocks that end before `from`
   * (`blockSpan(block)[1] < from`) and adds `blocks`, which are all blocks
   * that end at or after it. Absent on a complete outline.
   */
  from?: number;
  blocks: ChatOutlineBlock[];
};

/** What the builder needs to know about one path item. */
export type ChatOutlineFacts = {
  id: string;
  time: string;
  /** Number of branch alternatives (children of the item's parent); 1 when none. */
  siblings: number;
} & (
  | {
      type: "user";
      /** `message`: the user or another session; `card`: a card notice; `notice`: other platform notices. */
      role: "message" | "card" | "notice";
      sender?: string;
      origin?: MessageOrigin;
      freshContext?: true;
    }
  | {
      type: "step";
      /** Whether the step has text; null when unknown (an index row recorded before the fact). */
      text: boolean | null;
      calls: Array<{ id: string | null; name: string }>;
    }
  | {
      type: "results";
      /** `interactive`: the result involves the user (`outlineResultInvolvesUser`).
       * `agentDismissal`: the agent's own dismissal of the question or
       * environment request, shown with the request, never an answer. */
      results: Array<{ callId: string | null; resultType?: string; failed: boolean; interactive: boolean; agentDismissal?: true }>;
    }
);

/** The outline with the lookups a server needs to compute deltas. */
export type ChatOutlineIndex = {
  outline: ChatOutline;
  /** Depth of the item holding each call on the path. */
  callDepths: ReadonlyMap<string, number>;
};

/** How the transcript shows a call: as tool work, with its item, or not at all. */
export type ChatOutlineCallRole = "work" | "question" | "form" | "app" | "hidden";

/** What a call is by its name. An MCP call's role depends on its results too. */
function outlineCallKind(name: unknown): Exclude<ChatOutlineCallRole, "app"> | "mcp" {
  if (typeof name !== "string") return "work";
  if (name === "report_platform_bug") return "hidden";
  if (name === "ask_user_questions") return "question";
  if (name === "request_env_variables") return "form";
  if (name === MCP_CALL_TOOL) return "mcp";
  return "work";
}

/**
 * How the transcript shows each call of a step, as the outline decided it:
 * `item` is the step's item block (undefined when the step has none).
 * Questions, environment requests and report_platform_bug go by their name.
 * An MCP call shows with the item when the block lists results for it, which
 * the outline does for a call whose results involve the user, and is
 * tool work otherwise, like every other call.
 */
export function outlineStepCallRoles(calls: readonly unknown[] | undefined, item: Pick<ChatOutlineItem, "results"> | undefined): ChatOutlineCallRole[] {
  const listed = new Set((item?.results ?? []).map(([index]) => index));
  return toolEntries(calls as unknown[] | undefined).map((call, index) => {
    const kind = outlineCallKind(isToolRecord(call) ? call.name : undefined);
    return kind === "mcp" ? (listed.has(index) ? "app" : "work") : kind;
  });
}

/** The role of a result whose call is not on the path, from its recorded type: an MCP result's from whether it involves the user. */
function outlineResultRole(result: { resultType?: string; interactive: boolean }): ChatOutlineCallRole {
  if (result.resultType === "ask_user_questions") return "question";
  if (result.resultType === "request_env_variables") return "form";
  if (result.resultType === "mcp") return result.interactive ? "app" : "work";
  if (result.resultType === "report_platform_bug") return "hidden";
  return "work";
}

/**
 * Whether a recorded result involves the user: an MCP result whose
 * output says so (`mcpToolOutputInteractive`). A complete output has its
 * content; a compact navigation index item has the fact instead
 * (`interactive`, written with its node), and one recorded before the fact
 * counts as involving the user: a call shown on its own hides nothing, a
 * folded view or request would.
 */
export function outlineResultInvolvesUser(result: unknown): boolean {
  if (!isToolRecord(result) || result.type !== "mcp") return false;
  if (Array.isArray(result.content)) return mcpToolOutputInteractive(result);
  return result.interactive !== false;
}

export function outlineTime(value: unknown): string {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  return typeof value === "string" ? value : "";
}

/** Whether a recorded tool result failed: a tool error, or a failed or non-zero shell exit. */
export function outlineResultFailed(entry: unknown): boolean {
  if (!isToolRecord(entry)) return false;
  if (typeof entry.toolError === "string") return true;
  const result = entry.result;
  if (!isToolRecord(result) || typeof result.type !== "string" || !result.type.startsWith("shell")) return false;
  return result.status === "failed" || (typeof result.exitCode === "number" && result.exitCode !== 0);
}

/** What stands in the place of an answer when the agent ended its turn without one. */
export const NO_REPLY_NOTE = "The agent ended its turn without a reply.";

/**
 * The builder's facts about an item. `text` overrides the item's own text,
 * for a compact index item whose text is not loaded; undefined reads it from
 * the item.
 */
export function outlineFacts(node: ResponseNode, siblings: number, text?: boolean | null): ChatOutlineFacts {
  const base = { id: node.id, time: outlineTime(node.timestamp), siblings };
  switch (node.type) {
    case "user_message": {
      // A workspace remediation's pause and outcome are cards: shown in the
      // conversation, not folded into the tool work around them.
      const card = node.subagentFinished || node.modelFailure || node.providerUnavailable || node.freshContext || node.workspaceRemediation || node.deletedBy !== undefined;
      const role = card ? "card" : node.origin?.kind === "platform" ? "notice" : "message";
      return { ...base, type: "user", role, origin: recordedMessageOrigin(node), ...(typeof node.sender === "string" && node.sender.trim() ? { sender: node.sender } : {}), ...(node.freshContext ? { freshContext: true } : {}) };
    }
    case "injected_context":
      return { ...base, type: "user", role: "notice" };
    case "assistant_message":
      return {
        ...base,
        type: "step",
        // A turn that ended without a reply shows a note, as an answer shows its text.
        text: node.noReply === true ? true : text !== undefined ? text : typeof node.content === "string" ? node.content.trim() !== "" : null,
        calls: toolEntries(node.toolCalls).map((call) => ({
          id: isToolRecord(call) && typeof call.id === "string" ? call.id : null,
          name: isToolRecord(call) && typeof call.name === "string" ? call.name : "",
        })),
      };
    case "tool_result":
      return {
        ...base,
        type: "results",
        results: toolEntries(node.toolResults).map((entry) => {
          const record: Record<string, unknown> = isToolRecord(entry) ? entry : {};
          const result = isToolRecord(record.result) ? record.result : undefined;
          return {
            callId: typeof record.toolCallId === "string" ? record.toolCallId : null,
            ...(typeof result?.type === "string" ? { resultType: result.type } : {}),
            failed: outlineResultFailed(entry),
            interactive: outlineResultInvolvesUser(result),
            ...(userRequestAgentDismissal(result) ? { agentDismissal: true as const } : {}),
          };
        }),
      };
    default:
      // Persisted items are untrusted display data: an unknown type shows as a message.
      return { ...base, type: "user", role: "message" };
  }
}

/**
 * An item's potential parts in order: every call of a step, the notice of a
 * platform notice, every result of a results item. Indices are positions in
 * the item's call or result list, so a server and a client that loaded the
 * item agree on them whatever each part's role.
 */
export function outlineItemParts(facts: ChatOutlineFacts): number[] {
  if (facts.type === "user") return facts.role === "notice" ? [0] : [];
  return (facts.type === "step" ? facts.calls : facts.results).map((_, index) => index);
}

/** The depths a block covers: an item's depth, or a work block's parts and results. */
export function blockSpan(block: ChatOutlineBlock): [number, number] {
  return block.type === "item" ? [block.depth, block.depth] : [block.from, block.to];
}

/** The depth a block starts at: its item's, a work block's first part's, a gap's first. */
export function blockDepth(block: ChatOutlineBlock): number {
  return block.type === "item" ? block.depth : block.type === "gap" ? block.from : block.first.depth;
}

/** A block `by` depths further down the path. */
export function shiftBlock<T extends ChatOutlineItem | ChatOutlineWork>(block: T, by: number): T {
  if (!by) return block;
  if (block.type === "item")
    return {
      ...block,
      depth: block.depth + by,
      ...(block.results ? { results: block.results.map(([index, depth]) => [index, depth + by] as [number, number]) } : {}),
      ...(block.asked === undefined ? {} : { asked: block.asked + by }),
    };
  return {
    ...block,
    first: { ...block.first, depth: block.first.depth + by },
    last: { ...block.last, depth: block.last.depth + by },
    from: block.from + by,
    to: block.to + by,
    ...(block.orphans ? { orphans: block.orphans.map(([depth, index]) => [depth + by, index] as [number, number]) } : {}),
  };
}

/** The rows of the path through these blocks, which follow the ones already counted (`before`). */
export function outlineCounts(blocks: Iterable<ChatOutlineItem | ChatOutlineWork>, before: ChatOutlineCounts = NO_OUTLINE_ROWS): ChatOutlineCounts {
  const counts = { ...before };
  for (const block of blocks) {
    if (block.type === "item") {
      counts[block.kind === "user" || block.kind === "answers" ? "user" : "item"]++;
      if (outlineMark(block.kind)) counts.mark++;
      if (block.freshContext) counts.fresh++;
    } else if (block.pin || compareOutlineParts(block.first, block.last) === 0) {
      // A pinned block and one of a single part are rows of their own; the rest folds into one line.
      counts.work += block.last.depth - block.first.depth + 1;
    } else counts.segment++;
  }
  return counts;
}

/** Whether a fresh context started after a depth: the agent went on from a summary of what is above it. */
export const freshContextAfter = (outline: ChatOutline, depth: number): boolean =>
  outline.blocks.some((block) => (block.type === "gap" ? block.from > depth && block.end.fresh > block.start.fresh : block.type === "item" && !!block.freshContext && block.depth > depth));

/** Compare two parts by their position on the path. */
export function compareOutlineParts(left: Pick<ChatOutlinePart, "depth" | "index">, right: Pick<ChatOutlinePart, "depth" | "index">): number {
  return left.depth - right.depth || left.index - right.index;
}

/** Blocks in path order. An item block shows before the parts of its own item. */
export function compareOutlineBlocks(left: ChatOutlineBlock, right: ChatOutlineBlock): number {
  const position = (block: ChatOutlineBlock): [number, number] => (block.type === "work" ? [block.first.depth, block.first.index] : [blockDepth(block), -1]);
  const a = position(left);
  const b = position(right);
  return a[0] - b[0] || a[1] - b[1];
}

type PartUnit = {
  type: "part";
  part: ChatOutlinePart;
  kind: "call" | "notice" | "orphan";
  name?: string;
  failed: boolean;
  times: string[];
  /** Deepest depth of the part and its result. */
  to: number;
  pin?: ChatOutlinePin;
  pending?: boolean;
  detached: boolean;
};
type Unit = { type: "item"; block: ChatOutlineItem } | PartUnit;

/** When an item has several visible roles, the one its block is named by. */
const ITEM_KIND_ORDER: ChatOutlineItemKind[] = ["question", "answers", "form", "answer", "text", "app", "card", "user"];

/** A result in a later section of the path than its call. */
export type LaterResult = { callId: string; depth: number; interactive: boolean; failed: boolean; time: string };

/** What the builder needs of the rest of a path when `items` are a section of it: the calls before it whose results it
 * may hold, by ID, with the depth of the step that made them; and the results after it. All depths are from the
 * section's first item, so those of earlier steps are negative. */
export type ChatOutlineSurroundings = { earlier?: ReadonlyMap<string, { name: string; depth: number }>; later?: readonly LaterResult[] };

/**
 * Classify a displayed path, or one section of it. `active` is the number of
 * leading items on the head's branch; `headOnPath` says whether the item at
 * `active - 1` is the head, rather than the fork point of a selected branch
 * alternative (or the end of a section above the head).
 */
export function buildChatOutline(items: ReadonlyArray<ChatOutlineFacts>, path: { active: number; headOnPath: boolean }, around: ChatOutlineSurroundings = {}): ChatOutlineIndex {
  const { active } = path;
  const headDepth = path.headOnPath && active > 0 ? active - 1 : -1;
  const callDepths = new Map<string, number>();
  /** Depths of the steps holding each call id: an imported history can repeat one. */
  const callSteps = new Map<string, number[]>();
  const resultDepths = new Map<string, number[]>();
  items.forEach((facts, depth) => {
    if (facts.type === "step")
      for (const call of facts.calls) {
        if (call.id === null) continue;
        if (!callDepths.has(call.id)) callDepths.set(call.id, depth);
        const steps = callSteps.get(call.id) ?? [];
        if (steps.at(-1) !== depth) steps.push(depth);
        callSteps.set(call.id, steps);
      }
    if (facts.type === "results")
      for (const result of facts.results) {
        if (result.callId === null) continue;
        const depths = resultDepths.get(result.callId) ?? [];
        depths.push(depth);
        resultDepths.set(result.callId, depths);
      }
  });
  const later = new Map<string, LaterResult>();
  for (const result of around.later ?? []) {
    if (!callDepths.has(result.callId)) continue;
    resultDepths.set(result.callId, [...(resultDepths.get(result.callId) ?? []), result.depth]);
    later.set(`${result.callId}\u0000${result.depth}`, result);
  }
  /**
   * The result a call's row shows as its own: on the head's branch for an
   * active call, else the first below it. Where the head's branch visibly
   * ends without one (the head moved back to the call), the call is pending
   * and the row shows the old result faded. A selected branch alternative
   * hides the head's branch below its fork point, so a result shown there is
   * the call's result on that branch, not a missing one.
   */
  const resultOf = (callId: string, callDepth: number): { depth: number; pending: boolean } | null => {
    const below = (resultDepths.get(callId) ?? []).filter((depth) => depth > callDepth);
    if (callDepth < active) {
      const onBranch = below.find((depth) => depth < active);
      if (onBranch !== undefined) return { depth: onBranch, pending: false };
      return below[0] !== undefined ? { depth: below[0], pending: path.headOnPath } : null;
    }
    return below[0] !== undefined ? { depth: below[0], pending: false } : null;
  };
  /**
   * A call's own results: below it, up to the next step that repeats its id.
   * The item's row of a question or an environment request reads the first
   * (the result on the head's branch comes first), and an MCP call's row its
   * last (a result after the user answered its server replaces the open
   * request), so the item lists those two (`ChatOutlineItem.results`).
   */
  const ownResults = (callId: string, callDepth: number): number[] => {
    const next = callSteps.get(callId)?.find((depth) => depth > callDepth) ?? Infinity;
    return (resultDepths.get(callId) ?? []).filter((depth) => depth > callDepth && depth < next);
  };
  const itemCallResults = (callId: string, callDepth: number): number[] => {
    const own = ownResults(callId, callDepth);
    return own.length > 1 ? [own[0]!, own.at(-1)!] : own;
  };
  /**
   * How a step's call shows. An MCP call shows with its item when one of its
   * own results involves the user, and stays apart after it is
   * answered or finished, as a question does; every other MCP call is tool
   * work, and so is one without a result until its result decides. Such a
   * call always lists its results, by which `outlineStepCallRoles` reads its
   * role back from the outline.
   */
  const callRole = (call: { id: string | null; name: string }, callDepth: number): ChatOutlineCallRole => {
    const kind = outlineCallKind(call.name);
    if (kind !== "mcp") return kind;
    const callId = call.id;
    if (callId === null) return "work";
    const involvesUser = ownResults(callId, callDepth).some((depth) => {
      const item = items[depth];
      if (!item) return !!later.get(`${callId}\u0000${depth}`)?.interactive;
      return item?.type === "results" && item.results.some((entry) => entry.callId === callId && entry.interactive);
    });
    return involvesUser ? "app" : "work";
  };

  const units: Unit[] = [];
  items.forEach((facts, depth) => {
    const detached = depth >= active;
    const itemBlock = (kind: ChatOutlineItemKind, results: Array<[number, number]> = []): Unit => ({
      type: "item",
      block: {
        type: "item",
        depth,
        id: facts.id,
        kind,
        time: facts.time,
        ...(kind === "user" && facts.type === "user" ? { origin: facts.origin, ...(facts.sender ? { sender: facts.sender } : {}) } : {}),
        ...(results.length ? { results } : {}),
        ...(facts.type === "user" && facts.freshContext ? { freshContext: true as const } : {}),
      },
    });
    // The head pins its first part; a branch point without an item block pins its first part.
    let pinNext: ChatOutlinePin | undefined = depth === headDepth ? "head" : facts.siblings > 1 ? "branch" : undefined;
    const pinFirst = (): ChatOutlinePin | undefined => {
      const pin = pinNext;
      pinNext = undefined;
      return pin;
    };

    if (facts.type === "user") {
      if (facts.role === "notice") units.push({ type: "part", part: { depth, index: 0, id: facts.id }, kind: "notice", failed: false, times: [facts.time], to: depth, pin: pinFirst(), detached });
      else units.push(itemBlock(facts.role === "card" ? "card" : "user"));
      return;
    }

    if (facts.type === "step") {
      const roles = facts.calls.map((call) => callRole(call, depth));
      const kinds = new Set<ChatOutlineItemKind>();
      let workCalls = 0;
      for (const role of roles) {
        if (role === "work") workCalls++;
        else if (role !== "hidden") kinds.add(role);
      }
      // Unknown text shows as text: an empty row loses nothing, folded text would.
      if (facts.text !== false) kinds.add(workCalls === 0 && kinds.size === 0 ? "answer" : "text");
      const kind = ITEM_KIND_ORDER.find((candidate) => kinds.has(candidate));
      if (kind) {
        // Where the results of the calls that show with the item are.
        const results: Array<[number, number]> = [];
        facts.calls.forEach((call, index) => {
          if (call.id === null || roles[index] === "work" || roles[index] === "hidden") return;
          for (const resultDepth of itemCallResults(call.id, depth)) results.push([index, resultDepth]);
        });
        units.push(itemBlock(kind, results));
        // The item block carries the branch carousel; the head still pins its calls.
        if (pinNext === "branch") pinNext = undefined;
      }
      const headStep = depth === headDepth;
      facts.calls.forEach((call, index) => {
        if (roles[index] !== "work") return;
        const result = call.id === null ? null : resultOf(call.id, depth);
        const resultItem = result ? items[result.depth] : undefined;
        const laterResult = result && !resultItem ? later.get(`${call.id}\u0000${result.depth}`) : undefined;
        const pending = !result || result.pending;
        const pin = (headStep ? "head" : undefined) ?? pinFirst() ?? (result?.depth === headDepth ? "head" : undefined) ?? ((resultItem?.siblings ?? 1) > 1 ? "branch" : undefined) ?? (pending ? "pending" : undefined);
        const failed = !pending && (laterResult?.failed || (call.id !== null && resultItem?.type === "results" && resultItem.results.some((entry) => entry.callId === call.id && entry.failed)));
        units.push({
          type: "part",
          part: { depth, index, id: facts.id },
          kind: "call",
          name: call.name,
          failed,
          times: [facts.time, ...(resultItem ? [resultItem.time] : laterResult ? [laterResult.time] : [])],
          to: result ? result.depth : depth,
          pin,
          pending,
          detached,
        });
      });
      return;
    }

    const kinds = new Set<ChatOutlineItemKind>();
    const orphans: PartUnit[] = [];
    let asked: number | undefined;
    facts.results.forEach((result, index) => {
      // The agent's own dismissal of a request shows with the request
      // (its row loads it from the item's `results`) and with the call that
      // dismissed it: it is neither the user's answers nor a part of its own.
      if (result.agentDismissal) return;
      const callDepth = result.callId === null ? undefined : callDepths.get(result.callId);
      const call = callDepth !== undefined && callDepth < depth ? items[callDepth] : undefined;
      const earlier = callDepth === undefined && result.callId !== null ? around.earlier?.get(result.callId) : undefined;
      const callName = earlier?.name ?? (call?.type === "step" ? call.calls.find((candidate) => candidate.id === result.callId)?.name : undefined);
      if (callName !== undefined) {
        // The call's row shows the result; a question's answers show on their own.
        if (outlineCallKind(callName) === "question") {
          kinds.add("answers");
          asked ??= earlier?.depth;
        }
        return;
      }
      const role = outlineResultRole(result);
      if (role === "hidden") return;
      if (role === "question") kinds.add("answers");
      else if (role === "form" || role === "app") kinds.add(role);
      else orphans.push({ type: "part", part: { depth, index, id: facts.id }, kind: "orphan", failed: result.failed, times: [facts.time], to: depth, detached });
    });
    const kind = ITEM_KIND_ORDER.find((candidate) => kinds.has(candidate));
    if (kind) {
      const unit = itemBlock(kind);
      units.push(asked === undefined || unit.type !== "item" ? unit : { ...unit, block: { ...unit.block, asked } });
      if (pinNext === "branch") pinNext = undefined;
    }
    for (const orphan of orphans) units.push({ ...orphan, pin: pinFirst() });
  });

  const blocks: ChatOutlineBlock[] = [];
  let open: PartUnit[] = [];
  const flush = () => {
    if (open.length) blocks.push(workBlock(open));
    open = [];
  };
  for (const unit of units) {
    if (unit.type === "item") {
      flush();
      blocks.push(unit.block);
    } else if (unit.pin) {
      flush();
      blocks.push(workBlock([unit]));
    } else {
      // The head's branch and a detached continuation never share a segment.
      if (open.length && open[0]!.detached !== unit.detached) flush();
      open.push(unit);
    }
  }
  flush();
  return { outline: { length: items.length, blocks }, callDepths };
}

function workBlock(parts: PartUnit[]): ChatOutlineWork {
  const calls: Record<string, number> = {};
  let notices = 0;
  let failed = 0;
  let from = Infinity;
  let to = -Infinity;
  const orphans: Array<[number, number]> = [];
  const times: Array<[number, string]> = [];
  for (const unit of parts) {
    if (unit.kind === "call") calls[unit.name || "unknown"] = (calls[unit.name || "unknown"] ?? 0) + 1;
    else notices++;
    if (unit.kind === "orphan") orphans.push([unit.part.depth, unit.part.index]);
    if (unit.failed) failed++;
    from = Math.min(from, unit.part.depth);
    to = Math.max(to, unit.to);
    for (const time of unit.times) {
      const ms = Date.parse(time);
      if (Number.isFinite(ms)) times.push([ms, time]);
    }
  }
  times.sort((left, right) => left[0] - right[0]);
  const single = parts.length === 1 ? parts[0]! : undefined;
  return {
    type: "work",
    first: parts[0]!.part,
    last: parts.at(-1)!.part,
    from,
    to,
    calls,
    ...(notices ? { notices } : {}),
    ...(failed ? { failed } : {}),
    start: times[0]?.[1] ?? "",
    end: times.at(-1)?.[1] ?? "",
    ...(orphans.length ? { orphans } : {}),
    ...(single?.pin ? { pin: single.pin } : {}),
    ...(single?.pin && single.pending ? { pending: true as const } : {}),
  };
}

/**
 * The delta for a client whose outline agrees with this one before depth
 * `changed`: no item, head, branch point or call result there changed. It
 * holds every block that ends at or after the start of the first block that
 * covers `changed`, so a segment that grows or splits at `changed` is resent
 * whole. The segment open at the cut (the block of the last part before
 * `changed`) is resent too: it can end before the cut here and past it in
 * the client's outline, when what follows it split it or ended the path.
 */
export function outlineDelta(outline: ChatOutline, changed: number): ChatOutline {
  let from = Math.min(changed, outline.length);
  let open: ChatOutlineBlock | undefined;
  for (const block of outline.blocks) {
    // What a gap stands for is settled: a change is in the blocks after it.
    if (block.type === "gap") continue;
    const [start, end] = blockSpan(block);
    if (start <= changed && changed <= end) from = Math.min(from, start);
    const first = blockDepth(block);
    if (first < changed && (!open || compareOutlineBlocks(open, block) < 0)) open = block;
  }
  if (open?.type === "work" && !open.pin) from = Math.min(from, open.from);
  // Spans of work blocks can interleave (a pinned call between two segments of
  // its step): resend every block that reaches the cut.
  return { length: outline.length, from, blocks: outline.blocks.filter((block) => blockSpan(block)[1] >= from) };
}

/**
 * An outline with one section's blocks in the place of the gap that stood for
 * them. What is left of the gap before and after the section stays one.
 * Unchanged when no gap covers the section any more.
 */
export function fillOutlineGap(outline: ChatOutline, section: ChatOutlineSection): ChatOutline {
  const index = outline.blocks.findIndex((block) => block.type === "gap" && block.from <= section.from && section.to <= block.to);
  const gap = outline.blocks[index];
  if (gap?.type !== "gap") return outline;
  const blocks: ChatOutlineBlock[] = [
    ...outline.blocks.slice(0, index),
    ...(gap.from < section.from ? [{ ...gap, to: section.from - 1, end: section.start }] : []),
    ...section.blocks,
    ...(section.to < gap.to ? [{ ...gap, from: section.to + 1, start: section.end }] : []),
    ...outline.blocks.slice(index + 1),
  ];
  return { ...outline, blocks };
}

/** The gap a depth of the path is in, or null where the outline has blocks. */
export function outlineGapAt(outline: ChatOutline | undefined, depth: number): ChatOutlineGap | null {
  return outline?.blocks.find((block): block is ChatOutlineGap => block.type === "gap" && block.from <= depth && depth <= block.to) ?? null;
}

/** Apply a complete outline or a delta. Null when a delta arrives without an outline to apply it to, or starts in a gap
 * of it. */
export function mergeChatOutline(current: ChatOutline | undefined, incoming: ChatOutline): ChatOutline | null {
  if (incoming.from === undefined) return incoming;
  const from = incoming.from;
  if (!current || (outlineGapAt(current, from)?.from ?? from) < from) return null;
  const kept = current.blocks.filter((block) => blockSpan(block)[1] < from && blockSpan(block)[1] < incoming.length);
  return { length: incoming.length, blocks: [...kept, ...incoming.blocks].sort(compareOutlineBlocks) };
}

/**
 * Added and removed lines of an edit or a write call's input: each edit's
 * lines without those its old and new text share at their start and end.
 * Null for other tools, or an input without text.
 */
export function toolCallLineStats(name: unknown, input: unknown): { added: number; removed: number } | null {
  if (!isToolRecord(input)) return null;
  if (name === "write") return typeof input.content === "string" ? { added: lineCount(input.content), removed: 0 } : null;
  if (name !== "edit" || !Array.isArray(input.edits)) return null;
  let added = 0;
  let removed = 0;
  for (const edit of input.edits) {
    if (!isToolRecord(edit) || typeof edit.oldText !== "string" || typeof edit.newText !== "string") return null;
    const before = edit.oldText.split("\n");
    const after = edit.newText.split("\n");
    let start = 0;
    while (start < before.length && start < after.length && before[start] === after[start]) start++;
    let end = 0;
    while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
    if (edit.oldText !== "") removed += before.length - start - end;
    if (edit.newText !== "") added += after.length - start - end;
  }
  return { added, removed };
}

function lineCount(text: string): number {
  if (!text) return 0;
  return text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
}
