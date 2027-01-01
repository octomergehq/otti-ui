/**
 * The sidebar's one list: its head (ChatsHead.tsx) over the user's sessions and their teammates' shared ones, in one tree
 * grouped by project (and by branch), or in sections (shared/sidebar-sections.ts), the inbox's or the user's own, with
 * pinned sessions and projects first. What narrows, lays out and sorts it is the sidebar's (`head`), whose Needs you puts the
 * user's to-do list in its place (src/app/todos/NeedsYouList.tsx).
 *
 * - **One query.** `getSessionList` holds the rows, the head's counts, each project's marks, how much it has archived
 *   (which the empty list uses to say where the sessions are) and what the rows show of their branches; the change
 *   feed refreshes it (list-data.ts). No row asks the server anything of its own; a row's menu, mounted while it
 *   shows, reads what it needs (the branch's processes) as it opens.
 * - **Paging** per group: five conversations, then ten more per "n more"; by branch, per branch heading, five
 *   branches a project, then ten more. While a filter is on, every group
 *   with matches is open with up to a hundred of them, and the head says how many match.
 * - **Finding by name**: the field over the list (ChatsHead.tsx) narrows it as a filter does, to what has every word in its
 *   names, which the server decides; a folder or project found by its own name comes first, with its first five chats.
 * - **Open and closed** groups are remembered on the device; a group starts closed, but for the first ones on a device
 *   that remembers none, and the open session's group opens for it, with the folders it is in. A section starts open.
 * - **Sections**: a chat is in the first whose rule it fits, which the server decides; it stays there while it is open.
 * - **Done**: the chats with nothing left for the user, a section of their own at the foot of every layout, closed until
 *   it is opened. The server decides which; the open chat goes there only once another opens.
 * - **Folders** (src/app/folders/) hold chats, projects and each other: the list's model places them (list-model.ts), a
 *   drag moves what is in them (list-drag.ts), and so do the rows' menus.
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
 * - Latest's preview goes through the user's own conversations the list shows.
 * - **Selection**: on a desktop, several chats at once, to move, put in Done, archive or mark as seen (list-selection.tsx). Other bulk
 *   work is the session table's (All chats, a project's Chats page).
 */
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@richie-router/react";
import { Plus } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useLasting } from "@/platform-hooks/use-lasting";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { branchPageHref } from "@/app/branch/branch-views";
import { chooseNewChatFolder, chooseNewChatSelection } from "@/app/chat/new-chat-selection";
import { chatsListed, useChatGone } from "@/app/chat/deleted-chats";
import { toast } from "@/components/ui/toast";
import { countChats } from "@/app/chat-counts";
import { isArchivedProject } from "@/app/archive/archive-model";
import { archivedSessionsHref, useOpenHref } from "@/app/archive/session-archive-model";
import { useSharedSessionInfo } from "@/app/teams/shared-session-info";
import { useChatAttention } from "@/app/components/chat-attention";
import { useSidebarPins } from "@/app/components/sidebar-pins";
import { projectOrderScope, sidebarOrderScope, useSidebarOrder, useSidebarOrders } from "@/app/components/SidebarOrdering";
import { groupsTo } from "@/app/folders/folder-dialogs";
import { growOnly, NO_GROWTH, useFolderTree, useListMoves, type ListAnswer } from "@/app/folders/folders";
import { buildSessionFamilies, type SessionFamilies } from "@/app/components/session-family";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { folderGroupKey, folderOfGroup, type SidebarFolder } from "../../../shared/sidebar-folders";
import { chatFilterPeriods, chatFilterUsesDraft, chatFilterUsesReview, chatFilterUsesSeen, chatFilterUsesStatus, formatChatFilter, type ChatFilter } from "../../../shared/chat-filter";
import { listedBranchRow, UNKNOWN_BRANCH_ROW, type BranchRowState } from "./branch-state";
import { ChatsHead } from "./ChatsHead";
import { ChatSwipe } from "./chat-swipe";
import { upToField, useFindKey } from "./FindField";
import { FolderRow } from "./FolderRow";
import { filterCount, listFilter, NOTHING_NARROWS, writtenFilter, type HeadChange, type HeadState } from "./head-state";
import { branchPageKey, ownSession, sessionActiveAt, teammateSession, useSessionListQuery, type ListSession, type OwnListSession, type SessionListResponse } from "./list-data";
import { BRANCHES_FIRST, BRANCHES_MORE, buildListModel, conversationStatuses, deviceClock, GROUP_FIRST, GROUP_MORE, groupOfRow, isTeamProject, DONE_FIRST, DONE_MORE, WORKSPACE_GROUP, type ListAsked, type ListModel, type PageTarget, type RowEntry } from "./list-model";
import { useHoldDrag } from "./hold-drag";
import { chatOf, useListDrag } from "./list-drag";
import { ChosenBar, useListSelection } from "./list-selection";
import { useListPreview } from "./list-preview";
import { useKeyboardPlace, type PlacedRow } from "./keyboard-place";
import { revealInList, useListReveal } from "./list-reveal";
import { derivedOnce, useStableById, useStableCallback } from "./list-stability";
import { ProjectRow, TeamProjectRow, teamProjectIcon, WorkspaceRow, type ListProject, type ListTeamProject } from "./ProjectRow";
import { projectOfPath } from "./projects-model";
import { projectIcons } from "./project-icons";
import { projectLabels } from "./project-names";
import { useNearRows } from "./near-rows";
import { useSidebarPage } from "./sidebar-page";
import { layoutSections, reportSectionChats, reportTeamProjects, useClosedSections, useOwnSections } from "./own-sections";
import { SectionRow } from "./SectionRow";
import { useTodos } from "@/app/todos/todos";
import { formatSections, KEPT_DONE, listSections, parseSections, REST_SECTION, sectionGroupKey, sectionOfGroup, DONE_GROUP } from "../../../shared/sidebar-sections";
import { sessionTableSearchWords } from "../../../shared/session-table";
import { isTeamWorkspaceKey, TEAM_PROJECT_GROUP_PREFIX, teamBranchPath, teamProjectGroupKey, teamProjectName, teamProjectNames, teamProjectOfGroup } from "../../../shared/teams";
import { BranchHeadingRow, ElsewhereRow, NewProjectRow, QuietRow, SearchMessagesRow, SubagentsMoreRow } from "./QuietRows";
import { ListCaption, ROW_ICON } from "./row-parts";
import { scrollIntoScroller } from "@/lib/scroll";
import { rowAge, rowAgeWords, useMinuteClock } from "./row-age";
import { ListRowsProvider, type BranchFacts, type RowsContext } from "./rows-context";
import { SessionRowView, type RowProject } from "./SessionRow";
import { SkeletonRows } from "./SkeletonRows";
import { LIST_SUBAGENTS_KEY, useSubagentGroups } from "./subagent-groups";
import { familyFacts, groupsToWork, groupsUnder, useConversationFacts } from "./subagent-tree";
import { TONE } from "./tones";
import { useRowsKeyboard } from "./tree-keyboard";

/** While a filter is on, a group lists up to this many of its matches before "n more", which adds as many again. */
const FILTERED_PAGE = 100;
const NONE_CHOSEN: ReadonlyMap<string, boolean> = new Map();
const NO_WORDS: readonly string[] = [];
/** Whether a row is one of the tree's, which the keyboard walks. */
const isTreeRow = (row: RowEntry) => row.kind !== "caption" && row.kind !== "elsewhere" && row.kind !== "skeleton";
/** How many of the first groups are open on a device that remembers none: with five sessions each, a sidebar's height. */
const FIRST_OPEN = 3;
/** An answer to a new filter, grouping or order that takes longer than this is said: the rows shown are the last one's. */
const LATE_MS = 250;

