/**
 * The list's rows: what `getSessionList` returned, laid out for the grouping
 * as one flat sequence, which the list renders in order and the keyboard walks.
 *
 * - **By project** (the default): pinned projects and sessions first, under "Pinned"; then the chats without a project, a
 *   group like a project and the first of the groups; then the projects in their order (manual, else by
 *   activity), each open or closed (closed until the user opens it), its sessions by the list's order, "n more",
 *   and its quiet rows; New project. The team projects (repositories the user reads teammates' sessions on and has no
 *   project for, and each member's account workspace whose chats they share) are groups among the projects, in the
 *   same order, without quiet rows. Archived projects are among All projects alone.
 * - **By branch**: the same, with a project's sessions under a heading for each of their branches (none for workspace
 *   chats, the user's or a member's). The server pages it by branch (`group.branches`): the project's most recently
 *   active branches in the list's order, each with its first sessions and its own "n more", then "n more branches".
 *   While the list is narrowed it lists a project's matches as one page, under the headings of their branches in the
 *   order of each branch's first session, and "n more" ends the project's branches.
 * - **None** and **Status**: every project's sessions in one list under captions (Today, Yesterday, Earlier; Needs
 *   you, Waiting for their owner, Working, Done and idle), each with its project's tile; "Show more".
 *
 * While a filter is on, the projects with matches are open and the others are left out, as are "n more" and the
 * quiet rows; a team chosen in Whose narrows the list the same way, to the projects with that team's other
 * members' sessions. Sub-agents nest under their session as a tree (subagent-tree.ts): a group the reader opened
 * shows its 5 latest, what is at work, the open session's line and, while a filter is on, the ones a conversation
 * matches through, then "n more".
 *
 * While a page loads (a project just opened, an "n more", a branch heading's "n more", "n more branches", "Show
 * more"), the response shown is the previous one: skeleton rows stand where the sessions asked for will be, and "n
 * more" already says what will be left, so the rows that arrive take the skeletons' places.
 */
import { chatFilterMatches, executionChatStatuses, executionNeedsOwner, type ChatFilter, type ChatFilterFacts, type ChatStatus } from "../../../shared/chat-filter";
import { sessionExecutionOf } from "../../../shared/session-execution";
import { isTeamWorkspaceKey } from "../../../shared/teams";
import type { SessionFamilies } from "@/app/components/session-family";
import type { ListGrouping, ListOrder } from "./head-state";
import { sessionActiveAt, type ListSession, type OwnListSession, type SessionListGroup, type SessionListResponse, type TeammateListSession } from "./list-data";
import type { ListProject, ListTeamProject } from "./ProjectRow";
import type { RowProject } from "./SessionRow";
import type { SubagentGroups } from "./subagent-groups";
import { conversationTree, type ConversationFacts, type RowSubagents, type TreePlace } from "./subagent-tree";

export type RowEntry =
  | { kind: "caption"; key: string; text: string; count?: number }
  | { kind: "project"; key: string; project: ListProject; open: boolean; group: SessionListGroup | undefined; pinned: boolean }
  | { kind: "team-project"; key: string; project: ListTeamProject; open: boolean; group: SessionListGroup }
  | { kind: "workspace"; key: string; open: boolean; group: SessionListGroup | undefined }
  | {
      kind: "session";
      key: string;
      parentKey?: string;
      session: ListSession;
      level: number;
      context: "project" | "branch" | "flat";
      /** Its project, where no row above it names it; absent for a chat without one. */
      project?: RowProject;
      nested: boolean;
      /** Its place in its conversation's tree, and the sub-agents at work below it (its mark while closed). */
      tree: TreePlace;
      work?: RowSubagents;
      /** Its git mark says something new: a main session's, or a sub-agent's on another branch than its parent's. */
      gitNew: boolean;
    }
  /** A sub-agents' group's "n more": how many it shows of the rest (`count`, of `remaining`). */
  | { kind: "subagents-more"; key: string; parentKey: string; sessionId: string; level: number; tree: Pick<TreePlace, "depth" | "last">; count: number; remaining: number }
  | { kind: "branch"; key: string; parentKey: string; projectId: string; branchName: string; own: boolean }
  /** "n more": what it pages (`page`), how many it adds and how many are left. */
  | { kind: "more"; key: string; parentKey?: string; page: PageTarget; count: number; remaining: number }
  /** An open project with no sessions yet: offers to start a new chat. */
  | { kind: "start-chat"; key: string; parentKey: string; projectId: string }
  /** New project, the list's last row: a quiet row, or a full-width button where it is all the list shows. */
  | { kind: "new-project"; key: string; button: boolean }
  /** Sessions on their way: `count` skeleton rows where a loading page's sessions will be. Not a row of the tree. */
  | { kind: "skeleton"; key: string; level: number; count: number };

