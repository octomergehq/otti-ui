import Editor, { type OnMount } from "@monaco-editor/react";
import type * as Monaco from "monaco-editor";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, ArrowLeft, GitCompare, Info, Loader2, RefreshCw, Save, TriangleAlert } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { requestOutcomeUnknown } from "@/api/request-outcome";
import { Button } from "@/components/ui/button";
import { LoadingBar } from "@/components/ui/loading-bar";
import { RepositoryFileDiff } from "@/app/chat/repository-file-diff";
import { RepositoryDiffModeToggle } from "@/app/chat/repository-diff-mode";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { configureMonacoWorkers } from "@/platform-lib/monaco-workers";
import { useMonacoTheme } from "@/platform-hooks/use-monaco-theme";
import { cn } from "@/lib/utils";
import { findMarkdownAnchorLine } from "../../../../shared/markdown-anchors";
import { CODE_SEARCH_WORD_SEPARATORS, type CodeSearchQuery } from "../../../../shared/code-search";
import type { WorkerFileLines } from "../../../../shared/worker-file-reference";
import { useMarkdownLocationScroll } from "../markdown-location";
import { getLanguageForFile } from "../monaco/monaco-utils";
import { branchFileConflict, branchFileKey, saveBranchFile, unansweredBranchFileSave } from "../branch-file-save";
import type { CodeSource } from "../branch-code-loader";
import { codeDraftKey, getCodeDraft, setCodeDraft } from "./code-drafts";
import { CodeFileError, codeFileName, codeRawUrl, displayCodePath, loadCodeFile, type CodeFile } from "./code-file";
import { CodeMarkdownPreview, type OpenCheckoutFile } from "./CodeMarkdownPreview";
import { CodeFileTitle, CodeToolbar, FileMenu, MarkdownModeSwitch, ReadOnlyChip, SaveButton, SavedNote, type CodeToolbarSlots, type MarkdownMode } from "./CodeToolbar";
import { MarkdownSplit } from "./MarkdownSplit";

type Editor = Monaco.editor.IStandaloneCodeEditor;

/** From this width of its own the Markdown preview stands beside the source; below it, under it. */
const SPLIT_SIDE_BY_SIDE = 720;
/** Below this width Markdown's three views show their icons alone, so that the file's name keeps its room… */
const MARKDOWN_VIEW_LABELS = 680;
/** …below this one the toolbar's labels give way to icons: Markdown's views become one menu, Save loses its shortcut… */
const COMPACT_TOOLBAR = 520;
/** …and below this one Save and Read-only are their icons alone. */
const TIGHT_TOOLBAR = 440;
/** Rendering larger Markdown on every keystroke would stall typing (TextFilePreview's limit for its preview). */
const LIVE_PREVIEW_MAX_CHARS = 100_000;

/** The Markdown view each file was left in, while the tab lives. */
const markdownModes = new Map<string, MarkdownMode>();

type Conflict = {
  /** The file's version on the server now (`absent`: gone), when known. */
  currentSha256: string | null;
  /** Noticed before saving (a reload, or the draft of an older version), rather than by a save that was refused. */
  noticed: boolean;
};
type Problem = { tone: "error" | "info"; message: string; retry?: boolean };

/** Where the editor goes once the file shows, without marking lines as a link does: a search's match (selected), a
 * line Go to file named (the cursor there), or nowhere (`line` null: only the focus). Each `nonce` once. */
export type CodeEditorTarget = { path: string; line: number | null; column: number | null; endColumn: number | null; focus: boolean; nonce: number };
/** Matches of the sidebar's search marked in the editor, as VS Code marks a search's matches in its editors. */
export type CodeSearchHighlight = Pick<CodeSearchQuery, "query" | "isRegex" | "matchCase" | "wholeWord">;
/** At most this many marked (Monaco's find marks 19,999). */
const SEARCH_MARKS = 5000;

