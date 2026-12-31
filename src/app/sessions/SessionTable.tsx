/**
 * The session table: a project's Chats page (`projectId`) and
 * All chats. Every session is a row, filed under its own project, as a tree: a sub-agent's row under the row of the
 * session that started it, where that session is in the table's scope. Three views:
 *
 * - **Table** (SessionTableRow.tsx): every column, sub-agents' rows indented under their parents'; a column's header
 *   orders the table by it, again the other way. Its kind switch shows All (the tree) or Sub-agents (every sub-agent,
 *   a flat list).
 * - **Tree** (TreeView.tsx): an outline without columns, each row saying only what is new about it; its order is a
 *   menu. A phone shows only the Tree, sized for a thumb, with its own toolbar and select mode.
 * - **Timeline** (TimelineView.tsx, desktop only): the Tree's rows beside a time axis, each session's runs and waits as
 *   a bar; pointing at one shows what started it or what it waited for (TimelineEvents.tsx), a click shows it in the
 *   session's chat.
 *
 * A row says what it is in its cells, so its menu has no Details (the sidebar's, SessionDetails.tsx).
 *
 * - **Toolbar**: the page's heading, where the page gives one (`heading`: All chats' stands first in the row on a
 *   desktop and on a line of its own above the search on a phone); the search (each word found in a session's name,
 *   its branch or, on All chats, its project); Unseen, Asking and Running with the scope's counts, the
 *   list's quick filters, which put their chips on (Asking and Running as values of one Status chip) or take them
 *   off; the view; the Table's kind; Whose (for someone in a team); the order (Tree, Timeline); Filter; the
 *   timeline's range; and how many there are, or match.
 * - **Filters** (FilterBar.tsx): chips, "A or C or D", with the switch between all (and) and any (or) after them.
 *   While a search or a filter is on, the tree holds the matches and the sessions above them (context rows, dimmed,
 *   without a checkbox), every group with matches open by itself; the groups the user opened come back after.
 * - **Groups** (table-tree.ts): closed until opened; the device remembers the ones opened (table-state.ts). A chevron
 *   or a sub-agents' count opens or closes its group; Alt-click every level under it too. A group lists its first
 *   rows and "Show n more". A group opened since the page was read is read alone (`useTableGroups`), at once.
 * - **Selection**: the user's own rows that match have a checkbox (Shift checks a range of the rows shown, the
 *   header's checks every own match shown); the bar under the table marks them seen or unread, or
 *   deletes them. A deleted session's sub-agents become chats of their own.
 * - Its page's address can be a link to it (table-link.ts): what it shows in `getSessionTable`'s parameters, applied
 *   and then taken out of the address, by its own page's table only. The sub-agents menus link a session with its
 *   sub-agents here.
 *
 * Fifty top-level rows at a time, "Show 50 more" for more. Live: the change feed refreshes the queries
 * (table-data.ts); nothing polls. The page's state is remembered on the device (table-state.ts), the search and the
 * selection are not.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Archive, ArchiveRestore, CheckCheck, ChevronsDownUp, ChevronsUpDown, Eye, EyeOff, FolderInput, Loader2, SquareCheck, Trash2, Undo2, X } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import {
  DataTableCheckbox,
  DataTableFrame,
  DataTableHeaderCell,
  DataTableHeaderRow,
  DataTableSelectionBar,
  DataTableSortHeader,
  useTableSelection,
} from "@/components/ui/data-table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useHeld } from "@/hooks/use-held";
import { useProjects } from "@/app/branch/use-branch-data";
import { useSessionArchive } from "@/app/archive/session-archive";
import { ChatsFolderMenu } from "@/app/folders/MoveToFolder";
import { useChatAttention } from "@/app/components/chat-attention";
import { deleteChatsInOrder } from "@/app/components/delete-chats";
import { useSidebarPins } from "@/app/components/sidebar-pins";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { countChats, countChatsAndSubagents, countSubagents, countTogether, deleteLabel, deleteTitle } from "@/app/chat-counts";
import { MarkAllSeenLine, QuickChips, WhoseMenu } from "@/app/sidebar/ListHead";
import { allDone, moveOrBringBack } from "@/app/todos/done-chats";
import type { QuickFilter } from "@/app/sidebar/head-state";
import { sessionDisplayName, sessionPlace } from "@/app/sidebar/list-data";
import { useStableById, useStableCallback } from "@/app/sidebar/list-stability";
import { projectIcons } from "@/app/sidebar/project-icons";
import { projectLabels } from "@/app/sidebar/project-names";
import { SessionRowsProvider, type BranchFacts, type RowsContext } from "@/app/sidebar/rows-context";
import { useRowsKeyboard } from "@/app/sidebar/tree-keyboard";
import { useMinute } from "@/app/team-list/TeamList";
import { addressWith, replaceAddress, usePageLocation } from "@/app/replace-address";
import {
  formatSessionTableOpen,
  SESSION_TABLE_FIRST_DIRECTION,
  SESSION_TABLE_GROUP_MORE,
  SESSION_TABLE_GROUP_PAGE,
  SESSION_TABLE_MAX_CONDITIONS,
  SESSION_TABLE_ROWS_MAX,
  sessionTableSearchWords,
  type SessionTableKind,
  type SessionTableSort,
  type SessionTableView,
} from "../../../shared/session-table";
import { AddFilter, FilterChips, type FilterContext } from "./FilterBar";
import { COLUMN, SessionTableRow, TableGuides, TABLE_INDENT } from "./SessionTableRow";
import { KindSwitch, RangeSwitch, SearchField, SortMenu, SortSheetControl, ViewSwitch } from "./table-controls";
import { fetchDeepGroup, fetchDeepPage, useSessionTableQuery, useTableGroups, useTableRuns, type SessionTableScope } from "./table-data";
import { readTableLink, TABLE_LINK_PARAMS } from "./table-link";
import { newChipId, tableFilter, tableFilterText, useTableState, withGroups, withTableLink, type ChipCondition } from "./table-state";
import { rowKeyOf, tableLines, tableStore, type TableLine, type TableRow } from "./table-tree";
import { TimelineEventCard, useTimelineEventHost } from "./TimelineEvents";
import { TIMELINE_LEFT, TimelineAxis, TimelineGrid, TimelineQuietLine, TimelineRow, timelineEventId, timelineWindow, useTimelineScale, type SessionRuns } from "./TimelineView";
import { PHONE_CAP, PHONE_STEP, PhoneTreeRow, TREE_STEP, TreeMoreLine, TreeRowView, TreeSkeletonLine } from "./TreeView";

/** How many top-level rows the table lists at first, and how many more each "Show more" adds. */
const PAGE = 50;
const NO_FACTS: BranchFacts = { sessions: null, busy: 0, archiving: false, state: null };
const EMPTY_PAGES: ReadonlyMap<string, number> = new Map();
const EMPTY_IDS: ReadonlySet<string> = new Set();
/** A group read alone: its row, how many of its rows it lists, when the page it was missing from had been read
 * (`pageAt`), and whether it was opened at every level (Alt-click), which keeps it read until its groups open. */
type GroupRequest = { key: string; count: number; pageAt: number; deep?: boolean };
const NO_REQUESTS: ReadonlyArray<GroupRequest> = [];
/** The keys of the rows whose groups are open. */
const openRows = (lines: readonly TableLine[]) => lines.flatMap((line) => (line.type === "row" && line.open ? [line.key] : []));

