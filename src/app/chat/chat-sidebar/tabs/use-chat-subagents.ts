/**
 * A chat's sub-agents for the chat sidebar's Agents tab and its place in the strip: every one at any depth, each under
 * the one that started it, as the header lists them (header-subagents.tsx), with what the lists already say of each.
 *
 * - The owner's come from the lists the header reads too (`getProjectChats`, or `getWorkspaceSessions` for a workspace
 *   chat, and `getRecentChats`, whose conversations come whole, sub-agents in other projects included), so neither the
 *   badge nor the tab asks for anything the header doesn't.
 * - A teammate's (`team`; anyone's of a published conversation, `PUBLIC_READ_TEAM`) are those the team (the
 *   publication) reads: at any depth from the session's usage tree
 *   (`getTeamSessionUsage`, which leaves out what the team can't read), with the status of those the chat started
 *   itself from its header's info (`getTeamSessionInfo`). The tree knows the deeper ones' runtime state only, which
 *   their status approximates (`usageExecution`).
 */
import { useMemo } from "react";
import { api } from "@/api/client";
import { chatSessionQueryOptions } from "@/app/chat/chat-session-registry";
import { getChatSessionHref } from "@/app/chat/session-navigation";
import { getMobileChatHeaderSessionName } from "@/app/components/MobileChatHeader";
import type { SessionExecutionRow } from "@/app/components/SessionExecutionIndicator";
import { buildSessionFamilies } from "@/app/components/session-family";
import { asksOwner, atWork, subagentTree } from "@/app/sidebar/subagent-tree";
import { useReaderSessionInfo, type SharedSessionInfo } from "@/app/teams/shared-session-info";
import { useSessionUsageQuery } from "@/app/usage/SessionUsageDialog";
import { sessionExecutionOf, type SessionExecutionWire } from "../../../../../shared/session-execution";
import type { SessionTarget } from "../../../../../shared/session-target";
import { readerSessionPath } from "../../../../../shared/public-sessions";
import type { SessionUsageTreeNode } from "../../../../../shared/token-usage";
import type { AgentsBadge } from "../types";

/** Where a sub-agent works: its branch, with its project's slug where that isn't the chat's, or the workspace. */
export type SubagentPlace = { project?: string; branch: string } | { workspace: true };

export type ChatSubagent = {
  id: string;
  name: string;
  /** Its chat: the owner's page, or its page in the team. */
  href: string;
  /** Where the owner's chat is, for in-app navigation; null for a teammate's, whose page is `href`. */
  target: SessionTarget | null;
  /** The session that started it: the chat itself for those at `depth` 0. */
  parentId: string | null;
  /** Levels under the sub-agents the chat started itself (0). */
  depth: number;
  execution: SessionExecutionRow;
  /** Null where the list doesn't say (a teammate's sub-agent below the first level). */
  place: SubagentPlace | null;
  createdAt: string | null;
  /** Its latest activity: when a finished one finished. */
  activeAt: string | null;
  /** What it asks its owner, in words (the owner's lists carry its oldest open request). */
  asks: string | null;
};

export type ChatSubagents = {
  subagents: ChatSubagent[];
  /** The chat that started this one, the way back to it. */
  parent: Pick<ChatSubagent, "id" | "name" | "href" | "target"> | null;
  /** The lists haven't come yet: no sub-agents isn't known yet. */
  loading: boolean;
  /** A teammate reads it: whose answer an asking sub-agent waits for (statuses are written for the reader).
   * Undefined for its owner, and for the owner reading their own session through the team. */
  ownerName?: string;
  /** Sub-agents the chat started that the team can't read: only counted. */
  unreadable: number;
};

/** What a sub-agent does, as the tab says it and counts it: asks its owner, works (also while it waits or is paused),
 * finished its task, was stopped, or is idle (never ran, or ended without finishing). */
export type SubagentPhase = "asking" | "working" | "done" | "stopped" | "idle";