type ProjectSummary = ListProject & { updatedAt: string };
/** A team project in the list's order, by its teammates' latest activity. */
type OrderedTeamProject = ListTeamProject & { activeAt: string | null };
type ListedBranch = SessionListResponse["branches"][number];

const OPEN_STORAGE_KEY = "r5d:list-groups";

function storedOpenGroups(): string[] | null {
  try {
    const stored = JSON.parse(localStorage.getItem(OPEN_STORAGE_KEY) ?? "null") as { open?: unknown } | null;
    return Array.isArray(stored?.open) ? stored.open.filter((key): key is string => typeof key === "string") : null;
  } catch {
    return null;
  }
}

/** Which groups are open, remembered on the device: projects and the chats without one are closed until opened. */
function useOpenGroups() {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(storedOpenGroups()));
  // A device that remembers none opens the first groups the list shows, once: a list of closed projects shows no session.
  const starts = useRef<boolean | null>(null);
  starts.current ??= storedOpenGroups() === null;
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
  const reveal = useCallback((keys: readonly string[]) => update((previous) => (keys.every((key) => previous.has(key)) ? previous : new Set([...previous, ...keys]))), [update]);
  const start = useCallback(
    (first: readonly string[]) => {
      if (!starts.current || !first.length) return;
      starts.current = false;
      update((previous) => new Set([...previous, ...first]));
    },
    [update],
  );
  return { open, isOpen, toggle, reveal, start };
}

/** The pages asked for beyond the first, from the start again whenever the filter, Whose, the grouping or the order
 * changes: a group's (by its key), and by branch a project's branches and a branch heading's (by project and branch). */
