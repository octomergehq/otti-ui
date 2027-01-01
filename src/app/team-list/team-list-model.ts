/**
 * The team page's rows: what `getTeamWork` returned, laid out for the grouping as
 * sections (a box each), every section a flat sequence of entries that the page renders in order and the keyboard
 * walks, as the sidebar's list model does (list-model.ts).
 *
 * - **By repository** (the default): a section per repository, its conversations by the list's order, "n more".
 * - **By branch**: the same sections, with a repository's page of conversations under a heading for each of their
 *   branches, in the order of each branch's first conversation; "n more" ends the repository.
 * - **By member**: a section per member, the team's own chats under the member each works for (under the team's name
 *   where that member left).
 * - **By status**: one page of conversations under Waiting for an answer, Working, and Done and idle; "Show more".
 * - **The Archive tab's Sessions** (`buildTeamArchiveSections`): the conversations archived for the team, by
 *   repository, each one's row saying who archived it and when instead of its status in words.
 *
 * A row says what its section doesn't: under a repository its owner and status, its branch and review; under a
 * branch heading its owner and status; under a member its status, repository and branch; under a status all of them.
 * Sub-agents are the sidebar's tree under their session (the sidebar's subagent-tree.ts, the one rule): a group
 * the reader opens shows its 5 latest, what is at work and, while a filter is on, the ones a conversation matches
 * through, then "n more"; a closed row's mark opens the way to every sub-agent at work under it. A sub-agent's row
 * keeps its conversation's columns and says its status, and where it works when that isn't where its conversation's
 * main session works.
 */
import { chatFilterMatches, executionChatStatuses, type ChatFilter, type ChatFilterFacts } from "../../../shared/chat-filter";
import { sessionExecutionOf } from "../../../shared/session-execution";
import { teamProjectFilterNames } from "../../../shared/teams";
import type { SessionFamilies } from "@/app/components/session-family";
import { sessionActiveAt, type ListSession } from "@/app/sidebar/list-data";
import { deviceClock } from "@/app/sidebar/list-model";
import type { SubagentGroups } from "@/app/sidebar/subagent-groups";
import { conversationTree, type ConversationFacts, type RowSubagents, type TreePlace } from "@/app/sidebar/subagent-tree";
import { TEAM_FLAT_PAGE, TEAM_GROUP_PAGE, type TeamArchiveResponse, type TeamConversationArchive, type TeamGrouping, type TeamItem, type TeamWorkResponse } from "./team-list-data";

/** What a session's row shows beside its name: its owner in words with its status (`person`), its status alone, or,
 * on the Archive tab, its owner and who archived its conversation for the team and when (`archive`); where it works
 * (its branch, or its repository and branch, or nothing); and its branch's review. */
export type TeamColumns = { owner: "person" | "status" | "archive"; where: "branch" | "place" | "none"; review: boolean };
export type TeamBranchInfo = TeamWorkResponse["branches"][number];
export type TeamRepository = TeamWorkResponse["repositories"][number];
export type TeamMember = TeamWorkResponse["members"][number];

export type TeamSectionHeader =
  | { kind: "repository"; repository: TeamRepository }
  | { kind: "member"; member: Pick<TeamMember, "id" | "name" | "avatarUrl">; you: boolean }
  | { kind: "status"; bucket: StatusBucket; count: number };

