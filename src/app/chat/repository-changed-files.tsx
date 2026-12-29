/**
 * The files a diff changes, beside the chosen file's diff: the working tree's, a commit's and a comparison's on the
 * Git page. They show in their folders, as Pierre's tree draws them (@pierre/trees, styled by
 * src/app/pierre/pierre-theme.ts): each file by its kind's icon and its name in its status's colour, where a renamed
 * file was, its line counts, and its status's letter; each folder by its chevron and how many files are under it,
 * with a folder whose only entry is a folder on the same row (`hooks/tests`). The list is as wide as the reader drags
 * its edge, every list at the width chosen last; in a narrow panel it is a menu above the diff instead.
 *
 * The open file is the tree's selected row. Clicking a file opens it, clicking a folder opens or closes it; the arrow
 * keys move through the rows and open the file they reach (right and left open and close folders), as Enter does.
 *
 * Sizes follow the device and the arrangement follows the view's own width: its
 * controls are a phone's below the `md` breakpoint (44 px, 16 px form text, so iOS doesn't zoom) and a pointer's from
 * it, whatever the view's width, while the list goes beside the diff from 640 px of the view's own width. Narrower,
 * the list and the diff have a least height: a phone's view scrolls as a whole, while a desktop's, such as the Git view
 * beside a chat, keeps its toolbar and commit form in place and gives the diff what is left down to a window about
 * 700 px high.
 */
