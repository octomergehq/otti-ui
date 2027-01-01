/**
 * Sub-agents under their session: which of a conversation's sessions a list shows, as a tree, and what each row's
 * chevron and mark say. One rule for every list that nests them: the sidebar's (list-model.ts), the branch page's
 * (BranchSessionList) and the team page's (team-list-model.ts). It runs over the members their responses carry, every
 * session of each conversation they list.
 *
 * - A session with sub-agents has a chevron. Its group is closed until the reader opens it (a list remembers it, and
 *   opens the open session's ancestors by itself); open, it shows its 5 latest sub-agents, finished ones included,
 *   then "n more", which shows 10 more each time. Every level follows the same rule.
 * - The order is their last activity, each one's the latest in its subtree (its own, or a sub-agent's below it, as in
 *   the session table); equal activity by ID, the later first, so a refresh never reshuffles a group.
 * - An open group always shows, beyond its 5 latest, a sub-agent at work or with work below it (a session that has
 *   run for an hour can be older than five finished siblings), the open session's line (`path`) and, while a filter
 *   is on, the sub-agents the conversation matches through with the way to them (`forced`), whose groups open by
 *   themselves. "n more" counts the rest.
 * - A closed row's mark says what it hides: the sub-agents at work at any depth below it, as a closed project's
 *   does. An open row has no mark.
 *
 * A conversation's facts (each session's sub-agents in order, its subtree's activity, the work below it) are derived
 * once from its members' data (`useConversationFacts`); a list lays out only the rows it shows from them.
 */
import { useMemo } from "react";
import { groupIndicatorKind, marksGroup, sessionExecutionOf } from "../../../shared/session-execution";
import { executionChatStatuses } from "../../../shared/chat-filter";
import { compareCodePoints } from "../../../shared/session-table";
import type { SessionFamilies, SessionFamilyRow } from "@/app/components/session-family";

type ExecutionRow = Parameters<typeof sessionExecutionOf>[0];
/** What the rule reads of a session: its parent, its activity (`activeAt`: its own, or its conversation's on a main
 * session's row; else `updatedAt`) and what its agent does. */
export type TreeSession = SessionFamilyRow & ExecutionRow & { activeAt?: string | null };

/** How many of a session's sub-agents its open group shows at first, and how many more each "n more" adds. */
export const SUBAGENTS_FIRST = 5;
export const SUBAGENTS_MORE = 10;

/** What a closed row's mark says of the sub-agents at work below it, at any depth: how many, how many of them run
 * and whether one asks the user. */
export type RowSubagents = { active: number; running: number; asking: boolean };

const ASKING_KINDS = new Set(["question", "questionRunning"]);

/** What marks a group though no agent works: something of the user's waits in the session. */
const UNSENT_KINDS = new Set(["draft", "unsent", "sending"]);

/** A sub-agent at work: working, starting, recovering, waiting, paused or asking; not a draft, finished or idle one. */
export function atWork(row: ExecutionRow): boolean {
  const execution = sessionExecutionOf(row);
  return marksGroup(execution) && !UNSENT_KINDS.has(groupIndicatorKind(execution));
}

/** A session that waits for its owner's answer. */
export function asksOwner(row: ExecutionRow): boolean {
  return ASKING_KINDS.has(groupIndicatorKind(sessionExecutionOf(row)));
}

/** A sub-agent whose agent runs, which spins the sub-agents' mark: `running` as the filter reads it (it works,
 * starts, stops or recovers interrupted work), also while it asks the user something. */
export function agentRuns(row: ExecutionRow): boolean {
  return executionChatStatuses(sessionExecutionOf(row), { root: false }).has("running");
}

/** What a mark says of sessions at work, or undefined when none is. */
export function subagentsMark(working: readonly ExecutionRow[]): RowSubagents | undefined {
  return working.length ? { active: working.length, running: working.filter(agentRuns).length, asking: working.some(asksOwner) } : undefined;
}

/** A session's own activity as the rule orders by it, epoch milliseconds. */
const activityOf = (session: TreeSession) => Date.parse(session.activeAt ?? session.updatedAt) || 0;

/** A conversation's facts, derived from its members' data. */
export type ConversationFacts<T extends TreeSession> = {
  /** Its sessions: the main session, then the others depth first in launch order. The facts are derived from them. */
  members: readonly T[];
  /** Each session's sub-agents in the tree's order: the latest activity in their subtree first, equal ones by ID. */
  children: ReadonlyMap<string, readonly T[]>;
  /** Each session's subtree's latest activity, epoch milliseconds. */
  active: ReadonlyMap<string, number>;
  /** The sub-agents at work at any depth below a session, for the sessions with some. */
  below: ReadonlyMap<string, RowSubagents>;
  /** The sessions whose own agent is at work. */
  working: ReadonlySet<string>;
};