export function subagentPhase(subagent: Pick<ChatSubagent, "execution">): SubagentPhase {
  if (asksOwner(subagent.execution)) return "asking";
  if (atWork(subagent.execution)) return "working";
  const { status } = sessionExecutionOf(subagent.execution);
  return status === "completed" ? "done" : status === "stopped" ? "stopped" : "idle";
}

/** What the strip's badge says: how many, and the most urgent of their phases (one asking wins over one working). */
export function agentsBadgeOf(subagents: readonly ChatSubagent[]): AgentsBadge {
  if (!subagents.length) return null;
  const phases = subagents.map(subagentPhase);
  return { count: subagents.length, state: phases.includes("asking") ? "asking" : phases.includes("working") ? "working" : "idle" };
}

/** The chat's sub-agents, the owner's or (`team`) a teammate's; nothing is read while `enabled` is false. */
export function useChatSubagents({ sessionId, team, enabled = true }: { sessionId: string; team?: string | null; enabled?: boolean }): ChatSubagents {
  const own = useOwnerSubagents(sessionId, enabled && !team);
  const shared = useTeamSubagents(team ?? "", sessionId, enabled && !!team);
  return team ? shared : own;
}

const EMPTY: ChatSubagents = { subagents: [], parent: null, loading: false, unreadable: 0 };

/** A listed session's latest activity: its own, where its list says it, else when its row last changed. */
const lastActive = (row: { updatedAt: string; activeAt?: string | null }) => row.activeAt ?? row.updatedAt;

function useOwnerSubagents(sessionId: string, enabled: boolean): ChatSubagents {
  // The chat's own row may not be listed yet; its target is: the chat's page has read it.
  const sessionQuery = api.getChatSession.useQuery({ ...chatSessionQueryOptions(sessionId), enabled });
  const target = sessionQuery.data?.status === 200 ? sessionQuery.data.payload.target : undefined;
  const projectId = target?.type === "project" ? target.projectId : undefined;
  // The header's queries, by the header's keys: one request each for both of them.
  const projectChatsQuery = api.getProjectChats.useQuery({
    queryKey: ["getProjectChats", projectId ?? ""],
    queryData: { params: { id: projectId ?? "" } },
    enabled: enabled && !!projectId,
  });
  const workspaceChatsQuery = api.getWorkspaceSessions.useQuery({ queryKey: ["getWorkspaceSessions"], queryData: {}, enabled: enabled && target?.type === "workspace" });
  const recentChatsQuery = api.getRecentChats.useQuery({ queryKey: ["getRecentChats", 50], queryData: { query: { limit: 50 } }, enabled });
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {}, enabled });
  const listed = projectId ? projectChatsQuery.data?.payload : workspaceChatsQuery.data?.payload;
  const recent = recentChatsQuery.data?.payload;
  const projects = projectsQuery.data?.payload;
  return useMemo(() => {
    if (!enabled) return EMPTY;
    const rows = [...(listed ?? []), ...(recent ?? [])];
    const families = buildSessionFamilies(rows);
    const slugs = new Map((projects ?? []).map((project) => [project.id, project.slug]));
    const placeOf = (row: (typeof rows)[number]): SubagentPlace => {
      if (row.target.type !== "project") return { workspace: true };
      const { projectId: rowProject, branchName } = row.target;
      return rowProject === projectId ? { branch: branchName } : { project: slugs.get(rowProject) ?? "Project", branch: branchName };
    };
    const subagents = subagentTree(families, sessionId).map(({ session: row, depth }): ChatSubagent => ({
      id: row.id,
      name: getMobileChatHeaderSessionName(row),
      href: getChatSessionHref(row.target, row.id),
      target: row.target,
      parentId: row.parentSessionId ?? null,
      depth,
      execution: { execution: row.execution, agentRunning: row.agentRunning, agentWaiting: row.agentWaiting },
      place: placeOf(row),
      createdAt: row.createdAt,
      // A project's list says when each one was last active; the recent list, when its row last changed.
      activeAt: lastActive(row),
      asks: row.asks?.text ?? null,
    }));
    const parent = families.parentOf(sessionId);
    return {
      subagents,
      parent: parent ? { id: parent.id, name: getMobileChatHeaderSessionName(parent), href: getChatSessionHref(parent.target, parent.id), target: parent.target } : null,
      loading: !listed && !recent,
      unreadable: 0,
    };
  }, [enabled, listed, recent, projects, projectId, sessionId]);
}