/** What a "n more" pages: the list without project rows, a group's sessions, a branch heading's sessions (by
 * branch), or a project's branches (by branch). */
export type PageTarget =
  | { kind: "flat" }
  | { kind: "group"; group: string }
  | { kind: "branch"; group: string; branch: string }
  | { kind: "branches"; group: string };

export type ListModel = {
  rows: RowEntry[];
  /** The user's own conversations the list shows, in its order, once each: Preview goes through them. */
  shownOwnRoots: OwnListSession[];
  /** What the list's head says while something narrows it: with a filter, how many conversations match, of how many Whose
   * lets in ("2 of 12 chats"); with a team chosen in Whose alone, how many sessions of its other members show. */
  narrowed: { kind: "filter"; shown: number; total: number } | { kind: "team"; shown: number; team: string } | null;
  /** Why the list has no session rows: no session yet, none matches the filter, or a team chosen in Whose
   * has none of its other members'. */
  empty: "no-sessions" | "no-match" | "no-team-sessions" | null;
};

export type ListModelInput = {
  data: SessionListResponse;
  grouping: ListGrouping;
  order: ListOrder;
  /** The filter the server applied; null without one. */
  filter: ChatFilter | null;
  /** The team chosen in Whose (its name), which narrows the list to its other members' sessions; null for Everyone
   * and Mine. */
  team: string | null;
  /** Live projects that aren't pinned and the team projects, in the list's order. */
  projects: readonly (ListProject | ListTeamProject)[];
  pinnedProjects: readonly ListProject[];
  /** The pinned sessions, in the order they were pinned. */
  pinnedSessionIds: readonly string[];
  /** Whether the account has a project at all: a list without project rows (None, Status) ends with New project only
   * for an account without one. */
  hasProjects: boolean;
  /** Groups that are open: a project's ID, `workspace`, a team project's `repo:<repository key>`. Closed until the user
   * opens them; while a filter is on, every group with matches is open unless the user closed it since. */
  isOpen: (group: string) => boolean;
  /** How many more sessions a group's "n more" adds: ten, or a filtered page while the list is narrowed. */
  groupStep: number;
  /** Which sub-agents' groups are open (the ones the reader opened, and the open session's ancestors), which the reader
   * closed under the filter, and how far their "n more" went (subagent-groups.ts). */
  subagentGroups: Pick<SubagentGroups, "isOpen" | "isClosed" | "more">;
  /** Each conversation's facts, derived once from its members (subagent-tree.ts). */
  ownFacts: (root: OwnListSession) => ConversationFacts<OwnListSession>;
  teammateFacts: (root: TeammateListSession) => ConversationFacts<TeammateListSession>;
  /** The open session (the user's own, or a teammate's open on its team page) and its listed ancestors. */
  activePath: ReadonlySet<string>;
  isUnseen: (sessionId: string) => boolean;
  /** A group's project, by its key (a project's ID, a team project's `repo:<repository key>`), as a row that no project row
   * names shows it: the same object while it is the same. */
  projectOf: (group: string) => RowProject | undefined;
  ownFamilies: SessionFamilies<OwnListSession>;
  teammateFamilies: SessionFamilies<TeammateListSession>;
  ownById: ReadonlyMap<string, OwnListSession>;
  teammateById: ReadonlyMap<string, TeammateListSession>;
  now: Date;
  /** A page is loading and `data` is the previous one's: open groups show skeleton rows for what they asked for and
   * don't have yet. Only while nothing narrows the list (a filter's or a team's pages are a new list). */
  loading: boolean;
  /** What the request asks for: a group's page (0 while it is closed), by branch a heading's page and how many
   * branches a project lists, and the list without project rows' page. */
  asked: ListAsked;
};