export type TeamRowEntry =
  | { kind: "header"; key: string; header: TeamSectionHeader }
  | {
      kind: "session";
      key: string;
      parentKey?: string;
      item: TeamItem;
      /** Whole columns of indent inside its section: one for the chevrons, one more per sub-agent level. */
      level: number;
      /** The tree's level, for assistive technology. */
      depth: number;
      nested: boolean;
      /** Its place in its conversation's tree, and the sub-agents at work below it (its mark while closed). */
      tree: TreePlace;
      work?: RowSubagents;
      columns: TeamColumns;
      /** Its branch's review and actions (a conversation's main session). */
      branch?: TeamBranchInfo;
      /** Its repository's label, where its row names the repository. */
      repositoryLabel?: string;
      /** The branch its conversation's main session works on: a nested sub-agent's row names its own only when it differs. */
      mainBranch: string | null;
      /** The repository its conversation's main session works in: a nested sub-agent's row names its own when it differs. */
      mainRepositoryKey: string;
      /** On the Archive tab: the team's archive of its conversation (on every row of the conversation). */
      archive?: TeamConversationArchive;
    }
  | { kind: "branch"; key: string; parentKey?: string; depth: number; branch: TeamBranchInfo }
  /** A sub-agents' group's "n more": how many it shows of the rest (`count`, of `remaining`). */
  | { kind: "subagents-more"; key: string; parentKey: string; sessionId: string; level: number; depth: number; tree: Pick<TreePlace, "depth" | "last">; count: number; remaining: number }
  | { kind: "more"; key: string; parentKey?: string; depth: number; group: string; count: number; remaining: number; flat: boolean };

export type TeamSection = { key: string; header: TeamSectionHeader | null; entries: TeamRowEntry[] };

export type TeamListModel = {
  sections: TeamSection[];
  /** While a filter is on: how many conversations match, of how many the member lets in ("2 of 12 chats"). */
  footer: { shown: number; total: number } | null;
  /** Why the list has no rows: nothing in scope, or nothing matches the filter. */
  empty: "none" | "no-match" | null;
};

/** The grouping by status: 1 waits for its owner (asks, or a recovery waits for them), 2 works, 3 the rest.
 * Nothing on a team page is flagged, so the reader's own sessions that wait for them are in the first too. */
export type StatusBucket = 1 | 2 | 3;
export const STATUS_CAPTIONS: Record<StatusBucket, string> = { 1: "Waiting for an answer", 2: "Working", 3: "Done and idle" };

export function teamStatusBucket(sessions: readonly ListSession[]): StatusBucket {
  let waits = false, works = false;
  for (const [index, session] of sessions.entries()) {
    const execution = sessionExecutionOf(session);
    const statuses = executionChatStatuses(execution, { root: index === 0 });
    if (statuses.has("asking") || (execution.status === "paused" && execution.pauseReason === "recovery")) waits = true;
    if (statuses.has("running") || statuses.has("waiting")) works = true;
  }
  return waits ? 1 : works ? 2 : 3;
}

/** A repository's short name, where a row names it beside its branch: the last segment of its label. */
export const repositoryShortName = (label: string) => label.split("/").map((part) => part.trim()).filter(Boolean).at(-1) ?? label;

export type TeamListModelInput = {
  data: TeamWorkResponse;
  grouping: TeamGrouping;
  /** The filter the server applied; null without one. */
  filter: ChatFilter | null;
  viewerId: string | null;
  items: ReadonlyMap<string, TeamItem>;
  families: SessionFamilies<ListSession>;
  /** The sub-agents' groups the reader opened, closed under the filter, and listed further (subagent-groups.ts). */
  groups: Pick<SubagentGroups, "isOpen" | "isClosed" | "more">;
  /** Each conversation's facts, derived once from its members (subagent-tree.ts). */
  factsOf: (root: ListSession) => ConversationFacts<ListSession>;
  now: Date;
};

type ConversationContext = {
  items: ReadonlyMap<string, TeamItem>;
  families: SessionFamilies<ListSession>;
  filter: ChatFilter | null;
  now?: Date;
  groups: Pick<SubagentGroups, "isOpen" | "isClosed" | "more">;
  factsOf: (root: ListSession) => ConversationFacts<ListSession>;
  repositoryLabel: (key: string) => string | undefined;
  branchOf: (item: TeamItem) => TeamBranchInfo | undefined;
};

/** The level of a conversation's main session in its section: one column in, for the chevrons. */
const ROOT_LEVEL = 1;