/** A plain column's header. */
function Header({ children, className }: { children?: ReactNode; className: string }) {
  return (
    <div role="columnheader" className={className}>
      {children}
    </div>
  );
}

/** Expand all or Collapse all: every group of the rows loaded. */
function ExpandAllButton({ expanded, onExpand, onCollapse, label = false }: { expanded: boolean; onExpand: () => void; onCollapse: () => void; label?: boolean }) {
  const Icon = expanded ? ChevronsDownUp : ChevronsUpDown;
  const words = expanded ? "Collapse all" : "Expand all";
  return (
    <button
      type="button"
      onClick={expanded ? onCollapse : onExpand}
      title={`${words}: every group of the rows loaded`}
      aria-label={words}
      className={cn(
        "inline-flex h-[18px] shrink-0 cursor-pointer items-center justify-center gap-1 rounded-[4px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        label ? "px-1 text-[11px] font-medium normal-case tracking-normal" : "ml-1.5 w-[18px] border border-border",
      )}
    >
      <Icon className="size-3" aria-hidden="true" />
      {label ? words : null}
    </button>
  );
}

/** A group's "Show n more" and a row on its way, in the Table: at their rows' level, on the guide lines. "Show n more"
 * is a row of the treegrid at its rows' level, which Up and Down reach and Enter follows. */
function TableQuietRow({ line, onMore }: { line: Extract<TableLine, { type: "more" | "skeleton" }>; onMore: (key: string) => void }) {
  const more = line.type === "more";
  return (
    <div
      role="row"
      aria-hidden={more ? undefined : true}
      aria-level={more ? line.depth + 1 : undefined}
      tabIndex={more ? -1 : undefined}
      data-list-row={more ? "" : undefined}
      data-row-key={more ? line.key : undefined}
      data-parent-key={more ? line.parentKey : undefined}
      onKeyDown={(event) => {
        if (more && event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onMore(line.parentKey);
        }
      }}
      className="flex min-h-[30px] items-center gap-2.5 border-t border-border/50 px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60"
    >
      <div role="gridcell" className={COLUMN.select} />
      <div role="gridcell" className={cn(COLUMN.name, "relative gap-0 self-stretch")}>
        <TableGuides depth={line.depth} />
        <span aria-hidden="true" className="shrink-0" style={{ width: line.depth * TABLE_INDENT + 20 }} />
        {line.type === "more" ? (
          <button type="button" tabIndex={-1} onClick={() => onMore(line.parentKey)} className="relative z-[1] inline-flex cursor-pointer items-center gap-1 rounded px-1 text-[11.5px] text-slate-600 hover:bg-muted hover:text-foreground dark:text-slate-300">
            Show {Math.min(line.remaining, SESSION_TABLE_GROUP_MORE)} more
            {line.remaining > SESSION_TABLE_GROUP_MORE ? <span className="text-muted-foreground">of {line.remaining.toLocaleString()}</span> : null}
          </button>
        ) : (
          <span className="h-2.5 w-48 max-w-[60%] rounded-full bg-muted motion-safe:animate-pulse" />
        )}
      </div>
    </div>
  );
}

type DeleteItem = { sessionId: string; projectId: string | null; name: string; subagent: boolean };
type DeleteState = { items: DeleteItem[]; deleting: boolean; progress: string | null; error: string | null };
/** How many of them are chats, and how many sub-agents. */
const itemCounts = (items: readonly DeleteItem[]): [chats: number, subagents: number] => {
  const subagents = items.filter((item) => item.subagent).length;
  return [items.length - subagents, subagents];
};