export type ListAsked = {
  group: (group: string) => number;
  branch: (group: string, branch: string) => number;
  branches: (group: string) => number;
  flat: number;
};

/** At most this many skeleton rows stand for a loading page. */
const SKELETON_MAX = 10;

/** The group key of the workspace chats, in `open` and in the model. */
export const WORKSPACE_GROUP = "workspace";
/** How many conversations an open group lists at first, and how many more each "n more" adds: by branch, per
 * branch heading. */
export const GROUP_FIRST = 5;
export const GROUP_MORE = 10;
/** By branch: how many branches an open project lists at first, and how many more "n more branches" adds. */
export const BRANCHES_FIRST = 5;
export const BRANCHES_MORE = 10;
/** The list without project rows: its first page, and what "Show more" adds. */
export const FLAT_PAGE = 50;

type ExecutionRow = Parameters<typeof sessionExecutionOf>[0];

/** What the filter's statuses are of a session: as the server reads them (`executionChatStatuses`). */
function statusesOf(row: ExecutionRow, root: boolean): Set<ChatStatus> {
  return executionChatStatuses(sessionExecutionOf(row), { root });
}

/** What only the owner knows of their conversations: whether they have seen it. */
export type OwnerFilterFacts = { isUnseen: (sessionId: string) => boolean };

/** What the filter knows of a conversation's main session: a teammate's has no unseen or draft. */
export function conversationFilterFacts(root: ListSession, owner: OwnerFilterFacts): ChatFilterFacts {
  const own = root.kind === "own";
  return {
    name: root.name,
    needsYou: own && (owner.isUnseen(root.id) || executionNeedsOwner(sessionExecutionOf(root))),
    unseen: own && owner.isUnseen(root.id),
    draft: own && !!sessionExecutionOf(root).draft,
    statuses: statusesOf(root, true),
  };
}

/** Sub-agents a conversation matches the filter through (with the main chat's name and the sub-agent's own
 * statuses), with their listed ancestors: they show while the filter is on. */
export function matchedThroughSubagents(filter: ChatFilter | null, root: ListSession, families: SessionFamilies<ListSession>, owner: OwnerFilterFacts): Set<string> {
  const shown = new Set<string>();
  if (!filter) return shown;
  const facts = conversationFilterFacts(root, owner);
  if (chatFilterMatches(filter, facts)) return shown;
  for (const session of families.descendantsOf(root.id)) {
    const own = session.kind === "own";
    const execution = sessionExecutionOf(session);
    const subFacts: ChatFilterFacts = { ...facts, needsYou: own && executionNeedsOwner(execution), draft: facts.draft || (own && !!execution.draft), statuses: statusesOf(session, false) };
    if (!chatFilterMatches(filter, subFacts)) continue;
    shown.add(session.id);
    for (const ancestor of families.ancestorsOf(session.id)) if (ancestor.id !== root.id) shown.add(ancestor.id);
  }
  return shown;
}

/**
 * The bucket of the grouping by status, as the server orders it (`statusFirst`): 0 needs the user (their own,
 * unseen, asking or paused until they act), 1 waits for its owner (a teammate's, asking or paused), 2 works, 3 the
 * rest. A conversation counts what any of its sessions does.
 */
