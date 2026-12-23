import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { AlertCircle, Download, FileQuestion, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingBar } from "@/components/ui/loading-bar";
import { cn } from "@/lib/utils";
import { branchViewHref } from "@/app/branch/branch-views";
import { isOutsideChatTarget } from "@/app/chat/chat-sidebar/shortcuts";
import { withPanelRequest } from "@/app/chat/chat-side-panel";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { codeAddressPath, codeViewerPath, formatCodeLines, onCodeLink } from "@/app/chat/code-links";
import { codeFileKind } from "../../../shared/code-file-kinds";
import type { CodeSearchLine } from "../../../shared/code-search";
import type { WorkerFileLines } from "../../../shared/worker-file-reference";
import { ImagePreview } from "./ImagePreview";
import { useAgentFileUser } from "./agent-file-operation";
import { branchFileKey, saveBranchFile } from "./branch-file-save";
import { createBranchCodeDirectoryLoader, ROOT_DIRECTORY, type BranchCodeDirectoryLoader, type CodeEntry, type CodeSource, type DirectoryLoadState } from "./branch-code-loader";
import { codeDraftKey, codeDraftPaths, getCodeDraft, setCodeDraft, useCodeDraftPaths } from "./code-editor/code-drafts";
import { codeRawUrl, CodeFileError, loadCodeFile, loadCodeFileList, type CodeFile } from "./code-editor/code-file";
import { goToFileShortcut, searchFilesShortcut } from "./code-editor/code-shortcuts";
import { CodeBranchRow, CodeFilesActions, CodeFileTree, CodeFileTreeHead, CodeSearchActions, CodeSidebarHead, type CodeSidebarView } from "./code-editor/CodeFileTree";
import { CodeFileView, type CodeEditorTarget } from "./code-editor/CodeFileView";
import { CodeQuickOpen, type CodeFileListState } from "./code-editor/CodeQuickOpen";
import { CodeSearchView, type CodeSearchActiveMatch } from "./code-editor/CodeSearchView";
import { CodeFileTitle, CodeToolbar, FileMenu, FilesButton, type CodeToolbarSlots } from "./code-editor/CodeToolbar";
import { useCodeSearch } from "./code-editor/use-code-search";

export { describeDirectoryLoadError } from "./code-editor/CodeFileTree";

export interface BranchCodeFileSource {
  id: string;
  title: string;
  description: string;
  fetch: typeof fetch;
  /** Shows a file of this source itself, in place of the editor (the skill files' AGENTS.md editor). */
  renderFile?: (path: string, content: string) => ReactNode;
}

/** Where the viewer is: its open file (`/src/app.ts`, or as an address names it) and any lines or Markdown section a link marked. */
export type CodePlace = { path: string; lines: WorkerFileLines | null; anchor: string | null };

/** What the panel around the viewer asks of it: Save all, before it closes over unsaved edits. Answers whether every
 * draft of the branch is saved; a file whose save failed (a conflict, a refusal) is then open, showing why. */
export type CodeViewerControl = { saveAll: () => Promise<boolean> };

/** A member of a team reading a session shared with it: the files of the session's
 * branch, through the team's read-only routes, never edited or saved. */
export type TeamCodeRead = { team: string; sessionId: string };

interface BranchCodeViewerOptions {
  fileSource?: BranchCodeFileSource;
  /** The file to show: the Code page's address names it, and a chat's Code panel keeps it in the chat's. Without one,
   * the branch's README, else its first file that has a preview. */
  path?: string | null;
  /** The lines a link named (`#L12-L16`), marked and brought into view. */
  lines?: WorkerFileLines | null;
  /** The Markdown section a link named (`#links`), scrolled into view and marked. */
  anchor?: string | null;
  /** The person opened another file. `followed`: by a link of the one shown (a Markdown preview's), rather than in the
   * tree or by its name. */
  onPlaceChange?: (place: CodePlace, followed: boolean) => void;
  /** Beside a chat: the panel's head, where the toolbar stands (`CodeToolbarSlots`); null until it is laid out.
   * Undefined on the Code page, where the viewer has a toolbar row of its own. */
  panelHead?: CodeToolbarSlots | null;
  /** A file the address names that the synchronized copy lacks or that isn't text: true when the caller shows it
   * elsewhere (the chat's file viewer reads it on the worker). */
  onUnavailable?: (path: string) => boolean;
  /** The address of a place, for links opened in a tab of their own: the Code page's by default; a team's reader's,
   * the page it reads on, with the place as the panel's (`?view=code&path=…`). */
  placeHref?: (place: CodePlace) => string;
  /** Set while the viewer is shown: what its panel asks of it (`CodeViewerControl`). */
  controlRef?: MutableRefObject<CodeViewerControl | null>;
}

/** Whose files: a branch of the owner's project (`projectId`, `branchName`), or a team's read of a shared session's
 * branch (`teamRead`), whose name (`branchName`, null while unknown) only names it in the files' head. */
type BranchCodeViewerProps = BranchCodeViewerOptions &
  ({ projectId: string; branchName: string; teamRead?: undefined } | { teamRead: TeamCodeRead; branchName: string | null; projectId?: undefined });

/** A reader's viewer keeps no drafts: no file of theirs is ever edited. No owner's project has this empty key. */
const NO_DRAFTS = { projectId: "", branchName: "" };

