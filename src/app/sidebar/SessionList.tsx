/**
 * The sidebar's one list: the head over the user's sessions and their teammates' shared ones, in one tree grouped by
 * project (or not, by branch, by tag, or by status), with pinned sessions and projects first.
 *
 * - **One query.** `getSessionList` holds the rows, the head's counts, each project's marks, how much it has archived
 *   (which the empty list uses to say where the sessions are) and what the rows show of their branches; the change
 *   feed refreshes it (list-data.ts). No row asks the server anything of its own; a row's menu, mounted while it
 *   shows, reads what it needs (the branch's processes) as it opens.
 * - **Paging** per group: five conversations, then ten more per "n more"; by branch, per branch heading, five
 *   branches a project, then ten more; by tag the same, per tag heading, five tags a group, then ten more. Fifty, then
 *   fifty more, without project rows. While a filter is on, every group with matches is open with up to a hundred of
 *   them, and the list ends by saying how many match.
 * - **Open and closed** groups are remembered on the device; every group starts closed, and the open session's
 *   group opens for it.
 * - **Rendering**: the rows are memoized on what they show (`list-stability.ts` keeps
 *   unchanged sessions, groups and branches the same objects across responses), take it as props, and call the list
 *   through one context that never changes (`useRowActions`); a row's menu mounts only while it shows; rows off
 *   screen skip style and layout (`content-visibility`, list.css), but for the rows that animate and those near the
 *   list's own view, which the phone's sidebar comes back with (near-rows.ts).
 * - **The keyboard**: the list is one stop in the tab order, a tree. Up and Down move through its rows, Home
 *   and End to its ends, Right opens a project or a session's sub-agents (or moves into them), Left closes them (or
 *   moves to the row above them), Enter opens a session, and the menu key opens the row's menu.
 * - **Sub-agents** are a tree under their session (subagent-tree.ts): a group the reader opens shows its 5 latest
 *   and "n more", remembered on the device (subagent-groups.ts); everything it needs is in the response, so opening a
 *   group, "n more" and the mark answer at once.
 * - Latest's preview goes through the user's own conversations the list shows. The list has no selection:
 *   bulk work is the session table's (All sessions, a project's Sessions page).
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@richie-router/react";
import { Plus } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { chooseNewChatSelection } from "@/app/chat/new-chat-selection";
import { useChatGone } from "@/app/chat/deleted-chats";
import { isArchivedProject } from "@/app/archive/archive-model";
import { archivedSessionsHref, useOpenHref } from "@/app/archive/session-archive-model";
import { useSharedSessionInfo } from "@/app/teams/shared-session-info";
import { useChatAttention } from "@/app/components/chat-attention";
import { ChatTagsDialog, useChatTags } from "@/app/components/chat-tags";
import { useSidebarPins } from "@/app/components/sidebar-pins";
import { sidebarOrderScope, useSidebarOrder } from "@/app/components/SidebarOrdering";
import { buildSessionFamilies, type SessionFamilies } from "@/app/components/session-family";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { chatFilterUsesDraft, chatFilterUsesSeen, chatFilterUsesStatus, formatChatFilter, type ChatFilter } from "../../../shared/chat-filter";
import { listedBranchRow, UNKNOWN_BRANCH_ROW, type BranchRowState } from "./branch-state";
import { listFilter, moreCount, useHeadState, writtenFilter, type HeadState, type ListGrouping } from "./head-state";
import { GroupingMenu, HeadRow, MarkAllSeenLine, MoreFilters, QuickChips, WhoseMenu, type MoreFiltersValue } from "./ListHead";
import { ownSession, teammateSession, useSessionListQuery, type ListSession, type OwnListSession, type SessionListResponse } from "./list-data";
import { BRANCHES_FIRST, BRANCHES_MORE, buildListModel, FLAT_PAGE, GROUP_FIRST, GROUP_MORE, isTeamProject, TAGS_FIRST, TAGS_MORE, WORKSPACE_GROUP, type ListAsked, type PageTarget, type RowEntry } from "./list-model";
import { useListPreview } from "./list-preview";
import { derivedOnce, useStableById, useStableCallback } from "./list-stability";
import { ProjectRow, TeamProjectRow, WorkspaceRow, type ListProject, type ListTeamProject } from "./ProjectRow";
import { projectOfPath } from "./projects-model";
import { projectLabels } from "./project-names";
import { useNearRows } from "./near-rows";
import { useSidebarPage } from "./sidebar-page";
import { teamProjectName } from "@/app/teams/sidebar-projects";
import { TEAM_PROJECT_GROUP_PREFIX, teamProjectGroupKey, teamProjectOfGroup } from "../../../shared/teams";
import { BranchHeadingRow, NewProjectRow, QuietRow, SubagentsMoreRow, TagHeadingRow } from "./QuietRows";
import { ListCaption } from "./row-parts";
import { SessionCard, useCardHost } from "./RowCard";
import { ListRowsProvider, type BranchFacts, type RowsContext } from "./rows-context";
import { SessionRowView } from "./SessionRow";
import { SkeletonRows } from "./SkeletonRows";
import { LIST_SUBAGENTS_KEY, useSubagentGroups } from "./subagent-groups";
import { familyFacts, groupsToWork, groupsUnder, useConversationFacts } from "./subagent-tree";
import { TONE } from "./tones";
import { useRowsKeyboard } from "./tree-keyboard";

const GROUPINGS: ReadonlyArray<{ id: ListGrouping; label: string; caption: string }> = [
  { id: "project", label: "Project", caption: "By project" },
  { id: "none", label: "None", caption: "Not grouped" },
  { id: "branch", label: "Branch", caption: "By branch" },
  { id: "tag", label: "Tag", caption: "By tag" },
  { id: "status", label: "Status", caption: "By status" },
];

/** While a filter is on, a group lists up to this many of its matches before "n more", which adds as many again. */
const FILTERED_PAGE = 100;
const NONE_CLOSED: ReadonlySet<string> = new Set();