/** A sub-agent's runtime state in the usage tree, as an execution: the status of a teammate's deeper sub-agents. */
function usageExecution(node: SessionUsageTreeNode): SessionExecutionWire {
  switch (node.status) {
    case "running":
    case "queued":
      return { status: node.status, busy: true };
    case "waiting":
      return { status: "waiting", busy: true };
    case "blocked":
      return { status: "paused", busy: true };
    default:
      // Idle: it finished what it was asked, as far as the tree knows, once it ran.
      return { status: node.steps > 0 ? "completed" : "idle", busy: false };
  }
}

function useTeamSubagents(team: string, sessionId: string, enabled: boolean): ChatSubagents {
  const info = useReaderSessionInfo(team, sessionId, enabled).info;
  const usage = useSessionUsageQuery(sessionId, { team, enabled, staleTime: 60_000 });
  const tree = usage.data?.tree;
  return useMemo(() => {
    if (!enabled) return EMPTY;
    const direct = new Map((info?.subagents ?? []).map((subagent) => [subagent.id, subagent]));
    const placeOf = (subagent: SharedSessionInfo["subagents"][number]): SubagentPlace =>
      subagent.projectSlug === null || subagent.branchName === null ? { workspace: true }
        : info && subagent.projectSlug !== info.session.projectSlug ? { project: subagent.projectSlug, branch: subagent.branchName } : { branch: subagent.branchName };
    const fromInfo = (subagent: SharedSessionInfo["subagents"][number], depth: number): ChatSubagent => ({
      id: subagent.id,
      name: subagent.name?.trim() || "Untitled session",
      href: subagent.path,
      target: null,
      parentId: subagent.parentSessionId,
      depth,
      execution: { execution: subagent.execution, agentRunning: subagent.agentRunning, agentWaiting: subagent.agentWaiting },
      place: placeOf(subagent),
      createdAt: subagent.createdAt,
      activeAt: subagent.updatedAt,
      asks: null,
    });
    // Without the tree (still reading it, or it failed), the ones the chat started itself.
    const subagents = tree
      ? tree
          .filter((node) => node.depth > 0 && node.status !== "deleted")
          .map((node): ChatSubagent => {
            const known = direct.get(node.sessionId);
            return known
              ? fromInfo(known, node.depth - 1)
              : {
                  id: node.sessionId,
                  name: node.name,
                  href: readerSessionPath(team, node.sessionId),
                  target: null,
                  parentId: node.parentSessionId,
                  depth: node.depth - 1,
                  execution: { execution: usageExecution(node) },
                  place: null,
                  createdAt: null,
                  activeAt: null,
                  asks: null,
                };
          })
      : [...direct.values()].map((subagent) => fromInfo(subagent, 0));
    return {
      subagents,
      parent: info?.parent ? { id: info.parent.id, name: info.parent.name?.trim() || "its parent session", href: info.parent.path, target: null } : null,
      loading: !info && !tree,
      // The owner reading their own session through the team reads it as theirs.
      ...(info && !info.sourceSessionPath ? { ownerName: info.session.owner.name } : {}),
      unreadable: info?.unreadableSubagents ?? 0,
    };
  }, [enabled, info, tree, team]);
}

/** What Agents' place in the strip says: how many sub-agents at any depth, and whether one asks or works. */
export function useChatAgentsBadge({ sessionId, team }: { sessionId: string; team?: string | null }): AgentsBadge {
  const { subagents } = useChatSubagents({ sessionId, team });
  return useMemo(() => agentsBadgeOf(subagents), [subagents]);
}