/** A conversation's rows: its main session, then the sub-agents its open groups show, as a tree, and their "n more". */
function conversationRows({ items, families, filter, now = new Date(), groups, factsOf, repositoryLabel, branchOf }: ConversationContext) {
  const clock = deviceClock(now);
  /** Sub-agents a conversation matches the filter through, with their listed ancestors: shown while the filter is on. */
  const matchedThrough = (item: TeamItem): Set<string> => {
    const root = item.session, { repositoryKey, branchName } = item.row;
    const shown = new Set<string>();
    if (!filter) return shown;
    const facts: ChatFilterFacts = {
      name: root.name, needsYou: false, flagged: false, snoozed: false, draft: false, statuses: executionChatStatuses(sessionExecutionOf(root), { root: true }), review: branchOf(item)?.review ?? null,
      projects: teamProjectFilterNames(repositoryKey), branch: branchName, activeAt: Date.parse(sessionActiveAt(root)), createdAt: Date.parse(root.createdAt ?? ""),
    };
    if (chatFilterMatches(filter, facts, clock)) return shown;
    for (const session of families.descendantsOf(root.id)) {
      if (!chatFilterMatches(filter, { ...facts, statuses: executionChatStatuses(sessionExecutionOf(session), { root: false }) }, clock)) continue;
      shown.add(session.id);
      for (const ancestor of families.ancestorsOf(session.id)) if (ancestor.id !== root.id) shown.add(ancestor.id);
    }
    return shown;
  };
  return (entries: TeamRowEntry[], rootId: string, options: { depth: number; columns: TeamColumns; keyPrefix: string; parentKey?: string; archive?: TeamConversationArchive }) => {
    const root = items.get(rootId);
    if (!root) return;
    const keyOf = (sessionId: string) => `${options.keyPrefix}s:${sessionId}`;
    const tree = conversationTree(factsOf(root.session), {
      level: ROOT_LEVEL,
      isOpen: groups.isOpen,
      isClosed: filter ? groups.isClosed : undefined,
      more: groups.more,
      forced: filter ? matchedThrough(root) : undefined,
    });
    for (const row of tree) {
      if (row.kind === "more") {
        entries.push({
          kind: "subagents-more",
          key: `${keyOf(row.parentId)}/more`,
          parentKey: keyOf(row.parentId),
          sessionId: row.parentId,
          level: row.level,
          depth: options.depth + row.tree.depth,
          tree: row.tree,
          count: row.count,
          remaining: row.remaining,
        });
        continue;
      }
      const item = items.get(row.session.id);
      if (!item) continue;
      const nested = row.tree.depth > 0;
      entries.push({
        kind: "session",
        key: keyOf(row.session.id),
        parentKey: row.parentId ? keyOf(row.parentId) : options.parentKey,
        item,
        level: row.level,
        depth: options.depth + row.tree.depth,
        nested,
        tree: row.tree,
        work: row.work,
        // A sub-agent's row keeps its conversation's columns, so they line up down the section; it fills them with what
        // it adds (its status, its branch where that differs), never its owner or a review.
        columns: options.columns,
        branch: nested ? undefined : branchOf(item),
        repositoryLabel: repositoryLabel(item.row.repositoryKey),
        mainBranch: root.row.branchName,
        mainRepositoryKey: root.row.repositoryKey,
        archive: options.archive,
      });
    }
  };
}

/** A branch's team page (TeamBranchPage): its conversations in one box, each row with its owner and status. */
export function buildTeamBranchSections(input: {
  roots: readonly string[];
  items: ReadonlyMap<string, TeamItem>;
  families: SessionFamilies<ListSession>;
  groups: Pick<SubagentGroups, "isOpen" | "isClosed" | "more">;
  factsOf: (root: ListSession) => ConversationFacts<ListSession>;
}): TeamSection[] {
  const conversation = conversationRows({ ...input, filter: null, repositoryLabel: () => undefined, branchOf: () => undefined });
  const entries: TeamRowEntry[] = [];
  for (const id of input.roots) conversation(entries, id, { depth: 1, columns: { owner: "person", where: "none", review: false }, keyPrefix: "b/" });
  return entries.length ? [{ key: "branch", header: null, entries }] : [];
}