import { useEffect, useId, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import type { FileTree as FileTreeModel, FileTreeRowDecoration, FileTreeVisibleRow, GitStatus, GitStatusEntry } from "@pierre/trees";
import { FileTree, useFileTree } from "@pierre/trees/react";
import { ResizeHandle } from "@/app/components/ResizeHandle";
import { setStoredSize, useStoredSize } from "@/app/components/stored-size";
import { CODE_FONT, TREE_ICONS, treeDensity, treeHostStyle, useCodeThemeType } from "@/app/pierre/pierre-theme";
import { useElementWidth } from "@/platform-hooks/use-element-width";
import { changedFilesByFolder, changedFilesInTreeOrder, changedFilesPerFolder, changedFileTree, compareChangedFileEntries, renamedFrom } from "./repository-file-tree";

export type RepositoryChangedFile = {
  path: string;
  /** A renamed file's path before the change. */
  previousPath?: string | null;
  status: "added" | "modified" | "deleted" | "renamed" | "type_changed" | "unmerged" | "unknown";
  additions: number | null;
  deletions: number | null;
  binary: boolean;
  /** A Git repository of its own inside the checkout, which no commit of the branch holds. */
  nested?: true;
};

const FILES_WIDTH_KEY = "r5d:git-files-width";
const DEFAULT_FILES_WIDTH = 288;
const MIN_FILES_WIDTH = 160;
/** What the diff keeps of the row however wide the list is dragged. */
const MIN_DIFF_WIDTH = 320;

/** The file the list shows first, in the tree's order: the one a diff shows until the reader chooses another. */
export function firstChangedFile<File extends RepositoryChangedFile>(files: readonly File[]): File | null {
  return changedFilesInTreeOrder(changedFileTree(files))[0] ?? null;
}

export function fileStatusLabel(file: Pick<RepositoryChangedFile, "status">) {
  return file.status === "type_changed" ? "type changed" : file.status;
}

export function LineCounts({ additions, deletions }: { additions: number | null; deletions: number | null }) {
  if (additions === null || deletions === null) return null;
  return (
    <>
      <span className="text-emerald-700 dark:text-emerald-400">+{additions.toLocaleString()}</span>
      <span className="text-red-600 dark:text-red-400">−{deletions.toLocaleString()}</span>
    </>
  );
}

export function changedFileLabel(file: RepositoryChangedFile) {
  return file.previousPath ? `${file.previousPath} → ${file.path}` : file.path;
}

function changedFileFacts(file: RepositoryChangedFile) {
  return `${fileStatusLabel(file)}${file.binary ? " · binary" : file.additions === null || file.deletions === null ? "" : ` · +${file.additions} −${file.deletions}`}`;
}

/**
 * Each status as Pierre's Git lane draws it: its letter and its colour on the row. A type change shows as modified; an
 * unmerged file takes the lane's "untracked" (U, which no change here is), retitled and recoloured; an unknown
 * status has none.
 */
const GIT_STATUS: Partial<Record<RepositoryChangedFile["status"], GitStatus>> = {
  added: "added",
  modified: "modified",
  deleted: "deleted",
  renamed: "renamed",
  type_changed: "modified",
  unmerged: "untracked",
};
/** Every folder here holds changes: none says so (the tree's dot on a folder with changes in it). */
const TREE_LABELS = { gitStatusTitles: { untracked: "Unmerged" }, containsGitStatusTitle: "" };

function gitStatusOf(files: readonly RepositoryChangedFile[]): GitStatusEntry[] {
  return files.flatMap((file) => {
    const status = GIT_STATUS[file.status];
    return status ? [{ path: file.path, status }] : [];
  });
}

/** A file's row ends with where it was (renamed) and its line counts; a folder's with how many files are under it. */
function rowDecoration(row: FileTreeVisibleRow, files: ReadonlyMap<string, RepositoryChangedFile>, folders: ReadonlyMap<string, number>): FileTreeRowDecoration | null {
  if (row.kind === "directory") {
    const count = folders.get(row.path.replace(/\/$/, ""));
    return count === undefined ? null : { text: `${count.toLocaleString()} ${count === 1 ? "file" : "files"}` };
  }
  const file = files.get(row.path);
  if (!file) return null;
  const moved = renamedFrom(file);
  const parts = [
    ...(moved ? [{ text: moved }] : []),
    ...(file.binary || file.nested
      ? [{ text: file.nested ? "repository" : "binary" }]
      : file.additions === null || file.deletions === null
        ? []
        : [
            { text: `+${file.additions.toLocaleString()}`, color: "var(--change-added)" },
            { text: `−${file.deletions.toLocaleString()}`, color: "var(--change-deleted)" },
          ]),
  ];
  if (!parts.length && file.status !== "type_changed" && file.status !== "unknown") return null;
  const said = [
    ...(file.status === "type_changed" || file.status === "unknown" ? [fileStatusLabel(file)] : []),
    ...(moved ? [moved] : []),
    file.nested ? "a Git repository of its own" : file.binary ? "binary" : file.additions === null || file.deletions === null ? null : `${file.additions} added, ${file.deletions} removed`,
  ].filter(Boolean);
  return { text: parts.map((part) => part.text).join(" "), title: said.join(", "), parts };
}

/**
 * The tree's own rules (inside its shadow root): a chosen file whose diff still loads shimmers, as the code viewer's
 * tree does; the one still on screen meanwhile fades; a file's line counts, in the code font, keep their room and its
 * name gives way (where a renamed file was takes at most about half the row, whole in its title); a tree narrower
 * than about 225 px drops every row's counts for the names, as the list did; folders have no dot for the changes in them,
 * which all of them hold; a guide runs down every open folder, not on hover alone; the focus ring is the keyboard's
 * alone, as the app's lists draw it. The shimmer is the app's (styles/globals.css).
 */
const TREE_CSS = `
@keyframes changed-file-shimmer {
  0% { background-position: 200% center; }
  100% { background-position: -200% center; }
}
[data-type="item"][data-change-loading] {
  background-image: linear-gradient(90deg, transparent 0%, color-mix(in oklab, var(--foreground) 9%, transparent) 50%, transparent 100%);
  background-size: 200% 100%;
  background-repeat: no-repeat;
  animation: changed-file-shimmer 1.4s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  [data-type="item"][data-change-loading] { animation: none; }
}
[data-type="item"][data-change-fading]:not([data-item-selected="true"]) {
  background-color: color-mix(in oklab, var(--muted) 45%, transparent);
}
[data-item-section="decoration"] {
  flex: none;
  margin-inline-start: auto;
  padding-inline-start: 8px;
}
[data-item-section="decoration"] > span {
  gap: 6px;
  max-width: none;
}
[data-item-type="file"] [data-item-section="decoration"] > span {
  font-family: ${CODE_FONT};
  font-size: 11px;
}
[data-item-section="decoration"] > span > span {
  flex: none;
}
[data-type="item"][data-change-renamed] [data-item-section="decoration"] > span > span:first-child {
  max-width: 45cqw;
  overflow: hidden;
  text-overflow: ellipsis;
}
[data-file-tree-virtualized-wrapper="true"] {
  container: changed-files / inline-size;
}
@container changed-files (max-width: 225px) {
  [data-item-section="decoration"] { display: none; }
}
[data-item-contains-git-change="true"] > [data-item-section="git"] {
  visibility: hidden;
}
[data-item-section="spacing-item"] { opacity: 1; }
[data-type="item"]:not(:focus-visible)::before { display: none; }
`;

/** What the tree's callbacks read: they are given once, when the tree is made, and read the latest through this. */
type TreeView = {
  files: ReadonlyMap<string, RepositoryChangedFile>;
  folders: ReadonlyMap<string, number>;
  selectedPath: string | null;
  loadingPath: string | null;
  shownPath: string | null;
  onSelect: (path: string) => void;
};

/** Selects `path` alone (nothing, for null): the tree's selection is the open file. */
function selectOnly(model: FileTreeModel, path: string | null) {
  const selected = model.getSelectedPaths();
  if (path === null ? selected.length === 0 : selected.length === 1 && selected[0] === path) return;
  for (const other of selected) if (other !== path) model.getItem(other)?.deselect();
  if (path !== null && !selected.includes(path)) model.getItem(path)?.select();
}

/** The paths' folders, outermost first (`src/`, `src/lib/`), as the tree names them. */
function foldersOf(paths: readonly string[]): string[] {
  const folders = new Set<string>();
  for (const path of paths) for (let at = path.indexOf("/"); at !== -1; at = path.indexOf("/", at + 1)) folders.add(path.slice(0, at + 1));
  return [...folders];
}

function ChangedFilesTree({
  files,
  selectedPath,
  loadingPath,
  shownPath,
  onSelect,
  className,
}: {
  files: readonly RepositoryChangedFile[];
  selectedPath: string | null;
  loadingPath: string | null;
  shownPath: string | null;
  onSelect: (path: string) => void;
  className?: string;
}) {
  const themeType = useCodeThemeType();
  const byPath = useMemo(() => new Map(files.map((file) => [file.path, file])), [files]);
  const folders = useMemo(() => changedFilesPerFolder(files), [files]);
  const view = useRef<TreeView>({ files: byPath, folders, selectedPath, loadingPath, shownPath, onSelect });
  view.current = { files: byPath, folders, selectedPath, loadingPath, shownPath, onSelect };
  const paths = useMemo(() => files.map((file) => file.path), [files]);
  // The folders the reader closed: every folder opens open, and one that comes back stays as it was left.
  const closed = useRef(new Set<string>());
  const modelRef = useRef<FileTreeModel | null>(null);
  const syncing = useRef(false);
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
  const { model } = useFileTree({
    paths,
    sort: compareChangedFileEntries,
    initialExpansion: "open",
    initialSelectedPaths: selectedPath ? [selectedPath] : [],
    gitStatus: gitStatusOf(files),
    icons: TREE_ICONS,
    density: treeDensity(),
    labels: TREE_LABELS,
    unsafeCSS: TREE_CSS,
    renderRowDecoration: ({ row }) => rowDecoration(row, view.current.files, view.current.folders),
    getRowAttributes: (row) => {
      const { loadingPath, shownPath, files } = view.current;
      const state =
        row.path === loadingPath ? { "data-change-loading": "" } : loadingPath !== null && row.path === shownPath ? { "data-change-fading": "" } : {};
      return renamedFrom(files.get(row.path) ?? { path: row.path }) ? { ...state, "data-change-renamed": "" } : state;
    },
    onExpandedChange: (path, expanded) => {
      if (expanded) closed.current.delete(path);
      else closed.current.add(path);
    },
    onSelectionChange: (selected) => {
      if (syncing.current) return;
      const [only] = selected;
      if (selected.length === 1 && only !== undefined && view.current.files.has(only)) {
        if (only !== view.current.selectedPath) view.current.onSelect(only);
        return;
      }
      // A folder (clicked to open or close it), several rows or none: the open file stays the chosen one.
      queueMicrotask(() => select(view.current.selectedPath));
    },
  });
  modelRef.current = model;

  // Another list of files (the working tree read again): the tree takes it in, its folders as the reader left them.
  const shownPaths = useRef(paths);
  useEffect(() => {
    const previous = shownPaths.current;
    shownPaths.current = paths;
    if (previous === paths || (previous.length === paths.length && previous.every((path, index) => path === paths[index]))) return;
    model.resetPaths(paths);
    model.setExpandedPaths(foldersOf(paths).filter((folder) => !closed.current.has(folder)));
  }, [model, paths]);
  useEffect(() => {
    model.setGitStatus(gitStatusOf(files));
  }, [model, files]);

  // The open file is the selected row, in view.
  useEffect(() => {
    select(selectedPath);
    if (selectedPath) model.scrollToPath(selectedPath, { offset: "nearest", focus: false });
  }, [model, selectedPath]);

  // The rows read their loading state, counts and folders through `view`: drawn again when they change.
  useEffect(() => {
    if (model.getFileTreeContainer()) model.render({});
  }, [model, loadingPath, shownPath, byPath, folders]);

  // The arrow keys open the file they move to, as a click does.
  useEffect(() => {
    let focused = model.getFocusedPath();
    return model.subscribe(() => {
      const next = model.getFocusedPath();
      if (next === focused) return;
      focused = next;
      if (next === null || !view.current.files.has(next) || next === view.current.selectedPath) return;
      if (model.getFileTreeContainer()?.matches(":focus-within")) view.current.onSelect(next);
    });
  }, [model]);

  const style = useMemo(
    () => ({ ...treeHostStyle(themeType), "--trees-status-untracked-override": "var(--change-unmerged)" }) as CSSProperties,
    [themeType],
  );
  return <FileTree model={model} className={className} style={style} />;
}

/**
 * The changed files beside `children`, the chosen file's diff. Without files
 * the diff takes the whole row (it then says why there is nothing to show).
 */
export function RepositoryChangedFiles({
  files,
  filesChanged,
  truncated,
  selectedPath,
  loadingPath = null,
  shownPath = null,
  onSelect,
  children,
}: {
  files: readonly RepositoryChangedFile[];
  /** How many files change: more than `files` lists when `truncated`. */
  filesChanged: number;
  truncated: boolean;
  selectedPath: string | null;
  /** The chosen file while its diff loads, and the file whose diff stays on screen meanwhile. */
  loadingPath?: string | null;
  shownPath?: string | null;
  onSelect: (path: string) => void;
  children: ReactNode;
}) {
  const listId = useId();
  const [rowRef, rowWidth] = useElementWidth<HTMLDivElement>();
  // The reader's choice stays as chosen; a row too narrow for it narrows the list for now.
  const preferred = useStoredSize(FILES_WIDTH_KEY) ?? DEFAULT_FILES_WIDTH;
  const maxWidth = rowWidth ? Math.max(MIN_FILES_WIDTH, rowWidth - MIN_DIFF_WIDTH) : Math.max(MIN_FILES_WIDTH, preferred);
  const width = Math.round(Math.max(MIN_FILES_WIDTH, Math.min(maxWidth, preferred)));
  return (
    <div ref={rowRef} className="flex min-h-96 flex-1 flex-col md:min-h-48 @min-[640px]:min-h-0 @min-[640px]:flex-row">
      {files.length > 0 ? (
        <div
          id={listId}
          className="relative flex min-w-0 shrink-0 flex-col border-b border-border bg-muted/20 @min-[640px]:w-(--files-width) @min-[640px]:border-r @min-[640px]:border-b-0"
          style={{ "--files-width": `${width}px` } as CSSProperties}
        >
          <label className="flex min-w-0 items-center gap-2 px-3 py-2 @min-[640px]:hidden">
            <span className="shrink-0 text-xs font-medium text-muted-foreground">Files ({files.length.toLocaleString()})</span>
            <select
              aria-label="Changed file"
              value={selectedPath ?? ""}
              onChange={(event) => onSelect(event.target.value)}
              className="h-11 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-base shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:text-sm"
            >
              {/* The tree's files under their folders, in its order. */}
              {changedFilesByFolder(changedFileTree(files)).map(({ folder, files: inFolder }) => (
                <optgroup key={folder} label={folder || "/"}>
                  {inFolder.map((file) => {
                    const moved = renamedFrom(file);
                    return (
                      <option key={file.path} value={file.path}>
                        {file.path.slice(file.path.lastIndexOf("/") + 1)}
                        {moved ? ` (${moved})` : ""} · {changedFileFacts(file)}
                      </option>
                    );
                  })}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="hidden shrink-0 items-center gap-2 py-2 pr-2 pl-3 text-xs font-medium text-muted-foreground @min-[640px]:flex">
            <span className="min-w-0 truncate">Changed files ({files.length.toLocaleString()})</span>
          </div>
          <ChangedFilesTree
            files={files}
            selectedPath={selectedPath}
            loadingPath={loadingPath}
            shownPath={loadingPath === null ? null : shownPath}
            onSelect={onSelect}
            className="hidden min-h-0 @min-[640px]:flex @min-[640px]:h-0 @min-[640px]:flex-1"
          />
          {truncated ? (
            <p role="status" className="border-t border-border/60 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300">
              Showing the first {files.length.toLocaleString()} of {filesChanged.toLocaleString()} changed files.
            </p>
          ) : null}
          <ResizeHandle
            label="Resize the changed files list"
            controls={listId}
            edge="right"
            size={width}
            min={MIN_FILES_WIDTH}
            max={maxWidth}
            defaultSize={DEFAULT_FILES_WIDTH}
            onSizeChange={(next) => setStoredSize(FILES_WIDTH_KEY, next)}
            className="z-10 hidden @min-[640px]:block"
          />
        </div>
      ) : null}
      {/* Its own stacking context: the diff's layers stay under the list's handle. */}
      <div className="isolate flex min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground [overflow-wrap:anywhere]">{children}</div>
    </div>
  );
}