/** A conversation's facts from its members (the main session first, then the others depth first). */
export function conversationFacts<T extends TreeSession>(members: readonly T[], families: SessionFamilies<T>): ConversationFacts<T> {
  const children = new Map<string, T[]>();
  const active = new Map<string, number>();
  const below = new Map<string, RowSubagents>();
  const working = new Set<string>();
  // Depth first, every session comes before the sessions under it: backwards, the sessions under it come first.
  for (let index = members.length - 1; index >= 0; index--) {
    const session = members[index]!;
    if (atWork(session)) working.add(session.id);
    let latest = activityOf(session);
    let count = 0,
      running = 0,
      asking = false;
    const kids = families.childrenOf(session.id);
    for (const child of kids) {
      latest = Math.max(latest, active.get(child.id) ?? activityOf(child));
      const work = below.get(child.id);
      if (work) {
        count += work.active;
        running += work.running;
        asking ||= work.asking;
      }
      if (working.has(child.id)) {
        count += 1;
        if (agentRuns(child)) running += 1;
        if (asksOwner(child)) asking = true;
      }
    }
    active.set(session.id, latest);
    if (count) below.set(session.id, { active: count, running, asking });
    if (kids.length) children.set(session.id, [...kids].sort((left, right) => active.get(right.id)! - active.get(left.id)! || compareCodePoints(right.id, left.id)));
  }
  return { members, children, active, below, working };
}

/**
 * The facts of a list's conversations, each derived again only when one of its members' rows changed: rows keep their
 * identity while their data is unchanged (list-stability.ts), and the facts of a conversation are kept while its
 * members are the same objects in the same order. `families` holds every conversation's sessions.
 */
export function useConversationFacts<T extends TreeSession>(families: SessionFamilies<T>): (root: T) => ConversationFacts<T> {
  const cache = useMemo(() => new Map<string, ConversationFacts<T>>(), []);
  return useMemo(() => {
    // Conversations no longer listed stay until there are many of them.
    if (cache.size > 2000) cache.clear();
    return (root: T) => {
      const members = [root, ...families.descendantsOf(root.id)];
      const known = cache.get(root.id);
      if (known && known.members.length === members.length && known.members.every((member, index) => member === members[index])) return known;
      const facts = conversationFacts(members, families);
      cache.set(root.id, facts);
      return facts;
    };
  }, [cache, families]);
}

/** The facts of a session and the sessions under it, without a list's cache (one session's: its Details). */
export function familyFacts<T extends TreeSession>(families: SessionFamilies<T>, session: T): ConversationFacts<T> {
  return conversationFacts([session, ...families.descendantsOf(session.id)], families);
}

/** Where a row is in its conversation's tree: its depth under the main session (0 for it), a character a level from 1
 * to its depth, "1" where that level's line is its group's last (the session table's `TreeLines` reads it; a string, so
 * that a row's props compare equal while its place doesn't change), how many sub-agents it started and whether their
 * group is open. */
export type TreePlace = { depth: number; last: string; children: number; open: boolean };

/** A row of a conversation's tree: its session, its level of indent (the list's columns), the session above it and
 * its place in the tree, and the sub-agents at work below it, which its mark says while its group is closed. */
export type TreeRow<T> = { kind: "row"; session: T; level: number; parentId?: string; tree: TreePlace; work?: RowSubagents };
/** "n more" at the end of an open group: how many it shows (`count`) of the sub-agents the group doesn't show yet. */
export type TreeMore = { kind: "more"; parentId: string; level: number; tree: Pick<TreePlace, "depth" | "last">; count: number; remaining: number };
export type TreeEntry<T> = TreeRow<T> | TreeMore;

/** Whether two places in a tree draw the same (memoized rows compare them by value: each layout makes new ones). */
export function sameTreePlace(left: Partial<TreePlace> | undefined, right: Partial<TreePlace> | undefined): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  return left.depth === right.depth && left.children === right.children && left.open === right.open && left.last === right.last;
}

/** Whether two marks say the same. */
export const sameWork = (left: RowSubagents | undefined, right: RowSubagents | undefined) =>
  left === right || (!!left && !!right && left.active === right.active && left.running === right.running && left.asking === right.asking);

export type TreeOptions = {
  /** The main session's level of indent. */
  level: number;
  /** The groups the reader opened, and the open session's ancestors (which the list opens by itself). */
  isOpen: (sessionId: string) => boolean;
  /** While a filter is on: the groups on the way to matches that the reader closed under it. */
  isClosed?: (sessionId: string) => boolean;
  /** How many more of a group's sub-agents "n more" has shown (0, 10, 20, …). */
  more?: (sessionId: string) => number;
  /** The open session and its ancestors: its line shows in every open group it is in. */
  path?: ReadonlySet<string>;
  /** While a filter is on: the sub-agents the conversation matches through, with their ancestors (not the main
   * session). They show, and the groups on the way to them are open unless the reader closed them. */
  forced?: ReadonlySet<string>;
};