export function statusBucket(root: ListSession, sessions: readonly ListSession[], isUnseen: (sessionId: string) => boolean): 0 | 1 | 2 | 3 {
  const statuses = new Set<ChatStatus>();
  let attention = false;
  for (const session of [root, ...sessions]) {
    for (const status of statusesOf(session, session === root)) statuses.add(status);
    if (executionNeedsOwner(sessionExecutionOf(session))) attention = true;
  }
  if (root.kind === "own" && (attention || isUnseen(root.id))) return 0;
  if (root.kind === "teammate" && attention) return 1;
  if (statuses.has("running") || statuses.has("waiting")) return 2;
  return 3;
}

const BUCKET_CAPTIONS = ["Needs you", "Waiting for their owner", "Working", "Done and idle"] as const;

/** The day a row's time falls on, as the list without groups captions it. */
function dayCaption(at: string | null | undefined, now: Date): "Today" | "Yesterday" | "Earlier" {
  const time = at ? new Date(at) : null;
  if (!time || Number.isNaN(time.getTime())) return "Earlier";
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (time.getTime() >= startOfToday) return "Today";
  if (time.getTime() >= startOfToday - 86_400_000) return "Yesterday";
  return "Earlier";
}

/** Whether an item of the list's projects is a team project. */
export const isTeamProject = (item: ListProject | ListTeamProject): item is ListTeamProject => "kind" in item && item.kind === "team-project";

/** Whether a group is a member's account workspace (a team project whose repository key is `~<handle>`): their shared
 * workspace chats, which have no branches. */
export const isMemberWorkspace = (group: Pick<SessionListGroup, "kind" | "repositoryKey">) =>
  group.kind === "repository" && !!group.repositoryKey && isTeamWorkspaceKey(group.repositoryKey);