export type CodeFileViewProps = {
  /** Whose file: the owner's branch, which the editor saves into, or a team's read of a shared session's branch,
   * which is never edited (`CodeFile.editable` is false) and keeps no draft. */
  source: CodeSource;
  /** The file, in the code viewer's form (`/src/app.ts`). */
  path: string;
  /** The lines a link named: marked and brought to the middle, again whenever `revealNonce` changes. */
  lines: WorkerFileLines | null;
  /** The Markdown section a link named (`#heading-slug`), scrolled into view and marked. */
  anchor: string | null;
  revealNonce: number;
  /** A refresh of the files (the tree's Refresh): the file is read again, its edits kept. */
  refreshNonce: number;
  fetchImpl: typeof fetch;
  userId: string | null;
  /** The viewer's width: the toolbar's room, and where the Markdown preview goes. */
  width: number;
  toolbarSlots?: CodeToolbarSlots;
  filesButton: ReactNode;
  /** The file isn't in the synchronized copy (404) or isn't text (415): true when someone else shows it instead. */
  onUnavailable: (path: string) => boolean;
  onOpenFile: OpenCheckoutFile;
  /** The address of a file of the checkout, for links opened in a tab of their own. */
  hrefOf: (path: string, lines: WorkerFileLines | null, anchor?: string | null) => string;
  /** Where Cmd/Ctrl+S outside the editor (the tree, the toolbar) and Save all reach this file's Save, which answers
   * whether the file is saved (true too when there was nothing to save). */
  registerSave: (save: (() => Promise<boolean>) | null) => void;
  /** The file as the viewer read it before showing it (a failure too), so that it shows at once; read again after. */
  preloaded?: CodeFile | CodeFileError | null;
  target?: CodeEditorTarget | null;
  searchHighlight?: CodeSearchHighlight | null;
  /** Where the viewer reads the editor's selected text (Search's ⌘⇧F starts from it). */
  registerSelection?: (read: (() => string) | null) => void;
};

/** A file's key for its draft, an unanswered save and its Markdown view: the owner's branch's (`codeDraftKey`). A
 * reader's names its team and session, and never holds a draft: nothing of theirs is edited. */
const fileKeyOf = (source: CodeSource, path: string) =>
  source.kind === "branch" ? codeDraftKey(source.projectId, source.branchName, path) : JSON.stringify(["team", source.team, source.sessionId, path]);

/**
 * One text file of a branch's checkout in the code editor: Monaco over the synchronized copy's
 * file, saved with Save or Cmd/Ctrl+S into the server's copy of the branch, a save at a time, each checked against the
 * version it was edited from. Its toolbar shows its name, unsaved state, Save (or why it is read-only) and its menu.
 * Markdown also has a preview that follows the edits. A team's reader of a shared session's branch reads it, read-only.
 */