/** From this width of its own the tree stands beside the file; narrower, it is a drawer over it. */
const DOCK_MIN_WIDTH = 760;
const TREE_WIDTH = { initial: 264, min: 180, maxShare: 0.45 };
/** The docked sidebar's width, whether it shows, and its tab, for the tab: a file switch or another chat keeps them. */
const dockedTree: { width: number; open: boolean; view: CodeSidebarView } = { width: TREE_WIDTH.initial, open: true, view: "files" };
/** Each source's recently opened files, the latest first, for as long as the tab lives: Go to file's history. */
const recentFiles = new Map<string, string[]>();
const RECENT_FILES = 50;
/** Go to file reads the files list again when it opens after this long (a refresh of the files reads it at once). */
const FILE_LIST_FRESH_MS = 60_000;

/** What the viewer shows: the file it read last (`path`), while the file chosen since (if another) still loads. The
 * read is handed to the file's view (`preloaded`), so that it shows at once. */
type ShownFile = { key: string; path: string; preloaded: CodeFile | CodeFileError | null };

/** The viewer's own width, measured before the first paint and followed as it changes (0 until it is laid out). */
function useOwnWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.getBoundingClientRect().width);
    const observer = new ResizeObserver(() => setWidth(element.getBoundingClientRect().width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const ancestorsOf = (path: string) => {
  const parts = path.split("/").filter(Boolean);
  const ancestors: string[] = [];
  let current = "";
  for (const part of parts.slice(0, -1)) {
    current = `${current}/${part}`;
    ancestors.push(current);
  }
  return ancestors;
};

/**
 * A branch's files: the synchronized working tree the server stores, browsed in a tree and edited
 * in Monaco, a file at a time. Beside a chat the toolbar stands in the panel's head; the sidebar is a drawer from the
 * left until the viewer is DOCK_MIN_WIDTH wide, then it docks beside the file. Text files are edited and saved into the
 * server's copy of the branch (CodeFileView); pictures show; other files offer Download. A team's reader of a shared
 * session's branch (`teamRead`) browses and reads the same, read-only.
 *
 * A branch's sidebar has two tabs, as VS Code's: Files (the tree) and Search (the branch's files searched, ⌘⇧F).
 * Go to file (⌘P) opens any file by name. A file chosen while another shows is read first: the open file stays, a bar
 * runs along the top and its row shimmers in the tree, until the chosen one shows.
 */
export function BranchCodeViewer({ projectId, branchName, teamRead, fileSource, path = null, lines = null, anchor = null, onPlaceChange, panelHead, onUnavailable, placeHref, controlRef }: BranchCodeViewerProps) {
  const team = teamRead?.team;
  const teamSessionId = teamRead?.sessionId;
  // A reader's branch name only names the files' head: it isn't the source.
  const ownerProjectId = teamRead ? undefined : projectId;
  const ownerBranchName = teamRead ? undefined : branchName;
  const source = useMemo<CodeSource>(
    () =>
      team !== undefined && teamSessionId !== undefined
        ? { kind: "team", team, sessionId: teamSessionId }
        : { kind: "branch", projectId: ownerProjectId!, branchName: ownerBranchName! },
    [ownerBranchName, ownerProjectId, team, teamSessionId],
  );
  /** The owner's branch, whose drafts and saves these are; a reader has none. */
  const drafts = source.kind === "branch" ? source : NO_DRAFTS;
  /** The viewer's place among sources: another one shows its own files. */
  const sourceKey = source.kind === "branch" ? `${source.projectId}\u0000${source.branchName}` : `team\u0000${source.team}\u0000${source.sessionId}`;
  const [directoryStates, setDirectoryStates] = useState<Record<string, DirectoryLoadState>>({});
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([ROOT_DIRECTORY]));
  const [selected, setSelected] = useState<string | null>(() => (path ? codeViewerPath(path) : null));
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [revealNonce, setRevealNonce] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dockOpen, setDockOpenState] = useState(dockedTree.open);
  const [treeWidth, setTreeWidthState] = useState(dockedTree.width);
  const [focusTree, setFocusTree] = useState(0);
  const [rootRef, width] = useOwnWidth<HTMLDivElement>();
  // Until it is measured, as wide as a page (the panel's first paint is measured before it shows).
  const docked = width === 0 || width >= DOCK_MIN_WIDTH;
  const treeOpen = docked ? dockOpen : drawerOpen;
  const loaderRef = useRef<BranchCodeDirectoryLoader | null>(null);
  const autoSelectionTried = useRef(false);
  const filesButtonRef = useRef<HTMLDivElement>(null);
  const saveHandle = useRef<(() => Promise<boolean>) | null>(null);
  const userId = useAgentFileUser();
  const unsaved = useCodeDraftPaths(drafts.projectId, drafts.branchName);
  const fetchImpl = fileSource?.fetch ?? fetch;
  const [ownTitle, setOwnTitle] = useState<HTMLElement | null>(null);
  const [ownActions, setOwnActions] = useState<HTMLElement | null>(null);
  const slots: CodeToolbarSlots = panelHead !== undefined ? (panelHead ?? { title: null, actions: null }) : { title: ownTitle, actions: ownActions };
  /** Go to file and Search read a branch's files on the server; a skill's files (a source of its own) have neither. */
  const searchable = !fileSource;
  const [sidebarView, setSidebarViewState] = useState<CodeSidebarView>(() => (searchable ? dockedTree.view : "files"));
  const [quickOpen, setQuickOpen] = useState(false);
  const quickOpenReturn = useRef<HTMLElement | null>(null);
  const [fileList, setFileList] = useState<CodeFileListState>({ status: "idle", files: null, truncated: false });
  const fileListRead = useRef<{ at: number; controller: AbortController | null }>({ at: 0, controller: null });
  const search = useCodeSearch({ sourceKey, source, fetchImpl, enabled: searchable });
  const [searchCollapsed, setSearchCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [activeMatch, setActiveMatch] = useState<CodeSearchActiveMatch>(null);
  const [focusSearch, setFocusSearch] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const selectionHandle = useRef<(() => string) | null>(null);
  const [target, setTarget] = useState<CodeEditorTarget | null>(null);
  const [shown, setShown] = useState<ShownFile | null>(null);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const sidebarId = useId();
  const sidebarIds = { files: `${sidebarId}-files`, search: `${sidebarId}-search`, panel: `${sidebarId}-panel` };
  const goToFileKeys = useMemo(() => goToFileShortcut(), []);
  const searchKeys = useMemo(() => searchFilesShortcut(), []);

  const setSidebarView = useCallback((view: CodeSidebarView) => {
    dockedTree.view = view;
    setSidebarViewState(view);
  }, []);

  const setDockOpen = useCallback((open: boolean) => {
    dockedTree.open = open;
    setDockOpenState(open);
  }, []);
  const setTreeWidth = useCallback((next: number) => {
    dockedTree.width = next;
    setTreeWidthState(next);
  }, []);

  // One loader per source (a project's branch, or a shared session's). Switching disposes the old one, so a listing that
  // arrives late can never paint the previous branch's tree, and the root load happens once per switch: only Retry or a
  // refresh repeats a failure. The file shown is the address's again (else the branch's README, below), never the
  // previous branch's.
  const pathRef = useRef(path);
  pathRef.current = path;
  useEffect(() => {
    setDirectoryStates({});
    setExpanded(new Set([ROOT_DIRECTORY]));
    setSelected(pathRef.current ? codeViewerPath(pathRef.current) : null);
    setShown(null);
    setTarget(null);
    setActiveMatch(null);
    fileListRead.current.controller?.abort();
    fileListRead.current = { at: 0, controller: null };
    setFileList({ status: "idle", files: null, truncated: false });
    autoSelectionTried.current = false;
    const loader = createBranchCodeDirectoryLoader({
      source,
      fetchImpl: fileSource?.fetch,
      onStateChange: (directory, state) => setDirectoryStates((previous) => ({ ...previous, [directory]: state })),
    });
    loaderRef.current = loader;
    void loader.load(ROOT_DIRECTORY);
    return () => {
      loader.dispose();
      if (loaderRef.current === loader) loaderRef.current = null;
    };
  }, [source, fileSource]);

  /** Lists the folders down to a file and opens them in the tree. */
  const expandTo = useCallback((filePath: string) => {
    const ancestors = ancestorsOf(filePath);
    setExpanded((previous) => (ancestors.every((folder) => previous.has(folder)) ? previous : new Set([...previous, ...ancestors])));
    const loader = loaderRef.current;
    for (const folder of ancestors) void loader?.load(folder);
  }, []);

  const select = useCallback(
    (filePath: string, options: { reveal?: boolean } = {}) => {
      setSelected(filePath);
      expandTo(filePath);
      if (options.reveal) setRevealNonce((value) => value + 1);
    },
    [expandTo],
  );

  // The address names another file (Back or Forward to it, a link in the chat): show that one.
  useEffect(() => {
    if (!path) return;
    const wanted = codeViewerPath(path);
    autoSelectionTried.current = true;
    select(wanted);
  }, [path, select]);

  // The same link followed again leaves the address as it is: its lines come back into view. (A chat's links name the
  // owner's project and branch.)
  useEffect(
    () =>
      onCodeLink((linkProject, linkBranch, target) => {
        if (source.kind !== "branch" || linkProject !== source.projectId || linkBranch !== source.branchName) return;
        if (codeViewerPath(target.path) !== selected) return;
        setRevealNonce((value) => value + 1);
      }),
    [selected, source],
  );

  // Without a file in the address: the branch's README, else its first file with a preview. A narrow viewer opens
  // its drawer meanwhile, so the files are there to choose from.
  useEffect(() => {
    const loader = loaderRef.current;
    if (!loader || autoSelectionTried.current || path || directoryStates[ROOT_DIRECTORY]?.status !== "ready") return;
    autoSelectionTried.current = true;
    const rootEntries = directoryStates[ROOT_DIRECTORY]!.entries;
    const readme = rootEntries.find((entry) => entry.type === "file" && /^readme(\.(md|markdown|txt))?$/i.test(entry.name));
    const firstText = readme ?? rootEntries.find((entry) => entry.type === "file" && entry.previewKind === "text");
    if (firstText) {
      setSelected((current) => current ?? firstText.path);
      return;
    }
    void (async () => {
      const visited = new Set<string>();
      const walk = async (directory: string): Promise<CodeEntry | null> => {
        if (visited.has(directory)) return null;
        visited.add(directory);
        const entries = (await loader.load(directory))?.entries ?? loader.getState(directory)?.entries ?? [];
        for (const entry of entries) {
          if (entry.type === "file" && entry.previewKind !== "binary") return entry;
          if (entry.type === "directory") {
            const nested = await walk(entry.path);
            if (nested) return nested;
          }
        }
        return null;
      };
      const first = await walk(ROOT_DIRECTORY);
      if (!first || loaderRef.current !== loader) return;
      expandTo(first.path);
      setSelected((current) => current ?? first.path);
    })();
  }, [directoryStates, expandTo, path]);
  // A narrow Code view opened without a file to show opens its drawer (not a skill's files, whose SKILL.md is what the
  // reader came for).
  const drawerOffered = useRef(false);
  useEffect(() => {
    if (drawerOffered.current || width === 0) return;
    drawerOffered.current = true;
    if (!docked && !path && !fileSource) setDrawerOpen(true);
  }, [docked, fileSource, path, width]);

  const refresh = useCallback(async () => {
    const loader = loaderRef.current;
    if (!loader) return;
    setRefreshing(true);
    // Go to file reads the files list again the next time it opens.
    fileListRead.current.at = 0;
    try {
      await Promise.all([...expanded].map((directory) => loader.load(directory, { force: true })));
      if (loaderRef.current !== loader) return;
      setRefreshNonce((value) => value + 1);
    } finally {
      if (loaderRef.current === loader) setRefreshing(false);
    }
  }, [expanded]);

  // A folder opened in the tree is listed, with the chain of folders that are each other's only entry, as VS Code
  // opens them: the tree shows them on one row (`packages/landing-page`). Closing that row closes its last folder.
  const setDirectoryOpen = useCallback((directory: string, opened: boolean) => {
    if (!opened) {
      setExpanded((previous) => {
        if (!previous.has(directory)) return previous;
        const next = new Set(previous);
        next.delete(directory);
        return next;
      });
      return;
    }
    const loader = loaderRef.current;
    const open = async (folder: string, depth: number): Promise<void> => {
      setExpanded((previous) => (previous.has(folder) ? previous : new Set([...previous, folder])));
      const listing = await loader?.load(folder);
      const only = listing?.entries.length === 1 ? listing.entries[0] : undefined;
      if (only?.type === "directory" && depth < 32 && loaderRef.current === loader) await open(only.path, depth + 1);
    };
    void open(directory, 0);
  }, []);

  const closeDrawer = useCallback((returnFocus: boolean) => {
    setDrawerOpen(false);
    if (returnFocus) window.requestAnimationFrame(() => filesButtonRef.current?.querySelector("button")?.focus());
  }, []);

  // On a phone Back closes the drawer, over the file.
  useBackCloses(!docked && drawerOpen, () => closeDrawer(true));

  const openFile = useCallback(
    (filePath: string, fileLines: WorkerFileLines | null, fileAnchor: string | null = null, followed = false) => {
      const target = codeViewerPath(filePath);
      select(target, { reveal: fileLines !== null || !!fileAnchor });
      onPlaceChange?.({ path: target, lines: fileLines, anchor: fileAnchor }, followed);
    },
    [onPlaceChange, select],
  );
  const followLink = useCallback(
    (filePath: string, fileLines: WorkerFileLines | null, fileAnchor: string | null = null) =>
      openFile(filePath, fileLines, fileAnchor, codeViewerPath(filePath) !== shownRef.current?.path),
    [openFile],
  );

  const selectFromTree = useCallback(
    (entry: CodeEntry) => {
      if (!docked) closeDrawer(false);
      if (entry.path === selected) return;
      openFile(entry.path, null, null);
    },
    [closeDrawer, docked, openFile, selected],
  );

  const hrefOf = useCallback(
    (filePath: string, fileLines: WorkerFileLines | null, fileAnchor: string | null = null) => {
      const place = { path: codeViewerPath(filePath), lines: fileLines, anchor: fileAnchor };
      if (placeHref) return placeHref(place);
      const addressPlace = {
        path: codeAddressPath(place.path),
        ...(fileLines ? { lines: formatCodeLines(fileLines) } : {}),
        ...(fileAnchor ? { section: fileAnchor } : {}),
      };
      // A reader has no Code page: the page they read on, with the file in its panel.
      if (source.kind === "team") return withPanelRequest(window.location, { view: "code", place: addressPlace });
      return branchViewHref("code", { projectId: source.projectId, branchName: source.branchName, place: addressPlace });
    },
    [placeHref, source],
  );

  const unavailable = useCallback((filePath: string) => onUnavailable?.(filePath) ?? false, [onUnavailable]);
  const unavailableRef = useRef(unavailable);
  unavailableRef.current = unavailable;
  const registerSave = useCallback((save: (() => Promise<boolean>) | null) => {
    saveHandle.current = save;
  }, []);
  const registerSelection = useCallback((read: (() => string) | null) => {
    selectionHandle.current = read;
  }, []);

  // Go to file and Search open a file where the editor goes then (`CodeEditorTarget`): its address names the file
  // alone, so no link's lines stay marked.
  const targetNonce = useRef(0);
  const openAt = useCallback(
    (filePath: string, at: { line: number; column: number | null; endColumn: number | null } | null, focus: boolean) => {
      const targetPath = codeViewerPath(filePath);
      setTarget({ path: targetPath, line: at?.line ?? null, column: at?.column ?? null, endColumn: at?.endColumn ?? null, focus, nonce: ++targetNonce.current });
      openFile(targetPath, null, null);
    },
    [openFile],
  );

  // The files Go to file matches: read when it opens, again when it opens after a while or a refresh of the files.
  const readFileList = useCallback(
    (force: boolean) => {
      const read = fileListRead.current;
      if (!force && (read.controller || (read.at && Date.now() - read.at < FILE_LIST_FRESH_MS))) return;
      read.controller?.abort();
      const controller = new AbortController();
      fileListRead.current = { at: read.at, controller };
      setFileList((current) => ({ status: "loading", files: current.files, truncated: current.truncated }));
      loadCodeFileList(fetchImpl, source, controller.signal).then(
        (listed) => {
          if (controller.signal.aborted) return;
          fileListRead.current = { at: Date.now(), controller: null };
          setFileList({ status: "ready", files: listed.files, truncated: listed.truncated });
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          fileListRead.current = { at: 0, controller: null };
          const message = error instanceof Error && error.message ? error.message : "The branch's files couldn't be read.";
          setFileList((current) => ({ status: "error", files: current.files, truncated: current.truncated, error: message }));
        },
      );
    },
    [fetchImpl, source],
  );
  useEffect(() => () => fileListRead.current.controller?.abort(), []);

  const openQuickOpen = useCallback(() => {
    if (!searchable) return;
    setQuickOpen((open) => {
      if (!open) quickOpenReturn.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
      return true;
    });
    readFileList(false);
  }, [readFileList, searchable]);
  const closeQuickOpen = useCallback((restoreFocus: boolean) => {
    setQuickOpen(false);
    const back = quickOpenReturn.current;
    quickOpenReturn.current = null;
    if (restoreFocus && back?.isConnected) window.requestAnimationFrame(() => back.focus({ preventScroll: true }));
  }, []);
  useBackCloses(quickOpen, () => closeQuickOpen(true));
  const quickOpenFile = useCallback(
    (filePath: string, line: number | null, column: number | null, newTab: boolean) => {
      if (newTab) {
        window.open(hrefOf(filePath, line ? { start: line, end: line } : null), "_blank", "noopener");
        closeQuickOpen(true);
        return;
      }
      setQuickOpen(false);
      quickOpenReturn.current = null;
      if (!docked) closeDrawer(false);
      openAt(filePath, line ? { line, column, endColumn: null } : null, true);
    },
    [closeDrawer, closeQuickOpen, docked, hrefOf, openAt],
  );
  const quickOpenLine = useCallback(
    (line: number, column: number | null) => {
      setQuickOpen(false);
      quickOpenReturn.current = null;
      const current = shownRef.current;
      if (current) openAt(current.path, { line, column, endColumn: null }, true);
    },
    [openAt],
  );

  // Search: ⌘⇧F opens it with the editor's selection (one line of it) as its query, as VS Code's does.
  const { setFields: setSearchFields } = search;
  const openSearchView = useCallback(() => {
    if (!searchable) return;
    const selection = selectionHandle.current?.() ?? "";
    if (selection.trim() && !/[\r\n]/.test(selection) && selection.length <= 200) setSearchFields({ query: selection });
    setSidebarView("search");
    if (docked) setDockOpen(true);
    else setDrawerOpen(true);
    setFocusSearch((value) => value + 1);
  }, [docked, searchable, setDockOpen, setSearchFields, setSidebarView]);
  useEffect(() => {
    if (!focusSearch) return;
    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
      searchInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusSearch]);
  const chooseSidebarView = useCallback(
    (view: CodeSidebarView, how: "click" | "keyboard") => {
      setSidebarView(view);
      // Search's field takes a click's focus, as VS Code's does; the arrow keys stay on the tabs.
      if (view === "search" && how === "click") setFocusSearch((value) => value + 1);
    },
    [setSidebarView],
  );
  useEffect(() => setSearchCollapsed(new Set()), [search.result]);
  const toggleResultFile = useCallback((filePath: string) => {
    setSearchCollapsed((current) => {
      const next = new Set(current);
      if (next.has(filePath)) next.delete(filePath);
      else next.add(filePath);
      return next;
    });
  }, []);
  const openMatch = useCallback(
    (filePath: string, line: CodeSearchLine) => {
      const [start, end] = line.ranges[0] ?? [0, 0];
      setActiveMatch({ path: filePath, line: line.line });
      if (!docked) closeDrawer(false);
      openAt(filePath, { line: line.line, column: line.previewStart + start + 1, endColumn: line.previewStart + end + 1 }, true);
    },
    [closeDrawer, docked, openAt],
  );
  /** F4 and Shift+F4: the next and the previous match of the search, as VS Code's. */
  const searchResult = search.result;
  const stepMatch = useCallback(
    (by: 1 | -1) => {
      const all = (searchResult?.files ?? []).flatMap((file) => file.lines.map((line) => ({ path: file.path, line })));
      if (!all.length) return false;
      const at = activeMatch ? all.findIndex((entry) => entry.path === activeMatch.path && entry.line.line === activeMatch.line) : -1;
      const next = at < 0 ? (by > 0 ? all[0]! : all[all.length - 1]!) : all[(at + by + all.length) % all.length]!;
      openMatch(next.path, next.line);
      return true;
    },
    [activeMatch, openMatch, searchResult],
  );

  // ⌘P from anywhere else on the page (the chat's composer, its header): Go to file, while the viewer is on screen.
  // Not from a terminal or another editor, whose keys they are, nor from a dialog over the page.
  useEffect(() => {
    if (!searchable) return;
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || !goToFileKeys.matches(event) || isOutsideChatTarget(event.target)) return;
      const root = rootRef.current;
      if (!root || root.getClientRects().length === 0) return;
      event.preventDefault();
      openQuickOpen();
    };
    window.addEventListener("keydown", onWindowKeyDown);
    return () => window.removeEventListener("keydown", onWindowKeyDown);
  }, [goToFileKeys, openQuickOpen, rootRef, searchable]);

  // Save all: the open file through its own Save (its view follows), the others from their drafts. The first that
  // fails opens, where its view says why (a draft of an older version shows the conflict as it opens). A reader has no
  // drafts: there is nothing to save.
  useEffect(() => {
    if (!controlRef) return;
    controlRef.current = {
      saveAll: async () => {
        for (const draftPath of codeDraftPaths(drafts.projectId, drafts.branchName)) {
          // The file on screen saves through its view (the one that registered its Save).
          if (draftPath === shownRef.current?.path && saveHandle.current) {
            if (!(await saveHandle.current())) return false;
            continue;
          }
          const key = codeDraftKey(drafts.projectId, drafts.branchName, draftPath);
          for (let attempt = 0; attempt < 2; attempt++) {
            const draft = getCodeDraft(key);
            if (!draft) break;
            try {
              const result = await saveBranchFile({ key: branchFileKey(userId, drafts.projectId, drafts.branchName, draftPath), userId, projectId: drafts.projectId, branchName: drafts.branchName, path: draftPath, expectedSha256: draft.baseSha256, content: draft.content });
              // An earlier unanswered save of the file, repeated: the draft is saved by the next attempt.
              setCodeDraft(key, result.content === draft.content ? null : { content: draft.content, baseSha256: result.save.sha256 });
            } catch {
              openFile(draftPath, null);
              return false;
            }
          }
        }
        return codeDraftPaths(drafts.projectId, drafts.branchName).length === 0;
      },
    };
    return () => {
      controlRef.current = null;
    };
  }, [controlRef, drafts.branchName, drafts.projectId, openFile, userId]);

  // Cmd/Ctrl+S anywhere in the viewer, its toolbar in the panel's head included (React events pass through portals):
  // the open file's Save. The editor answers it itself. ⌘P (Ctrl+P) is Go to file, ⌘⇧F (Ctrl+Shift+F) Search,
  // F4 and Shift+F4 the search's next and previous match.
  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveHandle.current?.();
        return;
      }
      if (!searchable) return;
      if (goToFileKeys.matches(event.nativeEvent)) {
        event.preventDefault();
        openQuickOpen();
      } else if (searchKeys.matches(event.nativeEvent)) {
        // Before the chat's own ⌘⇧F (Search conversation), which leaves a handled key alone.
        event.preventDefault();
        openSearchView();
      } else if (event.key === "F4" && !event.altKey && !event.metaKey && !event.ctrlKey) {
        if (stepMatch(event.shiftKey ? -1 : 1)) event.preventDefault();
      }
    },
    [goToFileKeys, openQuickOpen, openSearchView, searchKeys, searchable, stepMatch],
  );

  const filesButton = (
    <div ref={filesButtonRef} className="contents">
      <FilesButton
        open={treeOpen}
        docked={docked}
        controls="code-viewer-files"
        onToggle={() => {
          if (docked) setDockOpen(!dockOpen);
          else if (drawerOpen) closeDrawer(false);
          else {
            setDrawerOpen(true);
            if (searchable && sidebarView === "search") setFocusSearch((value) => value + 1);
            else setFocusTree((value) => value + 1);
          }
        }}
      />
    </div>
  );

  const kind = selected ? (directoryEntry(directoryStates, selected)?.previewKind ?? codeFileKind(selected)) : null;
  const viewKey = `${sourceKey}\u0000${selected ?? ""}`;
  // The chosen file is read before it replaces the one on screen (`ShownFile`): text by its preview, a picture by the
  // browser. A skill's file reads itself, and a file that is neither has nothing to read.
  const refreshRef = useRef(refreshNonce);
  refreshRef.current = refreshNonce;
  useEffect(() => {
    if (!selected || !kind) {
      setShown(null);
      return;
    }
    if (shownRef.current?.key === viewKey) return;
    const show = (preloaded: CodeFile | CodeFileError | null) => setShown({ key: viewKey, path: selected, preloaded });
    if (kind === "binary" || (kind === "image" && fileSource) || (kind === "text" && fileSource?.renderFile)) {
      show(null);
      return;
    }
    const controller = new AbortController();
    if (kind === "text") {
      loadCodeFile(fetchImpl, source, selected, controller.signal).then(
        (file) => {
          if (!controller.signal.aborted) show(file);
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          const failure = error instanceof CodeFileError ? error : new CodeFileError(error instanceof Error && error.message ? error.message : "The file could not be loaded", null);
          // Not in the synchronized copy, or not text: shown elsewhere when the caller can (the chat's file viewer).
          if ((failure.status === 404 || failure.status === 415) && unavailableRef.current(selected)) return;
          show(failure);
        },
      );
    } else {
      const picture = new Image();
      const done = () => {
        if (!controller.signal.aborted) show(null);
      };
      picture.onload = done;
      picture.onerror = done;
      picture.src = codeRawUrl(source, selected, refreshRef.current);
      controller.signal.addEventListener("abort", () => {
        picture.onload = null;
        picture.onerror = null;
      });
    }
    return () => controller.abort();
  }, [fetchImpl, fileSource, kind, selected, source, viewKey]);

  // Go to file's history: the files chosen, the latest first.
  useEffect(() => {
    if (!selected || !searchable) return;
    const recent = recentFiles.get(sourceKey) ?? [];
    if (recent[0] !== selected) recentFiles.set(sourceKey, [selected, ...recent.filter((entry) => entry !== selected)].slice(0, RECENT_FILES));
  }, [searchable, selected, sourceKey]);

  /** The chosen file still loads while another shows (or nothing yet). */
  const loadingChosen = selected !== null && kind !== null && shown?.key !== viewKey;
  const shownPath = shown?.path ?? null;
  const shownKind = shownPath ? (directoryEntry(directoryStates, shownPath)?.previewKind ?? codeFileKind(shownPath)) : null;
  let view: ReactNode;
  if (!selected || !kind)
    view = (
      <>
        <CodeToolbar slots={slots} start={<>{filesButton}<CodeFileTitle path={null} placeholder={fileSource?.title ?? "No file open"} /></>} end={null} />
        <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-muted-foreground">
          {directoryStates[ROOT_DIRECTORY]?.status === "ready" && directoryStates[ROOT_DIRECTORY]!.entries.length === 0
            ? "The branch has no files yet."
            : searchable
              ? `Open a file from the files list (☰), or by its name with ${goToFileKeys.label}.`
              : "Open a file from the files list (☰)."}
        </div>
      </>
    );
  else if (!shown || !shownPath || !shownKind)
    // The first file still loads: its name in the toolbar, the bar over the empty editor.
    view = (
      <>
        <CodeToolbar slots={slots} start={<>{filesButton}<CodeFileTitle path={selected} /></>} end={null} />
        <div role="status" className="flex-1">
          <span className="sr-only">Loading {selected.split("/").at(-1)}…</span>
        </div>
      </>
    );
  else if (fileSource?.renderFile && shownKind === "text")
    view = <SourceFileView key={shown.key} source={fileSource} codeSource={source} path={shownPath} slots={slots} filesButton={filesButton} />;
  else if (shownKind === "text")
    view = (
      <CodeFileView
        key={shown.key}
        source={source}
        path={shownPath}
        lines={codeViewerPath(path ?? "") === shownPath ? lines : null}
        anchor={codeViewerPath(path ?? "") === shownPath ? anchor : null}
        revealNonce={revealNonce}
        refreshNonce={refreshNonce}
        fetchImpl={fetchImpl}
        userId={userId}
        width={width}
        toolbarSlots={slots}
        filesButton={filesButton}
        onUnavailable={unavailable}
        onOpenFile={followLink}
        hrefOf={hrefOf}
        registerSave={registerSave}
        preloaded={shown.preloaded}
        target={target?.path === shownPath ? target : null}
        searchHighlight={search.highlight}
        registerSelection={registerSelection}
      />
    );
  else {
    const rawUrl = codeRawUrl(source, shownPath, refreshNonce);
    view = (
      <>
        <CodeToolbar
          slots={slots}
          start={<>{filesButton}<CodeFileTitle path={shownPath} /></>}
          end={<FileMenu path={shownPath} downloadHref={fileSource ? null : rawUrl} onReload={null} />}
        />
        {shownKind === "image" && !fileSource ? (
          <ImagePreview
            key={rawUrl}
            src={rawUrl}
            alt={shownPath.split("/").at(-1) ?? shownPath}
            size={directoryEntry(directoryStates, shownPath)?.size ?? null}
            onRetry={() => setRefreshNonce((value) => value + 1)}
            className="flex-1 overflow-auto bg-muted/10 p-4"
            imageClassName="max-h-full max-w-full rounded-md border border-border bg-background object-contain"
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-sm text-muted-foreground">
            <FileQuestion className="size-6" aria-hidden="true" />
            <p>This file can't be shown here: it isn't text or a picture.</p>
            {!fileSource && (
              <Button asChild variant="outline" size="sm">
                <a href={rawUrl} download={shownPath.split("/").at(-1)}>
                  <Download className="size-3.5" aria-hidden="true" />
                  Download
                </a>
              </Button>
            )}
          </div>
        )}
      </>
    );
  }

  const tree = (
    <CodeFileTree
      directoryStates={directoryStates}
      expanded={expanded}
      selectedPath={selected}
      loadingPath={loadingChosen ? selected : null}
      shownPath={loadingChosen ? shownPath : null}
      unsaved={unsaved}
      onDirectoryOpenChange={setDirectoryOpen}
      onSelectFile={selectFromTree}
      onRetry={(directory) => void loaderRef.current?.retry(directory)}
      focusSelected={!docked && drawerOpen ? focusTree > 0 : false}
    />
  );
  const resultFiles = search.result?.files ?? [];
  // A branch's sidebar: Files and Search as tabs, each with its actions. A skill's files: the tree's own head.
  const sidebarHead = searchable ? (
    <CodeSidebarHead view={sidebarView} onViewChange={chooseSidebarView} ids={sidebarIds} shortcuts={{ search: searchKeys.label }}>
      {sidebarView === "files" ? (
        <CodeFilesActions goToFileShortcut={goToFileKeys.label} refreshing={refreshing} onGoToFile={openQuickOpen} onCollapse={() => setExpanded(new Set([ROOT_DIRECTORY]))} onRefresh={() => void refresh()} />
      ) : (
        <CodeSearchActions
          hasResults={!!search.result && !!search.fields.query}
          allCollapsed={resultFiles.length > 0 && resultFiles.every((file) => searchCollapsed.has(file.path))}
          onRefresh={search.rerun}
          onClear={search.clear}
          onCollapseAll={(collapse) => setSearchCollapsed(collapse ? new Set(resultFiles.map((file) => file.path)) : new Set())}
        />
      )}
    </CodeSidebarHead>
  ) : (
    <CodeFileTreeHead branchName={fileSource?.description ?? branchName ?? null} refreshing={refreshing} onRefresh={() => void refresh()} />
  );
  const sidebarPanel = (
    <div
      role={searchable ? "tabpanel" : undefined}
      id={searchable ? sidebarIds.panel : undefined}
      aria-labelledby={searchable ? sidebarIds[sidebarView] : undefined}
      className="flex min-h-0 flex-1 flex-col"
    >
      {searchable && sidebarView === "search" ? (
        <CodeSearchView ref={searchInputRef} search={search} collapsed={searchCollapsed} onToggleFile={toggleResultFile} active={activeMatch} onOpenMatch={openMatch} />
      ) : (
        <>
          {searchable && branchName ? <CodeBranchRow branchName={branchName} /> : null}
          {/* The tree scrolls itself: it takes the rest of the sidebar's height. */}
          {tree}
        </>
      )}
    </div>
  );

  return (
    <div ref={rootRef} className={cn("relative flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-background", !fileSource && "flex-1")} onKeyDown={onKeyDown}>
      {panelHead === undefined && (
        <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border bg-background pl-1.5 pr-2">
          <div ref={setOwnTitle} className="flex min-w-0 flex-1 items-center gap-1" />
          <div ref={setOwnActions} className="flex shrink-0 items-center gap-1" />
        </div>
      )}
      <div className="relative flex min-h-0 flex-1">
        {/* Docked: beside the file, resizable. Always in the tree of elements, so the file's editor never remounts. */}
        <div id={docked ? "code-viewer-files" : undefined} className={cn("relative min-h-0 shrink-0 flex-col border-r border-border", docked && dockOpen ? "flex" : "hidden")} style={{ width: treeWidth }}>
          {docked && dockOpen && (
            <>
              {sidebarHead}
              {sidebarPanel}
            </>
          )}
          <TreeResizer width={treeWidth} max={Math.max(TREE_WIDTH.min, width * TREE_WIDTH.maxShare)} onResize={setTreeWidth} />
        </div>
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {view}
          {/* The file chosen while another shows (or the first one): a bar along the top until it shows. */}
          <LoadingBar active={loadingChosen} label="Loading the file" />
        </div>
        {!docked && drawerOpen && (
          <>
            <div className="absolute inset-0 z-20 bg-slate-950/15 animate-in fade-in-0 duration-150 dark:bg-black/40" aria-hidden="true" onClick={() => closeDrawer(true)} />
            <div
              id="code-viewer-files"
              role="dialog"
              aria-label={searchable && sidebarView === "search" ? "Search" : "Files"}
              className="absolute inset-y-0 left-0 z-30 flex w-[min(19rem,85%)] flex-col border-r border-border bg-background shadow-[14px_0_36px_-14px_rgba(15,23,42,0.32)] animate-in slide-in-from-left duration-200"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  closeDrawer(true);
                }
              }}
            >
              {sidebarHead}
              {sidebarPanel}
            </div>
          </>
        )}
        {quickOpen && (
          <CodeQuickOpen
            files={fileList}
            recent={recentFiles.get(sourceKey) ?? []}
            currentPath={shownPath}
            canGoToLine={shownKind === "text" && !fileSource?.renderFile}
            shortcut={goToFileKeys.label}
            onOpen={quickOpenFile}
            onGoToLine={quickOpenLine}
            onClose={closeQuickOpen}
            onRetry={() => readFileList(true)}
          />
        )}
      </div>
    </div>
  );
}

