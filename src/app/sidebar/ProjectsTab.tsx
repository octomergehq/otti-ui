/**
 * The Projects tab: every project of the user, one line each, beside the session list. Sessions are activity and
 * projects are places: the tab holds no sessions and no branches, which stay in Sessions and on the project's page.
 *
 * - **Its head:** a field that finds a project by its name or its repository's name (`/` puts the focus in it while
 *   the focus is nowhere that takes text; Enter opens the first project found, Down moves into the lines, Escape clears
 *   it), and the order: Recent (pinned, then This week and Earlier by the latest session) or Name.
 * - **Its lines** (ProjectLine.tsx) open the project's page at Branches; the line of the project whose page shows is
 *   marked. Archived projects are a group at the end, closed until opened, and only here; New project is last.
 * - **One query:** `getProjects`, which the change feed refreshes (a session's status, a chat seen, a project
 *   changed). Pins and their order are the session list's (`sidebarOrderScope("pins")`).
 * - **The keyboard** as in the session list (tree-keyboard.ts): one stop in the tab order, Up and Down, Home and End,
 *   Enter, the menu key; Right and Left open and close the archived projects' group, and Up from the first line goes
 *   back to the field.
 *
 * The browser remembers the order and whether the archived projects are open (`r5d:projects-tab`).
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useLocation, useNavigate } from "@richie-router/react";
import { ArrowRight, Check, ChevronDown, Search, X } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { isArchivedProject } from "@/app/archive/archive-model";
import { useChatAttention } from "@/app/components/chat-attention";
import { useSidebarPins } from "@/app/components/sidebar-pins";
import { sidebarOrderScope, useSidebarOrder } from "@/app/components/SidebarOrdering";
import { MenuCaption, MenuItem, RowMenu } from "./menu";
import { FoundName, ProjectLine } from "./ProjectLine";
import { ArchivedProjectRow } from "./ProjectRow";
import { buildProjectsModel, projectOfPath, type ProjectsOrder, type ProjectsRow, type TabProject } from "./projects-model";
import { projectLabels } from "./project-names";
import { ArchivedGroupRow, NewProjectRow, QuietRow } from "./QuietRows";
import { ListCaption } from "./row-parts";
import { SkeletonRows } from "./SkeletonRows";
import { TONE } from "./tones";
import { useRowsKeyboard } from "./tree-keyboard";

const SETTINGS_KEY = "r5d:projects-tab";
type TabSettings = { order: ProjectsOrder; archivedOpen: boolean };

/** The order and the archived projects' group, remembered on the device. */
function useTabSettings() {
  const [settings, setSettings] = useState<TabSettings>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<TabSettings> | null;
      return { order: stored?.order === "name" ? "name" : "recent", archivedOpen: stored?.archivedOpen === true };
    } catch {
      return { order: "recent", archivedOpen: false };
    }
  });
  const update = useCallback((change: Partial<TabSettings>) => {
    setSettings((previous) => {
      const next = { ...previous, ...change };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        /* Storage may be unavailable. */
      }
      return next;
    });
  }, []);
  return [settings, update] as const;
}