/**
 * The Archive tab's Sessions: the conversations archived for the team, a section per repository, the most
 * recently archived first, each one's row saying its owner and who archived it and when, then its branch and its
 * review, with the sub-agents the archive holds under it as on Active, and "n more" (`group`: the repository's key).
 */
export function buildTeamArchiveSections(input: {
  data: TeamArchiveResponse;
  items: ReadonlyMap<string, TeamItem>;
  families: SessionFamilies<ListSession>;
  groups: Pick<SubagentGroups, "isOpen" | "isClosed" | "more">;
  factsOf: (root: ListSession) => ConversationFacts<ListSession>;
}): TeamSection[] {
  const { data } = input;
  const repositories = new Map(data.repositories.map((repository) => [repository.key, repository]));
  const branches = new Map(data.sessions.branches.map((branch) => [`${branch.repositoryKey}\u0000${branch.branchName}`, branch]));
  const archives = new Map(data.sessions.archives.map((archive) => [archive.sessionId, archive]));
  const conversation = conversationRows({
    items: input.items,
    families: input.families,
    groups: input.groups,
    factsOf: input.factsOf,
    filter: null,
    repositoryLabel: (key) => repositories.get(key)?.label,
    branchOf: (item) => branches.get(`${item.row.repositoryKey}\u0000${item.row.branchName}`),
  });
  const sections: TeamSection[] = [];
  for (const group of data.sessions.groups) {
    const repository = repositories.get(group.key);
    if (!repository) continue;
    const key = `r:${group.key}`;
    const header: TeamSectionHeader = { kind: "repository", repository };
    const entries: TeamRowEntry[] = [{ kind: "header", key, header }];
    for (const id of group.roots) {
      const archive = archives.get(id);
      if (archive) conversation(entries, id, { depth: 2, columns: { owner: "archive", where: "branch", review: true }, keyPrefix: `${key}/`, parentKey: key, archive });
    }
    const remaining = Math.max(0, group.total - group.roots.length);
    if (remaining > 0) entries.push({ kind: "more", key: `${key}/more`, parentKey: key, depth: 2, group: group.key, count: Math.min(TEAM_GROUP_PAGE, remaining), remaining, flat: false });
    sections.push({ key, header, entries });
  }
  return sections;
}

