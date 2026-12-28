/**
 * Subagent families for navigation.
 *
 * A session launched with start_subagent records its parent
 * (`parentSessionId`). Navigation lists a main session once and keeps its
 * subagents one level below it, collapsed by default, so the session lists
 * stay scannable while delegated work remains reachable from its parent.
 *
 * Only rows that are present are linked: a subagent whose parent is deleted,
 * hidden or simply not in the list is a root. Links are untrusted data, so
 * self-parents and cycles are broken deterministically instead of hiding the
 * affected sessions.
 */
import {
  groupStatusIndicator,
  sessionExecutionOf,
  type IndicatorOptions,
  type SessionStatusIndicator,
} from "../../../shared/session-execution";
import type { SessionTarget } from "../../../shared/session-target";
import { atWork, subagentsSummary } from "@/app/sidebar/subagent-tree";
import type { SessionExecutionRow } from "./SessionExecutionIndicator";

export type SessionFamilyRow = {
  id: string;
  parentSessionId?: string | null;
  createdAt?: string | null;
  updatedAt: string;
};

export type SessionFamilies<T extends SessionFamilyRow> = {
  /** Sessions without a parent in the list, in input order. */
  roots: T[];
  /** Direct subagents in launch order. */
  childrenOf: (sessionId: string) => T[];
  /** Every nested subagent, depth first in launch order. */
  descendantsOf: (sessionId: string) => T[];
  /** The listed parent, if the session is a subagent of a listed session. */
  parentOf: (sessionId: string) => T | undefined;
  /** Listed ancestors, nearest first. */
  ancestorsOf: (sessionId: string) => T[];
};

const timestamp = (value: string | null | undefined) => {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
};

/** Launch order: creation time, then activity, then id, so the list stays stable while subagents work. */
function inLaunchOrder<T extends SessionFamilyRow>(rows: readonly T[]): T[] {
  return rows
    .map((row) => ({ row, created: timestamp(row.createdAt), updated: timestamp(row.updatedAt) }))
    .sort((left, right) => left.created - right.created || left.updated - right.updated || (left.row.id < right.row.id ? -1 : left.row.id > right.row.id ? 1 : 0))
    .map(({ row }) => row);
}

export function buildSessionFamilies<T extends SessionFamilyRow>(rows: readonly T[]): SessionFamilies<T> {
  const byId = new Map<string, T>();
  for (const row of rows) if (!byId.has(row.id)) byId.set(row.id, row);
  const parent = new Map<string, T>();
  for (const row of byId.values()) {
    const candidate = row.parentSessionId ? byId.get(row.parentSessionId) : undefined;
    if (candidate && candidate.id !== row.id) parent.set(row.id, candidate);
  }
  // A cycle has no root above it. Walking up from each row in input order, the
  // first session met twice loses its parent link and becomes a root, which
  // turns the rest of its cycle into an ordinary chain below it.
  const isRoot = (row: T) => !parent.has(row.id);
  // The walk that met each session: one met by an earlier walk leads to a root already.
  const metBy = new Map<string, T>();
  for (const row of byId.values()) {
    let current: T | undefined = row;
    while (current && !metBy.has(current.id)) {
      metBy.set(current.id, row);
      current = parent.get(current.id);
    }
    if (current && metBy.get(current.id) === row) parent.delete(current.id);
  }
  const children = new Map<string, T[]>();
  for (const [childId, parentRow] of parent) {
    const list = children.get(parentRow.id) ?? [];
    list.push(byId.get(childId)!);
    children.set(parentRow.id, list);
  }
  for (const [parentId, list] of children) if (list.length > 1) children.set(parentId, inLaunchOrder(list));
  const seenRoots = new Set<string>();
  const roots = rows.filter((row) => {
    if (seenRoots.has(row.id) || !isRoot(byId.get(row.id)!)) return false;
    seenRoots.add(row.id);
    return true;
  });

  const childrenOf = (sessionId: string) => children.get(sessionId) ?? [];
  const descendantsOf = (sessionId: string) => {
    const result: T[] = [];
    const visit = (id: string) => {
      for (const child of childrenOf(id)) {
        result.push(child);
        visit(child.id);
      }
    };
    visit(sessionId);
    return result;
  };
  const ancestorsOf = (sessionId: string) => {
    const result: T[] = [];
    for (let current = parent.get(sessionId); current; current = parent.get(current.id)) result.push(current);
    return result;
  };
  return { roots, childrenOf, descendantsOf, parentOf: (sessionId) => parent.get(sessionId), ancestorsOf };
}

export type SubagentActivity = {
  /** Every nested subagent: the rows the header's list shows, as a tree. */
  count: number;
  /** Nested subagents at work, as the list's mark counts them (src/app/sidebar/subagent-tree.ts). */
  active: number;
  /** The most significant status among all nested subagents, or null when all are idle. */
  indicator: SessionStatusIndicator | null;
  /** For example "44 sub-agents, 4 at work, 2 running" (`subagentsSummary`). */
  summary: string;
};

/** Compact status of a parent's delegated work, at any depth, for its chat header. A teammate's subagents are worded
 * for the reader (`ownerName`). */
export function subagentActivity(descendants: readonly SessionExecutionRow[], options: Pick<IndicatorOptions, "ownerName"> = {}): SubagentActivity {
  return {
    count: descendants.length,
    active: descendants.filter(atWork).length,
    indicator: groupStatusIndicator(descendants.map(sessionExecutionOf), options),
    summary: subagentsSummary(descendants, options.ownerName ? `${options.ownerName}'s answer` : undefined),
  };
}

/** Where a nested subagent works beyond the chat it is listed under: its branch, and its project (by slug) where that is another. */
export type SubagentLocation = { project?: string; branch: string };

/**
 * What a nested subagent row names beyond the chat it is listed under: nothing
 * when it works in that chat's checkout (or in a workspace chat), its branch in
 * another checkout of the same project, and project and branch when it works
 * in another project or under an account workspace chat.
 */
export function subagentLocation(
  parent: SessionTarget,
  child: SessionTarget,
  projectSlug: (projectId: string) => string | undefined,
): SubagentLocation | undefined {
  if (child.type !== "project") return undefined;
  if (parent.type !== "project" || parent.projectId !== child.projectId) return { project: projectSlug(child.projectId) ?? "Project", branch: child.branchName };
  return parent.branchName !== child.branchName ? { branch: child.branchName } : undefined;
}

/** A subagent's location in words: "api · fix/login", or its branch alone. */
export function subagentLocationLabel(location: SubagentLocation): string {
  return location.project ? `${location.project} · ${location.branch}` : location.branch;
}