type Paging = {
  key: string;
  pages: ReadonlyMap<string, number>;
  branches: ReadonlyMap<string, number>;
  branchPages: ReadonlyMap<string, number>;
};
const freshPaging = (key: string): Paging => ({ key, pages: new Map(), branches: new Map(), branchPages: new Map() });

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
  head,
  onHeadChange,
  finds,
  activeSessionId,
  activeTeamSession,
}: {
  /** What narrows, groups and sorts the list (head-state.ts), and how to change it: `onHeadChange` keeps its identity. */
  head: HeadState;
  onHeadChange: (change: HeadChange) => void;
  /** The list shows, and `/` is its field's. */
  finds: boolean;
  activeSessionId?: string;
  /** A teammate's session open on its team page: selected in the list too, its project opened for it. */
  activeTeamSession?: { team: string; sessionId: string };
}) {
  const activeTeamSessionId = activeTeamSession?.sessionId;
  const navigate = useNavigate();
  const openHref = useOpenHref();
  const { pathname, params, left } = useSidebarPage();
  const phone = useSidebarLayout() === "phone";
  const attention = useChatAttention();
  const { entries: todos } = useTodos();
  const hasTodo = useMemo(() => {
    const chats = new Set(todos.flatMap((entry) => (entry.kind === "todo" && !entry.snoozedUntil ? [entry.chatId] : [])));
    return (sessionId: string) => chats.has(sessionId);
  }, [todos]);
  const pins = useSidebarPins();
  const groups = useOpenGroups();
  const now = useMinuteClock(true);

  // The written filter applies while it parses; while what is typed doesn't, the last that did stays applied.
  const written = useMemo(() => writtenFilter(head.text), [head.text]);
  const lastWritten = useRef<ChatFilter | null>(null);
  if (!written.error) lastWritten.current = written.filter;
  const appliedWritten = written.error ? lastWritten.current : written.filter;
  const filter = useMemo(() => listFilter(head, appliedWritten), [head, appliedWritten]);
  const filterText = formatChatFilter(filter);
  const filtered = !!filter;
  // The name looked for in the field over the list, as its words: the same ones, however they are typed, are one list.
  const search = sessionTableSearchWords(head.search).join(" ");
  const words = useMemo(() => sessionTableSearchWords(search), [search]);
  const searching = words.length > 0;

  // Whose is remembered on the device; a team the user is no longer in, or any choice once they are in no team,
  // lists everyone's (theirs), as View shows no Whose then. Unknown until the first answer names the user's teams.
  const teamsSeen = useRef<ReadonlyArray<{ slug: string }> | null>(null);
  const knownTeams = teamsSeen.current;
  const chosenWhose =
    head.whose === "all" || knownTeams === null
      ? head.whose
      : !knownTeams.length
        ? "all"
        : head.whose === "mine" || knownTeams.some((team) => `team:${team.slug}` === head.whose)
          ? head.whose
          : "all";
  /** How many of View's filters are on. */
  const filtersOn = filterCount(head.statuses, appliedWritten) + (chosenWhose === "all" ? 0 : 1);
  const whose = chosenWhose;
  // A team in Whose narrows the list as a filter does: its other members' sessions, nothing of the user's.
  const whoseTeam = whose.startsWith("team:") ? whose.slice("team:".length) : null;
  const narrowed = filtered || searching || whoseTeam !== null;
  const narrowKey = [filterText, search, whose].join("\u0000");
  const { tree: folders, pending: foldersPending } = useFolderTree();
  const settingsQuery = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  // Show only this folder, while there is one: once it is deleted, the whole list shows again.
  const within = head.folder !== null && folders.byId.has(head.folder) ? head.folder : null;
  const folderGone = head.folder !== null && within === null && !foldersPending;
  useEffect(() => {
    if (folderGone) onHeadChange({ folder: null });
  }, [folderGone, onHeadChange]);
  // The sections the list is in: the inbox's or the user's own, with the folders and projects after them or without. One
  // folder alone shows as it is, whatever the rules.
  const ownSections = useOwnSections();
  const sections = within === null ? layoutSections(head.grouping, ownSections) : null;
  const sectionsText = sections ? formatSections(listSections(sections)) : undefined;
  /** Whether projects and folders have rows. */
  const byProject = !sections || sections.rest?.by === "project";
  const sectionKeys = sections ? [...sections.sections.map((section) => sectionGroupKey(section.id)), ...(sections.rest?.by === "time" ? [sectionGroupKey(REST_SECTION)] : [])] : [];
  const closedSections = useClosedSections(head.grouping);
  // What a filter or a rule says of hours and days: the user's own day begins at their midnight, and the last hours go on
  // without anything happening.
  const periods = useMemo(() => {
    const rules = sectionsText === undefined ? null : parseSections(sectionsText);
    return new Set([...chatFilterPeriods(filter), ...(rules?.ok ? rules.sections.flatMap((section) => [...chatFilterPeriods(section.rule)]) : [])]);
  }, [filter, sectionsText]);
  const today = periods.has("today") ? new Date(deviceClock(now).today).toISOString() : undefined;
  const refreshMs = periods.has("1h") ? 60_000 : [...periods].some((period) => period !== "today") ? 600_000 : undefined;
  // By branch, a project pages by branch (5 branches, 5 sessions a heading); narrowed, as a group does.
  const byBranch = head.grouping === "branch" && !narrowed;

  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projects = useMemo(() => (projectsQuery.data?.payload ?? []) as ProjectSummary[], [projectsQuery.data]);
  const liveProjects = useMemo(() => projects.filter((project) => !isArchivedProject(project)), [projects]);
  const liveById = useMemo(() => new Map(liveProjects.map((project) => [project.id, project])), [liveProjects]);
  const pinnedItems = pins?.pinnedItems ?? [];
  // The projects, the folders and, with the settings, the pins and orders come on their own: the list waits for them all.
  const projectsPending = projectsQuery.isPending || settingsQuery.isPending || foldersPending;
  const projectsKnown = projectsQuery.isSuccess && !settingsQuery.isPending;
  const pinnedProjectIds = new Set(pinnedItems.flatMap((item) => (item.type === "project" && liveById.has(item.id) ? [item.id] : [])));
  const pinnedSessionIds = pinnedItems.flatMap((item) => (item.type === "session" ? [item.id] : []));

  // A project goes by its own name (`projectDisplayName`), not its repository's.
  const projectLabel = useMemo(() => projectLabels(projects), [projects]);
  const icons = useMemo(() => projectIcons(projects), [projects]);

  // Paging, from the start again whenever the filter, the name looked for, Whose, the grouping or the order changes.
  // Not when the user's own sections change: the list is the same one then, and stays where it is scrolled to.
  const pagingKey = [filterText, search, whose, head.grouping, head.order, within ?? ""].join("\u0000");
  const [paging, setPaging] = useState<Paging>(() => freshPaging(pagingKey));
  const page = paging.key === pagingKey ? paging : freshPaging(pagingKey);
  const groupPage = narrowed ? FILTERED_PAGE : GROUP_FIRST;
  const groupStep = narrowed ? FILTERED_PAGE : GROUP_MORE;
  // While the list is narrowed, a group is as the user opened or closed it, for this filter, name and Whose. How one starts is
  // the model's to say (list-model.ts): open, but for a few that a name looked for finds.
  const [narrowChoices, setNarrowChoices] = useState<{ key: string; open: ReadonlyMap<string, boolean> }>({ key: narrowKey, open: NONE_CHOSEN });
  const chosenWhileNarrowed = narrowChoices.key === narrowKey ? narrowChoices.open : NONE_CHOSEN;
  const isOpen = useCallback(
    (key: string) => (narrowed ? chosenWhileNarrowed.get(key) : sectionOfGroup(key) !== null ? !closedSections.isClosed(key) : groups.isOpen(key)),
    [narrowed, chosenWhileNarrowed, groups, closedSections.isClosed],
  );
  const toggleGroup = useStableCallback((key: string) => {
    if (!narrowed) return sectionOfGroup(key) !== null ? closedSections.toggle(key) : groups.toggle(key);
    const row = shown.current.model?.rows.find((entry) => groupOfRow(entry) === key);
    setNarrowChoices({ key: narrowKey, open: new Map(chosenWhileNarrowed).set(key, !(row && "open" in row && row.open)) });
  });

  // The open chat keeps its row, and so does the chat open before it: the list
  // asks for both (`keep`) wherever Whose lets the user's own sessions in, from the moment a chat opens, so a refresh
  // that no longer holds one among its group's first (newer sessions came, or it was opened from elsewhere) never
  // takes it out (else it would go, and come back once the next response kept it), and swapping between two chats moves
  // no rows. Under a filter of what is unseen, drafted or done, of pull requests or of when, only the open chat, once a
  // response listed it, so that seeing it, sending its draft, answering it or merging it doesn't take it out under the user;
  // under other filters, and while a name is looked for, none. Under a team the user's chats are never in the list.
  const keepsOpenChat = chatFilterUsesSeen(filter) || chatFilterUsesDraft(filter) || chatFilterUsesStatus(filter) || chatFilterUsesReview(filter) || chatFilterPeriods(filter).size > 0;
  /** What let the open chat in: the filter, with the name looked for. */
  const letInBy = [filterText, search].join("\u0000");
  const [listedUnder, setListedUnder] = useState<{ filter: string; sessionId: string } | null>(null);
  const [chats, setChats] = useState<{ open: string | undefined; previous: string | undefined }>({ open: activeSessionId, previous: undefined });
  if (activeSessionId && activeSessionId !== chats.open) setChats({ open: activeSessionId, previous: chats.open });
  // A chat gone for this tab is kept no more: nothing asks about it again (deleted-chats.ts).
  const openGone = useChatGone(chats.open ?? "");
  const previousGone = useChatGone(chats.previous ?? "");
  const keep = whoseTeam
    ? []
    : !filtered && !searching
      ? [openGone ? undefined : chats.open, previousGone ? undefined : chats.previous].filter((id): id is string => !!id)
      : keepsOpenChat && activeSessionId && !openGone && listedUnder?.sessionId === activeSessionId && listedUnder.filter === letInBy
        ? [activeSessionId]
        : [];
  const keepKey = keep.join(",");
  // While a chat is open it stays in the section it was opened in, also when it stops fitting its rule: one that needed the
  // user is seen as it opens, and would go from under the pointer. It goes where it fits once another opens, and when what
  // its agents do changes (`statuses`): one that starts to work goes to what is at work. `section` is null while the list is
  // asked where it is then. In every layout one that was opened in Done stays there, and any other isn't put
  // there while it is open: one that was unread is done as it is opened.
  const [openedIn, setOpenedIn] = useState<{ chat: string; statuses: string; section: string | null } | null>(null);
  const stays = !activeSessionId ? null : `${activeSessionId}\u0000${sectionsText ?? ""}`;
  const kept = stays === null ? KEPT_DONE : openedIn?.chat === stays ? (openedIn.section ?? undefined) : undefined;

  const open = new Map<string, number>();
  const branches = new Map<string, number>();
  const branchOpen: Array<readonly [string, string, number]> = [];
  if (narrowed) {
    open.set("*", FILTERED_PAGE);
    for (const [key, chosen] of chosenWhileNarrowed) if (!chosen) open.set(key, 0);
    for (const [key, count] of page.pages) if (isOpen(key) !== false) open.set(key, count);
  } else {
    open.set("*", 0);
    for (const key of sectionKeys) if (isOpen(key)) open.set(key, page.pages.get(key) ?? GROUP_FIRST);
    if (isOpen(DONE_GROUP)) open.set(DONE_GROUP, page.pages.get(DONE_GROUP) ?? DONE_FIRST);
    // A team project's group (`repo:…`) is asked for once opened; the server answers only the ones it has.
    for (const key of byProject ? groups.open : [])
      if (liveById.has(key) || key === WORKSPACE_GROUP || key.startsWith(TEAM_PROJECT_GROUP_PREFIX) || folders.byId.has(folderOfGroup(key) ?? "")) open.set(key, page.pages.get(key) ?? GROUP_FIRST);
    if (byBranch) {
      branches.set("*", BRANCHES_FIRST);
      for (const [key, count] of page.branches) if (groups.isOpen(key)) branches.set(key, count);
      for (const [key, count] of page.branchPages) {
        const [group, branch] = JSON.parse(key) as [string, string];
        if (groups.isOpen(group)) branchOpen.push([group, branch, count]);
      }
    }
  }
  // A chat that moved stays where it was put, and takes none of the chats a group shows out of it: the pages asked for grow
  // with it (`useListMoves`), while the list stays the same one. A closed group it was put in has its rows at hand then.
  const moves = useListMoves();
  const growth = moves.growth.get(pagingKey) ?? NO_GROWTH;
  const pagesByBranch = (group: string) => byBranch && group !== WORKSPACE_GROUP && group !== DONE_GROUP && folderOfGroup(group) === null;
  const atHand = !byProject || narrowed ? [] : moves.groups.filter((group) => !open.has(group)).map((group) => [group, page.pages.get(group) ?? GROUP_FIRST] as const);
  const openMoved = new Map([...open, ...atHand].map(([group, count]) => [group, count && !pagesByBranch(group) ? count + (growth.chats.get(group) ?? 0) : count]));
  const branchesMoved = new Map(branches);
  const branchOpenMoved: Array<readonly [string, string, number]> = [];
  if (byBranch) {
    for (const group of openMoved.keys()) if (page.branches.has(group) || growth.branches.has(group)) branchesMoved.set(group, (page.branches.get(group) ?? BRANCHES_FIRST) + (growth.branches.get(group) ?? 0));
    for (const key of new Set([...page.branchPages.keys(), ...growth.chats.keys()])) {
      const [group, branch] = key.startsWith("[") ? (JSON.parse(key) as [string, string]) : [];
      if (group !== undefined && openMoved.has(group)) branchOpenMoved.push([group, branch!, (page.branchPages.get(key) ?? GROUP_FIRST) + (growth.chats.get(key) ?? 0)]);
    }
  }
  const query = useSessionListQuery({
    open,
    byBranch,
    branches,
    branchOpen,
    moves: { moved: moves.moved, open: openMoved, branches: branchesMoved, branchOpen: branchOpenMoved },
    order: head.order,
    sections: sectionsText,
    kept,
    today,
    refreshMs,
    whose,
    filter: filterText,
    search,
    keep,
    include: pinnedSessionIds,
    within,
    view: pagingKey,
  });
  const data: ListAnswer | undefined = query.data?.status === 200 ? query.data.payload : undefined;
  if (data) teamsSeen.current = data.teams;
  // A chat it names is there, also one that wasn't for this user a while ago: a team's own, before they were back in the team.
  const listedAt = query.dataUpdatedAt;
  useEffect(() => {
    if (data) chatsListed(data.sessions.map((session) => session.id), listedAt);
  }, [data, listedAt]);

  // When a project was last active, which places it, comes with the rows: an archive that takes both away changes the list
  // once. A project the list's answer doesn't have yet goes by its own.
  const activity = useMemo(() => new Map(data?.groups.map((group) => [group.key, group.activeAt])), [data]);
  const activityOf = (project: ProjectSummary | OrderedTeamProject) => activity.get(project.id) ?? (isTeamProject(project) ? project.activeAt : project.updatedAt);
  const pinnedOrder = useSidebarOrder(
    sidebarOrderScope("pins"),
    pinnedItems.flatMap((item) => (item.type === "project" ? (liveById.get(item.id) ?? []) : [])),
    (project) => `project:${project.id}`,
    activityOf,
  );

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
    const listed = stableGroups.flatMap((group) => (group.kind === "repository" && group.repositoryKey ? [{ ...group, repositoryKey: group.repositoryKey }] : []));
    const names = teamProjectNames(liveProjects.map((project) => projectLabel(project.id)), listed);
    return listed.map((group): OrderedTeamProject => ({ kind: "team-project", id: group.key, repositoryKey: group.repositoryKey, label: names.get(group.repositoryKey)!, activeAt: group.activeAt }));
  }, [stableGroups, liveProjects, projectLabel]);
  // A team's own project that the user hid from their sidebar has no group in the list.
  const listedProjects = useMemo(() => liveProjects.filter((project) => !project.team || !data || stableGroups.some((group) => group.key === project.id)), [liveProjects, data, stableGroups]);
  // The user's projects and the team projects, by the folder they are in ("" for none), each folder's in one order: manual
  // positions, else the latest activity, the user's own for a project and their teammates' for a team project.
  const placedProjects = new Map<string, Array<ProjectSummary | OrderedTeamProject>>([["", []]]);
  for (const project of [...listedProjects.filter((project) => !pinnedProjectIds.has(project.id)), ...teamProjects]) {
    const folderId = folders.folderOfProject(project.id) ?? "";
    placedProjects.set(folderId, [...(placedProjects.get(folderId) ?? []), project]);
  }
  const projectOrder = useSidebarOrders<ProjectSummary | OrderedTeamProject>(
    [...placedProjects].map(([folderId, items]) => ({ scope: projectOrderScope(folderId || null), items })),
    (project) => project.id,
    activityOf,
  );
  const orderedProjects = new Map([...placedProjects.keys()].map((folderId) => [folderId, projectOrder.itemsOf(projectOrderScope(folderId || null))] as const));
  const teamProjectLabels = useMemo(() => new Map(teamProjects.map((project) => [project.id, project.label])), [teamProjects]);
  // A group's name by its key: a project's, or a team project's.
  const groupLabel = useCallback(
    (group: string | null) => {
      const repository = group === null ? null : teamProjectOfGroup(group);
      return repository === null ? projectLabel(group) : (teamProjectLabels.get(group!) ?? teamProjectName(repository));
    },
    [projectLabel, teamProjectLabels],
  );
  // What a row shows of its project where no project row stands above it; a member's own chats have none.
  const rowProjects = useMemo(
    () =>
      new Map<string, RowProject>([
        ...projects.map((project) => [project.id, { icon: icons.get(project.id)!, label: projectLabel(project.id) }] as const),
        ...teamProjects.flatMap((project) => (isTeamWorkspaceKey(project.repositoryKey) ? [] : [[project.id, { icon: teamProjectIcon(project), label: project.label }] as const])),
      ]),
    [projects, icons, projectLabel, teamProjects],
  );
  const projectOf = useCallback((group: string) => rowProjects.get(group), [rowProjects]);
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
    if (listedUnder?.sessionId === activeSessionId && listedUnder.filter === letInBy) return;
    if (ownById.has(activeSessionId)) setListedUnder({ filter: letInBy, sessionId: activeSessionId });
  }, [activeSessionId, settled, whoseTeam, filtered, keepsOpenChat, listedUnder, letInBy, ownById]);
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
  // The conversation it is in stands in one group, its folder's or its project's, whatever the open sub-agent works on.
  const activeMain = activeOwn ? (ancestorIds.flatMap((id) => ownById.get(id) ?? []).find((session) => !session.parentSessionId) ?? activeOwn) : undefined;
  const activeMate = activeTeamSessionId ? (ancestorIds.flatMap((id) => teammateById.get(id) ?? []).find((session) => session.folderId) ?? teammateById.get(activeTeamSessionId)) : undefined;
  // A teammate's session's group is the user's project for its repository or its team project, which the session's
  // info names also while that group is closed (its sessions aren't loaded then).
  const teamSessionInfo = useSharedSessionInfo(activeTeamSession?.team ?? "", activeTeamSession?.sessionId ?? "", !!activeTeamSession);
  const infoGroup = teamSessionInfo.data?.status === 200 ? (teamSessionInfo.data.payload.readerProjectId ?? teamProjectGroupKey(teamSessionInfo.data.payload.session.repositoryKey)) : undefined;
  const activeFolder = (activeMain ?? activeMate)?.folderId;
  const activeGroup = activeFolder
    ? folderGroupKey(activeFolder)
    : activeMain
      ? activeMain.target.type === "project"
        ? activeMain.target.projectId
        : WORKSPACE_GROUP
      : activeTeamSessionId
        ? (activeMate?.group ?? infoGroup)
        : undefined;
  // The section it is in, the inbox's Earlier too; none where it stands in its folder or project.
  const activeSection = (activeMain ?? activeMate)?.sectionId;
  const inDone = !!(activeMain ?? activeMate)?.inDone;
  const activeStatuses = activeMain ? conversationStatuses(activeMain, ownFamilies.descendantsOf(activeMain.id)) : "";
  useEffect(() => {
    if (stays === null || !settled || !activeMain) return;
    if (openedIn?.chat !== stays) setOpenedIn({ chat: stays, statuses: activeStatuses, section: inDone ? KEPT_DONE : (activeSection ?? REST_SECTION) });
    else if (openedIn.statuses !== activeStatuses) setOpenedIn({ chat: stays, statuses: activeStatuses, section: null });
  }, [stays, settled, activeMain, activeStatuses, activeSection, inDone, openedIn]);
  // Once no chat is open, the last one goes where it belongs: to Done, or to another section. Only another
  // answer says so (`kept`), and nothing else may ask for one.
  const lingers = !activeSessionId && ((sections !== null && openedIn !== null) || ownRows.some((row) => row.done && !row.inDone));
  useEffect(() => {
    if (!lingers) return;
    setOpenedIn(null);
    void refetchList();
  }, [lingers, refetchList]);
  const askWhere = useStableCallback(async (chat: string) => {
    const answer = await query.refetch({ cancelRefetch: true });
    const row = answer.data?.status === 200 ? answer.data.payload.sessions.find((session) => session.id === chat) : undefined;
    return row?.sectionId ?? REST_SECTION;
  });
  const asking = openedIn?.section === null && activeMain ? activeMain.id : undefined;
  useEffect(() => {
    if (!asking) return;
    let current = true;
    void askWhere(asking).then((section) => {
      if (current) setOpenedIn((opened) => opened && opened.section === null ? { ...opened, section } : opened);
    });
    return () => {
      current = false;
    };
  }, [asking, openedIn, askWhere]);
  useEffect(() => reportTeamProjects(teamProjects.filter((project) => !isTeamWorkspaceKey(project.repositoryKey))), [teamProjects]);
  // How many chats are in each section, for the page where they are changed.
  const sectionChats = sections && data && settled && !narrowed ? JSON.stringify(sectionKeys.map((key) => [key, data.groups.find((group) => group.key === key)?.total ?? 0])) : null;
  useEffect(() => {
    reportSectionChats(sectionChats && JSON.parse(sectionChats));
    return () => reportSectionChats(null);
  }, [sectionChats]);
  /** The group, with those it is in. */
  const activeGroups = activeGroup === undefined || activeGroup === WORKSPACE_GROUP ? activeGroup : groupsTo(folders, activeFolder ? { folderId: activeFolder } : { projectId: activeGroup }).join("\n");
  // The first groups with sessions, as the list shows them: open on a device that remembers none.
  const startOpen = groups.start;
  const firstGroups = [...pinnedOrder.items.map((project) => project.id), ...folders.childrenOf(null).map((folder) => folderGroupKey(folder.id)), WORKSPACE_GROUP, ...orderedProjects.get("")!.map((project) => project.id)]
    .filter((key) => stableGroups.some((group) => group.key === key && group.total > 0))
    .slice(0, FIRST_OPEN)
    .join("\n");
  useEffect(() => {
    if (settled && projectsKnown && !narrowed && byProject && firstGroups) startOpen(firstGroups.split("\n"));
  }, [settled, projectsKnown, narrowed, byProject, firstGroups, startOpen]);
  const revealed = useRef<string | undefined>(undefined);
  const revealKey = activeSessionId ?? activeTeamSessionId;
  useEffect(() => {
    if (!revealKey || !activeGroups || foldersPending || revealed.current === revealKey) return;
    revealed.current = revealKey;
    if (inDone) return;
    if (activeSection) closedSections.open(sectionGroupKey(activeSection));
    else groups.reveal(activeGroups.split("\n"));
  }, [revealKey, activeGroups, activeSection, inDone, foldersPending, groups, closedSections.open]);

  // While a page loads (a project just opened, an "n more"), the response shown is the previous one: the model puts
  // skeleton rows where what this request asks for will be. A filter's or a team's pages are a new list.
  // So it does in the group a chat just left, until the next one is known.
  const loading = (query.isPlaceholderData || data?.moving === true) && !narrowed;
  // While a new filter, grouping or order loads, the list stays as it was, with what its head says of it (`shown`), and
  // the head says that it loads once that takes a while.
  const answeredKey = useRef<string | null>(null);
  if (settled) answeredKey.current = pagingKey;
  const awaited = query.isPlaceholderData && answeredKey.current !== pagingKey;
  const late = useLasting(awaited, LATE_MS);
  const askedKey = JSON.stringify([[...openMoved], [...branchesMoved], branchOpenMoved]);
  const asked = useMemo<ListAsked>(
    () => ({
      group: (group) => openMoved.get(group) ?? openMoved.get("*") ?? 0,
      branch: (group, branch) => branchOpenMoved.find(([key, name]) => key === group && name === branch)?.[2] ?? openMoved.get(group) ?? openMoved.get("*") ?? 0,
      branches: (group) => branchesMoved.get(group) ?? branchesMoved.get("*") ?? 0,
    }),
    // The maps are new every render; what they hold says what changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [askedKey],
  );

  const built = useMemo(
    () =>
      stableData && !projectsPending
        ? buildListModel({
            data: stableData,
            grouping: head.grouping,
            sections,
            order: head.order,
            filter,
            words,
            team: whoseTeamName,
            folders,
            within,
            projects: orderedProjects,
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
            hasTodo,
            projectOf,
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
    [stableData, projectsPending, head.grouping, JSON.stringify(sections), head.order, filter, words, whoseTeamName, folders, within, [...orderedProjects].map(([folderId, items]) => [folderId, ...items.map((project) => project.id)].join()).join("\n"), pinnedOrder.items.map((project) => project.id).join(), pinnedSessionIds.join(), projects.length, isOpen, groupStep, subagentGroups, ownFacts, teammateFacts, activePath, attention.isUnseen, hasTodo, projectOf, ownFamilies, teammateFamilies, ownById, teammateById, loading, asked],
  );
  const shown = useRef<Shown>({ model: null, words: null, nothing: null, looked: "", marked: NO_WORDS, listsUnseen: false });
  if (!awaited) {
    const looked = head.search.trim();
    shown.current = {
      model: built,
      words: built?.narrowed ? narrowedWords(built.narrowed) : built && data && whose === "mine" ? `Your ${countChats(data.counts.scope)}` : null,
      nothing:
        built?.empty === "no-team-sessions"
          ? `No chats from others in ${whoseTeamName}.`
          : built?.empty === "no-match"
            ? searching
              ? filtered
                ? `No chat matches “${looked}” with these filters.`
                : `No chat or project matches “${looked}”.`
              : "No chat matches these filters."
            : built?.empty === "no-section"
              ? "No chat fits your sections."
              : null,
      looked: searching ? looked : "",
      marked: words,
      listsUnseen: head.statuses.includes("unseen"),
    };
  }
  const { model, marked } = shown.current;

  // What the rows read of their branches: one object per listed branch, the same while it is unchanged.
  const factsByKey = useMemo(() => new Map(listedBranches.map((branch) => [`${branch.projectId}\u0000${branch.branchName}`, factsOf(branch)])), [listedBranches]);
  const branchFacts = useCallback((projectId: string, branchName: string): BranchFacts => factsByKey.get(`${projectId}\u0000${branchName}`) ?? NO_FACTS, [factsByKey]);
  const repositoryKeys = useMemo(() => new Map(stableGroups.flatMap((group) => (group.projectId ? [[group.projectId, group.repositoryKey] as const] : []))), [stableGroups]);
  const slugs = useMemo(() => new Map(projects.map((project) => [project.id, project.slug])), [projects]);

  const preview = useListPreview({ shown: model?.shownOwnRoots ?? [], sessions: ownRows, ready: settled, activeSessionId: left ? undefined : activeSessionId });
  const openPreview = useStableCallback(preview.open);

  const surface = useRef<HTMLDivElement>(null);
  useNearRows(surface, model);
  // The field that finds chats and projects by name, over the list: `/` leads to it, Down from it into the tree.
  const field = useRef<HTMLInputElement>(null);
  const tree = useRef<HTMLDivElement>(null);
  const treeId = useId();
  useFindKey(field, finds);
  // Enter in it opens the first chat found, or goes to the row of a folder or project found by its name, once the list is of
  // what is typed.
  const entered = useRef(false);
  const openFirst = () => {
    if (awaited || !entered.current) return;
    entered.current = false;
    const first = searching ? model?.rows.find((row) => row.kind === "session" || data?.groups.some((group) => group.found === "name" && group.key === groupOfRow(row))) : undefined;
    const row = first && tree.current?.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(first.key)}"]`);
    if (first?.kind === "session") row?.querySelector("a")?.click();
    else row?.focus();
  };
  useEffect(openFirst);
  const onTyped = useCallback(() => {
    entered.current = false;
  }, []);
  const onEnter = useStableCallback((name: string) => {
    entered.current = true;
    if (name === head.search) openFirst();
    else onHeadChange({ search: name });
  });
  // Another filter, grouping or order is another list, which starts at its top; without the filter again, the whole
  // list is where it was.
  const scrolled = useRef(0);
  const viewed = useRef({ key: pagingKey, narrowed });
  const whole = useRef({ key: pagingKey, top: 0 });
  useLayoutEffect(() => {
    const before = viewed.current;
    if (awaited || before.key === pagingKey) return;
    if (!before.narrowed) whole.current = { key: before.key, top: scrolled.current };
    viewed.current = { key: pagingKey, narrowed };
    surface.current?.scrollTo({ top: whole.current.key === pagingKey ? whole.current.top : 0 });
  }, [awaited, pagingKey, narrowed]);

  // The list's one tab stop: the row the keyboard was last on, else the open session's, else the first.
  const rowByKey = useMemo(() => new Map((model?.rows ?? []).map((row) => [row.key, row])), [model]);
  const rowKeys = useMemo(() => (model?.rows ?? []).flatMap((row) => (isTreeRow(row) ? [row.key] : [])), [model]);
  // A branch's heading is the open one while its page or a view of it (Code, Git, Shell, Settings) shows; a chat on the
  // branch marks its own row instead. A team's page of a branch is at `…/<repository key>/tree/<branch>`.
  const branchShown = (row: RowEntry) =>
    row.kind === "branch" && (row.team ? params._splat === `${row.team.repositoryKey}/tree/${row.branchName}` : params.projectId === row.projectId && params.branchName === row.branchName && !params.sessionId);
  const activeKey = model?.rows.find((row) => (row.kind === "session" && (row.session.id === activeSessionId || row.session.id === activeTeamSessionId)) || branchShown(row))?.key;
  const keyboard = useRowsKeyboard(rowKeys, activeKey);
  const tabStopKey = keyboard.tabStopKey;
  // A row that leaves its place, put in a folder or deleted, leaves the keyboard to the row now there.
  const placedRows = useMemo(
    () => (model?.rows ?? []).flatMap((row): PlacedRow[] => (!isTreeRow(row) ? [] : [{ key: row.key, parentKey: "parentKey" in row ? row.parentKey : undefined, chat: row.kind === "session" ? row.session.id : undefined }])),
    [model],
  );
  const place = useKeyboardPlace({ surface, rows: placedRows, view: pagingKey, listed: (chat) => ownById.has(chat) || teammateById.has(chat), onPlace: keyboard.onRowFocus });
  const setFocusedKey = useStableCallback((key: string) => {
    place.onRow(key);
    keyboard.onRowFocus(key);
  });
  // Several chats chosen together, on a desktop.
  const chatRows = useMemo(() => (model?.rows ?? []).flatMap((row) => chatOf(row) ?? []), [model]);
  const mainRow = (key: string) => {
    let row = rowByKey.get(key);
    while (row?.kind === "session" && row.nested) row = rowByKey.get(row.parentKey ?? "");
    return row?.key;
  };
  const selection = useListSelection({ rows: chatRows, mainRow, enabled: !phone, openId: activeSessionId ?? activeTeamSessionId, openPath: activePath, view: pagingKey });
  const chosen = useMemo(() => ({ chats: selection.chats, clear: selection.clear }), [selection.chats, selection.clear]);

  // A chevron opens or closes one level (Alt-click: every level under it), the mark the way to every sub-agent at work
  // under it; the session's facts are its subtree's, read as the reader acts.
  const familiesOf = (session: ListSession) => (session.kind === "own" ? ownFamilies : teammateFamilies) as SessionFamilies<ListSession>;
  const toggleSubagents = useStableCallback((session: ListSession, open: boolean, deep: boolean) =>
    subagentGroups.setGroups(deep ? groupsUnder(familyFacts(familiesOf(session), session), session.id) : [session.id], !open),
  );
  const openWork = useStableCallback((session: ListSession) => subagentGroups.setGroups(groupsToWork(familyFacts(familiesOf(session), session), session.id), true));
  const showMore = subagentGroups.showMore;
  // The whole value, for a row's open menu and its Details; rows read their props and the list's actions instead.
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
      tabStopKey,
      onRowFocus: setFocusedKey,
      teams,
      repositoryKey: (projectId) => repositoryKeys.get(projectId) ?? null,
      chosen,
      choose: selection.choose,
      archiveChosen: selection.archive,
      moveChosenDone: selection.moveDone,
    }),
    [chosen, selection.choose, selection.archive, selection.moveDone, activeSessionId, activeTeamSessionId, groupLabel, slugs, ownFamilies, teammateFamilies, branchFacts, toggleSubagents, openWork, showMore, openPreview, preview.disabled, tabStopKey, setFocusedKey, teams, repositoryKeys],
  );

  // "n more": the page it names grows, from the page the list has now.
  const more = useStableCallback((target: PageTarget) => {
    // The list keeps one view's pages: another one's go with this.
    if (paging.key !== pagingKey) growOnly(pagingKey);
    setPaging((previous) => {
      const current = previous.key === pagingKey ? previous : freshPaging(pagingKey);
      switch (target.kind) {
        case "group": {
          // A folder or project found by its name has the pages it has without one.
          const [first, step] = searching && data?.groups.some((group) => group.key === target.group && group.found) ? [GROUP_FIRST, GROUP_MORE] : target.group === DONE_GROUP && !narrowed ? [DONE_FIRST, DONE_MORE] : [groupPage, groupStep];
          return { ...current, pages: new Map(current.pages).set(target.group, (current.pages.get(target.group) ?? first) + step) };
        }
        case "branch": {
          const key = branchPageKey(target.group, target.branch);
          return { ...current, branchPages: new Map(current.branchPages).set(key, (current.branchPages.get(key) ?? GROUP_FIRST) + GROUP_MORE) };
        }
        case "branches":
          return { ...current, branches: new Map(current.branches).set(target.group, (current.branches.get(target.group) ?? BRANCHES_FIRST) + BRANCHES_MORE) };
      }
    });
  });
  const startChat = useStableCallback((place: StartPlace) => {
    if ("folder" in place) chooseNewChatFolder(place.folder);
    else chooseNewChatSelection({ projectId: place.projectId, branchName: "" });
    navigate({ to: APP_ROUTE_PATHS.newChat });
  });
  // Show only this folder, which opens, or the whole list again.
  const showOnly = useStableCallback((folderId: string | null) => {
    if (folderId !== null) groups.reveal([folderGroupKey(folderId)]);
    onHeadChange({ folder: folderId });
  });
  // While a filter or a team narrows the list, rows stand where their matches are; without folders and projects there is
  // nowhere to go.
  const mayMove = (_row: RowEntry) => !narrowed && byProject;
  const drag = useListDrag({
    rowByKey,
    mayMove,
    tree: folders,
    projectLabel,
    placeProject: projectOrder.place,
    placePin: (id, target) => pinnedOrder.place(id, sidebarOrderScope("pins"), target),
    openGroup: (group) => groups.reveal([group]),
    chosen: selection.chats,
    onMoved: selection.clear,
  });
  useHoldDrag(surface, phone && !narrowed, drag.hold);
  // A folder just created shows: what it is in opens, and the list scrolls to it once it has its row. Grouped without
  // project rows, or narrowed, the list has none for an empty folder: a toast says that it is there.
  const awaitedRow = useRef<string | null>(null);
  useListReveal(({ groups: keys, rowKey, made }) => {
    groups.reveal(keys);
    if (made && (narrowed || !byProject)) {
      const show = () => {
        onHeadChange({ ...NOTHING_NARROWS, ...(byProject ? {} : { grouping: "project" as const }) });
        revealInList({ groups: keys, rowKey });
      };
      toast(`${made.name} created`, { actions: [{ label: "Show", onClick: show }] });
      return;
    }
    if (within !== null && !keys.some((key) => folders.within(within).some((folder) => folderGroupKey(folder.id) === key))) onHeadChange({ folder: null });
    awaitedRow.current = rowKey;
  });
  useEffect(() => {
    const element = awaitedRow.current === null ? null : surface.current?.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(awaitedRow.current)}"]`);
    if (!element) return;
    awaitedRow.current = null;
    scrollIntoScroller(element, "nearest");
  }, [model]);
  // The project whose page shows (its Branches, its Settings): its row is marked.
  const currentProject = projectOfPath(pathname);
  // The browser's own drags are a mouse's; on a phone a finger holds a row first (hold-drag.ts).
  const draggable = (row: RowEntry) => !phone && mayMove(row);
  const renderRow = (row: RowEntry, index: number) => {
    const tabStop = tabStopKey === row.key;
    const previous = model?.rows[index - 1];
    // A group stands apart from an open group's rows above it, half as far inside a folder or a project, whose first
    // group follows its row; closed groups stack as one list, as do the rows under a caption. New project and Search
    // messages stand apart from whatever is above them.
    const closedAbove = (previous?.kind === "folder" || previous?.kind === "project" || previous?.kind === "team-project" || previous?.kind === "workspace") && !previous.open;
    const inside = "parentKey" in row && row.parentKey !== undefined;
    const spaced = previous && previous.kind !== "caption" && !(inside && previous.key === row.parentKey) && (row.kind === "new-project" || row.kind === "search-messages" || !closedAbove) ? (inside ? "mt-1" : "mt-2") : undefined;
    switch (row.kind) {
      case "caption":
        return (
          <ListCaption key={row.key} count={row.count} className="pl-0.5">
            {row.text}
          </ListCaption>
        );
      case "section":
        return <SectionRow key={row.key} rowKey={row.key} id={sectionOfGroup(row.group) ?? ""} own={head.grouping === "own" && row.group !== DONE_GROUP} groupKey={row.group} tabStop={tabStop} name={row.name} open={row.open} onToggle={toggleGroup} count={row.count} hides={row.hides} className={spaced} />;
      case "folder":
        return (
          <FolderRow
            key={row.key}
            rowKey={row.key}
            parentKey={row.parentKey}
            groupKey={folderGroupKey(row.folder.id)}
            tabStop={tabStop}
            folder={row.folder}
            marked={marked}
            color={row.color}
            open={row.open}
            count={row.count}
            own={row.own}
            projects={row.projects}
            hides={row.hides}
            elsewhere={row.elsewhere}
            level={row.level}
            only={within === row.folder.id}
            onToggle={toggleGroup}
            onOnly={showOnly}
            draggable={draggable(row)}
            className={spaced}
          />
        );
      case "project":
        return (
          <ProjectRow
            key={row.key}
            rowKey={row.key}
            parentKey={row.parentKey}
            level={row.level}
            count={row.count}
            hides={row.hides}
            elsewhere={row.elsewhere}
            draggable={draggable(row)}
            tabStop={tabStop}
            project={row.project}
            icon={icons.get(row.project.id)!}
            label={projectLabel(row.project.id)}
            marked={marked}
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
            parentKey={row.parentKey}
            level={row.level}
            draggable={draggable(row)}
            tabStop={tabStop}
            project={row.project}
            marked={marked}
            open={row.open}
            onToggle={toggleGroup}
            group={row.group}
            reorder={narrowed ? undefined : projectOrder.controls(row.project.id)}
            teams={teams}
            className={spaced}
          />
        );
      case "workspace":
        return <WorkspaceRow key={row.key} rowKey={row.key} tabStop={tabStop} open={row.open} onToggle={toggleGroup} count={row.count} hides={row.hides} elsewhere={row.elsewhere} className={spaced} />;
      case "session": {
        const session = row.session;
        const own = session.kind === "own";
        const place = own ? (session.target.type === "project" ? session.target : null) : null;
        const facts = place ? branchFacts(place.projectId, place.branchName) : null;
        const active = own ? session.id === activeSessionId : session.id === activeTeamSessionId;
        const at = head.order === "created" ? session.createdAt : sessionActiveAt(session);
        // A folder's and a project's own chats follow the groups in it: apart from an open one's rows, as a group would.
        const apart = !row.nested && row.context !== "branch" && inside && !!previous && previous.key !== row.parentKey && !previous.key.startsWith(`${row.parentKey}/`) && !closedAbove;
        return (
          <SessionRowView
            key={row.key}
            session={session}
            // A sub-agent isn't looked for by its name.
            marked={row.nested ? NO_WORDS : marked}
            level={row.level}
            apart={apart}
            context={row.context}
            project={row.project}
            age={row.nested ? "" : rowAge(at, now)}
            ageWords={row.nested ? undefined : rowAgeWords(at, now, head.order === "created" ? "created" : "active")}
            nested={row.nested}
            tree={row.tree}
            work={row.work}
            gitNew={row.gitNew}
            rowKey={row.key}
            parentKey={row.parentKey}
            draggable={draggable(row) && !row.nested && !session.parentSessionId}
            active={active}
            onScreen={active && !left}
            unseen={own && !session.parentSessionId && attention.isUnseen(session.id)}
            tabStop={tabStop}
            chosen={!row.nested && selection.ids.has(session.id) ? selection.ids.size : 0}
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
            level={row.level}
            tabStop={tabStop}
            projectId={row.projectId}
            branchName={row.branchName}
            href={row.team ? teamBranchPath(row.team.slug, row.team.repositoryKey, row.branchName) : branchPageHref(row.projectId, row.branchName)}
            current={branchShown(row)}
            own={row.own}
            facts={facts}
            branch={branchRowOf(row.branchName, facts)}
          />
        );
      }
      case "more":
        return <MoreRow key={row.key} rowKey={row.key} parentKey={row.parentKey} level={row.level} tabStop={tabStop} onFocusRow={setFocusedKey} page={row.page} count={row.count} remaining={row.remaining} onMore={more} />;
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
      case "elsewhere":
        return <ElsewhereRow key={row.key} level={row.level} text={row.text} />;
      case "start-chat":
        return (
          <StartChatRow
            key={row.key}
            rowKey={row.key}
            parentKey={row.parentKey}
            level={row.level}
            tabStop={tabStop}
            onFocusRow={setFocusedKey}
            place={row.place}
            label={"folder" in row.place ? row.place.folder.name : projectLabel(row.place.projectId)}
            onStart={startChat}
          />
        );
      case "new-project":
        // New project stands apart from the last group, as the groups do from each other.
        return <NewProjectRow key={row.key} rowKey={row.key} tabStop={tabStop} onFocusRow={setFocusedKey} button={row.button} className={row.button ? undefined : spaced} />;
      case "search-messages":
        return <SearchMessagesRow key={row.key} rowKey={row.key} tabStop={tabStop} onFocusRow={setFocusedKey} looked={shown.current.looked} className={spaced} />;
    }
  };

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col">
        <ChatsHead
          phone={phone}
          head={head}
          onChange={onHeadChange}
          onClear={() => onHeadChange(NOTHING_NARROWS)}
          teams={data?.teams ?? []}
          filtersOn={filtersOn}
          error={written.error}
          find={{ field, list: tree, listId: treeId, onTyped, onEnter }}
          shown={shown.current.words}
          loading={late}
          unseen={
            shown.current.listsUnseen && attention.count > 0
              ? { count: attention.count, narrowed: searching || filtersOn > (head.statuses.includes("unseen") ? 1 : 0), pending: attention.markAllPending, onMarkAll: () => attention.markAllSeen() }
              : null
          }
          chosen={selection.chats.length ? <ChosenBar chosen={chosen} /> : null}
        />
        {/* The scrollbar's thumb keeps one colour: one set on hover would restyle every row, as its custom property is inherited. */}
        <div
          ref={surface}
          data-list-surface
          onScroll={(event) => {
            scrolled.current = event.currentTarget.scrollTop;
          }}
          className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-1 pb-[max(0.625rem,env(safe-area-inset-bottom))] max-md:overflow-x-hidden max-md:pb-20 [--row-menu:0px] touch:[--row-menu:30px] scrollbar-thin scrollbar-track-transparent scrollbar-thumb-muted-foreground/20"
        >
          {!model && !query.isError ? (
            // The first answer: rows in the shape of the list's (projects, or sessions without project rows).
            <div role="status" aria-label="Loading chats">
              {sections ? <SkeletonRows count={12} level={1} /> : <SkeletonRows count={12} shape="project" />}
            </div>
          ) : null}
          {!data && query.isError ? (
            <div className="p-4 text-sm" role="alert">
              Could not load your chats.{" "}
              <Button variant="ghost" size="sm" onClick={() => void query.refetch()}>
                Retry
              </Button>
            </div>
          ) : null}
          {shown.current.nothing ? (
            <div className="px-2 py-3 text-xs text-muted-foreground" role="status">
              {shown.current.nothing}
            </div>
          ) : null}
          {model?.empty === "no-sessions" && projects.length > 0 ? (
            emptyCauses.archived || emptyCauses.hidden ? (
              // Nothing shows, but the user has sessions: say where they are rather than "No chats yet".
              <div className="px-2 py-3 text-xs text-muted-foreground" role="status">
                <p className="text-foreground">No chats to show</p>
                {emptyCauses.archived ? (
                  <p className="mt-1">
                    Your archived chats are under{" "}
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
                {emptyCauses.hidden ? <p className="mt-1">The team projects you hid from your sidebar show their chats on their team page.</p> : null}
              </div>
            ) : (
              <p className="px-2 py-3 text-xs text-muted-foreground">{whose === "mine" ? "You have no chats yet." : "No chats yet. Start one with New chat."}</p>
            )
          ) : null}
          {model?.empty === "no-sessions" && projects.length === 0 ? (
            <div className="px-2 pt-4 pb-1 text-center">
              <p className="text-sm text-muted-foreground">No projects yet</p>
              {emptyCauses.hidden ? <p className="mt-1 text-xs text-muted-foreground">The team projects you hid from your sidebar show their chats on their team page.</p> : null}
            </div>
          ) : null}
          <ListRowsProvider value={rowsContext}>
            {/* While a new filter or page loads, the previous one's rows show: the tree is busy, and dimmed once it is late. */}
            <div
              ref={tree}
              id={treeId}
              role="tree"
              aria-label="Chats"
              aria-multiselectable={!phone || undefined}
              aria-busy={query.isPlaceholderData ? true : undefined}
              onKeyDown={(event) => {
                if (upToField(event, field, tree)) return;
                selection.onKeyDown(event);
                keyboard.onKeyDown(event);
              }}
              // Shift and a click choose rows, not the page's text, and leave the focus where it is.
              onMouseDown={(event) => {
                if (event.shiftKey && !phone && (event.target as HTMLElement).closest("[data-list-row]")) event.preventDefault();
              }}
              {...drag.handlers}
              {...place.handlers}
              className={cn("session-list-rows", late && "opacity-50 transition-opacity")}
            >
              {model?.rows.map(renderRow)}
            </div>
          </ListRowsProvider>
        </div>
      </div>
      {phone ? <ChatSwipe list={surface} rows={rowByKey} families={ownFamilies} /> : null}
      {preview.element}
    </>
  );
}