export function buildTeamListModel(input: TeamListModelInput): TeamListModel {
  const { data, grouping, items } = input;
  const repositories = new Map(data.repositories.map((repository) => [repository.key, repository]));
  const members = new Map(data.members.map((member) => [member.id, member]));
  const branches = new Map(data.branches.map((branch) => [`${branch.repositoryKey}\u0000${branch.branchName}`, branch]));
  const conversation = conversationRows({
    items,
    families: input.families,
    filter: input.filter,
    now: input.now,
    groups: input.groups,
    factsOf: input.factsOf,
    repositoryLabel: (key) => repositories.get(key)?.label,
    branchOf: (item) => branches.get(`${item.row.repositoryKey}\u0000${item.row.branchName}`),
  });

  /** Whose section a group is, by member: a member's, or the team's own. */
  const personOf = (group: (typeof data.groups)[number]) => {
    const owner = items.get(group.roots[0] ?? "")?.row.owner;
    return members.get(group.key) ?? (owner?.id === group.key ? owner : undefined);
  };
  const moreRow = (entries: TeamRowEntry[], group: (typeof data.groups)[number], key: string, depth: number) => {
    const remaining = Math.max(0, group.total - group.roots.length);
    if (remaining > 0) entries.push({ kind: "more", key: `${key}/more`, parentKey: key, depth, group: group.key, count: Math.min(TEAM_GROUP_PAGE, remaining), remaining, flat: false });
  };

  const sections: TeamSection[] = [];
  if (grouping === "status") {
    const roots = data.roots
      .flatMap((id) => items.get(id) ?? [])
      .map((item, index) => ({ item, index, bucket: teamStatusBucket([item.session, ...input.families.descendantsOf(item.session.id)]) }))
      // The server orders by its buckets; the page's own view of a status is fresher, and a caption shows once.
      .sort((left, right) => left.bucket - right.bucket || left.index - right.index);
    for (const bucket of [1, 2, 3] as const) {
      const inBucket = roots.filter((root) => root.bucket === bucket);
      if (!inBucket.length) continue;
      const key = `status:${bucket}`;
      const entries: TeamRowEntry[] = [{ kind: "header", key, header: { kind: "status", bucket, count: inBucket.length } }];
      for (const { item } of inBucket) conversation(entries, item.session.id, { depth: 2, columns: { owner: "person", where: "place", review: true }, keyPrefix: `${key}/`, parentKey: key });
      sections.push({ key, header: { kind: "status", bucket, count: inBucket.length }, entries });
    }
    const remaining = Math.max(0, data.total - data.roots.length);
    const last = sections.at(-1);
    if (last && remaining > 0) last.entries.push({ kind: "more", key: "flat/more", depth: 2, group: "flat", count: Math.min(TEAM_FLAT_PAGE, remaining), remaining, flat: true });
  } else {
    for (const group of data.groups) {
      const key = `${grouping === "member" ? "m" : "r"}:${group.key}`;
      const header: TeamSectionHeader | null =
        grouping === "member"
          ? personOf(group)
            ? { kind: "member", member: personOf(group)!, you: group.key === input.viewerId }
            : null
          : repositories.has(group.key)
            ? { kind: "repository", repository: repositories.get(group.key)! }
            : null;
      if (!header) continue;
      const entries: TeamRowEntry[] = [{ kind: "header", key, header }];
      if (grouping === "branch") {
        // Each branch's conversations under its heading, in the order of the branch's first one. An account workspace
        // chat is on no branch: its conversations follow the group's heading directly.
        const byBranch = new Map<string, string[]>();
        const branchless: string[] = [];
        for (const id of group.roots) {
          const item = items.get(id);
          if (!item) continue;
          if (item.row.branchName === null) branchless.push(id);
          else byBranch.set(item.row.branchName, [...(byBranch.get(item.row.branchName) ?? []), id]);
        }
        for (const id of branchless) conversation(entries, id, { depth: 2, columns: { owner: "person", where: "none", review: false }, keyPrefix: `${key}/`, parentKey: key });
        for (const [branchName, roots] of byBranch) {
          const branch = branches.get(`${group.key}\u0000${branchName}`);
          if (!branch) continue;
          const heading = `${key}/b:${branchName}`;
          entries.push({ kind: "branch", key: heading, parentKey: key, depth: 2, branch });
          for (const id of roots) conversation(entries, id, { depth: 3, columns: { owner: "person", where: "none", review: false }, keyPrefix: `${heading}/`, parentKey: heading });
        }
      } else {
        const columns: TeamColumns = grouping === "member" ? { owner: "status", where: "place", review: true } : { owner: "person", where: "branch", review: true };
        for (const id of group.roots) conversation(entries, id, { depth: 2, columns, keyPrefix: `${key}/`, parentKey: key });
      }
      moreRow(entries, group, key, 2);
      sections.push({ key, header, entries });
    }
  }

  const filtered = !!input.filter;
  const shown = grouping === "status" ? data.total : data.groups.reduce((sum, group) => sum + group.total, 0);
  return {
    sections,
    footer: filtered ? { shown, total: data.counts.scope } : null,
    empty: sections.length ? null : filtered ? "no-match" : "none",
  };
}