export function CodeFileView(props: CodeFileViewProps) {
  const { source, path, lines, anchor, revealNonce, refreshNonce, fetchImpl, userId, width, toolbarSlots, filesButton, onUnavailable, onOpenFile, hrefOf, registerSave, preloaded, target, searchHighlight, registerSelection } = props;
  const theme = useMonacoTheme();
  const language = useMemo(() => getLanguageForFile(codeFileName(path)), [path]);
  const isMarkdown = language === "markdown";
  const phone = useSidebarLayout() === "phone";
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  const draftKey = fileKeyOf(source, path);
  // Only the owner's branch saves; a reader's file is never editable.
  const owner = source.kind === "branch" ? source : null;
  const saveKey = owner ? branchFileKey(userId, owner.projectId, owner.branchName, path) : null;
  const compact = width > 0 && width < COMPACT_TOOLBAR;
  const tight = width > 0 && width < TIGHT_TOOLBAR;
  const markdownRoom = compact ? "menu" : width > 0 && width < MARKDOWN_VIEW_LABELS ? "icons" : "labels";

  const [status, setStatus] = useState<{ kind: "loading" } | { kind: "ready" } | { kind: "error"; error: CodeFileError }>({ kind: "loading" });
  const [file, setFile] = useState<CodeFile | null>(null);
  /** What the editor starts with: the draft, an unanswered save's content, or the file. */
  const [initial, setInitial] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [compare, setCompare] = useState<{ content: string; sha256: string | null } | null>(null);
  const [comparing, setComparing] = useState(false);
  const [mode, setModeState] = useState<MarkdownMode>(() => {
    const saved = markdownModes.get(draftKey);
    if (lines) return saved && saved !== "preview" ? saved : "split";
    if (anchor) return saved && saved !== "edit" ? saved : getCodeDraft(draftKey) ? "split" : "preview";
    return saved ?? "preview";
  });
  const [previewSource, setPreviewSource] = useState("");
  const preview = useDeferredValue(previewSource);
  const [previewEl, setPreviewEl] = useState<HTMLDivElement | null>(null);
  const [reload, setReload] = useState<{ count: number; discard: boolean }>({ count: 0, discard: false });

  const editorRef = useRef<Editor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);
  const decorationsRef = useRef<Monaco.editor.IEditorDecorationsCollection | null>(null);
  /** The version the editor's text was edited from: what a save expects. */
  const baseShaRef = useRef<string | null>(null);
  /** The text of that version as the editor holds it (its line endings and byte order mark as Monaco keeps them). */
  const cleanRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const fileRef = useRef<CodeFile | null>(null);
  fileRef.current = file;
  /** A programmatic change of the editor's text (a reload) that isn't an edit. */
  const quietRef = useRef(false);
  const savedTimer = useRef<number | null>(null);
  const editorTargetLines = useMemo<WorkerFileLines | null>(() => {
    if (lines) return lines;
    if (anchor && isMarkdown && previewSource) {
      const line = findMarkdownAnchorLine(previewSource, anchor);
      if (line !== null) return { start: line, end: line };
    }
    return null;
  }, [anchor, isMarkdown, lines, previewSource]);
  const editorTargetLinesRef = useRef(editorTargetLines);
  editorTargetLinesRef.current = editorTargetLines;
  /** A link's target waits to be marked and brought into view until the editor / preview are ready. */
  const revealPending = useRef(lines !== null || anchor !== null);
  const previewRevealPending = useRef(lines !== null || anchor !== null);

  const setMode = useCallback(
    (next: MarkdownMode) => {
      markdownModes.set(draftKey, next);
      setModeState(next);
    },
    [draftKey],
  );

  const editorText = useCallback(() => editorRef.current?.getModel()?.getValue(undefined, true) ?? null, []);
  const markDirty = useCallback((next: boolean) => {
    dirtyRef.current = next;
    setDirty(next);
  }, []);

  // Read the file: at first, and again on Reload or a refresh of the files. Edits are never replaced without asking:
  // a file being edited only learns whether the server's version moved on. The first read is the viewer's when it
  // made one (`preloaded`), so a file it already read shows at once.
  const firstLoad = useRef(true);
  const preloadedRef = useRef(preloaded ?? null);
  useEffect(() => {
    const controller = new AbortController();
    const first = firstLoad.current;
    const early = first ? preloadedRef.current : null;
    preloadedRef.current = null;
    const read = early instanceof CodeFileError ? Promise.reject(early) : early ? Promise.resolve(early) : loadCodeFile(fetchImpl, source, path, controller.signal);
    void read
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setFile(loaded);
        if (first) {
          firstLoad.current = false;
          const draft = loaded.editable ? getCodeDraft(draftKey) : undefined;
          const unanswered = !draft && loaded.editable && saveKey ? unansweredBranchFileSave(saveKey) : null;
          const start = draft?.content ?? unanswered?.content ?? loaded.content;
          baseShaRef.current = draft?.baseSha256 ?? unanswered?.expectedSha256 ?? loaded.sha256;
          if (draft && loaded.sha256 && draft.baseSha256 !== loaded.sha256) setConflict({ currentSha256: loaded.sha256, noticed: true });
          if (unanswered)
            setProblem({
              tone: "info",
              retry: true,
              message: "Your last save of this file got no answer, so it may already be saved. Finish saving asks again: it is never written twice.",
            });
          markDirty(start !== loaded.content);
          setInitial(start);
          setPreviewSource(start);
          setStatus({ kind: "ready" });
          return;
        }
        const editor = editorRef.current;
        const model = editor?.getModel();
        if (reload.discard || !dirtyRef.current) {
          if (editor && model) {
            const top = editor.getScrollTop();
            quietRef.current = true;
            try {
              if (model.getValue(undefined, true) !== loaded.content) model.setValue(loaded.content);
            } finally {
              quietRef.current = false;
            }
            cleanRef.current = model.getValue(undefined, true);
            editor.setScrollTop(top);
          }
          baseShaRef.current = loaded.sha256;
          setCodeDraft(draftKey, null);
          markDirty(false);
          setConflict(null);
          setCompare(null);
          setPreviewSource(loaded.content);
          if (reload.discard) setProblem(null);
        } else if (loaded.sha256 && loaded.sha256 !== baseShaRef.current) {
          setConflict({ currentSha256: loaded.sha256, noticed: true });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const failure = error instanceof CodeFileError ? error : new CodeFileError(error instanceof Error ? error.message : "The file could not be loaded", null);
        if (first) {
          if ((failure.status === 404 || failure.status === 415) && onUnavailable(path)) return;
          setStatus({ kind: "error", error: failure });
        } else if (reload.discard && failure.status === 404) {
          // Edits of a file deleted on the server, discarded: what is left is the file's absence.
          setCodeDraft(draftKey, null);
          markDirty(false);
          setConflict(null);
          setStatus({ kind: "error", error: failure });
        } else setProblem({ tone: "error", message: `The file could not be read again: ${failure.message}` });
      });
    return () => controller.abort();
    // The file is read for its path (a new view per file), a reload and a refresh; the rest is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload, refreshNonce]);

  useEffect(
    () => () => {
      if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
    },
    [],
  );

  const highlight = useCallback((target: WorkerFileLines | null) => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const model = editor?.getModel();
    if (!editor || !monaco || !model) return;
    if (!target) {
      decorationsRef.current?.clear();
      return;
    }
    const last = model.getLineCount();
    const start = Math.min(target.start, last);
    const end = Math.min(Math.max(target.end, start), last);
    decorationsRef.current?.set([
      {
        range: new monaco.Range(start, 1, end, model.getLineMaxColumn(end)),
        options: {
          isWholeLine: true,
          className: "code-linked-line",
          linesDecorationsClassName: "code-linked-gutter",
          overviewRuler: { color: "#d4a72c", position: monaco.editor.OverviewRulerLane.Full },
        },
      },
    ]);
    editor.revealLinesInCenter(start, end, monaco.editor.ScrollType.Immediate);
    editor.setPosition({ lineNumber: start, column: 1 });
  }, []);

  // A link's lines or Markdown section: marked and brought into view once the editor / preview show them. A Markdown
  // file in Preview goes to Split for line links (and scrolls both halves); a section link opens Preview (or keeps
  // Split) and scrolls the preview directly to that heading.
  const showEditor = !isMarkdown || mode !== "preview";
  const revealIfPending = useCallback(() => {
    if (!revealPending.current || !editorRef.current || !editorTargetLinesRef.current) return;
    window.requestAnimationFrame(() => {
      const editor = editorRef.current;
      const target = editorTargetLinesRef.current;
      if (!editor || !revealPending.current || !target) return;
      editor.layout();
      highlight(target);
      revealPending.current = false;
    });
  }, [highlight]);
  useEffect(() => {
    if (!lines && !anchor) {
      decorationsRef.current?.clear();
      revealPending.current = false;
      previewRevealPending.current = false;
      return;
    }
    revealPending.current = true;
    previewRevealPending.current = true;
    if (lines) {
      if (isMarkdown && mode === "preview") setMode("split");
      else revealIfPending();
    } else if (anchor) {
      if (isMarkdown && mode === "edit") setMode(dirtyRef.current ? "split" : "preview");
      else revealIfPending();
    }
    // Only a link (its lines/anchor, or the same link again) asks for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines?.start, lines?.end, anchor, revealNonce]);
  useEffect(() => {
    if (!editorTargetLines) {
      decorationsRef.current?.clear();
      return;
    }
    if (showEditor) revealIfPending();
  }, [editorTargetLines, revealIfPending, showEditor]);

  const showPreview = isMarkdown && mode !== "edit";
  useMarkdownLocationScroll({
    container: showPreview ? previewEl : null,
    anchor,
    lines,
    revealNonce,
    contentKey: preview,
    shouldScroll: () => previewRevealPending.current,
    onScrolled: () => {
      previewRevealPending.current = false;
    },
  });

  // Go to file's line or a search's match: the cursor put there (the match selected) and brought into view, once per
  // target, without marking lines as a link does; a line has Go to line's band until the cursor moves. A Markdown file
  // in Preview goes to Split for it first.
  const targetRef = useRef(target ?? null);
  targetRef.current = target ?? null;
  const appliedTarget = useRef<number | null>(null);
  const lineBandRef = useRef<Monaco.editor.IEditorDecorationsCollection | null>(null);
  const applyTarget = useCallback(() => {
    const goal = targetRef.current;
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!goal || goal.nonce === appliedTarget.current || !editor || !monaco || !editor.getModel()) return;
    appliedTarget.current = goal.nonce;
    window.requestAnimationFrame(() => {
      const model = editor.getModel();
      if (!model) return;
      editor.layout();
      if (goal.line !== null) {
        const line = Math.min(Math.max(1, goal.line), model.getLineCount());
        const maxColumn = model.getLineMaxColumn(line);
        const column = Math.min(Math.max(1, goal.column ?? 1), maxColumn);
        const endColumn = goal.endColumn === null ? column : Math.min(Math.max(column, goal.endColumn), maxColumn);
        const range = new monaco.Range(line, column, line, endColumn);
        editor.setSelection(range);
        editor.revealRangeInCenterIfOutsideViewport(range, monaco.editor.ScrollType.Immediate);
        if (goal.endColumn === null) {
          lineBandRef.current ??= editor.createDecorationsCollection();
          lineBandRef.current.set([{ range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: "rangeHighlight" } }]);
        }
      }
      if (goal.focus && editor.getDomNode()?.getClientRects().length) editor.focus();
    });
  }, []);
  useEffect(() => {
    if (!target || target.nonce === appliedTarget.current) return;
    if (target.line !== null && isMarkdown && mode === "preview") {
      setMode("split");
      return;
    }
    applyTarget();
    // A new target, or the editor showing (Split after Preview).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.nonce, showEditor, applyTarget]);

  // The sidebar's search, its matches marked in this file as it is now (edits included), as VS Code marks them.
  const highlightRef = useRef(searchHighlight ?? null);
  highlightRef.current = searchHighlight ?? null;
  const searchMarksRef = useRef<Monaco.editor.IEditorDecorationsCollection | null>(null);
  const markTimer = useRef<number | null>(null);
  const markSearch = useCallback(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const model = editor?.getModel();
    if (!editor || !monaco || !model) return;
    searchMarksRef.current ??= editor.createDecorationsCollection();
    const goal = highlightRef.current;
    let found: Monaco.editor.FindMatch[] = [];
    if (goal) {
      try {
        found = model.findMatches(goal.query, false, goal.isRegex, goal.matchCase, goal.wholeWord ? CODE_SEARCH_WORD_SEPARATORS : null, false, SEARCH_MARKS);
      } catch {
        found = [];
      }
    }
    searchMarksRef.current.set(
      found.map((match) => ({
        range: match.range,
        options: {
          className: "code-search-match",
          stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
          overviewRuler: { color: "#d1861699", position: monaco.editor.OverviewRulerLane.Center },
        },
      })),
    );
  }, []);
  const highlightKey = searchHighlight ? JSON.stringify(searchHighlight) : "";
  useEffect(() => {
    markSearch();
  }, [highlightKey, markSearch]);
  useEffect(
    () => () => {
      if (markTimer.current !== null) window.clearTimeout(markTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!registerSelection) return;
    registerSelection(() => {
      const editor = editorRef.current;
      const selection = editor?.getSelection();
      const model = editor?.getModel();
      return model && selection && !selection.isEmpty() ? model.getValueInRange(selection) : "";
    });
    return () => registerSelection(null);
  }, [registerSelection]);

  const flashSaved = useCallback(() => {
    setSaved(true);
    if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSaved(false), 2500);
  }, []);

  /** Saves the editor's text over `expected` (by default the version it was edited from). Answers whether the file is
   * saved: true too when there was nothing to save, false after a refusal, a conflict or a lost answer. */
  const save = useCallback(
    async (expected?: string): Promise<boolean> => {
      const current = fileRef.current;
      const content = editorText();
      if (savingRef.current) return false;
      if (!current?.editable || content === null || !owner || !saveKey) return !dirtyRef.current;
      if (!dirtyRef.current && expected === undefined) return true;
      const expectedSha256 = expected ?? baseShaRef.current;
      if (!expectedSha256) return false;
      savingRef.current = true;
      setSaving(true);
      setProblem(null);
      try {
        const result = await saveBranchFile({ key: saveKey, userId, projectId: owner.projectId, branchName: owner.branchName, path, expectedSha256, content });
        baseShaRef.current = result.save.sha256;
        cleanRef.current = result.content;
        const now = editorText() ?? result.content;
        const stillDirty = now !== result.content;
        markDirty(stillDirty);
        setCodeDraft(draftKey, stillDirty ? { content: now, baseSha256: result.save.sha256 } : null);
        setConflict(null);
        setCompare(null);
        setFile((previous) => (previous ? { ...previous, sha256: result.save.sha256 } : previous));
        if (result.repeated && result.content !== content)
          setProblem({ tone: "info", message: "An earlier save of this file got its answer and is saved. Your newer edits are not saved yet: save again." });
        flashSaved();
        return !stillDirty;
      } catch (cause) {
        const changed = branchFileConflict(cause);
        if (changed) setConflict({ currentSha256: changed.currentSha256 ?? null, noticed: false });
        else if (requestOutcomeUnknown(cause))
          setProblem({ tone: "error", retry: true, message: `The save got no answer (${apiErrorMessage(cause, "no answer")}), so it may already be saved. Save again to finish it: it is never written twice.` });
        else setProblem({ tone: "error", retry: true, message: apiErrorMessage(cause, "The file could not be saved") });
        return false;
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [draftKey, editorText, flashSaved, markDirty, owner, path, saveKey, userId],
  );
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    registerSave(() => saveRef.current());
    return () => registerSave(null);
  }, [registerSave]);

  const onMount = useCallback<OnMount>(
    (editor, monaco) => {
      editorRef.current = editor;
      monacoRef.current = monaco;
      const model = editor.getModel();
      const loaded = fileRef.current;
      if (model && loaded) {
        if (dirtyRef.current) {
          // The editor opened on a draft: the clean text is the file's own, as a model of it holds it.
          const scratch = monaco.editor.createModel(loaded.content);
          cleanRef.current = scratch.getValue(undefined, true);
          scratch.dispose();
        } else cleanRef.current = model.getValue(undefined, true);
      }
      decorationsRef.current = editor.createDecorationsCollection();
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => void saveRef.current());
      // Go to line's band goes with the cursor's next move.
      editor.onDidChangeCursorPosition((event) => {
        if (event.source !== "api") lineBandRef.current?.clear();
      });
      // A phone's keyboard takes its room from the editor: the line being written in stays in view.
      let height = editor.getLayoutInfo().height;
      editor.onDidLayoutChange((layout) => {
        const position = layout.height < height && phoneRef.current && editor.hasTextFocus() ? editor.getPosition() : null;
        height = layout.height;
        if (position) editor.revealPositionInCenterIfOutsideViewport(position, monaco.editor.ScrollType.Immediate);
      });
      revealIfPending();
      applyTarget();
      markSearch();
    },
    [applyTarget, markSearch, revealIfPending],
  );

  const onChange = useCallback(() => {
    if (quietRef.current) return;
    const text = editorText();
    if (text === null) return;
    const isDirty = text !== cleanRef.current;
    if (isDirty !== dirtyRef.current) markDirty(isDirty);
    const base = baseShaRef.current;
    setCodeDraft(draftKey, isDirty && base ? { content: text, baseSha256: base } : null);
    if (isMarkdown) setPreviewSource(text);
    setSaved(false);
    // The search's matches follow the edits, once typing pauses.
    if (highlightRef.current) {
      if (markTimer.current !== null) window.clearTimeout(markTimer.current);
      markTimer.current = window.setTimeout(() => {
        markTimer.current = null;
        markSearch();
      }, 200);
    }
  }, [draftKey, editorText, isMarkdown, markDirty, markSearch]);

  const askDiscard = useCallback(() => !dirtyRef.current || window.confirm(`Discard your unsaved edits to ${codeFileName(path)} and load the version on the server?`), [path]);
  const reloadFromServer = useCallback(() => {
    if (!askDiscard()) return;
    setReload((current) => ({ count: current.count + 1, discard: true }));
  }, [askDiscard]);

  const showCompare = useCallback(async () => {
    setComparing(true);
    try {
      const current = await loadCodeFile(fetchImpl, source, path);
      setCompare({ content: current.content, sha256: current.sha256 });
      if (current.sha256 && current.sha256 !== baseShaRef.current) setConflict((previous) => (previous ? { ...previous, currentSha256: current.sha256 } : previous));
    } catch (error) {
      if (error instanceof CodeFileError && error.status === 404) setCompare({ content: "", sha256: "absent" });
      else setProblem({ tone: "error", message: `The server's version could not be read: ${error instanceof Error ? error.message : "unknown error"}` });
    } finally {
      setComparing(false);
    }
  }, [fetchImpl, path, source]);

  /** Saves the draft over the version on the server now: the one the conflict named, else the one read now. */
  const saveOver = useCallback(async () => {
    let expected = conflict?.currentSha256 ?? null;
    if (!expected) {
      try {
        expected = (await loadCodeFile(fetchImpl, source, path)).sha256;
      } catch (error) {
        expected = error instanceof CodeFileError && error.status === 404 ? "absent" : null;
      }
    }
    if (!expected) {
      setProblem({ tone: "error", message: "The server's version could not be read, so nothing was saved. Try again." });
      return;
    }
    await save(expected);
  }, [conflict?.currentSha256, fetchImpl, path, save, source]);

  const editable = file?.editable === true;
  const readOnlyReason = file && !editable ? (file.readOnlyReason ?? (file.truncated ? "Only the first 1 MiB of this file is shown, so it opens read-only." : null)) : null;
  const downloadHref = codeRawUrl(source, path, file?.sha256 ?? 0);
  const name = codeFileName(path);

  const toolbar = (
    <CodeToolbar
      slots={toolbarSlots}
      start={
        <>
          {filesButton}
          <CodeFileTitle path={path} dirty={dirty} />
        </>
      }
      end={
        <>
          {isMarkdown && status.kind === "ready" && <MarkdownModeSwitch mode={mode} room={markdownRoom} onChange={setMode} />}
          {saved && !dirty && <SavedNote />}
          {/* On a phone Save comes with the first change, and leaves its room to the file's name until then. */}
          {status.kind === "ready" && file && (editable ? (!phone || dirty || saving) && <SaveButton dirty={dirty} saving={saving} compact={compact} iconOnly={tight} onSave={() => void save()} /> : <ReadOnlyChip reason={readOnlyReason} iconOnly={tight} />)}
          <FileMenu path={path} downloadHref={downloadHref} onReload={status.kind === "ready" ? reloadFromServer : null} />
        </>
      }
    />
  );

  if (status.kind === "loading")
    return (
      <>
        {toolbar}
        <div role="status" className="relative flex-1">
          <span className="sr-only">Loading {name}…</span>
          <LoadingBar active label={`Loading ${name}`} />
        </div>
      </>
    );
  if (status.kind === "error")
    return (
      <>
        {toolbar}
        <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-3 overflow-auto px-6 py-4 text-center text-sm">
          <p className="flex items-center gap-2 text-destructive [overflow-wrap:anywhere]">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            {status.error.status === 404 ? `${displayCodePath(path)} isn't in the branch's synchronized files.` : status.error.message}
          </p>
          {status.error.status === 404 && (
            <p className="max-w-sm text-muted-foreground">It may be ignored by Git, or not synchronized yet: a worker publishes new files within seconds.</p>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              firstLoad.current = true;
              setStatus({ kind: "loading" });
              setReload((current) => ({ count: current.count + 1, discard: false }));
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      </>
    );

  const sideBySide = width === 0 || width >= SPLIT_SIDE_BY_SIDE;
  const previewTooLarge = isMarkdown && preview.length > LIVE_PREVIEW_MAX_CHARS;

  return (
    <>
      {toolbar}
      {conflict && (
        <div role="alert" className="flex shrink-0 gap-2.5 border-b border-amber-300 bg-amber-50 px-3 py-2.5 text-[12.5px] leading-snug text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p>
              <span className="font-semibold">{conflict.currentSha256 === "absent" ? `${name} was deleted on the server` : `${name} changed on the server`}</span>{" "}
              {conflict.noticed ? "since you started editing it" : "after you opened it"} (an agent or another tab saved it).{" "}
              {conflict.noticed ? "Your edits are still here." : "Nothing was overwritten, and your edits are still here."}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {compare ? (
                <Button type="button" variant="outline" size="sm" className="h-7 bg-background text-xs" onClick={() => setCompare(null)}>
                  <ArrowLeft className="size-3.5" aria-hidden="true" />
                  Back to editing
                </Button>
              ) : (
                <Button type="button" variant="outline" size="sm" className="h-7 bg-background text-xs" disabled={comparing} onClick={() => void showCompare()}>
                  {comparing ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <GitCompare className="size-3.5" aria-hidden="true" />}
                  Compare
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" className="h-7 bg-background text-xs" disabled={saving} onClick={reloadFromServer}>
                {conflict.currentSha256 === "absent" ? "Close the deleted file" : "Reload the current version"}
              </Button>
              {editable && (
                <Button type="button" size="sm" className="h-7 text-xs" disabled={saving} onClick={() => void saveOver()}>
                  {saving ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Save className="size-3.5" aria-hidden="true" />}
                  {conflict.currentSha256 === "absent" ? "Save it again" : "Save over it"}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {problem && (
        <div
          role={problem.tone === "error" ? "alert" : "status"}
          className={cn(
            "flex shrink-0 items-start gap-2.5 border-b px-3 py-2 text-[12.5px] leading-snug",
            problem.tone === "error" ? "border-destructive/30 bg-destructive/5 text-destructive" : "border-border bg-muted/40 text-muted-foreground",
          )}
        >
          {problem.tone === "error" ? <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
          <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">{problem.message}</p>
          {problem.retry && editable && (
            <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 bg-background text-xs text-foreground" disabled={saving} onClick={() => void save(baseShaRef.current ?? undefined)}>
              {problem.tone === "info" ? "Finish saving" : "Retry"}
            </Button>
          )}
          <button type="button" className="shrink-0 text-xs underline underline-offset-2" onClick={() => setProblem(null)}>
            Dismiss
          </button>
        </div>
      )}
      <MarkdownSplit
        layout={showEditor && showPreview ? (sideBySide ? "beside" : "under") : null}
        editorHidden={!showEditor}
        editor={
          <>
            {initial !== null && (
              <Editor
                beforeMount={configureMonacoWorkers}
                defaultValue={initial}
                language={language}
                theme={theme}
                height="100%"
                onMount={onMount}
                onChange={onChange}
                loading={
                  <div role="status" className="relative h-full w-full">
                    <span className="sr-only">Loading the editor…</span>
                    <LoadingBar active label="Loading the editor" />
                  </div>
                }
                options={{
                  readOnly: !editable,
                  domReadOnly: !editable,
                  readOnlyMessage: { value: readOnlyReason ?? "This file is read-only." },
                  ariaLabel: `${editable ? "Edit" : "Source of"} ${displayCodePath(path)}`,
                  minimap: { enabled: false },
                  scrollBeyondLastLine: false,
                  glyphMargin: false,
                  lineNumbersMinChars: 3,
                  overviewRulerBorder: false,
                  scrollbar: { vertical: "auto", horizontal: "auto", verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
                  fontSize: 13,
                  padding: { top: 8, bottom: 8 },
                  automaticLayout: true,
                  // On a phone a long line would run off the screen, and scrolling it sideways meets the gesture for Back.
                  wordWrap: isMarkdown || phone ? "on" : "off",
                  stickyScroll: { enabled: false },
                  fixedOverflowWidgets: true,
                  renderLineHighlightOnlyWhenFocus: true,
                }}
              />
            )}
            {compare && (
              <div className="absolute inset-0 z-10 flex flex-col bg-background">
                {/* Split or Unified, as on the Git page (repository-diff-mode.tsx): the choice is the same. */}
                <div className="flex min-h-8 shrink-0 items-center gap-3 border-b border-border px-3 py-0.5 text-[11.5px] text-muted-foreground">
                  <span className="min-w-0 flex-1 truncate">The server's version now, compared with your edits</span>
                  <RepositoryDiffModeToggle />
                </div>
                <RepositoryFileDiff
                  path={path}
                  original={compare.sha256 === "absent" ? null : compare.content}
                  modified={editorText() ?? ""}
                  snapshotKey={`code-editor:${compare.sha256 ?? "unknown"}`}
                  className="min-h-0 flex-1"
                />
              </div>
            )}
          </>
        }
        preview={
          showPreview && (
            <div ref={setPreviewEl} className="min-h-0 min-w-0 flex-1 overflow-auto" aria-label={`Preview of ${name}`}>
              {previewTooLarge ? (
                <p role="status" className="p-6 text-center text-sm text-muted-foreground">
                  This document is too large to preview as you type. Switch to Edit, or download it.
                </p>
              ) : previewSource.length === 0 ? (
                <p role="status" className="p-6 text-center text-sm text-muted-foreground">
                  This file is empty.
                </p>
              ) : (
                <div className="p-4 sm:p-6">
                  <CodeMarkdownPreview content={preview} path={path} source={source} onOpenFile={onOpenFile} hrefOf={hrefOf} />
                </div>
              )}
            </div>
          )
        }
      />
    </>
  );
}