/** The time the lines' ages are told against: now, again every minute while the tab shows. */
function useMinuteClock(active: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

/** An element that takes text, where `/` is typed rather than a way to the field. */
function takesText(element: HTMLElement): boolean {
  if (element.isContentEditable) return true;
  if (element.matches("textarea, select, [role=textbox], [role=combobox], [role=searchbox]")) return true;
  return element.matches("input") && !element.matches("[type=checkbox], [type=radio], [type=button], [type=submit], [type=reset], [type=range], [type=color], [type=file]");
}

/** A dialog, menu or list over the page (other than the phone's sidebar itself) has the focus: `/` is theirs. */
const OVERLAY = '[role=dialog]:not([aria-label="Sidebar"]), [role=alertdialog], [role=menu], [role=listbox]';

const ORDERS: ReadonlyArray<{ id: ProjectsOrder; label: string }> = [
  { id: "recent", label: "Recent" },
  { id: "name", label: "Name" },
];

/** The order: Recent (pinned first, then by the latest session) or Name. */
function OrderMenu({ order, onOrder }: { order: ProjectsOrder; onOrder: (order: ProjectsOrder) => void }) {
  const [open, setOpen] = useState(false);
  const label = ORDERS.find((entry) => entry.id === order)?.label ?? "Recent";
  return (
    <RowMenu
      open={open}
      onOpenChange={setOpen}
      label="Sort the projects"
      contentClassName="w-48"
      focusBack="keyboard"
      trigger={
        <button
          type="button"
          aria-label={`Sorted by ${label.toLowerCase()}. Sort the projects`}
          title="Sort the projects"
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-0.5 rounded-full pr-0.5 pl-1.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 max-md:h-11 max-md:text-xs dark:text-slate-300"
        >
          {label}
          <ChevronDown className="size-2.5" aria-hidden="true" />
        </button>
      }
    >
      <MenuCaption>Sort by</MenuCaption>
      {ORDERS.map((entry) => (
        <MenuItem key={entry.id} icon={order === entry.id ? <Check /> : <span className="size-4 shrink-0" />} onSelect={() => onOrder(entry.id)}>
          {entry.id === "recent" ? "Recent activity" : "Name"}
        </MenuItem>
      ))}
    </RowMenu>
  );
}

export function ProjectsTab({ active, onNavigate }: { active: boolean; onNavigate: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const attention = useChatAttention();
  const pins = useSidebarPins();
  const [settings, setSettings] = useTabSettings();
  const [query, setQuery] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const tree = useRef<HTMLDivElement>(null);
  const listId = useId();
  const now = useMinuteClock(active);

  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projects = useMemo(() => (projectsQuery.data?.status === 200 ? (projectsQuery.data.payload as TabProject[]) : []), [projectsQuery.data]);
  const loaded = projectsQuery.data?.status === 200;
  const live = useMemo(() => projects.filter((project) => !isArchivedProject(project)), [projects]);
  const archived = useMemo(() => projects.filter((project) => isArchivedProject(project)), [projects]);
  const liveById = useMemo(() => new Map(live.map((project) => [project.id, project])), [live]);
  // Pinned projects in the pin order, as the session list has them under Pinned.
  const pinOrder = useSidebarOrder(
    sidebarOrderScope("pins"),
    (pins?.pinnedItems ?? []).flatMap((item) => (item.type === "project" ? (liveById.get(item.id) ?? []) : [])),
    (project) => `project:${project.id}`,
    (project) => project.updatedAt,
  );
  const pinnedKey = pinOrder.items.map((project) => project.id).join();
  const label = useMemo(() => projectLabels(projects), [projects]);
  const model = useMemo(
    () => buildProjectsModel({ live, pinned: pinOrder.items, archived, order: settings.order, query, archivedOpen: settings.archivedOpen, label: (id) => label(id), now }),
    // The pin order's items are a new array every render; their IDs say what changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live, pinnedKey, archived, settings.order, settings.archivedOpen, query, label, now],
  );

  const selectedId = projectOfPath(location.pathname);
  const rowKeys = useMemo(() => model.rows.flatMap((row) => (row.kind === "caption" ? [] : [row.key])), [model]);
  const selectedKey = model.rows.find((row) => (row.kind === "project" || row.kind === "archived-project") && row.project.id === selectedId)?.key;
  const keyboard = useRowsKeyboard(rowKeys, selectedKey);
  // The unseen mark shows only while the user has something unseen: the bell's count follows a chat seen at once.
  const unseenShown = attention.count > 0;

  // `/` puts the focus in the field while the tab shows, unless the focus is where text is typed or in an overlay.
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "/" || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target && (takesText(target) || target.closest(OVERLAY))) return;
      event.preventDefault();
      field.current?.focus();
      field.current?.select();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active]);

  const openProject = (project: TabProject) => {
    onNavigate();
    // A live project's page opens at its Sessions; an archived one's at what was put away, where its branches are.
    if (isArchivedProject(project)) navigate({ to: APP_ROUTE_PATHS.projectBranches, params: { projectId: project.id }, hash: "put-away" });
    else navigate({ to: APP_ROUTE_PATHS.projectSessions, params: { projectId: project.id } });
  };
  const firstRow = () => tree.current?.querySelector<HTMLElement>("[data-list-row]") ?? null;
  const onFieldKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (model.first) openProject(model.first);
    } else if (event.key === "ArrowDown") {
      const row = firstRow();
      if (!row) return;
      event.preventDefault();
      row.focus();
    } else if (event.key === "Escape") {
      // Escape clears what is typed; with nothing typed it goes on (the phone's sidebar closes).
      if (!query) return field.current?.blur();
      event.preventDefault();
      setQuery("");
    }
  };
  const onTreeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Up from the first line goes back to the field.
    if (event.key === "ArrowUp" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.target === firstRow()) {
      event.preventDefault();
      field.current?.focus();
      return;
    }
    keyboard.onKeyDown(event);
  };

  const renderRow = (row: ProjectsRow, index: number) => {
    const focus = { rowKey: row.key, tabStop: keyboard.tabStopKey === row.key, onFocusRow: keyboard.onRowFocus };
    const previous = model.rows[index - 1];
    // Groups stand apart from what is above them, except at the top or under a caption.
    const spaced = previous && previous.kind !== "caption" ? "mt-4" : undefined;
    switch (row.kind) {
      case "caption":
        return (
          <ListCaption key={row.key} count={row.count} className="mt-4 mb-1 h-7 pl-2.5">
            {row.text}
          </ListCaption>
        );
      case "project":
        return (
          <ProjectLine
            key={row.key}
            {...focus}
            project={row.project}
            label={row.label}
            found={row.found}
            calm={row.calm}
            pinned={row.pinned}
            selected={row.project.id === selectedId}
            unseen={unseenShown}
            now={now}
            onNavigate={onNavigate}
          />
        );
      case "archived":
        return <ArchivedGroupRow key={row.key} {...focus} open={row.open} count={row.count} onToggle={() => setSettings({ archivedOpen: !row.open })} className={spaced} />;
      case "archived-project":
        return (
          <ArchivedProjectRow
            key={row.key}
            {...focus}
            parentKey={row.parentKey}
            project={row.project}
            label={row.label}
            name={row.found ? <FoundName label={row.label} found={row.found} /> : undefined}
            selected={row.project.id === selectedId}
            onNavigate={onNavigate}
          />
        );
      case "all-archived":
        return (
          <QuietRow
            key={row.key}
            {...focus}
            parentKey={row.parentKey}
            level={1}
            icon={<ArrowRight className={cn("size-3", TONE.dim)} aria-hidden="true" />}
            onActivate={() => {
              onNavigate();
              navigate({ to: APP_ROUTE_PATHS.archived });
            }}
          >
            All archived work…
          </QuietRow>
        );
      case "new-project":
        return <NewProjectRow key={row.key} {...focus} button={row.button} onNavigate={onNavigate} className={row.button ? undefined : spaced} />;
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-border px-3 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className={cn(
              // Only the border and the ring follow the focus with a transition: a background that did would pass through
              // grey for a moment when the theme changes.
              "flex h-[34px] min-w-0 flex-1 items-center gap-1.5 rounded-[7px] border bg-background px-2.5 transition-[border-color,box-shadow] max-md:h-11",
              "focus-within:border-cyan-600/60 focus-within:ring-[3px] focus-within:ring-cyan-600/15 dark:focus-within:border-cyan-400/60 dark:focus-within:ring-cyan-400/15",
              query ? "border-cyan-600/60 dark:border-cyan-400/60" : "border-border",
            )}
          >
            <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              ref={field}
              type="text"
              role="searchbox"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onFieldKeyDown}
              placeholder="Find a project"
              aria-label="Find a project by name"
              aria-controls={listId}
              aria-keyshortcuts="/"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground md:text-[11.5px]"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear"
                title="Clear (Escape)"
                onClick={() => {
                  setQuery("");
                  field.current?.focus();
                }}
                className="-mr-1 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 max-md:size-7"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            ) : (
              <kbd aria-hidden="true" className="hidden h-3.5 shrink-0 items-center rounded border border-border px-1 font-sans text-[10px] leading-none text-muted-foreground md:inline-flex">
                /
              </kbd>
            )}
          </div>
          <OrderMenu order={settings.order} onOrder={(order) => setSettings({ order })} />
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pt-1 pb-[max(0.625rem,env(safe-area-inset-bottom))] [--row-menu:0px] max-md:[--row-menu:30px] scrollbar-thin scrollbar-track-transparent scrollbar-thumb-muted-foreground/20 hover:scrollbar-thumb-muted-foreground/30">
        {!loaded && projectsQuery.isPending ? (
          // Lines in the shape of the tab's while its first answer loads.
          <div role="status" aria-label="Loading projects" className="pt-8">
            <SkeletonRows count={12} shape="line" />
          </div>
        ) : null}
        {!loaded && projectsQuery.isError ? (
          <div className="p-4 text-sm" role="alert">
            Could not load your projects.{" "}
            <Button variant="ghost" size="sm" onClick={() => void projectsQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : null}
        {loaded && model.empty === "no-projects" ? (
          <div className="px-2 pt-4 pb-1 text-center">
            <p className="text-sm text-muted-foreground">No projects yet</p>
            <p className="mt-1 text-xs text-muted-foreground">Connect a repository and a worker to start.</p>
          </div>
        ) : null}
        {loaded && model.empty === "no-match" ? (
          <div className="px-2 py-3 text-xs text-muted-foreground" role="status">
            No project matches “{query.trim()}”.{" "}
            <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setQuery("")}>
              Clear
            </Button>
          </div>
        ) : null}
        {loaded ? (
          <div ref={tree} id={listId} role="tree" aria-label="Projects" onKeyDown={onTreeKeyDown} className="[&>[data-list-row]]:h-8 [&>[data-list-row]]:pl-2 max-md:[&>[data-list-row]]:h-11">
            {model.rows.map(renderRow)}
          </div>
        ) : null}
        {model.found && model.found.shown > 0 ? (
          <div className="flex h-6 items-center pl-2.5 text-[10.5px] text-muted-foreground tabular-nums" role="status">
            {model.found.shown} of {model.found.total} {model.found.total === 1 ? "project" : "projects"}
          </div>
        ) : null}
      </div>
    </div>
  );
}