export function buildListModel(input: ListModelInput): ListModel {
  const { data } = input;
  const rows: RowEntry[] = [];
  const shownOwn = new Map<string, OwnListSession>();
  const groupByKey = new Map(data.groups.map((group) => [group.key, group]));
  const filtered = !!input.filter;
  // A filter, or a team in Whose: the list holds only what matches, in the shape a filter gives it.
  const narrowed = filtered || input.team !== null;
  const flat = input.grouping === "none" || input.grouping === "status";
  const lookup = (id: string): ListSession | undefined => input.ownById.get(id) ?? input.teammateById.get(id);
  // The group a session is listed in: a teammate's conversation's (the user's project, or a team project).
  const placeOf = (session: ListSession): string | null =>
    session.kind === "teammate" ? (session.group ?? session.readerProjectId) : session.target.type === "project" ? session.target.projectId : null;
  const branchOf = (session: ListSession): string | null => (session.kind === "teammate" ? session.branchName : session.target.type === "project" ? session.target.branchName : null);

  /** The conversations the server listed, in any group or the flat page: what a filter lets in. */
  const listedRoots = new Set<string>([...data.roots, ...data.groups.flatMap((group) => group.roots)]);

  /** Sub-agents a conversation matches the filter through, with their listed ancestors: shown while the filter is on. */
  const matchedThrough = (root: ListSession, families: SessionFamilies<ListSession>): Set<string> => matchedThroughSubagents(input.filter, root, families, input);

  /** A conversation's rows: its main session, then the sub-agents its open groups show, as a tree, and each open
   * group's "n more" (subagent-tree.ts). */
  const conversation = (root: ListSession, options: { level: number; context: "project" | "branch" | "flat"; project?: RowProject; keyPrefix: string; parentKey?: string }) => {
    // A sub-agent whose parent the list doesn't hold is a conversation of its own: it can be previewed.
    if (root.kind === "own") shownOwn.set(root.id, root);
    const families = (root.kind === "own" ? input.ownFamilies : input.teammateFamilies) as SessionFamilies<ListSession>;
    const facts = (root.kind === "own" ? input.ownFacts(root) : input.teammateFacts(root)) as ConversationFacts<ListSession>;
    const keyOf = (sessionId: string) => `${options.keyPrefix}s:${sessionId}`;
    const tree = conversationTree(facts, {
      level: options.level,
      isOpen: input.subagentGroups.isOpen,
      isClosed: filtered ? input.subagentGroups.isClosed : undefined,
      more: input.subagentGroups.more,
      path: input.activePath,
      forced: filtered ? matchedThrough(root, families) : undefined,
    });
    for (const entry of tree) {
      if (entry.kind === "more") {
        rows.push({ kind: "subagents-more", key: `${keyOf(entry.parentId)}/more`, parentKey: keyOf(entry.parentId), sessionId: entry.parentId, level: entry.level, tree: entry.tree, count: entry.count, remaining: entry.remaining });
        continue;
      }
      const nested = entry.session.id !== root.id;
      const parent = entry.parentId ? lookup(entry.parentId) : undefined;
      rows.push({
        kind: "session",
        key: keyOf(entry.session.id),
        parentKey: entry.parentId ? keyOf(entry.parentId) : options.parentKey,
        session: entry.session,
        level: entry.level,
        context: options.context,
        project: nested ? undefined : options.project,
        nested,
        tree: entry.tree,
        work: entry.work,
        // Only what is new: a sub-agent's git mark where it works on another branch than the session that started it.
        gitNew: !parent || placeOf(parent) !== placeOf(entry.session) || branchOf(parent) !== branchOf(entry.session),
      });
    }
  };

  /** Skeleton rows for what a loading page asked for beyond what it shows (`listed` of an `expected`), and how many
   * it will list once loaded: what its "n more" counts from. */
  const pending = (key: string, listed: number, expected: number) => {
    if (!input.loading || expected <= listed) return listed;
    rows.push({ kind: "skeleton", key: `${key}/loading`, level: 1, count: Math.min(expected - listed, SKELETON_MAX) });
    return expected;
  };

  /** "n more" after a group's sessions: ten at a time, a filtered page while the list is narrowed. */
  const moreRow = (group: SessionListGroup, key: string, groupKey: string, listed = group.roots.length) => {
    const remaining = Math.max(0, group.total - listed);
    if (remaining > 0) rows.push({ kind: "more", key: `${key}/more`, parentKey: key, page: { kind: "group", group: groupKey }, count: Math.min(input.groupStep, remaining), remaining });
  };

  /** A group's sessions under its row: by project, or under its branches' headings (a project's or a team project's;
   * the workspace chats, the user's and a member's, have no branches). */
  const groupSessions = (group: SessionListGroup, key: string, groupKey: string) => {
    const roots = group.roots.flatMap((id) => lookup(id) ?? []);
    if (input.grouping === "branch" && group.kind !== "workspace" && !isMemberWorkspace(group)) {
      const projectId = group.projectId ?? groupKey;
      // A project just opened: the previous response has none of its branches yet.
      if (input.loading && !group.branches && !narrowed) {
        pending(key, 0, Math.min(group.total, input.asked.group(groupKey)));
        return;
      }
      const branches = new Map<string, ListSession[]>();
      // The server's branches first, in its order (the most recently active), then any others the roots are on.
      for (const branch of group.branches ?? []) branches.set(branch.branchName, []);
      for (const root of roots) {
        const branch = branchOf(root) ?? "";
        branches.set(branch, [...(branches.get(branch) ?? []), root]);
      }
      const totals = new Map((group.branches ?? []).map((branch) => [branch.branchName, branch.total]));
      for (const [branchName, sessions] of branches) {
        if (!sessions.length) continue;
        const heading = `${key}/b:${branchName}`;
        rows.push({ kind: "branch", key: heading, parentKey: key, projectId, branchName, own: sessions.some((session) => session.kind === "own") });
        for (const root of sessions) conversation(root, { level: 1, context: "branch", keyPrefix: `${key}/`, parentKey: heading });
        // Paged by branch: each heading has its own "n more".
        const total = totals.get(branchName) ?? sessions.length;
        const listed = group.branches ? pending(heading, sessions.length, Math.min(total, input.asked.branch(groupKey, branchName))) : sessions.length;
        const remaining = Math.max(0, total - listed);
        if (group.branches && remaining > 0)
          rows.push({ kind: "more", key: `${heading}/more`, parentKey: heading, page: { kind: "branch", group: groupKey, branch: branchName }, count: Math.min(GROUP_MORE, remaining), remaining });
      }
      if (group.branches) {
        const branchTotal = group.branchTotal ?? 0;
        const listed = pending(`${key}/more-branches`, group.branches.length, Math.min(branchTotal, input.asked.branches(groupKey)));
        const remaining = Math.max(0, branchTotal - listed);
        if (remaining > 0) rows.push({ kind: "more", key: `${key}/more-branches`, parentKey: key, page: { kind: "branches", group: groupKey }, count: Math.min(BRANCHES_MORE, remaining), remaining });
        return;
      }
    } else {
      for (const root of roots) conversation(root, { level: 1, context: "project", keyPrefix: `${key}/`, parentKey: key });
    }
    // While the list is narrowed a group's page is all its matches the server sent.
    moreRow(group, key, groupKey, narrowed ? group.roots.length : pending(key, group.roots.length, Math.min(group.total, input.asked.group(groupKey))));
  };

  const projectBlock = (project: ListProject, pinned: boolean) => {
    const group = groupByKey.get(project.id);
    if (narrowed && !group?.total) return;
    const key = `${pinned ? "pin/" : ""}p:${project.id}`;
    const open = input.isOpen(project.id);
    rows.push({ kind: "project", key, project, open, group, pinned });
    if (!open || !group) return;
    const before = rows.length;
    groupSessions(group, key, project.id);
    // An open project with no sessions offers to start a new chat.
    if (!narrowed && group.total === 0 && rows.length === before) rows.push({ kind: "start-chat", key: `${key}/start-chat`, parentKey: key, projectId: project.id });
  };

  /** A team project: its group while the response has one (Whose and the filter let its teammates' sessions in). */
  const teamProjectBlock = (project: ListTeamProject) => {
    const group = groupByKey.get(project.id);
    if (!group || (narrowed && !group.total)) return;
    const key = `t:${project.id}`;
    const open = input.isOpen(project.id);
    rows.push({ kind: "team-project", key, project, open, group });
    if (open) groupSessions(group, key, project.id);
  };

  const sortKey = (session: ListSession) =>
    input.order === "created" ? -Date.parse(session.createdAt ?? "") || 0 : input.order === "name" ? 0 : -Date.parse(sessionActiveAt(session)) || 0;

  // Pinned projects and sessions stay first in every grouping.
  const pinnedProjects = input.pinnedProjects.filter((project) => !narrowed || !!groupByKey.get(project.id)?.total);
  const pinnedSessions = input.pinnedSessionIds
    .flatMap((id) => input.ownById.get(id) ?? [])
    .filter((session) => !narrowed || listedRoots.has(session.id))
    .sort((left, right) => (input.order === "name" ? (left.name ?? "").localeCompare(right.name ?? "") : sortKey(left) - sortKey(right)));
  const projectOf = (session: ListSession): RowProject | undefined => {
    const place = placeOf(session);
    return place === null ? undefined : input.projectOf(place);
  };
  if (pinnedProjects.length || pinnedSessions.length) {
    rows.push({ kind: "caption", key: "caption:pinned", text: "Pinned" });
    for (const project of pinnedProjects) projectBlock(project, true);
    for (const session of pinnedSessions) conversation(session, { level: 1, context: "flat", project: projectOf(session), keyPrefix: "pin/" });
  }

  if (flat) {
    let roots = data.roots.flatMap((id) => lookup(id) ?? []);
    const families = (root: ListSession) => (root.kind === "own" ? input.ownFamilies.descendantsOf(root.id) : input.teammateFamilies.descendantsOf(root.id)) as ListSession[];
    const buckets = new Map<string, 0 | 1 | 2 | 3>();
    if (input.grouping === "status") {
      for (const root of roots) buckets.set(root.id, statusBucket(root, families(root), input.isUnseen));
      // The server orders by its buckets; the list's own view of a status is fresher, and a caption shows once.
      roots = roots.map((root, index) => ({ root, index })).sort((left, right) => buckets.get(left.root.id)! - buckets.get(right.root.id)! || left.index - right.index).map(({ root }) => root);
    }
    const captionOf = (root: ListSession): string | null =>
      input.grouping === "status"
        ? BUCKET_CAPTIONS[buckets.get(root.id)!]
        : input.order === "name"
          ? null
          : dayCaption(input.order === "created" ? root.createdAt : sessionActiveAt(root), input.now);
    const captions: Array<Extract<RowEntry, { kind: "caption" }>> = [];
    for (const root of roots) {
      const text = captionOf(root);
      if (text !== null && text !== captions.at(-1)?.text) {
        const entry: Extract<RowEntry, { kind: "caption" }> = { kind: "caption", key: `caption:${text}`, text, count: input.grouping === "status" ? 0 : undefined };
        captions.push(entry);
        rows.push(entry);
      }
      const current = captions.at(-1);
      if (current && current.count !== undefined) current.count += 1;
      conversation(root, { level: 1, context: "flat", project: projectOf(root), keyPrefix: "f/" });
    }
    // The sessions not listed yet are the last caption's where no status comes after it; else how many are its is unknown.
    const last = captions.at(-1);
    if (last?.count !== undefined && data.total > data.roots.length) last.count = last.text === BUCKET_CAPTIONS[3] ? last.count + data.total - data.roots.length : undefined;
    const listed = pending("f", data.roots.length, Math.min(data.total, input.asked.flat));
    const remaining = Math.max(0, data.total - listed);
    if (remaining > 0) rows.push({ kind: "more", key: "f/more", page: { kind: "flat" }, count: Math.min(FLAT_PAGE, remaining), remaining });
  } else {
    // The chats without a project are the first group, above the projects: only what is pinned stays above them.
    const workspace = groupByKey.get(WORKSPACE_GROUP);
    if (workspace && (!narrowed || workspace.total > 0)) {
      const open = input.isOpen(WORKSPACE_GROUP);
      rows.push({ kind: "workspace", key: "w", open, group: workspace });
      if (open) groupSessions(workspace, "w", WORKSPACE_GROUP);
    }
    for (const project of input.projects) {
      if (isTeamProject(project)) teamProjectBlock(project);
      else projectBlock(project, false);
    }
  }
  // New project is the quiet last row under whatever the list shows: the user's projects, a team's projects (an account
  // can have those and none of its own), the chats without a project. Only an empty list has it as a full-width button.
  if (!narrowed && (!flat || !input.hasProjects)) rows.push({ kind: "new-project", key: "new-project", button: rows.length === 0 });

  const shown = flat ? data.total : data.groups.reduce((sum, group) => sum + group.total, 0);
  // The open chat keeps its row once it is archived, where it counts nowhere; a closed group's sessions count.
  const holds = shown > 0 || rows.some((row) => row.kind === "session");
  return {
    rows,
    shownOwnRoots: [...shownOwn.values()],
    narrowed: filtered ? { kind: "filter", shown, total: data.counts.scope } : input.team !== null ? { kind: "team", shown, team: input.team } : null,
    empty: holds ? null : filtered ? "no-match" : input.team !== null ? "no-team-sessions" : data.counts.scope === 0 ? "no-sessions" : null,
  };
}