/**
 * A conversation's rows (its main session first) and its groups' "n more", depth first, each group's in its order.
 * Only open groups are walked.
 */
export function conversationTree<T extends TreeSession>(facts: ConversationFacts<T>, options: TreeOptions): TreeEntry<T>[] {
  const entries: TreeEntry<T>[] = [];
  const { path, forced } = options;
  const always = (child: T) => facts.working.has(child.id) || facts.below.has(child.id) || !!path?.has(child.id) || !!forced?.has(child.id);
  const visit = (session: T, depth: number, parentId: string | undefined, last: string) => {
    const kids = facts.children.get(session.id) ?? [];
    const toMatches = !!forced?.size && kids.some((child) => forced.has(child.id));
    const open = kids.length > 0 && (options.isOpen(session.id) || (toMatches && !options.isClosed?.(session.id)));
    entries.push({ kind: "row", session, level: options.level + depth, parentId, tree: { depth, last, children: kids.length, open }, work: facts.below.get(session.id) });
    if (!open) return;
    // The 5 latest and what always shows, then as many of the rest as "n more" showed, in the group's order.
    const extra = options.more?.(session.id) ?? 0;
    const shown: T[] = [];
    let rest = 0;
    kids.forEach((child, index) => {
      if (index < SUBAGENTS_FIRST || always(child) || rest++ < extra) shown.push(child);
    });
    const remaining = kids.length - shown.length;
    shown.forEach((child, index) => visit(child, depth + 1, session.id, `${last}${index === shown.length - 1 && remaining === 0 ? "1" : "0"}`));
    if (remaining > 0)
      entries.push({ kind: "more", parentId: session.id, level: options.level + depth + 1, tree: { depth: depth + 1, last: `${last}1` }, count: Math.min(SUBAGENTS_MORE, remaining), remaining });
  };
  visit(facts.members[0]!, 0, undefined, "");
  return entries;
}

/** The groups to open so that every sub-agent at work below a session shows: the session's own and each one on the way
 * to work under it (the mark's click). */
export function groupsToWork<T extends TreeSession>(facts: ConversationFacts<T>, sessionId: string): string[] {
  const groups: string[] = [];
  const visit = (id: string) => {
    groups.push(id);
    for (const child of facts.children.get(id) ?? []) if (facts.below.has(child.id)) visit(child.id);
  };
  if (facts.below.has(sessionId)) visit(sessionId);
  return groups;
}

/** Every group at and under a session (Alt-click on its chevron: every level opens or closes). */
export function groupsUnder<T extends TreeSession>(facts: ConversationFacts<T>, sessionId: string): string[] {
  const groups: string[] = [];
  const visit = (id: string) => {
    const kids = facts.children.get(id);
    if (!kids?.length) return;
    groups.push(id);
    for (const child of kids) visit(child.id);
  };
  visit(sessionId);
  return groups;
}

/** Every sub-agent of a session at any depth, depth first in launch order, with its depth under the session (0 for
 * the sessions it started): the menu's Sub-agents (n) and the chat header list them so. */
export function subagentTree<T extends SessionFamilyRow>(families: SessionFamilies<T>, sessionId: string): Array<{ session: T; depth: number }> {
  const result: Array<{ session: T; depth: number }> = [];
  const visit = (id: string, depth: number) => {
    for (const child of families.childrenOf(id)) {
      result.push({ session: child, depth });
      visit(child.id, depth + 1);
    }
  };
  visit(sessionId, 0);
  return result;
}

/**
 * All of a session's sub-agents in words, for its menu and its chat header: "44 sub-agents, 4 at work, 2 running, one
 * asks for your answer" (all of them at any depth; at work and running as the mark counts them). `answer` is whose
 * answer one of them waits for, for a reader who isn't the owner ("Priya Shah's answer").
 */
export function subagentsSummary(descendants: readonly ExecutionRow[], answer = "your answer"): string {
  const working = descendants.filter(atWork);
  const running = working.filter(agentRuns).length;
  return [
    `${descendants.length} ${descendants.length === 1 ? "sub-agent" : "sub-agents"}`,
    working.length ? `${working.length} at work` : null,
    running ? `${running} running` : null,
    working.some(asksOwner) ? `one asks for ${answer}` : null,
  ]
    .filter((part) => part !== null)
    .join(", ");
}
