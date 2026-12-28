/**
 * The list's rows: what `getSessionList` returned, laid out for the grouping
 * as one flat sequence, which the list renders in order and the keyboard walks.
 *
 * - **By project** (the default): pinned projects and sessions first, under "Pinned"; then the user's folders
 *   (shared/sidebar-folders.ts), each with the folders, the projects and the chats in it; then the chats without a
 *   project, a group like a project and the first of the groups; then the projects in their order (manual, else by
 *   activity), each open or closed (closed until the user opens it), its own folders, its sessions by the list's order,
 *   "n more", and its quiet rows. A chat in a folder is in no other group. The team projects (repositories the user reads teammates' sessions on and has no
 *   project for, and each member's account workspace whose chats they share) are groups among the projects, in the
 *   same order, without quiet rows. Archived projects are among All projects alone.
 * - **By branch**: the same, with a project's sessions under a heading for each of their branches (none for workspace
 *   chats, the user's or a member's, nor for a folder's). The server pages it by branch (`group.branches`): the project's most recently
 *   active branches in the list's order, each with its first sessions and its own "n more", then "n more branches".
 *   While the list is narrowed it lists a project's matches as one page, under the headings of their branches in the
 *   order of each branch's first session, and "n more" ends the project's branches.
 * - **None** and **Status**: every project's sessions in one list under captions (Today, Yesterday, Earlier; Needs
 *   you, Waiting for their owner, Working, Done and idle), each with its project's tile; "Show more".
 *
 * While a filter is on, the projects and folders with matches are open and the others are left out, as are "n more" and
 * the quiet rows; a team chosen in Whose narrows the list the same way, to the projects with that team's other
 * members' sessions. Show only this folder (`within`) leaves that folder alone, with what it holds as it is. Sub-agents nest under their session as a tree (subagent-tree.ts): a group the reader opened
 * shows its 5 latest, what is at work, the open session's line and, while a filter is on, the ones a conversation
 * matches through, then "n more".
 *
 * While a page loads (a project just opened, an "n more", a branch heading's "n more", "n more branches", "Show
 * more"), the response shown is the previous one: skeleton rows stand where the sessions asked for will be, and "n
 * more" already says what will be left, so the rows that arrive take the skeletons' places.
 */
import { chatFilterMatches, executionChatStatuses, executionNeedsOwner, type ChatFilter, type ChatFilterFacts, type ChatStatus } from "../../../shared/chat-filter";
import { sessionExecutionOf } from "../../../shared/session-execution";
import type { IconColor } from "../../../shared/project-icon";
import { folderColor, folderGroupKey, type FolderTree, type SidebarFolder } from "../../../shared/sidebar-folders";
import { isTeamWorkspaceKey } from "../../../shared/teams";
import type { SessionFamilies } from "@/app/components/session-family";
import type { ListGrouping, ListOrder } from "./head-state";
import { sessionActiveAt, type ListSession, type OwnListSession, type SessionListGroup, type SessionListResponse, type TeammateListSession } from "./list-data";
import { folderRowKey } from "@/app/folders/folder-keys";
import type { Hidden, ListProject, ListTeamProject } from "./ProjectRow";
import type { RowProject } from "./SessionRow";
import type { SubagentGroups } from "./subagent-groups";
import { conversationTree, type ConversationFacts, type RowSubagents, type TreePlace } from "./subagent-tree";

export type RowEntry =
  | { kind: "caption"; key: string; text: string; count?: number }
  /** A folder of the user's. `count` and `hides` are of every chat under it, in its folders and projects too. */
  | ({ kind: "folder"; key: string; parentKey?: string; level: number; folder: SidebarFolder; color: IconColor | null; open: boolean; /** The chats in it, not those in its folders and projects. */ own: number; /** The projects in it that the list has: no archived one. */ projects: number } & Holds)
  /** Its chats include those in its folders. */
  | ({ kind: "project"; key: string; parentKey?: string; level: number; project: ListProject; open: boolean; group: SessionListGroup | undefined; pinned: boolean } & Holds)
  | { kind: "team-project"; key: string; parentKey?: string; level: number; project: ListTeamProject; open: boolean; group: SessionListGroup }
  | ({ kind: "workspace"; key: string; open: boolean } & Holds)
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
  | { kind: "branch"; key: string; parentKey: string; level: number; projectId: string; branchName: string; own: boolean }
  /** "n more": what it pages (`page`), how many it adds and how many are left. */
  | { kind: "more"; key: string; parentKey?: string; level: number; page: PageTarget; count: number; remaining: number }
  /** An open project or folder with nothing in it yet: offers to start a new chat. */
  | { kind: "start-chat"; key: string; parentKey: string; level: number; place: { projectId: string } | { folder: SidebarFolder } }
  /** New project, the last row of an account without one: a quiet row, or a full-width button where it is all the list shows. */
  | { kind: "new-project"; key: string; button: boolean }
  /** Sessions on their way: `count` skeleton rows where a loading page's sessions will be. Not a row of the tree. */
  | { kind: "skeleton"; key: string; level: number; count: number };