/** What the list shows, and says of itself, as its last answer to what narrows and lays it out has it. */
type Shown = {
  model: ListModel | null;
  /** How much of all it is, while something narrows it. */
  words: string | null;
  /** Why it has no rows. */
  nothing: string | null;
  /** The name looked for, as typed, and its words, which the rows mark. */
  looked: string;
  marked: readonly string[];
  /** It is of what is unseen. */
  listsUnseen: boolean;
};

/** "3 of 120 chats"; of a team in Whose alone, "12 chats from Acme"; of one folder alone, "12 chats in Launch week". */
const narrowedWords = (narrowed: NonNullable<ListModel["narrowed"]>): string =>
  narrowed.kind === "filter"
    ? `${narrowed.shown.toLocaleString()} of ${countChats(narrowed.total)}`
    : `${countChats(narrowed.shown)} ${narrowed.kind === "team" ? `from ${narrowed.team}` : `in ${narrowed.folder}`}`;

type StartPlace = { projectId: string } | { folder: SidebarFolder };

const samePage = (left: PageTarget, right: PageTarget) =>
  left.kind === right.kind && left.group === right.group && (left.kind !== "branch" || left.branch === (right as { branch: string }).branch);

/** "n more": a group's next ten, a branch heading's next ten, a project's next ten branches, or the list's next
 * fifty. */