type ProjectSummary = ListProject & { updatedAt: string };
/** A team project in the list's order, by its teammates' latest activity. */
type OrderedTeamProject = ListTeamProject & { activeAt: string | null };
type ListedBranch = SessionListResponse["branches"][number];

const OPEN_STORAGE_KEY = "r5d:list-groups";

/** Which groups are open, remembered on the device: projects and the workspace chats are closed until opened. */
function useOpenGroups() {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(OPEN_STORAGE_KEY) ?? "null") as { open?: unknown } | null;
      return new Set(Array.isArray(stored?.open) ? stored.open.filter((key): key is string => typeof key === "string") : []);
    } catch {
      return new Set();
    }
  });
  const update = useCallback((change: (open: ReadonlySet<string>) => ReadonlySet<string>) => {
    setOpen((previous) => {
      const next = change(previous);
      if (next === previous) return previous;
      try {
        localStorage.setItem(OPEN_STORAGE_KEY, JSON.stringify({ open: [...next] }));
      } catch {
        /* Storage may be unavailable. */
      }
      return next;
    });
  }, []);
  const isOpen = useCallback((key: string) => open.has(key), [open]);
  const toggle = useCallback(
    (key: string) =>
      update((previous) => {
        const next = new Set(previous);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
    [update],
  );
  const reveal = useCallback((key: string) => update((previous) => (previous.has(key) ? previous : new Set([...previous, key]))), [update]);
  return { open, isOpen, toggle, reveal };
}

/** The pages asked for beyond the first, from the start again whenever the filter, Whose, the grouping or the order
 * changes: a group's (by its key), the whole list's without project rows, by branch a project's branches and a
 * branch heading's (by project and branch), and by tag a group's tags and a tag heading's (by group and tag name). */
type Paging = {
  key: string;
  pages: ReadonlyMap<string, number>;
  flat: number;
  branches: ReadonlyMap<string, number>;
  branchPages: ReadonlyMap<string, number>;
  tags: ReadonlyMap<string, number>;
  tagPages: ReadonlyMap<string, number>;
};
const freshPaging = (key: string): Paging => ({ key, pages: new Map(), flat: FLAT_PAGE, branches: new Map(), branchPages: new Map(), tags: new Map(), tagPages: new Map() });
const branchPageKey = (group: string, branch: string) => JSON.stringify([group, branch]);

/** What a listed branch's row reads (`BranchFacts`), once per response object (which keeps its identity while unchanged). */
const FACTS = new WeakMap<ListedBranch, BranchFacts>();
const factsOf = (branch: ListedBranch): BranchFacts =>
  derivedOnce(FACTS, branch, (listed) => ({
    sessions: listed.sessions,
    busy: listed.busy,
    archiving: listed.archiving,
    state: listed.state,
    branch: { id: listed.branchId, deletion: listed.deletion, primaryBranch: listed.primaryBranch },
  }));
/** The branch a row shows (its git mark, its menu's branch group), once per facts object. */
const BRANCH_ROWS = new WeakMap<BranchFacts, BranchRowState>();
const branchRowOf = (branchName: string, facts: BranchFacts) => derivedOnce(BRANCH_ROWS, facts, (known) => listedBranchRow(branchName, known) ?? UNKNOWN_BRANCH_ROW);
/** A branch the response doesn't describe (none of its sessions is listed). */
const NO_FACTS: BranchFacts = { sessions: null, busy: 0, archiving: false, state: null };

export function SessionList({
  activeSessionId,
  activeTeamSession,
}: {
  activeSessionId?: string;
  /** A teammate's session open on its team page: selected in the list too, its project opened for it. */
  activeTeamSession?: { team: string; sessionId: string };
}) {
  const activeTeamSessionId = activeTeamSession?.sessionId;
  const navigate = useNavigate();
  const openHref = useOpenHref();
  const { pathname, left } = useSidebarPage();
  const phone = useSidebarLayout() === "phone";
  const attention = useChatAttention();
  const chatTags = useChatTags();
  const pins = useSidebarPins();
  const [head, setHead] = useHeadState();
  const groups = useOpenGroups();

  // The written filter applies while it parses; while what is typed doesn't, the last that did stays applied.
  const written = useMemo(() => writtenFilter(head.text), [head.text]);
  const lastWritten = useRef<ChatFilter | null>(null);
  if (!written.error) lastWritten.current = written.filter;
  const appliedWritten = written.error ? lastWritten.current : written.filter;
  const filter = useMemo(() => listFilter(head, appliedWritten), [head, appliedWritten]);
  const filterText = formatChatFilter(filter);
  const filtered = !!filter;
  const flat = head.grouping === "none" || head.grouping === "status";

  // Whose is remembered on the device; a team the user is no longer in, or any choice once they are in no team,
  // lists everyone's (theirs), as the head shows no Whose then. Unknown until the first answer names the user's teams.
  const teamsSeen = useRef<ReadonlyArray<{ slug: string }> | null>(null);
  const knownTeams = teamsSeen.current;
  const whose =
    head.whose === "all" || knownTeams === null
      ? head.whose
      : !knownTeams.length
        ? "all"
        : head.whose === "mine" || knownTeams.some((team) => `team:${team.slug}` === head.whose)
          ? head.whose
          : "all";
  // A team in Whose narrows the list as a filter does: its other members' sessions, nothing of the user's.
  const whoseTeam = whose.startsWith("team:") ? whose.slice("team:".length) : null;
  const narrowed = filtered || whoseTeam !== null;
  const narrowKey = [filterText, whose].join("\u0000");
  // By branch, a project pages by branch (5 branches, 5 sessions a heading); narrowed, as a group does.
  const byBranch = head.grouping === "branch" && !narrowed;
  // By tag the same: a group pages by tag (5 tags, 5 sessions a heading), and narrowed, as a group does.
  const byTag = head.grouping === "tag" && !narrowed;

  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projects = useMemo(() => (projectsQuery.data?.payload ?? []) as ProjectSummary[], [projectsQuery.data]);
  const liveProjects = useMemo(() => projects.filter((project) => !isArchivedProject(project)), [projects]);
  const liveById = useMemo(() => new Map(liveProjects.map((project) => [project.id, project])), [liveProjects]);
  const pinnedItems = pins?.pinnedItems ?? [];
  const pinnedProjectIds = new Set(pinnedItems.flatMap((item) => (item.type === "project" && liveById.has(item.id) ? [item.id] : [])));
  const pinnedSessionIds = pinnedItems.flatMap((item) => (item.type === "session" ? [item.id] : []));
  const pinnedOrder = useSidebarOrder(
    sidebarOrderScope("pins"),
    pinnedItems.flatMap((item) => (item.type === "project" ? (liveById.get(item.id) ?? []) : [])),
    (project) => `project:${project.id}`,
    (project) => project.updatedAt,
  );

  // A project goes by its own name (`projectDisplayName`), not its repository's.
  const projectLabel = useMemo(() => projectLabels(projects), [projects]);

  // Paging, from the start again whenever the filter, Whose, the grouping or the order changes.
  const pagingKey = [filterText, head.whose, head.grouping, head.order].join("\u0000");
  const [paging, setPaging] = useState<Paging>(() => freshPaging(pagingKey));
  const page = paging.key === pagingKey ? paging : freshPaging(pagingKey);
  const groupPage = narrowed ? FILTERED_PAGE : GROUP_FIRST;
  const groupStep = narrowed ? FILTERED_PAGE : GROUP_MORE;
  // While the list is narrowed, a group with matches is open until the user closes it, for this filter and Whose.
  const [narrowClosed, setNarrowClosed] = useState<{ key: string; closed: ReadonlySet<string> }>({ key: narrowKey, closed: new Set() });
  const closedWhileNarrowed = narrowClosed.key === narrowKey ? narrowClosed.closed : NONE_CLOSED;
  const isOpen = useCallback((key: string) => (narrowed ? !closedWhileNarrowed.has(key) : groups.isOpen(key)), [narrowed, closedWhileNarrowed, groups]);
  const toggleGroup = useStableCallback((key: string) => {
    if (!narrowed) return groups.toggle(key);
    const closed = new Set(closedWhileNarrowed);
    if (!closed.delete(key)) closed.add(key);
    setNarrowClosed({ key: narrowKey, closed });
  });

  // The open chat keeps its row, and so does the chat open before it: the list
  // asks for both (`keep`) wherever Whose lets the user's own sessions in, from the moment a chat opens, so a refresh
  // that no longer holds one among its group's first (newer sessions came, or it was opened from elsewhere) never
  // takes it out (else it would go, and come back once the next response kept it), and swapping between two chats moves
  // no rows. Under a filter of what is unseen, drafted or done, only the open chat, once a response listed it, so that
  // seeing it, sending its draft or answering it doesn't take it out under the user; under other
  // filters, none. Under a team the user's chats are never in the list.
  const keepsOpenChat = chatFilterUsesSeen(filter) || chatFilterUsesDraft(filter) || chatFilterUsesStatus(filter);
  const [listedUnder, setListedUnder] = useState<{ filter: string; sessionId: string } | null>(null);
  const [chats, setChats] = useState<{ open: string | undefined; previous: string | undefined }>({ open: activeSessionId, previous: undefined });
  if (activeSessionId && activeSessionId !== chats.open) setChats({ open: activeSessionId, previous: chats.open });
  // A chat gone for this tab is kept no more: nothing asks about it again (deleted-chats.ts).
  const openGone = useChatGone(chats.open ?? "");
  const previousGone = useChatGone(chats.previous ?? "");
  const keep = whoseTeam
    ? []
    : !filtered
      ? [openGone ? undefined : chats.open, previousGone ? undefined : chats.previous].filter((id): id is string => !!id)
      : keepsOpenChat && activeSessionId && !openGone && listedUnder?.sessionId === activeSessionId && listedUnder.filter === filterText
        ? [activeSessionId]
        : [];
  const keepKey = keep.join(",");

  const open = new Map<string, number>();
  const branches = new Map<string, number>();
  const branchOpen: Array<readonly [string, string, number]> = [];
  const tags = new Map<string, number>();
  const tagOpen: Array<readonly [string, string, number]> = [];
  if (flat) {
    open.set("*", 0);
    for (const id of pinnedProjectIds) if (isOpen(id)) open.set(id, page.pages.get(id) ?? groupPage);
  } else if (narrowed) {
    open.set("*", FILTERED_PAGE);
    for (const key of closedWhileNarrowed) open.set(key, 0);
    for (const [key, count] of page.pages) if (isOpen(key)) open.set(key, count);
  } else {
    open.set("*", 0);
    // A team project's group (`repo:…`) is asked for once opened; the server answers only the ones it has.
    for (const key of groups.open) if (liveById.has(key) || key === WORKSPACE_GROUP || key.startsWith(TEAM_PROJECT_GROUP_PREFIX)) open.set(key, page.pages.get(key) ?? GROUP_FIRST);
    if (byBranch) {
      branches.set("*", BRANCHES_FIRST);
      for (const [key, count] of page.branches) if (groups.isOpen(key)) branches.set(key, count);
      for (const [key, count] of page.branchPages) {
        const [group, branch] = JSON.parse(key) as [string, string];
        if (groups.isOpen(group)) branchOpen.push([group, branch, count]);
      }
    }
    if (byTag) {
      tags.set("*", TAGS_FIRST);
      for (const [key, count] of page.tags) if (groups.isOpen(key)) tags.set(key, count);
      for (const [key, count] of page.tagPages) {
        const [group, tag] = JSON.parse(key) as [string, string];
        if (groups.isOpen(group)) tagOpen.push([group, tag, count]);
      }
    }
  }
  const query = useSessionListQuery({
    open,
    byBranch,
    branches,
    branchOpen,
    byTag,
    tags,
    tagOpen,
    limit: flat ? page.flat : undefined,
    order: head.order,
    statusFirst: head.grouping === "status",
    whose,
    filter: filterText,
    keep,
    include: pinnedSessionIds,
  });
  const data = query.data?.status === 200 ? query.data.payload : undefined;
  if (data) teamsSeen.current = data.teams;

  // What reaches the rows keeps its identity while unchanged, across refetches and query keys (list-stability.ts).
  const ownRows = useStableById(
    useMemo(() => (data?.sessions ?? []).map(ownSession), [data]),
    (row) => row.id,
  ) as OwnListSession[];
  const teammateRows = useStableById(
    useMemo(() => (data?.teammates ?? []).map(teammateSession), [data]),
    (row) => row.id,
  );
  const stableGroups = useStableById(data?.groups ?? [], (group) => group.key);
  const listedBranches = useStableById(data?.branches ?? [], (branch) => `${branch.projectId}\u0000${branch.branchName}`);
  // The team projects: repositories the user reads teammates' sessions on and
  // has no project for, each named as shortly as the user's projects and the others leave it.
  const teamProjects = useMemo(() => {
    const taken = new Set(liveProjects.map((project) => projectLabel(project.id).toLowerCase()));
    return stableGroups.flatMap((group): OrderedTeamProject[] => {
      if (group.kind !== "repository" || !group.repositoryKey) return [];
      const label = teamProjectName(group.repositoryKey, taken, group.name);
      taken.add(label.toLowerCase());
      return [{ kind: "team-project", id: group.key, repositoryKey: group.repositoryKey, label, activeAt: group.activeAt }];
    });
  }, [stableGroups, liveProjects, projectLabel]);
  // The user's projects and the team projects, in one order: manual positions,
  // else the latest activity, the user's own for a project and their teammates' for a team project.
  const projectOrder = useSidebarOrder<ProjectSummary | OrderedTeamProject>(
    sidebarOrderScope("projects"),
    [...liveProjects.filter((project) => !pinnedProjectIds.has(project.id)), ...teamProjects],
    (project) => project.id,
    (project) => (isTeamProject(project) ? project.activeAt : project.updatedAt),
  );
  const teamProjectLabels = useMemo(() => new Map(teamProjects.map((project) => [project.id, project.label])), [teamProjects]);
  // A group's name by its key: a project's, or a team project's.
  const groupLabel = useCallback(
    (group: string | null) => {
      const repository = group === null ? null : teamProjectOfGroup(group);
      return repository === null ? projectLabel(group) : (teamProjectLabels.get(group!) ?? teamProjectName(repository));
    },
    [projectLabel, teamProjectLabels],
  );
  const ownFamilies = useMemo(() => buildSessionFamilies(ownRows), [ownRows]);
  const teammateFamilies = useMemo(() => buildSessionFamilies(teammateRows), [teammateRows]);
  const ownById = useMemo(() => new Map(ownRows.map((row) => [row.id, row])), [ownRows]);
  const teammateById = useMemo(() => new Map(teammateRows.map((row) => [row.id, row])), [teammateRows]);
  const teamsKey = JSON.stringify(data?.teams ?? []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const teams = useMemo(() => new Map((data?.teams ?? []).map((team) => [team.slug, { name: team.name, role: team.role }])), [teamsKey]);
  const whoseTeamName = whoseTeam ? (teams.get(whoseTeam)?.name ?? whoseTeam) : null;
  const stableData = useMemo(() => (data ? { ...data, groups: [...stableGroups] } : undefined), [data, stableGroups]);
  // Why a list that shows no session isn't empty: sessions archived for the user
  // (their own, their archived branches', teammates' archived for them), and teammates' sessions on projects the user
  // hid from their sidebar (`hidden`; the server counts none under Mine, which lists no teammate's).
  const emptyCauses = useMemo(
    () => ({
      archived: stableGroups.some((group) => group.archivedSessions + group.archivedTeammates + group.archivedBranches > 0),
      hidden: (data?.hidden ?? 0) > 0,
    }),
    [stableGroups, data?.hidden],
  );

  // Under a filter that keeps the open chat, remember that a settled response listed it.
  const settled = !!data && !query.isPlaceholderData;
  useEffect(() => {
    if (!activeSessionId || !settled || whoseTeam || !filtered || !keepsOpenChat) return;
    if (listedUnder?.sessionId === activeSessionId && listedUnder.filter === filterText) return;
    if (ownById.has(activeSessionId)) setListedUnder({ filter: filterText, sessionId: activeSessionId });
  }, [activeSessionId, settled, whoseTeam, filtered, keepsOpenChat, listedUnder, filterText, ownById]);
  // `keep` is not part of the query's key: a chat the list doesn't hold yet is asked for at once; one it holds is kept
  // from the next refresh on (opening a chat refreshes the list, as it is seen).
  const refetchList = query.refetch;
  const askedToKeep = useRef(keepKey);
  useEffect(() => {
    if (askedToKeep.current === keepKey) return;
    askedToKeep.current = keepKey;
    if (keepKey.split(",").some((id) => id && !ownById.has(id))) void refetchList();
  }, [keepKey, ownById, refetchList]);

  // The open session's ancestors open for it, and its group opens once when it is opened.
  const ancestorIds = useMemo(
    () => [
      ...(activeSessionId ? ownFamilies.ancestorsOf(activeSessionId).map((session) => session.id) : []),
      ...(activeTeamSessionId ? teammateFamilies.ancestorsOf(activeTeamSessionId).map((session) => session.id) : []),
    ],
    [activeSessionId, activeTeamSessionId, ownFamilies, teammateFamilies],
  );
  // Sub-agents' groups: remembered on the device; under a filter, the way to its matches is open until closed for it.
  const subagentGroups = useSubagentGroups(LIST_SUBAGENTS_KEY, ancestorIds, filtered ? narrowKey : "", activeSessionId ?? activeTeamSessionId);
  // Each conversation's facts, derived again only when one of its members changes.
  const ownFacts = useConversationFacts(ownFamilies);
  const teammateFacts = useConversationFacts(teammateFamilies);
  const activePath = useMemo(() => new Set([activeSessionId, activeTeamSessionId, ...ancestorIds].filter((id): id is string => !!id)), [activeSessionId, activeTeamSessionId, ancestorIds]);
  const activeOwn = activeSessionId ? ownById.get(activeSessionId) : undefined;
  // A teammate's session's group is the user's project for its repository or its team project, which the session's
  // info names also while that group is closed (its sessions aren't loaded then).
  const teamSessionInfo = useSharedSessionInfo(activeTeamSession?.team ?? "", activeTeamSession?.sessionId ?? "", !!activeTeamSession);
  const infoGroup = teamSessionInfo.data?.status === 200 ? (teamSessionInfo.data.payload.readerProjectId ?? teamProjectGroupKey(teamSessionInfo.data.payload.session.repositoryKey)) : undefined;
  const activeGroup = activeOwn
    ? activeOwn.target.type === "project"
      ? activeOwn.target.projectId
      : WORKSPACE_GROUP
    : activeTeamSessionId
      ? (teammateById.get(activeTeamSessionId)?.group ?? infoGroup)
      : undefined;
  const revealed = useRef<string | undefined>(undefined);
  const revealKey = activeSessionId ?? activeTeamSessionId;
  useEffect(() => {
    if (!revealKey || !activeGroup || revealed.current === revealKey) return;
    revealed.current = revealKey;
    groups.reveal(activeGroup);
  }, [revealKey, activeGroup, groups]);

  // While a page loads (a project just opened, an "n more"), the response shown is the previous one: the model puts
  // skeleton rows where what this request asks for will be. A filter's or a team's pages are a new list.
  const loading = query.isPlaceholderData && !narrowed;
  const askedKey = JSON.stringify([[...open], [...branches], branchOpen, [...tags], tagOpen, page.flat]);
  const asked = useMemo<ListAsked>(
    () => ({
      group: (group) => open.get(group) ?? open.get("*") ?? 0,
      branch: (group, branch) => branchOpen.find(([key, name]) => key === group && name === branch)?.[2] ?? open.get(group) ?? open.get("*") ?? 0,
      branches: (group) => branches.get(group) ?? branches.get("*") ?? 0,
      tag: (group, tag) => tagOpen.find(([key, name]) => key === group && name === tag)?.[2] ?? open.get(group) ?? open.get("*") ?? 0,
      tags: (group) => tags.get(group) ?? tags.get("*") ?? 0,
      flat: page.flat,
    }),
    // The maps are new every render; what they hold says what changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [askedKey],
  );

  const model = useMemo(
    () =>
      stableData
        ? buildListModel({
            data: stableData,
            grouping: head.grouping,
            order: head.order,
            filter,
            team: whoseTeamName,
            projects: projectOrder.items,
            pinnedProjects: pinnedOrder.items,
            pinnedSessionIds,
            hasProjects: projects.length > 0,
            isOpen,
            groupStep,
            subagentGroups,
            ownFacts,
            teammateFacts,
            activePath,
            isUnseen: attention.isUnseen,
            tagsOf: (sessionId) => chatTags.tagsOf(sessionId).map((tag) => tag.name),
            tagList: chatTags.tagsOf,
            projectLabel: groupLabel,
            ownFamilies,
            teammateFamilies,
            ownById,
            teammateById,
            now: new Date(),
            loading,
            asked,
          })
        : null,
    // The orders' items are new arrays every render; their IDs say what changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stableData, head.grouping, head.order, filter, whoseTeamName, projectOrder.items.map((project) => project.id).join(), pinnedOrder.items.map((project) => project.id).join(), pinnedSessionIds.join(), projects.length, isOpen, groupStep, subagentGroups, ownFacts, teammateFacts, activePath, attention.isUnseen, chatTags, groupLabel, ownFamilies, teammateFamilies, ownById, teammateById, loading, asked],
  );

  // What the rows read of their branches: one object per listed branch, the same while it is unchanged.
  const factsByKey = useMemo(() => new Map(listedBranches.map((branch) => [`${branch.projectId}\u0000${branch.branchName}`, factsOf(branch)])), [listedBranches]);
  const branchFacts = useCallback((projectId: string, branchName: string): BranchFacts => factsByKey.get(`${projectId}\u0000${branchName}`) ?? NO_FACTS, [factsByKey]);
  const repositoryKeys = useMemo(() => new Map(stableGroups.flatMap((group) => (group.projectId ? [[group.projectId, group.repositoryKey] as const] : []))), [stableGroups]);
  const slugs = useMemo(() => new Map(projects.map((project) => [project.id, project.slug])), [projects]);

  const preview = useListPreview({ shown: model?.shownOwnRoots ?? [], sessions: ownRows, ready: settled, activeSessionId: left ? undefined : activeSessionId });
  const openPreview = useStableCallback(preview.open);

  const surface = useRef<HTMLDivElement>(null);
  useNearRows(surface, model);

  // The list's one tab stop: the row the keyboard was last on, else the open session's, else the first.
  const rowByKey = useMemo(() => new Map((model?.rows ?? []).map((row) => [row.key, row])), [model]);
  const rowKeys = useMemo(() => (model?.rows ?? []).flatMap((row) => (row.kind === "caption" || row.kind === "skeleton" ? [] : [row.key])), [model]);
  const activeKey = model?.rows.find((row) => row.kind === "session" && (row.session.id === activeSessionId || row.session.id === activeTeamSessionId))?.key;
  const keyboard = useRowsKeyboard(rowKeys, activeKey);
  const tabStopKey = keyboard.tabStopKey;
  const setFocusedKey = keyboard.onRowFocus;

  const card = useCardHost((key, close) => {
    const row = rowByKey.get(key);
    return row?.kind === "session" ? <SessionCard session={row.session} onClose={close} /> : null;
  }, !phone);

  // The card's handle stays the same object while the list's other facts change, as rows hide their card when it
  // changes (a row that leaves the list hides its card).
  const cardHandle = useMemo(() => (phone ? undefined : { show: card.show, hide: card.hide }), [phone, card.show, card.hide]);
  // A chevron opens or closes one level (Alt-click: every level under it), the mark the way to every sub-agent at work
  // under it; the session's facts are its subtree's, read as the reader acts.
  const familiesOf = (session: ListSession) => (session.kind === "own" ? ownFamilies : teammateFamilies) as SessionFamilies<ListSession>;
  const toggleSubagents = useStableCallback((session: ListSession, open: boolean, deep: boolean) =>
    subagentGroups.setGroups(deep ? groupsUnder(familyFacts(familiesOf(session), session), session.id) : [session.id], !open),
  );
  const openWork = useStableCallback((session: ListSession) => subagentGroups.setGroups(groupsToWork(familyFacts(familiesOf(session), session), session.id), true));
  const showMore = subagentGroups.showMore;
  // Tags… of a row's menu, in a dialog hosted here: a tag changed under a tag filter can take the row out of the list.
  const [tagging, setTagging] = useState<{ sessionIds: string[]; description: string } | null>(null);
  const openTags = useCallback((sessionIds: string[], description: string) => setTagging({ sessionIds, description }), []);
  // The whole value, for a row's open menu and the card; rows read their props and the list's actions instead.
  const rowsContext = useMemo<RowsContext>(
    () => ({
      activeSessionId,
      activeTeamSessionId,
      projectLabel: groupLabel,
      projectSlug: (projectId) => slugs.get(projectId),
      ownFamilies,
      teammateFamilies,
      branchFacts,
      toggleGroup: toggleSubagents,
      openWork,
      showMore,
      onPreview: openPreview,
      previewDisabled: preview.disabled,
      openTags,
      card: cardHandle,
      tabStopKey,
      onRowFocus: setFocusedKey,
      teams,
      repositoryKey: (projectId) => repositoryKeys.get(projectId) ?? null,
    }),
    [activeSessionId, activeTeamSessionId, groupLabel, slugs, ownFamilies, teammateFamilies, branchFacts, toggleSubagents, openWork, showMore, openPreview, preview.disabled, openTags, cardHandle, tabStopKey, setFocusedKey, teams, repositoryKeys],
  );

  // "n more": the page it names grows, from the page the list has now.
  const more = useStableCallback((target: PageTarget) =>
    setPaging((previous) => {
      const current = previous.key === pagingKey ? previous : freshPaging(pagingKey);
      switch (target.kind) {
        case "flat":
          return { ...current, flat: current.flat + FLAT_PAGE };
        case "group":
          return { ...current, pages: new Map(current.pages).set(target.group, (current.pages.get(target.group) ?? groupPage) + groupStep) };
        case "branch": {
          const key = branchPageKey(target.group, target.branch);
          return { ...current, branchPages: new Map(current.branchPages).set(key, (current.branchPages.get(key) ?? GROUP_FIRST) + GROUP_MORE) };
        }
        case "branches":
          return { ...current, branches: new Map(current.branches).set(target.group, (current.branches.get(target.group) ?? BRANCHES_FIRST) + BRANCHES_MORE) };
        case "tag": {
          const key = branchPageKey(target.group, target.tag);
          return { ...current, tagPages: new Map(current.tagPages).set(key, (current.tagPages.get(key) ?? GROUP_FIRST) + GROUP_MORE) };
        }
        case "tags":
          return { ...current, tags: new Map(current.tags).set(target.group, (current.tags.get(target.group) ?? TAGS_FIRST) + TAGS_MORE) };
      }
    }),
  );
  const startChatInProject = useStableCallback((projectId: string) => {
    chooseNewChatSelection({ projectId, branchName: "" });
    navigate({ to: APP_ROUTE_PATHS.newChat });
  });
  const clearFilters = () => setHead({ quick: [], statuses: [], tags: [], text: "" });
  const onMoreChange = useCallback(
    (change: Partial<MoreFiltersValue>) =>
      setHead({
        ...(change.statuses ? { statuses: [...change.statuses] } : {}),
        ...(change.tags ? { tags: [...change.tags] } : {}),
        ...(change.text !== undefined ? { text: change.text } : {}),
      }),
    [setHead],
  );

  // The project whose page shows (its Branches, its Settings): its row is marked.
  const currentProject = projectOfPath(pathname);
  const renderRow = (row: RowEntry, index: number) => {
    const tabStop = tabStopKey === row.key;
    const previous = model?.rows[index - 1];
    // A group stands apart from an open group's rows above it; closed groups stack as one list, as do the rows under a
    // caption. New project stands apart from whatever is above it.
    const closedAbove = (previous?.kind === "project" || previous?.kind === "team-project" || previous?.kind === "workspace") && !previous.open;
    const spaced = previous && previous.kind !== "caption" && (row.kind === "new-project" || !closedAbove) ? "mt-2" : undefined;
    switch (row.kind) {
      case "caption":
        return (
          <ListCaption key={row.key} count={row.count} className="pl-0.5">
            {row.text}
          </ListCaption>
        );
      case "project":
        return (
          <ProjectRow
            key={row.key}
            rowKey={row.key}
            tabStop={tabStop}
            project={row.project}
            label={projectLabel(row.project.id)}
            open={row.open}
            onToggle={toggleGroup}
            group={row.group}
            reorder={narrowed ? undefined : row.pinned ? pinnedOrder.controls(`project:${row.project.id}`) : projectOrder.controls(row.project.id)}
            current={currentProject === row.project.id}
            teams={teams}
            className={spaced}
          />
        );
      case "team-project":
        return (
          <TeamProjectRow
            key={row.key}
            rowKey={row.key}
            tabStop={tabStop}
            project={row.project}
            open={row.open}
            onToggle={toggleGroup}
            group={row.group}
            reorder={narrowed ? undefined : projectOrder.controls(row.project.id)}
            teams={teams}
            className={spaced}
          />
        );
      case "workspace":
        return <WorkspaceRow key={row.key} rowKey={row.key} tabStop={tabStop} open={row.open} onToggle={toggleGroup} group={row.group} className={spaced} />;
      case "session": {
        const session = row.session;
        const own = session.kind === "own";
        const place = own ? (session.target.type === "project" ? session.target : null) : null;
        const facts = place ? branchFacts(place.projectId, place.branchName) : null;
        const active = own ? session.id === activeSessionId : session.id === activeTeamSessionId;
        return (
          <SessionRowView
            key={row.key}
            session={session}
            level={row.level}
            context={row.context}
            label={row.label}
            nested={row.nested}
            tree={row.tree}
            work={row.work}
            gitNew={row.gitNew}
            rowKey={row.key}
            parentKey={row.parentKey}
            active={active}
            onScreen={active && !left}
            unseen={own && !session.parentSessionId && attention.isUnseen(session.id)}
            tabStop={tabStop}
            facts={facts}
            branch={facts && place ? branchRowOf(place.branchName, facts) : UNKNOWN_BRANCH_ROW}
          />
        );
      }
      case "branch": {
        const facts = branchFacts(row.projectId, row.branchName);
        return (
          <BranchHeadingRow
            key={row.key}
            rowKey={row.key}
            parentKey={row.parentKey}
            tabStop={tabStop}
            projectId={row.projectId}
            branchName={row.branchName}
            own={row.own}
            facts={facts}
            branch={branchRowOf(row.branchName, facts)}
          />
        );
      }
      case "tag":
        return <TagHeadingRow key={row.key} rowKey={row.key} parentKey={row.parentKey} tabStop={tabStop} tag={row.tag} total={row.total} />;
      case "more":
        return <MoreRow key={row.key} rowKey={row.key} parentKey={row.parentKey} tabStop={tabStop} onFocusRow={setFocusedKey} page={row.page} count={row.count} remaining={row.remaining} onMore={more} />;
      case "subagents-more":
        return (
          <SubagentsMoreRow
            key={row.key}
            rowKey={row.key}
            parentKey={row.parentKey}
            tabStop={tabStop}
            onFocusRow={setFocusedKey}
            sessionId={row.sessionId}
            level={row.level}
            depth={row.tree.depth}
            last={row.tree.last}
            count={row.count}
            remaining={row.remaining}
            onMore={showMore}
          />
        );
      case "skeleton":
        return <SkeletonRows key={row.key} count={row.count} level={row.level} offset={index} />;
      case "start-chat":
        return (
          <StartChatRow
            key={row.key}
            rowKey={row.key}
            parentKey={row.parentKey}
            tabStop={tabStop}
            onFocusRow={setFocusedKey}
            projectId={row.projectId}
            projectLabel={projectLabel(row.projectId)}
            onStart={startChatInProject}
          />
        );
      case "new-project":
        // New project stands apart from the last group, as the groups do from each other.
        return <NewProjectRow key={row.key} rowKey={row.key} tabStop={tabStop} onFocusRow={setFocusedKey} button={row.button} className={row.button ? undefined : spaced} />;
    }
  };

  // A count is of the sessions Whose lets in: the user's unseen ones, none while a team's are shown.
  const counts = { unseen: whose.startsWith("team:") ? 0 : attention.count, asking: data?.counts.asking ?? 0, running: data?.counts.running ?? 0 };
  const moreOn = moreCount(head, appliedWritten);
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col">
        <HeadRow
          below={
            // While Unseen is on, Mark all as seen stands under the head, where it shows however long the list.
            head.quick.includes("unseen") && counts.unseen > 0 ? (
              <MarkAllSeenLine count={counts.unseen} narrowed={moreOn > 0} pending={attention.markAllPending} onMarkAll={() => attention.markAllSeen()} className="mt-1 -mb-1 pl-1" />
            ) : null
          }
        >
          <QuickChips
            pressed={new Set(head.quick)}
            onToggle={(quick) => setHead((state: HeadState) => ({ quick: state.quick.includes(quick) ? state.quick.filter((other) => other !== quick) : [...state.quick, quick] }))}
            counts={counts}
          />
          {teams.size ? <WhoseMenu value={whose} onChange={(next) => setHead({ whose: next })} teams={data?.teams ?? []} /> : null}
          <MoreFilters value={{ statuses: head.statuses, tags: head.tags, text: head.text }} onChange={onMoreChange} count={moreOn} error={written.error} />
          <GroupingMenu grouping={head.grouping} onGrouping={(grouping) => setHead({ grouping })} order={head.order} onOrder={(order) => setHead({ order })} groupings={GROUPINGS} />
        </HeadRow>
        {/* The scrollbar's thumb keeps one colour: one set on hover would restyle every row, as its custom property is inherited. */}
        <div
          ref={surface}
          data-list-surface
          className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-1 pb-[max(0.625rem,env(safe-area-inset-bottom))] max-md:pb-20 [--row-menu:0px] max-md:[--row-menu:30px] scrollbar-thin scrollbar-track-transparent scrollbar-thumb-muted-foreground/20"
        >
          {!data && query.isPending ? (
            // The first answer: rows in the shape of the list's (projects, or sessions without project rows).
            <div role="status" aria-label="Loading sessions">
              {flat ? <SkeletonRows count={12} level={1} /> : <SkeletonRows count={12} shape="project" />}
            </div>
          ) : null}
          {!data && query.isError ? (
            <div className="p-4 text-sm" role="alert">
              Could not load your sessions.{" "}
              <Button variant="ghost" size="sm" onClick={() => void query.refetch()}>
                Retry
              </Button>
            </div>
          ) : null}
          {model?.empty === "no-match" ? (
            <div className="px-2 py-3 text-xs text-muted-foreground">
              No session matches these filters.{" "}
              <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          ) : null}
          {model?.empty === "no-sessions" && projects.length > 0 ? (
            emptyCauses.archived || emptyCauses.hidden ? (
              // Nothing shows, but the user has sessions: say where they are rather than "No sessions yet".
              <div className="px-2 py-3 text-xs text-muted-foreground" role="status">
                <p className="text-foreground">No sessions to show</p>
                {emptyCauses.archived ? (
                  <p className="mt-1">
                    Your archived sessions are under{" "}
                    <a
                      href={archivedSessionsHref()}
                      className="underline underline-offset-2 hover:text-foreground"
                      onClick={(event) => {
                        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                        event.preventDefault();
                        openHref(archivedSessionsHref());
                      }}
                    >
                      Archived
                    </a>
                    .
                  </p>
                ) : null}
                {emptyCauses.hidden ? <p className="mt-1">The team projects you hid from your sidebar show their sessions on their team page.</p> : null}
              </div>
            ) : (
              <p className="px-2 py-3 text-xs text-muted-foreground">{whose === "mine" ? "You have no sessions yet." : "No sessions yet. Start one with New chat."}</p>
            )
          ) : null}
          {model?.empty === "no-sessions" && projects.length === 0 ? (
            <div className="px-2 pt-4 pb-1 text-center">
              <p className="text-sm text-muted-foreground">No projects yet</p>
              <p className="mt-1 text-xs text-muted-foreground">Connect a repository and a worker to start.</p>
              {emptyCauses.hidden ? <p className="mt-1 text-xs text-muted-foreground">The team projects you hid from your sidebar show their sessions on their team page.</p> : null}
            </div>
          ) : null}
          <ListRowsProvider value={rowsContext}>
            {/* While a new filter or page loads, the previous one's rows show: the tree is busy. */}
            <div role="tree" aria-label="Sessions" aria-busy={query.isPlaceholderData ? true : undefined} onKeyDown={keyboard.onKeyDown} className="session-list-rows">
              {model?.rows.map(renderRow)}
            </div>
            {card.card}
          </ListRowsProvider>
          {model?.footer ? (
            <div className="flex min-h-7 items-center gap-2 pr-1 pl-[34px] text-[11px] text-muted-foreground" role="status">
              <span className="min-w-0 flex-1 truncate tabular-nums">
                {model.footer.kind === "filter"
                  ? `${model.footer.shown} of ${model.footer.total} ${model.footer.total === 1 ? "session" : "sessions"}`
                  : model.footer.shown === 0
                    ? `No sessions from others in ${model.footer.team}`
                    : `${model.footer.shown} ${model.footer.shown === 1 ? "session" : "sessions"} from others in ${model.footer.team}`}
              </span>
            </div>
          ) : null}
        </div>
      </div>
      {preview.element}
      {tagging ? <ChatTagsDialog sessionIds={tagging.sessionIds} description={tagging.description} open onOpenChange={(open) => !open && setTagging(null)} /> : null}
    </>
  );
}

const samePage = (left: PageTarget, right: PageTarget) =>
  left.kind === right.kind &&
  (left.kind === "flat" ||
    (left.group === (right as { group: string }).group &&
      (left.kind !== "branch" || left.branch === (right as { branch: string }).branch) &&
      (left.kind !== "tag" || left.tag === (right as { tag: string }).tag)));

/** "n more": a group's next ten, a branch or tag heading's next ten, a project's next ten branches or a group's
 * next ten tags, or the list's next fifty. */
const MoreRow = memo(
  function MoreRow({
    rowKey,
    parentKey,
    tabStop,
    onFocusRow,
    page,
    count,
    remaining,
    onMore,
  }: {
    rowKey: string;
    parentKey?: string;
    tabStop: boolean;
    onFocusRow: (key: string) => void;
    page: PageTarget;
    count: number;
    remaining: number;
    onMore: (page: PageTarget) => void;
  }) {
    // What a row of tags or branches counts: "3 more tags" (a heading's own "n more" counts conversations).
    const headings = page.kind === "branches" ? (count === 1 ? "branch" : "branches") : page.kind === "tags" ? (count === 1 ? "tag" : "tags") : null;
    return (
      <QuietRow
        rowKey={rowKey}
        parentKey={parentKey}
        tabStop={tabStop}
        onFocusRow={onFocusRow}
        level={1}
        height="more"
        label={page.kind === "flat" ? `Show ${count} more of ${remaining}` : headings ? `Show ${count} more ${headings} of the ${remaining} not shown` : `Show ${count} more of the ${remaining} not shown`}
        onActivate={() => onMore(page)}
      >
        {page.kind === "flat" ? "Show more" : headings ? `${count} more ${headings}` : `${count} more`}
      </QuietRow>
    );
  },
  (left, right) =>
    left.rowKey === right.rowKey &&
    left.parentKey === right.parentKey &&
    left.tabStop === right.tabStop &&
    left.onFocusRow === right.onFocusRow &&
    left.count === right.count &&
    left.remaining === right.remaining &&
    left.onMore === right.onMore &&
    samePage(left.page, right.page),
);

/** An open project with no sessions: opens New chat with the project selected. */
const StartChatRow = memo(function StartChatRow({
  rowKey,
  parentKey,
  tabStop,
  onFocusRow,
  projectId,
  projectLabel,
  onStart,
}: {
  rowKey: string;
  parentKey: string;
  tabStop: boolean;
  onFocusRow: (key: string) => void;
  projectId: string;
  projectLabel: string;
  onStart: (projectId: string) => void;
}) {
  return (
    <QuietRow
      rowKey={rowKey}
      parentKey={parentKey}
      tabStop={tabStop}
      onFocusRow={onFocusRow}
      level={1}
      icon={<Plus className={cn("size-3", TONE.dim)} aria-hidden="true" />}
      label={`Start a new chat in ${projectLabel}`}
      onActivate={() => onStart(projectId)}
    >
      Start a new chat
    </QuietRow>
  );
});

export type { OwnListSession };