/** What a group has under it: how many chats, and while it is closed what they hide of the user's own work. */
export type Holds = { count: number; hides: Hidden | null };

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
   * lets in ("2 of 12 chats"); with a team chosen in Whose alone, how many sessions of its other members show; with one
   * folder alone, how many are in it. */
  narrowed: { kind: "filter"; shown: number; total: number } | { kind: "team"; shown: number; team: string } | { kind: "folder"; shown: number; folder: string } | null;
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
  /** The user's folders; what of them the list shows follows from the groups and the projects. */
  folders: FolderTree;
  /** Show only this folder; null for the whole list. */
  within: string | null;
  /** Live projects that aren't pinned and the team projects, by the folder they are in ("" for none), in the list's
   * order. */
  projects: ReadonlyMap<string, readonly (ListProject | ListTeamProject)[]>;
  pinnedProjects: readonly ListProject[];
  /** The pinned sessions, in the order they were pinned. */
  pinnedSessionIds: readonly string[];
  /** Whether the account has a project at all: the list of one without ends with New project. */
  hasProjects: boolean;
  /** Groups that are open: a project's ID, `workspace`, a team project's `repo:<repository key>`, `folder:<ID>`. Closed until the user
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
  // The project a session is in: a teammate's conversation's is the user's, or a team project.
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

  /** Skeleton rows for what a loading page asked for beyond what it shows (`listed` of an `expected`, `each` rows high), and
   * how many it will list once loaded: what its "n more" counts from. */
  const pending = (key: string, level: number, listed: number, expected: number, each = 1) => {
    if (!input.loading || expected <= listed) return listed;
    rows.push({ kind: "skeleton", key: `${key}/loading`, level, count: Math.min((expected - listed) * each, SKELETON_MAX) });
    return expected;
  };

  /** "n more" after a group's sessions: ten at a time, a filtered page while the list is narrowed. */
  const moreRow = (group: SessionListGroup, key: string, groupKey: string, level: number, listed = group.roots.length) => {
    const remaining = Math.max(0, group.total - listed);
    if (remaining > 0) rows.push({ kind: "more", key: `${key}/more`, parentKey: key, level, page: { kind: "group", group: groupKey }, count: Math.min(input.groupStep, remaining), remaining });
  };

  /** A group's sessions under its row, `level` columns in: by project, or under its branches' headings (a project's or a
   * team project's; the workspace chats, the user's and a member's, have no branches, and a folder's are of any
   * project). `mixed`: a folder's, where nothing above a row says its project. */
  const groupSessions = (group: SessionListGroup, key: string, groupKey: string, level: number, mixed = false) => {
    const roots = group.roots.flatMap((id) => lookup(id) ?? []);
    if (input.grouping === "branch" && group.kind !== "workspace" && group.kind !== "folder" && !isMemberWorkspace(group)) {
      const projectId = group.projectId ?? groupKey;
      // A project just opened: the previous response has none of its branches yet.
      if (input.loading && !group.branches && !narrowed) {
        pending(key, level, 0, Math.min(group.total, input.asked.group(groupKey)));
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
        rows.push({ kind: "branch", key: heading, parentKey: key, level, projectId, branchName, own: sessions.some((session) => session.kind === "own") });
        for (const root of sessions) conversation(root, { level, context: "branch", keyPrefix: `${key}/`, parentKey: heading });
        // Paged by branch: each heading has its own "n more".
        const total = totals.get(branchName) ?? sessions.length;
        const listed = group.branches ? pending(heading, level, sessions.length, Math.min(total, input.asked.branch(groupKey, branchName))) : sessions.length;
        const remaining = Math.max(0, total - listed);
        if (group.branches && remaining > 0)
          rows.push({ kind: "more", key: `${heading}/more`, parentKey: heading, level, page: { kind: "branch", group: groupKey, branch: branchName }, count: Math.min(GROUP_MORE, remaining), remaining });
      }
      if (group.branches) {
        const branchTotal = group.branchTotal ?? 0;
        // A branch is its heading and, mostly, one session.
        const listed = pending(`${key}/more-branches`, level, group.branches.length, Math.min(branchTotal, input.asked.branches(groupKey)), 2);
        const remaining = Math.max(0, branchTotal - listed);
        if (remaining > 0) rows.push({ kind: "more", key: `${key}/more-branches`, parentKey: key, level, page: { kind: "branches", group: groupKey }, count: Math.min(BRANCHES_MORE, remaining), remaining });
        return;
      }
    } else {
      for (const root of roots) conversation(root, { level, context: mixed ? "flat" : "project", project: mixed ? projectOf(root) : undefined, keyPrefix: `${key}/`, parentKey: key });
    }
    // While the list is narrowed a group's page is all its matches the server sent.
    moreRow(group, key, groupKey, level, narrowed ? group.roots.length : pending(key, level, group.roots.length, Math.min(group.total, input.asked.group(groupKey))));
  };

  // What the list shows under a folder and under a project: a group's own chats, and those of the folders and projects in it.
  const groupsUnder = (folder: SidebarFolder): string[] => [
    folderGroupKey(folder.id),
    ...input.folders.childrenOf({ folderId: folder.id }).flatMap(groupsUnder),
    ...(input.projects.get(folder.id) ?? []).flatMap((project) => groupsOf(project.id)),
  ];
  const groupsOf = (projectId: string): string[] => [projectId, ...input.folders.childrenOf({ projectId }).flatMap(groupsUnder)];
  const holds = (keys: readonly string[]): Holds => {
    const under = keys.flatMap((key) => groupByKey.get(key) ?? []);
    return { count: under.reduce((sum, group) => sum + group.total, 0), hides: under.some((group) => group.asking) ? "asking" : under.some((group) => group.running) ? "running" : under.some((group) => group.unseen) ? "unseen" : null };
  };
  type Place = { level: number; parentKey?: string };

  const projectBlock = (project: ListProject, pinned: boolean, { level, parentKey }: Place = { level: 0 }) => {
    const group = groupByKey.get(project.id);
    const held = holds(groupsOf(project.id));
    if (narrowed && !held.count) return;
    const key = `${pinned ? "pin/" : ""}p:${project.id}`;
    const open = input.isOpen(project.id);
    rows.push({ kind: "project", key, parentKey, level, project, open, group, pinned, ...held });
    if (!open) return;
    const before = rows.length;
    for (const folder of input.folders.childrenOf({ projectId: project.id })) folderBlock(folder, { level: level + 1, parentKey: key });
    if (!group) return;
    groupSessions(group, key, project.id, level + 1);
    // An open project with no sessions offers to start a new chat.
    if (!narrowed && group.total === 0 && rows.length === before) rows.push({ kind: "start-chat", key: `${key}/start-chat`, parentKey: key, level: level + 1, place: { projectId: project.id } });
  };

  /** A team project: its group while the response has one (Whose and the filter let its teammates' sessions in). */
  const teamProjectBlock = (project: ListTeamProject, { level, parentKey }: Place = { level: 0 }) => {
    const group = groupByKey.get(project.id);
    if (!group || (narrowed && !group.total)) return;
    const key = `t:${project.id}`;
    const open = input.isOpen(project.id);
    rows.push({ kind: "team-project", key, parentKey, level, project, open, group });
    if (open) groupSessions(group, key, project.id, level + 1);
  };

  const projectsIn = (folderId: string, place: Place = { level: 0 }) => {
    for (const project of input.projects.get(folderId) ?? []) {
      if (isTeamProject(project)) teamProjectBlock(project, place);
      else projectBlock(project, false, place);
    }
  };

  /** A folder: its folders, the projects in it, then its chats. */
  const folderBlock = (folder: SidebarFolder, { level, parentKey }: Place = { level: 0 }) => {
    const held = holds(groupsUnder(folder));
    if (narrowed && !held.count) return;
    const key = folderRowKey(folder.id), groupKey = folderGroupKey(folder.id);
    const open = input.isOpen(groupKey);
    const group = groupByKey.get(groupKey);
    rows.push({ kind: "folder", key, parentKey, level, folder, color: folderColor(input.folders, folder.id), open, own: group?.total ?? 0, projects: input.projects.get(folder.id)?.length ?? 0, ...held });
    if (!open) return;
    const before = rows.length;
    const inside = { level: level + 1, parentKey: key };
    for (const child of input.folders.childrenOf({ folderId: folder.id })) folderBlock(child, inside);
    projectsIn(folder.id, inside);
    if (group) groupSessions(group, key, groupKey, level + 1, folder.projectId === null);
    if (!narrowed && rows.length === before) rows.push({ kind: "start-chat", key: `${key}/start-chat`, parentKey: key, level: level + 1, place: { folder } });
  };

  const sortKey = (session: ListSession) =>
    input.order === "created" ? -Date.parse(session.createdAt ?? "") || 0 : input.order === "name" ? 0 : -Date.parse(sessionActiveAt(session)) || 0;

  // Pinned projects and sessions stay first in every grouping.
  const pinnedProjects = input.pinnedProjects.filter((project) => !narrowed || holds(groupsOf(project.id)).count > 0);
  const pinnedSessions = input.pinnedSessionIds
    .flatMap((id) => input.ownById.get(id) ?? [])
    .filter((session) => !narrowed || listedRoots.has(session.id))
    .sort((left, right) => (input.order === "name" ? (left.name ?? "").localeCompare(right.name ?? "") : sortKey(left) - sortKey(right)));
  const projectOf = (session: ListSession): RowProject | undefined => {
    const place = placeOf(session);
    return place === null ? undefined : input.projectOf(place);
  };
  const only = input.within === null ? undefined : input.folders.byId.get(input.within);
  if (!only && (pinnedProjects.length || pinnedSessions.length)) {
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
    const listed = pending("f", 1, data.roots.length, Math.min(data.total, input.asked.flat));
    const remaining = Math.max(0, data.total - listed);
    if (remaining > 0) rows.push({ kind: "more", key: "f/more", level: 1, page: { kind: "flat" }, count: Math.min(FLAT_PAGE, remaining), remaining });
  } else if (only) {
    folderBlock(only);
  } else {
    for (const folder of input.folders.childrenOf(null)) folderBlock(folder);
    // The chats without a project are the first group, above the projects: only what is pinned and the folders stay above
    // them.
    const workspace = groupByKey.get(WORKSPACE_GROUP);
    if (workspace && (!narrowed || workspace.total > 0)) {
      const open = input.isOpen(WORKSPACE_GROUP);
      rows.push({ kind: "workspace", key: "w", open, ...holds([WORKSPACE_GROUP]) });
      if (open) groupSessions(workspace, "w", WORKSPACE_GROUP, 1);
    }
    projectsIn("");
  }
  // New project is the head's (ChatsHead.tsx). An account without a project has it as the list's last row too, a quiet one
  // under what it has (chats without a project, a team's projects), and as a full-width button where that is all.
  if (!narrowed && !only && !input.hasProjects) rows.push({ kind: "new-project", key: "new-project", button: rows.length === 0 });

  const shown = flat ? data.total : data.groups.reduce((sum, group) => sum + group.total, 0);
  // The open chat keeps its row once it is archived, where it counts nowhere; a closed group's sessions count.
  const listsAny = shown > 0 || rows.some((row) => row.kind === "session");
  return {
    rows,
    shownOwnRoots: [...shownOwn.values()],
    // One folder alone is said first, whatever else is on: of all chats, the filter's words would say too much.
    narrowed: only ? { kind: "folder", shown, folder: only.name } : filtered ? { kind: "filter", shown, total: data.counts.scope } : input.team !== null ? { kind: "team", shown, team: input.team } : null,
    empty: listsAny ? null : filtered ? "no-match" : input.team !== null ? "no-team-sessions" : data.counts.scope === 0 ? "no-sessions" : null,
  };
}