export function SessionTable({
  projectId,
  page,
  name,
  heading,
  toolbarEnd,
}: {
  projectId?: string;
  page: string;
  name: string;
  /** The page's heading, which the toolbar carries: first in its row on a desktop, on a line of its own above the search on a phone. */
  heading?: ReactNode;
  toolbarEnd?: ReactNode;
}) {
  // A link in the page's address (table-link.ts): the page opens with it, or applies it when it opens while the page
  // shows. Only its own address: a link followed from here to another page is that page's (`usePageLocation`).
  const searchStr = usePageLocation()?.searchStr ?? "";
  const link = useMemo(() => readTableLink(searchStr), [searchStr]);
  const [state, setState] = useTableState(page, link);
  const phone = useSidebarLayout() === "phone";
  // A phone shows the Tree, and leaves the desktop's view as it is.
  const view: SessionTableView = phone ? "tree" : state.view;
  const kind: SessionTableKind = view === "table" ? state.kind : "all";
  const tree = kind === "all";
  const now = useMinute();
  const attention = useChatAttention();
  const pins = useSidebarPins();
  const projects = useProjects();
  const queryClient = useQueryClient();
  const projectLabel = useMemo(() => projectLabels(projects), [projects]);
  const slugs = useMemo(() => new Map(projects.map((project) => [project.id, project.slug])), [projects]);
  const icons = useMemo(() => projectIcons(projects), [projects]);
  const allSessions = !projectId;

  // The search applies after a pause; a link's at once.
  const [searchText, setSearchText] = useState(() => link?.search ?? "");
  const [search, setSearch] = useState(() => link?.search.trim() ?? "");
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchText.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchText]);
  // The search's words, marked in the names of the rows that match.
  const searchWords = useMemo(() => sessionTableSearchWords(search), [search]);

  // The link the page opened with is applied already; a later one is applied now. Either then leaves the address, so
  // that a reload or Back shows what was chosen since, and the same link can be followed again. The table takes the
  // focus: a link followed from a row's menu in the sidebar beside it would leave it on that row, whose own keys those
  // typed next would be.
  const tableRef = useRef<HTMLDivElement>(null);
  const appliedLink = useRef(link ? searchStr : null);
  useEffect(() => {
    if (!link) {
      appliedLink.current = null;
      return;
    }
    if (appliedLink.current !== searchStr) {
      appliedLink.current = searchStr;
      setState((current) => withTableLink(current, link));
      setSearchText(link.search);
      setSearch(link.search.trim());
    }
    replaceAddress(addressWith(Object.fromEntries(TABLE_LINK_PARAMS.map((key) => [key, null]))));
    tableRef.current?.focus({ preventScroll: true });
  }, [link, searchStr, setState]);

  const filter = useMemo(() => tableFilter(state), [state]);
  const filterText = tableFilterText(state);
  // A team chosen on this device that the user is no longer in: everyone's, as the sidebar does.
  const teamsSeen = useRef<ReadonlyArray<{ slug: string }>>([]);
  const whose = state.whose.startsWith("team:") && teamsSeen.current.length && !teamsSeen.current.some((team) => `team:${team.slug}` === state.whose) ? "all" : state.whose;
  // A search or a filter: the tree holds the matches and the sessions above them, its groups with matches open.
  const narrowed = !!filter || !!search;
  const scope = useMemo<SessionTableScope>(
    () => ({ project: projectId, whose, search, filter: filterText, sort: state.sort, direction: state.direction }),
    [projectId, whose, search, filterText, state.sort, state.direction],
  );

  // Paging, groups listed further and groups closed while narrowed: from the start again whenever the rows change.
  const scopeKey = [kind, whose, search, filterText, state.sort, state.direction].join("\u0000");
  const [paging, setPaging] = useState({ key: scopeKey, count: PAGE });
  const limit = paging.key === scopeKey ? paging.count : PAGE;
  const [groupState, setGroupState] = useState({ key: scopeKey, pages: EMPTY_PAGES, closed: EMPTY_IDS });
  const pages = groupState.key === scopeKey ? groupState.pages : EMPTY_PAGES;
  const closed = groupState.key === scopeKey ? groupState.closed : EMPTY_IDS;
  const updateGroups = useCallback(
    (change: (current: { pages: ReadonlyMap<string, number>; closed: ReadonlySet<string> }) => Partial<{ pages: ReadonlyMap<string, number>; closed: ReadonlySet<string> }>) =>
      setGroupState((current) => {
        const base = current.key === scopeKey ? current : { key: scopeKey, pages: EMPTY_PAGES, closed: EMPTY_IDS };
        return { ...base, ...change(base) };
      }),
    [scopeKey],
  );

  // The open groups as the queries send them: while narrowed every group with matches is open, and only how many
  // rows each lists is said.
  const openIds = useMemo(() => new Set(state.open), [state.open]);
  const openParam = useMemo(
    () => formatSessionTableOpen(narrowed ? [...pages].map(([id, count]) => ({ id, count })) : state.open.map((id) => ({ id, count: pages.get(id) }))),
    [narrowed, pages, state.open],
  );
  const query = useSessionTableQuery(scope, kind, limit, tree ? openParam : "");
  const data = query.data?.status === 200 ? query.data.payload : undefined;
  if (data) teamsSeen.current = data.teams;
  // While another page loads, the previous one stays on screen (a placeholder), laid out as it was read: a search or a
  // filter going on doesn't open its groups, which its answer doesn't hold, and nothing is read for it.
  const placeholder = query.isPlaceholderData;
  const readNarrowed = useRef(new WeakMap<object, boolean>());
  if (data && !placeholder && !readNarrowed.current.has(data)) readNarrowed.current.set(data, narrowed);
  const layoutNarrowed = placeholder && data ? (readNarrowed.current.get(data) ?? narrowed) : narrowed;

  // The groups the page shows open but doesn't hold yet, each read alone (`missing`, below).
  const [requested, setRequested] = useState<{ key: string; list: ReadonlyArray<GroupRequest> }>({ key: scopeKey, list: NO_REQUESTS });
  const requestedList = tree && requested.key === scopeKey ? requested.list : NO_REQUESTS;
  const groupQueries = useTableGroups(scope, requestedList, openParam);
  const answersKey = groupQueries.map((result) => result.dataUpdatedAt).join(",");
  const answers = useMemo(
    () =>
      requestedList.flatMap((group, index) => {
        const result = groupQueries[index];
        return result?.data ? [{ data: result.data, at: result.dataUpdatedAt, group: group.key }] : [];
      }),
    // `answersKey` changes with each answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [requestedList, answersKey],
  );
  const store = useMemo(() => tableStore(data, query.dataUpdatedAt, answers), [data, query.dataUpdatedAt, answers]);
  // Rows keep their identity while what they show doesn't change, so that the memoized rows render only then.
  const storeRows = useMemo(() => [...store.rows.values()], [store]);
  const stableRows = useStableById(storeRows, (row) => row.key);
  const rowsByKey = useMemo(() => new Map(stableRows.map((row) => [row.key, row])), [stableRows]);
  const stableStore = useMemo(() => ({ ...store, rows: rowsByKey }), [store, rowsByKey]);

  const need = useCallback((key: string) => {
    const row = rowsByKey.get(key);
    return (row && pages.get(row.session.id)) || SESSION_TABLE_GROUP_PAGE;
  }, [rowsByKey, pages]);
  const isOpen = useCallback((row: TableRow) => (layoutNarrowed ? !closed.has(row.session.id) : openIds.has(row.session.id)), [layoutNarrowed, closed, openIds]);
  const { lines, missing } = useMemo(() => tableLines(stableStore, isOpen, need), [stableStore, isOpen, need]);

  // What the page holds by itself: a group read alone is read until the page, read again since, holds it and every open
  // group under it. `pageNeeds`: the open groups the page's answer, laid out alone, lists without their rows or doesn't
  // list at all, and the rows above them.
  const pageAt = query.dataUpdatedAt;
  const pageStore = useMemo(() => tableStore(data, 0, []), [data]);
  const pageNeeds = useMemo(() => {
    const page = tableLines(pageStore, isOpen, need);
    const lacks = new Set(page.missing.map(({ key }) => key));
    const lists = new Set(openRows(page.lines));
    for (const key of openRows(lines)) if (!lists.has(key)) lacks.add(key);
    const needs = new Set<string>();
    for (const key of lacks) for (let at: string | null = key; at && !needs.has(at); at = rowsByKey.get(at)?.parentKey ?? null) needs.add(at);
    return needs;
  }, [pageStore, isOpen, need, lines, rowsByKey]);
  useEffect(() => {
    if (!tree || placeholder) return;
    setRequested((current) => {
      const list = current.key === scopeKey ? current.list : NO_REQUESTS;
      // The rows shown whose groups were opened, also one that has no rows any more by its own answer: without that answer
      // the page's older one would show the group open again, without its rows.
      const opened = new Set(lines.flatMap((line) => (line.type === "row" && isOpen(line.row) ? [line.key] : [])));
      let changed = current.key !== scopeKey;
      // While a group stays open, only a page read after it was asked for lets go of it: dropped on the page it was missing
      // from, it would be missing again and asked for again, without end, until React stops the whole page. A group read
      // with every level under it (Alt-click) stays until its groups are open.
      const next = list.filter((group) => {
        const keep = opened.has(group.key) && (group.pageAt === pageAt || pageNeeds.has(group.key) || !!group.deep);
        if (!keep) changed = true;
        return keep;
      });
      for (const wanted of missing) {
        const index = next.findIndex((group) => group.key === wanted.key);
        if (index === -1) next.push({ ...wanted, pageAt });
        else if (next[index]!.count < wanted.count) next[index] = { ...next[index]!, count: wanted.count, pageAt };
        else continue;
        changed = true;
      }
      return changed ? { key: scopeKey, list: next } : current;
    });
  }, [tree, placeholder, scopeKey, isOpen, lines, missing, pageNeeds, pageAt]);

  // The rows shown, and the user's own matches among them (and those of their teams' own): what can be checked, in the
  // order shown.
  const rowLines = useMemo(() => lines.flatMap((line) => (line.type === "row" ? [line] : [])), [lines]);
  const ownKeys = useMemo(() => rowLines.flatMap((line) => (line.row.session.kind === "own" && line.row.match ? [line.key] : [])), [rowLines]);

  // The selection: the user's own rows shown, by key; Shift extends it from the row toggled last.
  const settled = !!data && !query.isPlaceholderData;
  const selection = useTableSelection(ownKeys, { pruneEnabled: settled });
  const [selecting, setSelecting] = useState(false);
  const toggle = selection.toggle;
  const clearSelection = selection.clear;
  const selectedRows = useMemo(() => ownKeys.flatMap((key) => (selection.keys.has(key) ? [rowsByKey.get(key)!] : [])).filter(Boolean), [ownKeys, selection.keys, rowsByKey]);
  const selectedMains = selectedRows.filter((row) => !row.session.parentSessionId);
  // Archive: the main sessions selected, each with its sub-agents; those at work
  // ask first, once for all of them. With the Archived filter on, a selection of archived ones unarchives instead.
  const sessionArchive = useSessionArchive();
  const archivedRow = (row: (typeof selectedMains)[number]) => row.session.kind === "own" && !!row.session.archive;
  const selectedArchived = selectedMains.filter(archivedRow);
  const unarchiveSelection = selectedMains.length > 0 && selectedArchived.length === selectedMains.length;
  const archiveSelected = () => {
    const ids = selectedMains.filter((row) => !archivedRow(row)).map((row) => row.session.id);
    void sessionArchive.archive(ids).then(clearSelection);
  };
  // The user's own ones that aren't archived: all of them done, they can only come back.
  const movable = selectedMains.flatMap(({ session }) => (session.kind === "own" && !session.archive ? [{ id: session.id, name: sessionDisplayName(session), target: session.target, done: session.done }] : []));
  const bringsBack = allDone(movable);
  const moveSelected = () => {
    moveOrBringBack(movable);
    clearSelection();
  };
  const unarchiveSelected = () => void sessionArchive.unarchive(selectedArchived.map((row) => row.session.id)).then(clearSelection);
  const archiveTitle = !selectedMains.length
    ? "Sub-agents are archived with their chat"
    : unarchiveSelection
      ? `Unarchive ${selectedMains.length === 1 ? "it" : `the ${selectedMains.length} chats`}`
      : `Archive ${selectedMains.length === 1 ? "it" : `the ${selectedMains.length - selectedArchived.length} chats`} with ${selectedMains.length === 1 ? "its" : "their"} sub-agents`;
  // Of a team's own chats the user deletes those they started, and all as one of its admins.
  const undeletable = selectedRows.filter((row) => row.session.kind === "own" && row.session.teamChat?.deletable === false);
  const deleteRefusal = undeletable.length ? "Only an admin of the team, or who started a chat, can delete it" : undefined;
  const allChecked = selection.allSelected;
  const someChecked = selection.someSelected;

  const [deleting, setDeleting] = useState<DeleteState | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const setSort = useCallback((sort: SessionTableSort, direction: "asc" | "desc") => setState({ sort, direction }), [setState]);
  const sortBy = useCallback(
    (column: SessionTableSort) =>
      setState((current) => (current.sort === column ? { direction: current.direction === "asc" ? "desc" : "asc" } : { sort: column, direction: SESSION_TABLE_FIRST_DIRECTION[column] })),
    [setState],
  );
  const updateChip = useCallback((chip: ChipCondition) => setState((current) => ({ chips: current.chips.map((other) => (other.id === chip.id ? chip : other)) })), [setState]);
  const removeChip = useCallback((id: string) => setState((current) => ({ chips: current.chips.filter((chip) => chip.id !== id) })), [setState]);
  const clearFilters = useCallback(() => {
    setState({ chips: [] });
    setSearchText("");
  }, [setState]);

  // Opening and closing groups. While narrowed every group with matches is open: closing one hides it for that search
  // or filter. Otherwise the device remembers the groups opened. Alt-click opens or closes every level under the row
  // too: those loaded when closing, all of them (read with the group) when opening.
  const childrenIndex = useMemo(() => {
    const index = new Map<string, string[]>();
    for (const row of rowsByKey.values()) if (row.parentKey) index.set(row.parentKey, [...(index.get(row.parentKey) ?? []), row.key]);
    return index;
  }, [rowsByKey]);
  const groupsUnder = useCallback(
    (key: string) => {
      const ids: string[] = [];
      for (const queue = [key]; queue.length; )
        for (const child of childrenIndex.get(queue.pop()!) ?? []) {
          const row = rowsByKey.get(child);
          if (row && row.children > 0) ids.push(row.session.id);
          queue.push(child);
        }
      return ids;
    },
    [childrenIndex, rowsByKey],
  );
  const toggleGroup = useStableCallback((key: string, open: boolean, deep: boolean) => {
    const row = rowsByKey.get(key);
    if (!row) return;
    const id = row.session.id;
    const below = deep ? groupsUnder(key) : [];
    if (narrowed) {
      updateGroups((current) => {
        const next = new Set(current.closed);
        for (const each of [id, ...below]) if (open) next.delete(each);
        else next.add(each);
        return { closed: next };
      });
      return;
    }
    if (!open) {
      setState((current) => ({ open: withGroups(current.open, [id, ...below], false) }));
      return;
    }
    setState((current) => ({ open: withGroups(current.open, [id], true) }));
    if (!deep) return;
    // Every level under it: the group read once with all of them (its reader, which the page mounts now, waits for that
    // read), and its groups opened once it is there.
    const count = need(key);
    const markDeep = (deepRead: boolean) =>
      setRequested((current) => {
        const list = current.key === scopeKey ? current.list : NO_REQUESTS;
        const index = list.findIndex((group) => group.key === key);
        if (index === -1) return deepRead ? { key: scopeKey, list: [...list, { key, count, pageAt, deep: true }] } : current;
        return { key: scopeKey, list: list.map((group, at) => (at === index ? { ...group, deep: deepRead } : group)) };
      });
    markDeep(true);
    void fetchDeepGroup(queryClient, scope, key, count, openParam)
      .then((ids) => setState((current) => ({ open: withGroups(current.open, ids, true) })))
      .catch(() => undefined)
      .finally(() => markDeep(false));
  });
  const showMore = useStableCallback((key: string) => {
    const row = rowsByKey.get(key);
    if (!row) return;
    const id = row.session.id;
    updateGroups((current) => ({ pages: new Map(current.pages).set(id, (current.pages.get(id) ?? SESSION_TABLE_GROUP_PAGE) + SESSION_TABLE_GROUP_MORE) }));
  });
  const expandableLines = rowLines.filter((line) => line.expandable);
  const everyOpen = expandableLines.length > 0 && expandableLines.every((line) => line.open);
  const [expanding, setExpanding] = useState(false);
  const expandAll = useCallback(() => {
    if (narrowed) {
      updateGroups(() => ({ closed: EMPTY_IDS }));
      return;
    }
    // Every level of the rows loaded: the page read once with all of them open, then its groups opened.
    setExpanding(true);
    void fetchDeepPage(queryClient, scope, kind, limit, openParam)
      .then((ids) => setState((current) => ({ open: withGroups(current.open, ids, true) })))
      .catch(() => undefined)
      .finally(() => setExpanding(false));
  }, [narrowed, updateGroups, setState, queryClient, scope, kind, limit, openParam]);
  const collapseAll = useCallback(() => {
    const ids = [...rowsByKey.values()].filter((row) => row.children > 0).map((row) => row.session.id);
    if (narrowed) updateGroups(() => ({ closed: new Set(ids) }));
    else setState((current) => ({ open: withGroups(current.open, ids, false) }));
  }, [rowsByKey, narrowed, updateGroups, setState]);

  // What the rows read, as the list gives it: the branches' facts, project names, the keyboard.
  const teams = useMemo(() => new Map((data?.teams ?? []).map((team) => [team.slug, { name: team.name, role: team.role }])), [data]);
  // The keyboard's lines: the rows, and the groups' "Show n more" (Enter shows them).
  const keyboard = useRowsKeyboard(useMemo(() => lines.flatMap((line) => (line.type === "skeleton" ? [] : [line.key])), [lines]));
  const branchFacts = useCallback((forProject: string, branchName: string) => store.branches.get(`${forProject}\u0000${branchName}`) ?? NO_FACTS, [store.branches]);
  const rowsContext = useMemo<Partial<RowsContext>>(
    () => ({
      projectLabel,
      projectSlug: (id) => slugs.get(id),
      projectIcon: (id) => icons.get(id),
      branchFacts,
      tabStopKey: keyboard.tabStopKey,
      onRowFocus: keyboard.onRowFocus,
      teams,
    }),
    [projectLabel, slugs, icons, branchFacts, keyboard.tabStopKey, keyboard.onRowFocus, teams],
  );
  // The same function while the projects' primary branches don't change, so that the rows, memoized, render only when
  // what they show does.
  const primaryKey = JSON.stringify([...store.primaryBranches]);
  const primaryBranch = useMemo(() => {
    const names = new Map<string, string>(JSON.parse(primaryKey) as Array<[string, string]>);
    return (id: string | null) => (id ? (names.get(id) ?? null) : null);
  }, [primaryKey]);
  // The names of the sessions chips name: the server's current ones (`named`), else those remembered with the chip.
  const names = useMemo(
    () => ({ ...state.names, ...Object.fromEntries((data?.named ?? []).map((session) => [session.id, sessionDisplayName(session)])) }),
    [state.names, data?.named],
  );
  const filterContext = useMemo<FilterContext>(() => ({ counts: data?.counts, names, projectLabel }), [data?.counts, names, projectLabel]);

  // Unseen, Asking and Running, the list's quick filters with the scope's counts: Unseen is its own chip, Asking and
  // Running values of the first Status chip that isn't turned around (any of them, as the list's are).
  const statusChip = state.chips.find((chip): chip is Extract<ChipCondition, { field: "status" }> => chip.field === "status" && !chip.not);
  const unseenChip = state.chips.find((chip) => chip.field === "unseen" && !chip.not);
  const quickPressed = new Set<QuickFilter>([...(statusChip?.values.filter((value): value is "asking" | "running" => value === "asking" || value === "running") ?? []), ...(unseenChip ? ["unseen" as const] : [])]);
  const toggleQuick = (quick: QuickFilter) =>
    setState((current) => {
      // A new chip only where the server reads it (at most SESSION_TABLE_MAX_CONDITIONS).
      const room = current.chips.length < SESSION_TABLE_MAX_CONDITIONS;
      if (quick === "unseen") {
        const existing = current.chips.find((chip) => chip.field === "unseen" && !chip.not);
        if (existing) return { chips: current.chips.filter((chip) => chip !== existing) };
        return room ? { chips: [...current.chips, { id: newChipId(), field: "unseen" }] } : {};
      }
      const existing = current.chips.find((chip): chip is Extract<ChipCondition, { field: "status" }> => chip.field === "status" && !chip.not);
      if (!existing) return room ? { chips: [...current.chips, { id: newChipId(), field: "status", values: [quick] }] } : {};
      const values = existing.values.includes(quick) ? existing.values.filter((value) => value !== quick) : [...existing.values, quick];
      return { chips: values.length ? current.chips.map((chip) => (chip === existing ? { ...existing, values } : chip)) : current.chips.filter((chip) => chip !== existing) };
    });

  const deleteSelected = async () => {
    if (!deleting || deleting.deleting) return;
    setDeleting({ ...deleting, deleting: true, error: null });
    try {
      const result = await deleteChatsInOrder(deleting.items, { pins, onProgress: (completed, total) => setDeleting((current) => (current ? { ...current, progress: `Deleting ${Math.min(completed + 1, total)} of ${total}…` } : current)) });
      selection.removeKeys([...selection.keys].filter((key) => result.deleted.has(key.slice(key.indexOf(":") + 1))));
      setDeleting(
        result.failed.length
          ? { items: result.failed, deleting: false, progress: null, error: apiErrorMessage(result.error, `Could not delete ${countChatsAndSubagents(...itemCounts(result.failed))}. You can retry.`) }
          : null,
      );
    } catch (cause) {
      setDeleting((current) => (current ? { ...current, deleting: false, progress: null, error: apiErrorMessage(cause, `Could not delete ${countChatsAndSubagents(...itemCounts(deleting.items))}. Try again.`) } : current));
    }
  };
  const openDelete = () =>
    setDeleting({
      items: selectedRows.map((row) => ({ sessionId: row.session.id, projectId: sessionPlace(row.session).projectId, name: sessionDisplayName(row.session), subagent: !!row.session.parentSessionId })),
      deleting: false,
      progress: null,
      error: null,
    });

  // The timeline's range and runs: of the top-level rows shown and every session under them.
  const timeline = view === "timeline";
  const earliest = useMemo(() => {
    if (!timeline || state.range !== "fit" || !rowLines.length) return null;
    return Math.min(...rowLines.map((line) => Date.parse(line.expandable && !line.open ? line.row.spanStart : (line.row.session.createdAt ?? line.row.spanStart))));
  }, [timeline, state.range, rowLines]);
  const runsQueries = useTableRuns(projectId, store.tops, state.range, earliest, timeline);
  const runsKey = runsQueries.map((result) => result.dataUpdatedAt).join(",");
  const runs = useMemo(() => {
    const byId = new Map<string, SessionRuns>();
    for (const result of runsQueries) for (const session of result.data?.sessions ?? []) byId.set(session.id, session);
    return byId;
    // `runsKey` changes with each answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runsKey]);
  const axis = timelineWindow(state.range, now, earliest);
  const scale = useTimelineScale(axis.from, axis.to, now);
  // The card of the event the pointer rests on (TimelineEvents.tsx).
  const events = useTimelineEventHost();

  const total = data?.total ?? 0;
  const scopeCount = data?.counts.scope ?? 0;
  const topTotal = data?.topTotal ?? 0;
  const remaining = Math.max(0, topTotal - store.tops.length);
  // A chat counts once, as in the sidebar. A search and a filter match each chat and each sub-agent for itself, so how
  // many match is a number of both.
  const chatCount = tree ? (data?.counts.chats ?? 0) : 0;
  const subagentCount = scopeCount - chatCount;
  const status = !data
    ? null
    : narrowed
      ? `${total.toLocaleString()} of ${!chatCount || !subagentCount ? countChatsAndSubagents(chatCount, subagentCount) : countTogether(scopeCount)}`
      : chatCount && (phone || view === "timeline")
        ? // A phone's line has the order beside it, the timeline's its range.
          countChats(chatCount)
        : tree
          ? countChatsAndSubagents(chatCount, subagentCount)
          : countSubagents(scopeCount);
  const noun = kind === "sub" ? "sub-agents" : "chats";
  // What the Delete dialog says, kept while it closes: `deleting` is forgotten by then.
  const deletion = useHeld(deleting, !deleting);
  const deletingCounts = itemCounts(deletion?.items ?? []);
  const emptyWords = whose.startsWith("team:")
    ? `No ${noun} from others in this team${allSessions ? "" : " on this project"}.`
    : kind === "sub"
      ? `No sub-agents ${allSessions ? "yet" : "work in this project"}.`
      : allSessions
        ? "No chats yet. New chat starts one."
        : "No chats in this project yet. New chat starts one.";
  const selectMode = selection.keys.size > 0;
  const time = state.sort === "created" ? ("created" as const) : ("active" as const);

  const shared = {
    showProject: allSessions,
    words: searchWords,
    now,
    onFocusRow: keyboard.onRowFocus,
    onToggle: toggle,
    onToggleGroup: toggleGroup,
  };
  const parentOf = (row: TableRow) => (row.parentKey ? (rowsByKey.get(row.parentKey) ?? null) : null);
  const footer = data?.capped ? (
    // The page lists at most SESSION_TABLE_ROWS_MAX rows: more chats show as groups close.
    <p role="status" className={cn("flex w-full items-center justify-center border-t border-border px-3 text-center text-xs text-muted-foreground", phone ? "min-h-11" : "min-h-9")}>
      The table lists its first {SESSION_TABLE_ROWS_MAX.toLocaleString()} rows. Close groups to see more chats.
    </p>
  ) : remaining > 0 ? (
    <button
      type="button"
      onClick={() => setPaging({ key: scopeKey, count: limit + PAGE })}
      disabled={query.isFetching}
      className={cn("flex w-full cursor-pointer items-center justify-center gap-1.5 border-t border-border text-xs text-slate-600 hover:bg-muted disabled:cursor-default dark:text-slate-300", phone ? "h-11" : "h-9")}
    >
      {query.isFetching && query.isPlaceholderData ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
      Show {Math.min(PAGE, remaining)} more <span className="text-muted-foreground">of the {remaining.toLocaleString()} not shown</span>
    </button>
  ) : null;

  // The checkbox over the rows: teammates' rows have none.
  const onlyOwn = ownKeys.length === 1 ? rowsByKey.get(ownKeys[0]!) : undefined;
  const others = rowLines.some((line) => line.row.session.kind === "teammate");
  const selectAllWords = allChecked
    ? "Deselect all"
    : onlyOwn
      ? `Select ${others ? "your" : "the"} ${narrowed ? "matching " : ""}${onlyOwn.session.parentSessionId ? "sub-agent" : "chat"}`
      : `Select all ${ownKeys.length} ${others ? "of yours " : ""}shown${narrowed ? " that match" : ""}`;

  const tableView = () => (
    <DataTableFrame>
      <div role={tree ? "treegrid" : "grid"} aria-label={name} aria-rowcount={tree ? undefined : total + 1} aria-multiselectable="true" onKeyDown={keyboard.onKeyDown}>
        <DataTableHeaderRow>
          <Header className={COLUMN.select}>
            <DataTableCheckbox
              checked={allChecked ? true : someChecked ? "indeterminate" : false}
              disabled={!ownKeys.length}
              ariaLabel={selectAllWords}
              title={selectAllWords}
              onToggle={() => selection.toggleAll()}
            />
          </Header>
          <DataTableSortHeader column="name" label="Name" sort={state.sort} direction={state.direction} onSort={sortBy} className={cn(COLUMN.name, "gap-0")}>
            {tree && expandableLines.length ? <ExpandAllButton expanded={everyOpen} onExpand={expandAll} onCollapse={collapseAll} /> : null}
            {expanding ? <Loader2 className="ml-1 size-3 animate-spin" aria-label="Opening every group" /> : null}
          </DataTableSortHeader>
          <DataTableSortHeader column="status" label="Status" sort={state.sort} direction={state.direction} onSort={sortBy} className={COLUMN.status} />
          {allSessions ? <DataTableSortHeader column="project" label="Project" sort={state.sort} direction={state.direction} onSort={sortBy} className={COLUMN.project} /> : null}
          <DataTableSortHeader column="branch" label="Branch" sort={state.sort} direction={state.direction} onSort={sortBy} className={COLUMN.branch} />
          <DataTableHeaderCell className={COLUMN.review}>Review</DataTableHeaderCell>
          <DataTableSortHeader column="created" label="Created" sort={state.sort} direction={state.direction} onSort={sortBy} className={COLUMN.created} />
          <DataTableSortHeader column="activity" label="Active" sort={state.sort} direction={state.direction} onSort={sortBy} className={COLUMN.active} />
          <Header className={COLUMN.menu}>
            <span className="sr-only">Actions</span>
          </Header>
        </DataTableHeaderRow>
        <div role="rowgroup" className={cn(query.isPlaceholderData && "opacity-70 transition-opacity")}>
          {lines.map((line) =>
            line.type === "row" ? (
              <SessionTableRow
                key={line.key}
                row={line.row}
                parentRow={parentOf(line.row)}
                tree={tree}
                depth={line.depth}
                expandable={line.expandable}
                open={line.open}
                position={line.position}
                setSize={line.setSize}
                selected={selection.keys.has(line.key)}
                tabStop={keyboard.tabStopKey === line.key}
                {...shared}
              />
            ) : (
              <TableQuietRow key={line.key} line={line} onMore={showMore} />
            ),
          )}
        </div>
      </div>
      {footer}
    </DataTableFrame>
  );

  const treeView = () => (
    <div className="overflow-clip rounded-[10px] border border-border bg-background">
      <div role="tree" aria-label={name} aria-multiselectable="true" onKeyDown={keyboard.onKeyDown} className={cn(query.isPlaceholderData && "opacity-70 transition-opacity")}>
        {lines.map((line, index) =>
          line.type === "row" ? (
            <TreeRowView
              key={line.key}
              row={line.row}
              parentRow={parentOf(line.row)}
              depth={line.depth}
              last={line.last}
              expandable={line.expandable}
              open={line.open}
              position={line.position}
              setSize={line.setSize}
              endsGroup={line.depth > 0 && (lines[index + 1] === undefined || (lines[index + 1]!.type === "row" && lines[index + 1]!.depth === 0))}
              primaryBranch={primaryBranch}
              time={time}
              selected={selection.keys.has(line.key)}
              selectMode={selectMode}
              tabStop={keyboard.tabStopKey === line.key}
              {...shared}
            />
          ) : line.type === "more" ? (
            <TreeMoreLine key={line.key} line={line} step={TREE_STEP} onMore={showMore} />
          ) : (
            <TreeSkeletonLine key={line.key} line={line} step={TREE_STEP} />
          ),
        )}
      </div>
      {footer}
    </div>
  );

  // A phone's Tree: each top-level row with its group, so that the row sticks while its group scrolls by.
  const phoneGroups = useMemo(() => {
    const groups: TableLine[][] = [];
    for (const line of lines) {
      if (line.type === "row" && line.depth === 0) groups.push([line]);
      else groups.at(-1)?.push(line);
    }
    return groups;
  }, [lines]);
  const phoneView = () => (
    <div className="-mx-4 border-t border-b border-border">
      <div role="tree" aria-label={name} aria-multiselectable={selecting || undefined} onKeyDown={keyboard.onKeyDown} className={cn(query.isPlaceholderData && "opacity-70 transition-opacity")}>
        {phoneGroups.map((group) => (
          <div key={group[0]!.key} role="none" className="relative">
            {group.map((line) =>
              line.type === "row" ? (
                <PhoneTreeRow
                  key={line.key}
                  row={line.row}
                  parentRow={parentOf(line.row)}
                  depth={line.depth}
                  last={line.last}
                  expandable={line.expandable}
                  open={line.open}
                  position={line.position}
                  setSize={line.setSize}
                  primaryBranch={primaryBranch}
                  time={time}
                  selected={selection.keys.has(line.key)}
                  selecting={selecting}
                  sticky={line.depth === 0 && line.open && group.length > 1}
                  tabStop={keyboard.tabStopKey === line.key}
                  {...shared}
                />
              ) : line.type === "more" ? (
                <TreeMoreLine key={line.key} line={line} step={PHONE_STEP} cap={PHONE_CAP} phone onMore={showMore} />
              ) : (
                <TreeSkeletonLine key={line.key} line={line} step={PHONE_STEP} cap={PHONE_CAP} phone />
              ),
            )}
          </div>
        ))}
      </div>
      {footer}
    </div>
  );

  // The card's row, while it is shown (a group closed from the keyboard takes it away).
  const eventRow = events.shown && rowLines.some((line) => line.key === events.shown!.key) ? rowsByKey.get(events.shown.key) : undefined;
  const timelineView = () => (
    <div className="relative overflow-clip rounded-[10px] border border-border bg-background">
      <div className="flex h-11 border-b border-border">
        <div className={cn(TIMELINE_LEFT, "flex shrink-0 items-end justify-between border-r border-border px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground")}>
          <span>Chat</span>
          {expandableLines.length ? <ExpandAllButton expanded={everyOpen} onExpand={expandAll} onCollapse={collapseAll} label /> : null}
        </div>
        <div className="relative min-w-0 flex-1">
          <TimelineAxis scale={scale} />
        </div>
      </div>
      <div className="relative">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex">
          <div className={cn(TIMELINE_LEFT, "shrink-0")} />
          <div className="relative flex-1">
            <TimelineGrid scale={scale} />
          </div>
        </div>
        <div role="tree" aria-label={`${name}, over time`} aria-multiselectable="true" onKeyDown={keyboard.onKeyDown} className={cn("relative", query.isPlaceholderData && "opacity-70 transition-opacity")}>
          {lines.map((line) =>
            line.type === "row" ? (
              <TimelineRow
                key={line.key}
                row={line.row}
                parentRow={parentOf(line.row)}
                depth={line.depth}
                last={line.last}
                expandable={line.expandable}
                open={line.open}
                position={line.position}
                setSize={line.setSize}
                words={searchWords}
                selected={selection.keys.has(line.key)}
                selectMode={selectMode}
                tabStop={keyboard.tabStopKey === line.key}
                from={axis.from}
                to={axis.to}
                now={now}
                runs={runs.get(line.row.session.id)}
                onFocusRow={keyboard.onRowFocus}
                onToggle={toggle}
                onToggleGroup={toggleGroup}
                onPoint={events.show}
                onPointEnd={events.hide}
              />
            ) : (
              <TimelineQuietLine key={line.key} line={line} onMore={showMore} />
            ),
          )}
        </div>
        {eventRow && events.shown ? <TimelineEventCard key={`${events.shown.key}:${timelineEventId(events.shown.event)}`} row={eventRow} point={events.shown} now={now} /> : null}
      </div>
      {footer}
    </div>
  );

  const body = query.isError && !data ? (
    <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
      <p>{apiErrorMessage(query.error, "Could not load the chats.")}</p>
    </div>
  ) : !data ? (
    <div role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      Loading chats…
    </div>
  ) : !lines.length ? (
    <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
      {narrowed ? (
        <>
          No {kind === "sub" ? "sub-agent" : "chat"} matches {filter ? "these filters" : "the search"}.{" "}
          <Button variant="link" size="sm" className="h-auto p-0 text-sm" onClick={clearFilters}>
            Clear {filter && search ? "filters and search" : filter ? "filters" : "the search"}
          </Button>
        </>
      ) : (
        emptyWords
      )}
    </p>
  ) : (
    <SessionRowsProvider value={rowsContext}>
      {phone ? phoneView() : view === "tree" ? treeView() : view === "timeline" ? timelineView() : tableView()}
    </SessionRowsProvider>
  );

  const quickChips = (
    <QuickChips
      unseen={!whose.startsWith("team:")}
      pressed={quickPressed}
      onToggle={toggleQuick}
      counts={{ unseen: data?.counts.unseen ?? 0, asking: data?.counts.asking ?? 0, running: data?.counts.running ?? 0 }}
      subagents
    />
  );
  // The unseen sessions Mark all as seen sees: all of the user's (which the app knows at once), or the project's.
  const unseenShown = whose.startsWith("team:") ? 0 : allSessions ? attention.count : (data?.counts.unseen ?? 0);
  const addFilter = (
    <AddFilter project={!allSessions} chips={state.chips} context={filterContext} onAdd={(chip) => setState((current) => ({ chips: [...current.chips, chip] }))} onChange={updateChip} onRemove={removeChip} compact={phone} />
  );
  const searchLabel = allSessions ? "Search names, branches and projects" : "Search names and branches";
  const busy = query.isFetching && query.isPlaceholderData ? true : undefined;

  return (
    <div ref={tableRef} role="region" aria-label={name} tabIndex={-1} className="space-y-2 outline-none">
      {phone ? (
        <div className="space-y-2" role="toolbar" aria-label="Search and filter the chats" aria-busy={busy}>
          {heading ? <div className="pb-1">{heading}</div> : null}
          <SearchField value={searchText} onChange={setSearchText} label={searchLabel} phone />
          <div className="flex flex-wrap items-center gap-1.5">
            {quickChips}
            <span className="flex-1" />
            {data?.teams.length ? <WhoseMenu value={whose} onChange={(next) => setState({ whose: next })} teams={data.teams} /> : null}
            {addFilter}
            <button
              type="button"
              aria-pressed={selecting}
              onClick={() => {
                if (selecting) clearSelection();
                setSelecting(!selecting);
              }}
              className={cn(
                "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium transition-colors",
                selecting ? "border-foreground bg-foreground text-background" : "border-border text-slate-600 dark:text-slate-300",
              )}
            >
              <SquareCheck className="size-4" aria-hidden="true" />
              Select
            </button>
            {toolbarEnd}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Search and filter the chats" aria-busy={busy}>
          {heading ? <div className="shrink-0 pr-2">{heading}</div> : null}
          <SearchField value={searchText} onChange={setSearchText} label={searchLabel} />
          {/* One group, so that the chips wrap together (apart, at the narrowest desktop width, Unseen stays beside the search and the other two drop under it). */}
          <div className="flex items-center gap-1.5">{quickChips}</div>
          <ViewSwitch value={view} onChange={(next) => setState({ view: next })} />
          {view === "table" ? <KindSwitch value={state.kind} onChange={(next) => setState({ kind: next })} /> : null}
          {data?.teams.length ? <WhoseMenu value={whose} onChange={(next) => setState({ whose: next })} teams={data.teams} /> : null}
          {view !== "table" ? <SortMenu sort={state.sort} direction={state.direction} onChange={setSort} project={!allSessions} /> : null}
          {addFilter}
          <span className="ml-auto flex items-center gap-1.5 pl-1">
            {view === "timeline" ? <RangeSwitch value={state.range} onChange={(range) => setState({ range })} /> : null}
            {status ? (
              <span className="text-xs tabular-nums text-muted-foreground" role="status">
                {status}
              </span>
            ) : null}
            {toolbarEnd}
          </span>
        </div>
      )}
      <FilterChips
        join={state.join}
        chips={state.chips}
        editing={editing}
        onEditing={setEditing}
        onJoin={(join) => setState({ join })}
        onChange={updateChip}
        onRemove={removeChip}
        onClear={() => setState({ chips: [] })}
        context={filterContext}
      />
      {/* While Unseen is on, Mark all as seen: every unseen session of the user's, or of this project's. */}
      {unseenChip && unseenShown > 0 ? (
        <MarkAllSeenLine count={unseenShown} narrowed={!!search || state.chips.length > 1} pending={attention.markAllPending} onMarkAll={() => attention.markAllSeen(projectId)} />
      ) : null}
      {phone ? (
        <div className="flex min-h-8 items-center justify-between pt-1 text-xs text-muted-foreground">
          <span role="status" className="tabular-nums">
            {status}
          </span>
          <SortSheetControl sort={state.sort} direction={state.direction} onChange={setSort} project={!allSessions} />
        </div>
      ) : null}
      {body}
      {/* Room under the last rows for the select bar, which floats over the page's foot. */}
      {phone && selecting ? <div aria-hidden="true" className="h-[calc(66px_+_max(1rem,env(safe-area-inset-bottom)))]" /> : null}
      {selectedRows.length && !phone ? (
        <DataTableSelectionBar mode="sticky" count={selectedRows.length} ariaLabel="Selected chats" onClear={clearSelection}>
          <Button
            variant="ghost"
            size="xs"
            disabled={!selectedMains.length}
            title={selectedMains.length ? `Mark ${selectedMains.length === 1 ? "it" : `the ${selectedMains.length} chats`} as seen` : "Sub-agents are never unseen"}
            onClick={() => attention.markSeen(selectedMains.map((row) => row.session.id))}
          >
            <Eye />
            Mark as seen
          </Button>
          <Button
            variant="ghost"
            size="xs"
            disabled={!selectedMains.length}
            title={selectedMains.length ? `Mark ${selectedMains.length === 1 ? "it" : `the ${selectedMains.length} chats`} as unread` : "Sub-agents are never unseen"}
            onClick={() => attention.markUnseen(selectedMains.map((row) => row.session.id))}
          >
            <EyeOff />
            Mark as unread
          </Button>
          {unarchiveSelection ? null : (
            <Button variant="ghost" size="xs" disabled={!movable.length} title={movable.length ? undefined : "Sub-agents go to Done with their chat"} onClick={moveSelected}>
              {bringsBack ? <Undo2 /> : <CheckCheck />}
              {bringsBack ? "Bring back" : "Move to Done"}
            </Button>
          )}
          <Button variant="ghost" size="xs" disabled={!selectedMains.length} title={archiveTitle} onClick={unarchiveSelection ? unarchiveSelected : archiveSelected}>
            {unarchiveSelection ? <ArchiveRestore /> : <Archive />}
            {unarchiveSelection ? "Unarchive" : "Archive"}
          </Button>
          {unarchiveSelection ? null : (
            <ChatsFolderMenu
              chats={selectedMains.map((row) => ({ id: row.session.id, name: sessionDisplayName(row.session), projectId: sessionPlace(row.session).projectId }))}
              trigger={
                <Button variant="ghost" size="xs" disabled={!selectedMains.length} title={selectedMains.length ? undefined : "Sub-agents move with their chat"}>
                  <FolderInput />
                  Move to folder
                </Button>
              }
            />
          )}
          <Button variant="ghost" size="xs" disabled={!!deleteRefusal} title={deleteRefusal} onClick={openDelete} className="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/10">
            <Trash2 />
            Delete…
          </Button>
        </DataTableSelectionBar>
      ) : null}
      {phone && selecting ? (
        <div
          role="region"
          aria-label="Selected chats"
          className="fixed inset-x-2.5 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex h-[58px] items-center rounded-2xl border border-border bg-background/95 pr-1 pl-3.5 shadow-[0_14px_34px_-10px_rgb(15_23_42/0.35),0_2px_6px_rgb(15_23_42/0.08)] backdrop-blur"
        >
          <span role="status" className="mr-auto text-[13.5px] font-semibold tabular-nums">
            {selectedRows.length} selected
          </span>
          {(
            [
              { label: bringsBack ? "Back" : "Done", icon: bringsBack ? <Undo2 /> : <CheckCheck />, title: bringsBack ? "Bring the chats back" : "Move the chats to Done", disabled: !movable.length, onClick: moveSelected },
              { label: "Unread", icon: <EyeOff />, title: "Mark the chats as unread", disabled: !selectedMains.length, onClick: () => attention.markUnseen(selectedMains.map((row) => row.session.id)) },
              unarchiveSelection
                ? { label: "Unarchive", icon: <ArchiveRestore />, title: archiveTitle, disabled: false, onClick: unarchiveSelected }
                : { label: "Archive", icon: <Archive />, title: archiveTitle, disabled: !selectedMains.length, onClick: archiveSelected },
              { label: "Delete", icon: <Trash2 />, title: deleteRefusal ?? "Delete…", disabled: !selectedRows.length || !!deleteRefusal, onClick: openDelete, danger: true },
            ] as const
          ).map((action) => (
            <button
              key={action.label}
              type="button"
              title={action.title}
              disabled={action.disabled}
              onClick={action.onClick}
              className={cn(
                // The actions fit a phone's bar beside the count: 52 px each.
                "flex h-12 w-[52px] cursor-pointer flex-col items-center justify-center gap-[3px] rounded-[10px] text-[10.5px] font-medium disabled:cursor-default disabled:opacity-40 [&_svg]:size-[17px]",
                "danger" in action ? "text-destructive" : "text-slate-600 dark:text-slate-300",
              )}
            >
              {action.icon}
              {action.label}
            </button>
          ))}
          <button
            type="button"
            aria-label="Leave select mode"
            onClick={() => {
              clearSelection();
              setSelecting(false);
            }}
            className="ml-1 flex size-10 cursor-pointer items-center justify-center border-l border-border text-muted-foreground"
          >
            <X className="size-[18px]" />
          </button>
        </div>
      ) : null}
      <Dialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !deleting?.deleting) setDeleting(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{deleteTitle(...deletingCounts)}?</DialogTitle>
            <DialogDescription>
              {deletion?.items.length === 1
                ? `This permanently deletes the ${deletion.items[0]!.subagent ? "sub-agent" : "chat"}, with its messages, tool results, images and files, and its artifacts folder on your workers. Its sub-agents stay, as chats of their own.`
                : "This permanently deletes them, with their messages, tool results, images and files, and their artifacts folders on your workers. Sub-agents you didn't select stay, as chats of their own."}{" "}
              This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-48 list-disc overflow-y-auto pl-5 text-sm">
            {deletion?.items.map((item) => (
              <li key={item.sessionId}>
                <span className="break-all">{item.name}</span>
              </li>
            ))}
          </ul>
          {deletion?.deleting ? (
            <p role="status" className="text-sm text-muted-foreground">
              {deletion.progress ?? "Deleting…"}
            </p>
          ) : null}
          {deleting?.error ? (
            <p role="alert" className="text-sm text-destructive">
              {deleting.error}
            </p>
          ) : null}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={deletion?.deleting} onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={deletion?.deleting} onClick={() => void deleteSelected()}>
              {deletion?.deleting ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Trash2 className="mr-2 size-4" />}
              {deleteLabel(...deletingCounts)}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