function directoryEntry(states: Record<string, DirectoryLoadState>, filePath: string): CodeEntry | undefined {
  const folder = filePath.slice(0, filePath.lastIndexOf("/")) || ROOT_DIRECTORY;
  return states[folder]?.entries.find((entry) => entry.path === filePath);
}

/** The docked tree's edge: dragged, it sets the tree's width. */
function TreeResizer({ width, max, onResize }: { width: number; max: number; onResize: (width: number) => void }) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const clamp = (value: number) => Math.round(Math.min(Math.max(value, TREE_WIDTH.min), max));
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the files list"
      aria-valuenow={width}
      tabIndex={0}
      className="absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize outline-none after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 hover:after:bg-ring/60 focus-visible:after:bg-ring"
      onPointerDown={(event: ReactPointerEvent<HTMLDivElement>) => {
        start.current = { x: event.clientX, width };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (start.current) onResize(clamp(start.current.width + event.clientX - start.current.x));
      }}
      onPointerUp={() => {
        start.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") onResize(clamp(width - 16));
        if (event.key === "ArrowRight") onResize(clamp(width + 16));
      }}
    />
  );
}

/** A file of another source (the skill files): its own editor, under the toolbar. */
function SourceFileView({ source, codeSource, path, slots, filesButton }: { source: BranchCodeFileSource; codeSource: CodeSource; path: string; slots: CodeToolbarSlots; filesButton: ReactNode }) {
  const [state, setState] = useState<{ status: "loading" } | { status: "ready"; file: CodeFile } | { status: "error"; error: string }>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    void loadCodeFile(source.fetch, codeSource, path, controller.signal).then(
      (file) => !controller.signal.aborted && setState({ status: "ready", file }),
      (error: unknown) => !controller.signal.aborted && setState({ status: "error", error: error instanceof Error ? error.message : "The file could not be loaded" }),
    );
    return () => controller.abort();
  }, [attempt, codeSource, path, source.fetch]);
  return (
    <>
      <CodeToolbar slots={slots} start={<>{filesButton}<CodeFileTitle path={path} /></>} end={null} />
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {state.status === "loading" && (
          <div role="status" className="flex-1">
            <span className="sr-only">Loading…</span>
          </div>
        )}
        <LoadingBar active={state.status === "loading"} />
        {state.status === "error" && (
          <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-sm text-destructive">
            <p className="flex items-center gap-2">
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              {state.error}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          </div>
        )}
        {state.status === "ready" && source.renderFile?.(path, state.file.content)}
      </div>
    </>
  );
}