const MoreRow = memo(
  function MoreRow({
    rowKey,
    parentKey,
    level,
    tabStop,
    onFocusRow,
    page,
    count,
    remaining,
    onMore,
  }: {
    rowKey: string;
    parentKey?: string;
    level: number;
    tabStop: boolean;
    onFocusRow: (key: string) => void;
    page: PageTarget;
    count: number;
    remaining: number;
    onMore: (page: PageTarget) => void;
  }) {
    // What a row of branches counts: "3 more branches" (a heading's own "n more" counts conversations).
    const headings = page.kind === "branches" ? (count === 1 ? "branch" : "branches") : null;
    return (
      <QuietRow
        rowKey={rowKey}
        parentKey={parentKey}
        tabStop={tabStop}
        onFocusRow={onFocusRow}
        level={level}
        height="more"
        label={headings ? `Show ${count} more ${headings} of the ${remaining} not shown` : `Show ${count} more of the ${remaining} not shown`}
        onActivate={() => onMore(page)}
      >
        {headings ? `${count} more ${headings}` : `${count} more`}
      </QuietRow>
    );
  },
  (left, right) =>
    left.rowKey === right.rowKey &&
    left.parentKey === right.parentKey &&
    left.level === right.level &&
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
  level,
  tabStop,
  onFocusRow,
  place,
  label,
  onStart,
}: {
  rowKey: string;
  parentKey: string;
  level: number;
  tabStop: boolean;
  onFocusRow: (key: string) => void;
  place: StartPlace;
  /** What the project or the folder is called. */
  label: string;
  onStart: (place: StartPlace) => void;
}) {
  return (
    <QuietRow
      rowKey={rowKey}
      parentKey={parentKey}
      tabStop={tabStop}
      onFocusRow={onFocusRow}
      level={level}
      icon={<Plus className={cn(ROW_ICON, TONE.dim)} aria-hidden="true" />}
      label={`Start a new chat in ${label}`}
      onActivate={() => onStart(place)}
    >
      Start a new chat
    </QuietRow>
  );
});

export type { OwnListSession };
