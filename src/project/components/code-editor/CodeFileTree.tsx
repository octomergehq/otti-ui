import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { compareFileTreeEntries, type FileTree as FileTreeModel, type FileTreeRowAttributes, type FileTreeRowDecoration, type FileTreeSortEntry, type FileTreeVisibleRow } from "@pierre/trees";
import { FileTree, useFileTree } from "@pierre/trees/react";
import { AlertCircle, ChevronsDownUp, Files, FileSearch, GitBranch, Loader2, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { treeDensity, treeHostStyle, useCodeThemeType } from "@/app/pierre/pierre-theme";
import { ROOT_DIRECTORY, type CodeEntry, type DirectoryLoadState } from "../branch-code-loader";

/** What a failed directory load tells the user, and whether a retry is worth offering. */
export function describeDirectoryLoadError(state: Extract<DirectoryLoadState, { status: "error" }>): { message: string; hint: string | null } {
  const retryAfterSeconds = state.retryAfterMs === undefined ? null : Math.max(1, Math.round(state.retryAfterMs / 1000));
  return {
    message: state.error,
    hint: state.retryable
      ? retryAfterSeconds === null
        ? "The branch files are temporarily unavailable. Retry when they are ready."
        : `The branch files are temporarily unavailable. Retry in about ${retryAfterSeconds}s.`
      : null,
  };
}

/** A failed listing: the branch's (large, in place of the tree) or an open folder's (compact, named, over the tree). */
function DirectoryLoadError({ state, onRetry, folder }: { state: Extract<DirectoryLoadState, { status: "error" }>; onRetry: () => void; folder?: string }) {
  const { message, hint } = describeDirectoryLoadError(state);
  const compact = folder !== undefined;
  return (
    <div role="alert" className={cn("text-destructive", compact ? "space-y-1 px-2.5 py-1.5 text-xs" : "space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-3 text-sm")}>
      <p className="flex items-start gap-2 [overflow-wrap:anywhere]">
        <AlertCircle className={cn("shrink-0", compact ? "mt-0.5 h-3 w-3" : "mt-0.5 h-4 w-4")} aria-hidden="true" />
        <span>
          {compact && <span className="font-medium">{folder}: </span>}
          {message}
        </span>
      </p>
      {hint && <p className={cn("text-muted-foreground", compact && "pl-5")}>{hint}</p>}
      <Button type="button" variant="outline" size="sm" className={cn("cursor-pointer", compact && "ml-5 h-7 px-2 text-xs")} onClick={onRetry}>
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        Retry
      </Button>
    </div>
  );
}

export type CodeFileTreeProps = {
  directoryStates: Record<string, DirectoryLoadState>;
  /** The open folders (`/src`, the root too), kept by the viewer: a folder opened under a closed one stays open in it. */
  expanded: ReadonlySet<string>;
  selectedPath: string | null;
  /** The chosen file while it loads (its row shimmers), and the file still on screen meanwhile (its row's selection
   * fades); both null once the chosen file shows. */
  loadingPath?: string | null;
  shownPath?: string | null;
  /** Files with unsaved edits: a dot at the end of their rows. */
  unsaved: ReadonlySet<string>;
  /** A folder opened or closed in the tree (a click, the arrow keys). Opening a folder in a row of folders opens the
   * ones before it too, each reported. */
  onDirectoryOpenChange: (directory: string, open: boolean) => void;
  onSelectFile: (entry: CodeEntry) => void;
  onRetry: (directory: string) => void;
  /** Focus the open file's row when the tree shows (a drawer that opens). */
  focusSelected?: boolean;
};

/** The tree's name for a file or folder of the viewer: `/src/app.ts` is `src/app.ts`, the folder `/src` is `src/`. */
const treePath = (path: string, directory: boolean) => `${path.replace(/^\/+/, "")}${directory ? "/" : ""}`;
/** The viewer's name for a row of the tree: `src/` is `/src`. */
const codePath = (path: string) => `/${path.replace(/\/$/, "")}`;
/** The folders a path is in, outermost first, without the root: `/a/b/c.ts` is in `/a` and `/a/b`. */
function foldersOf(path: string): string[] {
  const folders: string[] = [];
  for (let at = path.indexOf("/", 1); at !== -1; at = path.indexOf("/", at + 1)) folders.push(path.slice(0, at));
  return folders;
}
const depthOf = (directory: string) => (directory === ROOT_DIRECTORY ? 0 : directory.split("/").length - 1);
/** An open folder that shows: every folder it is in is open too. */
const isShown = (directory: string, expanded: ReadonlySet<string>) => expanded.has(directory) && foldersOf(directory).every((folder) => expanded.has(folder));

/** The server's order: folders first, then names as people read them (`file2` before
 * `file10`), case and accents aside. */
const NAMES = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const compareCodeEntries = (left: FileTreeSortEntry, right: FileTreeSortEntry) =>
  left.isDirectory !== right.isDirectory ? (left.isDirectory ? -1 : 1) : NAMES.compare(left.basename, right.basename) || compareFileTreeEntries(left, right);

const TREE_LABELS = { folderLoading: "Loading…", folderLoadError: "Failed to load" };
const UNSAVED: FileTreeRowDecoration = { icon: { name: "file-tree-icon-dot", width: 7, height: 7 }, title: "Unsaved changes" };
const EMPTY_FOLDER: FileTreeRowDecoration = { text: "Empty folder" };

/**
 * The tree's own rules (inside its shadow root, over Pierre's): the chosen file whose read still runs shimmers (the
 * app's shimmer, styles/globals.css, whose keyframes the shadow root needs a copy of), the one still on screen
 * meanwhile keeps a fainter selection; a file with unsaved edits ends with a blue dot; a folder's failed read says so
 * in red; the guides show down every open folder, as they did, not on hover alone; a row of folders
 * (`packages/landing-page`) has its slashes muted and no underline under a folder (it isn't a target of its own: there
 * is no drag and drop); and the focus ring is the keyboard's alone, as the app's lists draw it.
 */
const TREE_CSS = `
@keyframes code-file-shimmer {
  0% { background-position: 200% center; }
  100% { background-position: -200% center; }
}
[data-type="item"][data-code-loading] {
  background-image: linear-gradient(90deg, transparent 0%, color-mix(in oklab, var(--foreground) 9%, transparent) 50%, transparent 100%);
  background-size: 200% 100%;
  background-repeat: no-repeat;
  animation: code-file-shimmer 1.4s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  [data-type="item"][data-code-loading] { animation: none; }
}
[data-type="item"][data-code-fading]:not([data-item-selected="true"]) {
  background-color: color-mix(in oklab, var(--muted) 45%, transparent);
}
[data-item-section="decoration"] svg { fill: currentColor; }
[data-type="item"][data-code-unsaved] [data-item-section="decoration"] { color: #3b82f6; }
[data-item-type="folder"] [data-item-section="decoration"] { font-size: 12px; }
[data-item-load-state="error"] [data-item-section="load-label"] { color: var(--destructive); }
[data-item-section="spacing-item"] { opacity: 1; }
[data-item-flattened-subitems] { color: var(--trees-fg-muted); }
[data-item-flattened-subitem] { color: var(--trees-fg); }
[data-item-flattened-subitem]:hover { text-decoration: none; }
[data-type="item"]:not(:focus-visible)::before { display: none; }
`;

/** What the tree's callbacks read: they are given once, when the tree is made, and read the latest through this. */
type TreeView = {
  loading: string | null;
  fading: string | null;
  unsaved: ReadonlySet<string>;
  directoryStates: Record<string, DirectoryLoadState>;
  onDirectoryOpenChange: (directory: string, open: boolean) => void;
  onSelectFile: (entry: CodeEntry) => void;
};

function rowAttributes(row: FileTreeVisibleRow, view: TreeView): FileTreeRowAttributes | undefined {
  if (row.kind !== "file") return undefined;
  const attributes: FileTreeRowAttributes = {};
  if (row.path === view.loading) attributes["data-code-loading"] = "";
  else if (row.path === view.fading) attributes["data-code-fading"] = "";
  if (view.unsaved.has(codePath(row.path))) attributes["data-code-unsaved"] = "";
  return attributes;
}

/** A file with unsaved edits ends with a dot; an open folder with nothing in it says so. */
function rowDecoration(row: FileTreeVisibleRow, unsaved: ReadonlySet<string>): FileTreeRowDecoration | null {
  if (row.kind === "file") return unsaved.has(codePath(row.path)) ? UNSAVED : null;
  return row.isExpanded && !row.hasChildren ? EMPTY_FOLDER : null;
}

/** Selects the file `path` alone (nothing, for null or a path the tree hasn't listed). */
function selectOnly(model: FileTreeModel, path: string | null) {
  const item = path === null ? null : model.getItem(path);
  const target = item && !item.isDirectory() ? item.getPath() : null;
  const selected = model.getSelectedPaths();
  if (target === null ? selected.length === 0 : selected.length === 1 && selected[0] === target) return;
  for (const other of selected) if (other !== target) model.getItem(other)?.deselect();
  if (target !== null && !selected.includes(target)) item!.select();
}

/**
 * Draws a folder's listing as the viewer last read it (the root's for `/`), once the folder itself is in the tree
 * (until then `drawn`, which holds the listing each folder shows, doesn't hold it, and the next pass tries again): the
 * entries of its last read, which a read running again or failed keeps showing; a first read still running says
 * Loading… on the folder's row, a failed one Failed to load.
 */
function drawListing(model: FileTreeModel, directory: string, state: DirectoryLoadState, drawn: Map<string, DirectoryLoadState>) {
  const folder = directory === ROOT_DIRECTORY ? null : treePath(directory, true);
  if (folder !== null && !model.getItem(folder)) return;
  drawn.set(directory, state);
  try {
    if (state.status === "ready" || state.entries.length > 0) {
      const folders = state.entries.filter((entry) => entry.type === "directory");
      // Every folder of the listing is unread until its own listing comes: only new ones take that (Pierre keeps the
      // children of those it has).
      model.replaceChildren(folder, {
        paths: state.entries.map((entry) => treePath(entry.path, entry.type === "directory")),
        unloadedDirectories: folders.map((entry) => treePath(entry.path, true)),
      });
      // A folder listed anew (gone and back) is empty and unread again: its own listing is drawn again, after this one.
      for (const entry of folders) if (drawn.has(entry.path) && model.getDirectoryLoadState(treePath(entry.path, true)) === "unloaded") drawn.delete(entry.path);
    }
    if (folder !== null && state.status === "error") model.beginChildLoad(folder).fail(state.error);
    else if (folder !== null && state.status === "loading" && state.entries.length === 0) model.beginChildLoad(folder);
  } catch (error) {
    // A listing the tree refuses (Pierre validates each one): the folder shows what it had.
    console.error(`The files of ${directory} could not be shown`, error);
  }
}

/** The mounted row of `path` in the tree's shadow root (not a copy of it). */
function rowElement(model: FileTreeModel, path: string): HTMLElement | null {
  for (const element of model.getFileTreeContainer()?.shadowRoot?.querySelectorAll<HTMLElement>('[data-type="item"]') ?? []) {
    if (element.dataset.itemPath === path && element.dataset.fileTreeStickyRow !== "true" && element.dataset.itemParked !== "true") return element;
  }
  return null;
}

/** The row an event inside the tree happened on, through its shadow root. */
function eventRow(event: ReactMouseEvent<HTMLElement>): HTMLElement | null {
  for (const target of event.nativeEvent.composedPath()) {
    if (target === event.currentTarget) break;
    if (target instanceof HTMLElement && target.dataset.type === "item") return target;
  }
  return null;
}

/**
 * The branch's files, one directory listed at a time as it opens, in Pierre's tree (@pierre/trees, styled by
 * src/app/pierre/pierre-theme.ts) drawn like VS Code's explorer: folders by their chevron alone, a file by its kind's
 * icon, a guide down each open folder, and a folder whose only entry is a folder on the same row as it
 * (`packages/landing-page`). The tree scrolls itself, drawing only the rows on screen: it fills the height it is given.
 *
 * The viewer keeps the listings and the open folders; the tree draws them (`drawListing`, the open folders) and
 * reports what the reader opens, closes and picks. The open file is the selected row: a click on a file, or Enter or
 * Space on it, opens it; a click on a folder opens or closes it; the arrow keys move between the rows (right and left
 * open and close folders); and whatever else selects rows (a click on a folder, Shift, ⌘A) leaves the selection on the
 * open file.
 */
export function CodeFileTree({ directoryStates, expanded, selectedPath, loadingPath = null, shownPath = null, unsaved, onDirectoryOpenChange, onSelectFile, onRetry, focusSelected = false }: CodeFileTreeProps) {
  const themeType = useCodeThemeType();
  const loading = loadingPath ? treePath(loadingPath, false) : null;
  const fading = loadingPath && shownPath && shownPath !== selectedPath ? treePath(shownPath, false) : null;
  const view = useRef<TreeView>({ loading, fading, unsaved, directoryStates, onDirectoryOpenChange, onSelectFile });
  view.current = { loading, fading, unsaved, directoryStates, onDirectoryOpenChange, onSelectFile };
  /** The file the selection stays on: the open one, or the one just picked until the viewer opens it. */
  const wanted = useRef<string | null>(null);
  /** Set while the tree's selection is being put back on `wanted`, whose own changes aren't the reader's. */
  const syncing = useRef(false);
  const modelRef = useRef<FileTreeModel | null>(null);
  const select = (path: string | null) => {
    const model = modelRef.current;
    if (!model) return;
    syncing.current = true;
    try {
      selectOnly(model, path);
    } finally {
      syncing.current = false;
    }
  };
  const density = treeDensity();
  const { model } = useFileTree({
    paths: [],
    sort: compareCodeEntries,
    flattenEmptyDirectories: true,
    icons: { set: "complete", colored: true },
    // The rows' heights as they were (VS Code's 22 px, 32 px under a finger), at the density's spacing.
    density,
    itemHeight: density === "relaxed" ? 32 : 22,
    labels: TREE_LABELS,
    unsafeCSS: TREE_CSS,
    getRowAttributes: (row) => rowAttributes(row, view.current),
    renderRowDecoration: ({ row }) => rowDecoration(row, view.current.unsaved),
    onExpandedChange: (path, open) => view.current.onDirectoryOpenChange(codePath(path), open),
    // A folder clicked to open or close it, Shift or ⌘ clicks, ⌘A: the selection goes back to the open file (a file
    // picked is opened by the click itself, below).
    onSelectionChange: () => {
      if (!syncing.current) queueMicrotask(() => select(wanted.current));
    },
  });
  modelRef.current = model;

  // The listings, as the viewer reads them; the open folders; and the open file, selected and brought into view once
  // its row shows (the folders to it open as their listings come).
  const drawn = useRef(new Map<string, DirectoryLoadState>());
  const shownSelection = useRef<string | null | undefined>(undefined);
  const pendingReveal = useRef<string | null>(null);
  useLayoutEffect(() => {
    const listings = drawn.current;
    // The viewer read another source's files (it starts over with nothing read): so does the tree.
    if ([...listings.keys()].some((directory) => !Object.hasOwn(directoryStates, directory))) {
      model.resetPaths([]);
      listings.clear();
    }
    // Parents first: a folder's listing waits for the folder to be listed.
    for (const directory of Object.keys(directoryStates).sort((left, right) => depthOf(left) - depthOf(right))) {
      const state = directoryStates[directory]!;
      if (listings.get(directory) !== state) drawListing(model, directory, state, listings);
    }
    // A closed folder hides what is open in it, also on a row of folders it heads.
    model.setExpandedPaths([...expanded].filter((directory) => directory !== ROOT_DIRECTORY && isShown(directory, expanded)).map((directory) => treePath(directory, true)));

    const target = selectedPath ? treePath(selectedPath, false) : null;
    if (shownSelection.current !== target) {
      shownSelection.current = target;
      pendingReveal.current = target;
    }
    wanted.current = target;
    select(target);
    const reveal = pendingReveal.current;
    if (reveal !== null && model.getItem(reveal) && foldersOf(codePath(reveal)).every((folder) => expanded.has(folder))) {
      pendingReveal.current = null;
      model.scrollToPath(reveal, { offset: "nearest", focus: false });
    }
  }, [directoryStates, expanded, model, selectedPath]);

  // The open file's row takes the focus when the tree shows in a drawer opened for it, unless the focus moved on
  // meanwhile (the arrow keys between the sidebar's tabs keep it there). Its row may need the tree scrolled to it first.
  useLayoutEffect(() => {
    const path = wanted.current;
    if (!focusSelected || path === null || !model.getItem(path) || !selectedPath || !foldersOf(selectedPath).every((folder) => expanded.has(folder))) return;
    model.scrollToPath(path, { offset: "nearest", focus: true });
    const before = document.activeElement;
    let cancelled = false;
    let frame = 0;
    let attempts = 0;
    const focusRow = () => {
      if (cancelled || document.activeElement !== before) return;
      const row = rowElement(model, path);
      if (row) row.focus({ preventScroll: true });
      else if (++attempts < 4) frame = window.requestAnimationFrame(focusRow);
    };
    queueMicrotask(focusRow);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
    // Once, when the tree shows: picking files afterwards keeps the focus where the reader puts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSelected, model]);

  // The rows read their loading, fading and unsaved states through `view`: drawn again when they change.
  useEffect(() => {
    if (model.getFileTreeContainer()) model.render({});
  }, [model, loading, fading, unsaved]);

  const hostStyle = useMemo(() => ({ ...treeHostStyle(themeType), "--trees-level-gap-override": "1px" }) as CSSProperties, [themeType]);
  const rootState = directoryStates[ROOT_DIRECTORY];
  // The failed listings of the folders that show open, where their entries would be, in the tree's order.
  const failedFolders = Object.entries(directoryStates)
    .flatMap(([directory, state]) => (directory !== ROOT_DIRECTORY && state.status === "error" && isShown(directory, expanded) ? [{ directory, state }] : []))
    .sort((left, right) => NAMES.compare(left.directory, right.directory));
  return (
    <nav aria-label="Files" className="flex min-h-0 flex-1 flex-col">
      {(!rootState || (rootState.status === "loading" && rootState.entries.length === 0)) && (
        <div className="flex items-center gap-2 rounded-md px-3 py-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Loading files…
        </div>
      )}
      {rootState?.status === "error" && (
        <div className="shrink-0 p-1.5">
          <DirectoryLoadError state={rootState} onRetry={() => onRetry(ROOT_DIRECTORY)} />
        </div>
      )}
      {rootState?.status === "ready" && rootState.entries.length === 0 && (
        <div className="m-1.5 rounded-lg border border-dashed border-border px-3 py-8 text-center text-sm text-muted-foreground">The branch has no files yet.</div>
      )}
      {failedFolders.length > 0 && (
        <div className="max-h-[40%] shrink-0 overflow-y-auto border-b border-border py-1">
          {failedFolders.map(({ directory, state }) => (
            <DirectoryLoadError key={directory} state={state} folder={directory.replace(/^\/+/, "")} onRetry={() => onRetry(directory)} />
          ))}
        </div>
      )}
      <FileTree
        model={model}
        className="min-h-0 flex-1 pt-1"
        style={hostStyle}
        onClick={(event) => {
          // A file picked (a click, Enter or Space): the viewer opens it, its row stays selected meanwhile.
          const row = eventRow(event);
          const path = row?.dataset.itemType === "file" ? row.dataset.itemPath : undefined;
          if (!path) return;
          const file = codePath(path);
          const folder = file.slice(0, file.lastIndexOf("/")) || ROOT_DIRECTORY;
          const entry = view.current.directoryStates[folder]?.entries.find((candidate) => candidate.path === file);
          if (!entry) return;
          wanted.current = path;
          view.current.onSelectFile(entry);
        }}
        // A row's whole path on hover, as each row had it. (Moves, not mouseover: the shadow root keeps a move from row
        // to row to itself.)
        onMouseMove={(event) => {
          const path = eventRow(event)?.dataset.itemPath?.replace(/\/$/, "") ?? "";
          if (event.currentTarget.title === path) return;
          if (path) event.currentTarget.title = path;
          else event.currentTarget.removeAttribute("title");
        }}
        onMouseLeave={(event) => event.currentTarget.removeAttribute("title")}
      />
    </nav>
  );
}

/** The tree's head, in the drawer and where it is docked: its name, the branch (once known), and Refresh. A skill's
 * files have this head; a branch's have the sidebar's tabs (`CodeSidebarHead`). */
export function CodeFileTreeHead({ branchName, refreshing, onRefresh }: { branchName: string | null; refreshing: boolean; onRefresh: () => void }) {
  return (
    <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border pl-3 pr-1">
      <span className="text-[12.5px] font-semibold">Files</span>
      {branchName ? (
        <span className="min-w-0 truncate rounded bg-muted px-1.5 font-mono text-[11px] text-muted-foreground" title={branchName}>
          {branchName}
        </span>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="ml-auto size-7 text-muted-foreground"
        onClick={onRefresh}
        disabled={refreshing}
        aria-label="Refresh files"
        title="Refresh files"
      >
        <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} aria-hidden="true" />
      </Button>
    </div>
  );
}

/** The views of a branch's sidebar: its files, and Search. */
export type CodeSidebarView = "files" | "search";
const SIDEBAR_TABS: ReadonlyArray<{ view: CodeSidebarView; label: string; Icon: typeof Files }> = [
  { view: "files", label: "Files", Icon: Files },
  { view: "search", label: "Search", Icon: Search },
];

/**
 * A branch's sidebar head: Files and Search as tabs, as VS Code's activity bar puts
 * them at the top of its side bar, and the shown view's actions after them. The arrow keys move between the tabs. A
 * narrow sidebar shows the tabs' icons alone.
 */
export function CodeSidebarHead({
  view,
  onViewChange,
  ids,
  shortcuts,
  children,
}: {
  view: CodeSidebarView;
  /** A tab chosen: by a click (Search's field then takes the focus) or by the arrow keys (the focus stays on the tabs). */
  onViewChange: (view: CodeSidebarView, how: "click" | "keyboard") => void;
  /** Each tab's id and the panel's (`aria-controls`). */
  ids: { files: string; search: string; panel: string };
  /** Each tab's shortcut, for its title. */
  shortcuts: Partial<Record<CodeSidebarView, string>>;
  children: ReactNode;
}) {
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const at = SIDEBAR_TABS.findIndex((tab) => tab.view === view);
    const next = event.key === "Home" ? 0 : event.key === "End" ? SIDEBAR_TABS.length - 1 : (at + (event.key === "ArrowRight" ? 1 : -1) + SIDEBAR_TABS.length) % SIDEBAR_TABS.length;
    const chosen = SIDEBAR_TABS[next]!.view;
    onViewChange(chosen, "keyboard");
    window.requestAnimationFrame(() => document.getElementById(ids[chosen])?.focus());
  };
  return (
    <div className="@container flex h-9 shrink-0 items-center gap-1 border-b border-border pr-1 pl-1">
      <div role="tablist" aria-label="Sidebar" className="flex h-full shrink-0 items-stretch" onKeyDown={onKeyDown}>
        {SIDEBAR_TABS.map(({ view: tab, label, Icon }) => {
          const selected = tab === view;
          const shortcut = shortcuts[tab];
          return (
            <button
              key={tab}
              id={ids[tab]}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={ids.panel}
              tabIndex={selected ? 0 : -1}
              title={shortcut ? `${label} (${shortcut})` : label}
              onClick={() => onViewChange(tab, "click")}
              className={cn(
                "relative flex items-center gap-1.5 px-2 text-[12.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                "after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full",
                selected ? "text-foreground after:bg-foreground/80" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-[15px] shrink-0" aria-hidden="true" />
              <span className="hidden @min-[13.5rem]:inline">{label}</span>
            </button>
          );
        })}
      </div>
      <div className="ml-auto flex min-w-0 items-center gap-0.5">{children}</div>
    </div>
  );
}

/** One of the sidebar head's actions: an icon, its name on hover. */
export function CodeSidebarAction({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="icon" className="size-7 text-muted-foreground" onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      {children}
    </Button>
  );
}

/** The Files tab's actions: Go to file, Collapse folders, Refresh. */
export function CodeFilesActions({ goToFileShortcut, refreshing, onGoToFile, onCollapse, onRefresh }: { goToFileShortcut: string; refreshing: boolean; onGoToFile: () => void; onCollapse: () => void; onRefresh: () => void }) {
  return (
    <>
      <CodeSidebarAction label={`Go to file… (${goToFileShortcut})`} onClick={onGoToFile}>
        <FileSearch className="size-3.5" aria-hidden="true" />
      </CodeSidebarAction>
      <CodeSidebarAction label="Collapse folders" onClick={onCollapse}>
        <ChevronsDownUp className="size-3.5" aria-hidden="true" />
      </CodeSidebarAction>
      <CodeSidebarAction label="Refresh files" onClick={onRefresh} disabled={refreshing}>
        <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} aria-hidden="true" />
      </CodeSidebarAction>
    </>
  );
}

/** The Search tab's actions: Refresh, Clear, and Collapse all (Expand all while every file is folded). */
export function CodeSearchActions({ hasResults, allCollapsed, onRefresh, onClear, onCollapseAll }: { hasResults: boolean; allCollapsed: boolean; onRefresh: () => void; onClear: () => void; onCollapseAll: (collapse: boolean) => void }) {
  return (
    <>
      <CodeSidebarAction label="Refresh search" onClick={onRefresh} disabled={!hasResults}>
        <RefreshCw className="size-3.5" aria-hidden="true" />
      </CodeSidebarAction>
      <CodeSidebarAction label="Clear search" onClick={onClear} disabled={!hasResults}>
        <X className="size-3.5" aria-hidden="true" />
      </CodeSidebarAction>
      <CodeSidebarAction label={allCollapsed ? "Expand all" : "Collapse all"} onClick={() => onCollapseAll(!allCollapsed)} disabled={!hasResults}>
        <ChevronsDownUp className={cn("size-3.5", allCollapsed && "rotate-180")} aria-hidden="true" />
      </CodeSidebarAction>
    </>
  );
}

/** The branch whose files the Files tab lists, over them (as VS Code's explorer names its folder). */
export function CodeBranchRow({ branchName }: { branchName: string }) {
  return (
    <div className="flex h-7 shrink-0 items-center gap-1.5 px-2.5 text-[11.5px] text-muted-foreground" title={branchName}>
      <GitBranch className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 truncate font-mono">{branchName}</span>
    </div>
  );
}
