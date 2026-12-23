import Editor from "@monaco-editor/react";
import { Code2, Eye } from "lucide-react";
import type * as Monaco from "monaco-editor";
import { cloneElement, Component, isValidElement, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { defaultRehypePlugins, defaultUrlTransform, type StreamdownProps } from "streamdown";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { MarkdownInDocumentAnchorContext, Streamdown } from "@/components/ui/streamdown";
import { useScrollMemory } from "@/hooks/use-scroll-memory";
import { cn } from "@/lib/utils";
import { configureMonacoWorkers } from "@/platform-lib/monaco-workers";
import { useMonacoTheme } from "@/platform-hooks/use-monaco-theme";
import { findMarkdownAnchorLine } from "../../../shared/markdown-anchors";
import { workerFileAnchor, workerFileLines, type WorkerFileLines } from "../../../shared/worker-file-reference";
import { rehypeMarkdownLocations, useMarkdownLocationScroll } from "./markdown-location";

class PreviewBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function PlainSource({ content, message }: { content: string; message: string }) {
  return (
    <div className="h-full w-full overflow-auto">
      <p role="status" className="border-b border-border bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
        {message}
      </p>
      <pre aria-label="Plain source" className="p-4 font-mono text-xs leading-relaxed">
        {content}
      </pre>
    </div>
  );
}

function LoadingSource({ content }: { content: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 10_000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <PlainSource
      content={content}
      message={slow ? "Syntax highlighting is unavailable. Showing plain source." : "Loading syntax highlighting; showing plain source."}
    />
  );
}

export type MarkdownRenderOptions = Pick<StreamdownProps, "rehypePlugins" | "urlTransform" | "components">;

/**
 * Where the reader is in a file preview: Preview or Source, and how far
 * each is scrolled. Its owner keeps it, such as a history entry of the chat's
 * file viewer, so coming back to the file returns there.
 */
export type FileViewMemory = {
  mode: "preview" | "source";
  scroll: { preview: number; source: number };
  /** Whether an initial link target (`anchor` or `lines`) has already scrolled Preview or Source. */
  previewTargetApplied?: boolean;
  sourceTargetApplied?: boolean;
};

export const newFileViewMemory = (): FileViewMemory => ({ mode: "preview", scroll: { preview: 0, source: 0 } });

// Unlike chat, repository Markdown must not preserve arbitrary URL schemes.
// Keep Streamdown's HTML sanitizer and URL filtering; MDX is never executed.
const repositoryMarkdown: MarkdownRenderOptions = {
  rehypePlugins: [...Object.values(defaultRehypePlugins), rehypeMarkdownLocations],
  urlTransform: defaultUrlTransform,
};

/** A table cell with at most this many characters (an ID, a name, a status, a date) stays on one line. */
const SHORT_CELL_LENGTH = 24;

/** The text of a Markdown syntax tree node. */
function nodeText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const { value, children } = node as { value?: unknown; children?: unknown };
  if (typeof value === "string") return value;
  return Array.isArray(children) ? children.map(nodeText).join("") : "";
}

/**
 * A body cell of a rendered document's table, as Streamdown draws it,
 * marked short or long by its text: short cells stay on one line and longer
 * ones get a column wide enough to read (`.markdown-document` in
 * styles/globals.css). A table wider than its pane scrolls sideways.
 */
function DocumentTableCell({ node, className, children, ...props }: ComponentProps<"td"> & { node?: unknown }) {
  return (
    <td
      {...props}
      className={cn("px-4 py-2 text-sm", className)}
      data-streamdown="table-cell"
      data-cell-length={nodeText(node).trim().length > SHORT_CELL_LENGTH ? "long" : "short"}
    >
      {children}
    </td>
  );
}

/**
 * Streamdown's default `pre` clones `data-block` onto its child `code` element
 * and drops `pre`'s own attributes; preserve source line metadata on a wrapper
 * so line links (`#L42`) can scroll directly to fenced code blocks.
 */
function DocumentPre({ children, node: _node, ...props }: ComponentProps<"pre"> & { node?: unknown }) {
  const block = isValidElement(children) ? cloneElement(children as ReactElement<Record<string, unknown>>, { "data-block": "true" }) : children;
  const attrs = props as Record<string, unknown>;
  const sourceLine = attrs["data-source-line"];
  if (typeof sourceLine === "string" && sourceLine) {
    const sourceEndLine = attrs["data-source-end-line"];
    return (
      <div data-source-line={sourceLine} data-source-end-line={typeof sourceEndLine === "string" && sourceEndLine ? sourceEndLine : sourceLine}>
        {block}
      </div>
    );
  }
  return block;
}

const DOCUMENT_COMPONENTS: NonNullable<StreamdownProps["components"]> = { td: DocumentTableCell, pre: DocumentPre };

/**
 * A repository Markdown document as the previews render it: Streamdown with repository-safe URL handling, its
 * tables' cells marked short or long (`.markdown-document`), and heading slugs / source line positions for section and
 * line scrolling. `markdown` overrides parts of it, such as how its links open (the code editor's live preview opens
 * the checkout's files in the editor).
 */
export function MarkdownDocument({
  content,
  markdown,
  className,
  onAnchorClick,
}: {
  content: string;
  markdown?: MarkdownRenderOptions;
  className?: string;
  onAnchorClick?: (href: string) => void;
}) {
  const markdownComponents = markdown?.components;
  const components = useMemo(() => (markdownComponents ? { ...DOCUMENT_COMPONENTS, ...markdownComponents } : DOCUMENT_COMPONENTS), [markdownComponents]);
  const rendered = (
    // A document's tables keep their words whole and scroll sideways: see .markdown-document.
    <Streamdown
      mode="static"
      rehypePlugins={markdown?.rehypePlugins ?? repositoryMarkdown.rehypePlugins}
      urlTransform={markdown?.urlTransform ?? repositoryMarkdown.urlTransform}
      components={components}
      className={cn("markdown-document min-w-0 [overflow-wrap:anywhere]", className)}
    >
      {content}
    </Streamdown>
  );
  return onAnchorClick ? <MarkdownInDocumentAnchorContext.Provider value={onAnchorClick}>{rendered}</MarkdownInDocumentAnchorContext.Provider> : rendered;
}

/** Shown in place of a preview that failed: the plain source, with why. */
export function PlainSourceFallback({ content, message }: { content: string; message: string }) {
  return <PlainSource content={content} message={message} />;
}

/** Keeps a preview's failure to itself, showing `fallback` in its place. */
export { PreviewBoundary };

/** Avoid blocking the main thread on huge Markdown ASTs; Monaco virtualizes source. */
export function isMarkdownTooLargeForPreview(content: string): boolean {
  return content.length > 100_000 || content.split("\n").length > 2_000;
}

/**
 * Segmented Preview / Source switch for rendered text files (Markdown, SVG),
 * styled after `CodeToolbar`'s `MarkdownModeSwitch`.
 */
export function FileViewModeSwitch({
  mode,
  isMarkdown,
  previewDisabled = false,
  onChange,
  compactLabelsClass,
  buttonClassName,
}: {
  mode: "preview" | "source";
  isMarkdown: boolean;
  previewDisabled?: boolean;
  onChange: (mode: "preview" | "source") => void;
  compactLabelsClass?: string;
  buttonClassName?: string;
}) {
  const showingPreview = mode === "preview" && !previewDisabled;
  return (
    <div role="group" aria-label={isMarkdown ? "Markdown view" : "File view"} className="flex shrink-0 items-center gap-0.5 rounded-md bg-muted p-0.5">
      <button
        type="button"
        aria-pressed={showingPreview}
        title={previewDisabled ? "Markdown rendering is disabled for large files" : "Preview"}
        disabled={previewDisabled}
        onClick={() => onChange("preview")}
        className={cn(
          "flex h-6 items-center gap-1 rounded-[5px] px-2 text-xs font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45",
          showingPreview && "bg-background text-foreground shadow-sm",
          buttonClassName,
        )}
      >
        <Eye className="size-3.5 shrink-0" aria-hidden="true" />
        <span className={compactLabelsClass}>Preview</span>
      </button>
      <button
        type="button"
        aria-pressed={!showingPreview}
        title="Source"
        onClick={() => onChange("source")}
        className={cn(
          "flex h-6 items-center gap-1 rounded-[5px] px-2 text-xs font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          !showingPreview && "bg-background text-foreground shadow-sm",
          buttonClassName,
        )}
      >
        <Code2 className="size-3.5 shrink-0" aria-hidden="true" />
        <span className={compactLabelsClass}>Source</span>
      </button>
    </div>
  );
}

/**
 * Read-only preview of a text file: highlighted source, with a rendered view for
 * Markdown (or a caller-supplied rendering such as an image) and plain fallbacks.
 */
export function TextFilePreview({
  path,
  modelPath = path,
  content,
  language,
  rendered,
  markdown,
  markdownContent = content,
  mode: controlledMode,
  view,
  lines = null,
  anchor = null,
  onLocationChange,
}: {
  path: string;
  /** Monaco model identity. Set it when another surface could show the same path from a different source. */
  modelPath?: string;
  content: string;
  language: string;
  /** A rendered alternative to the source, such as an image. Markdown renders by default. */
  rendered?: ReactNode;
  /** Overrides for rendered Markdown; unspecified options keep the repository-safe defaults. */
  markdown?: MarkdownRenderOptions;
  /** Optional rendered body, keeping the full original file in Source. */
  markdownContent?: string;
  /** Controlled view mode when the caller renders the Preview/Source switch in its own bar. */
  mode?: "preview" | "source";
  /** The reader's place to start from and keep up to date. */
  view?: FileViewMemory;
  /** Source lines named by a file link (`#L12`, `#L12-L20`, `:12`), scrolled into view and highlighted. */
  lines?: WorkerFileLines | null;
  /** Markdown section fragment named by a file link (`#section-slug`), scrolled into view and highlighted. */
  anchor?: string | null;
  /** Called when an in-document `#section` or `#L12` link moves the target location so the address can stay in sync. */
  onLocationChange?: (location: { lines?: WorkerFileLines; anchor?: string }) => void;
}) {
  const phone = useSidebarLayout() === "phone";
  const theme = useMonacoTheme();
  const [uncontrolledMode, setUncontrolledMode] = useState<"preview" | "source">(view?.mode ?? "preview");
  const mode = controlledMode ?? uncontrolledMode;
  const setMode = (next: "preview" | "source") => {
    if (view) view.mode = next;
    setUncontrolledMode(next);
  };
  const [localTarget, setLocalTarget] = useState<{ anchor: string | null; lines: WorkerFileLines | null; nonce: number } | null>(null);
  const activeAnchor = localTarget ? localTarget.anchor : anchor;
  const activeLines = localTarget ? localTarget.lines : lines;
  const revealNonce = localTarget?.nonce ?? 0;

  const previewScroll = useScrollMemory(view?.scroll, "preview");
  const [previewEl, setPreviewEl] = useState<HTMLElement | null>(null);
  const markdownScrollRef = useCallback(
    (element: HTMLDivElement | null) => {
      previewScroll(element);
      setPreviewEl(element);
    },
    [previewScroll],
  );
  const isMarkdown = language === "markdown";
  const hasPreview = isMarkdown || rendered !== undefined;
  const lineCount = content.split("\n").length;
  // Avoid blocking the main thread on huge Markdown ASTs; Monaco virtualizes source.
  const markdownTooLarge = isMarkdown && isMarkdownTooLargeForPreview(content);
  const showingPreview = hasPreview && mode === "preview" && !markdownTooLarge;

  const localPreviewApplied = useRef(false);
  const localSourceApplied = useRef(false);
  const handleAnchorClick = useCallback(
    (href: string) => {
      const linkLines = workerFileLines(href);
      const linkAnchor = workerFileAnchor(href);
      if (!linkLines && !linkAnchor) return;
      if (view) {
        view.previewTargetApplied = false;
        view.sourceTargetApplied = false;
      } else {
        localPreviewApplied.current = false;
        localSourceApplied.current = false;
      }
      setLocalTarget((current) => ({ anchor: linkAnchor, lines: linkLines, nonce: (current?.nonce ?? 0) + 1 }));
      onLocationChange?.({ ...(linkLines ? { lines: linkLines } : {}), ...(linkAnchor ? { anchor: linkAnchor } : {}) });
    },
    [onLocationChange, view],
  );

  useMarkdownLocationScroll({
    container: showingPreview && rendered === undefined ? previewEl : null,
    anchor: activeAnchor,
    lines: activeLines,
    revealNonce,
    contentKey: markdownContent,
    shouldScroll: () => !(view ? view.previewTargetApplied : localPreviewApplied.current),
    onScrolled: () => {
      if (view) view.previewTargetApplied = true;
      else localPreviewApplied.current = true;
    },
  });

  const sourceTargetLines = useMemo<WorkerFileLines | null>(() => {
    if (activeLines) return activeLines;
    if (activeAnchor && isMarkdown) {
      const line = findMarkdownAnchorLine(content, activeAnchor);
      if (line !== null) return { start: line, end: line };
    }
    return null;
  }, [activeAnchor, activeLines, content, isMarkdown]);

  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);
  const decorationsRef = useRef<Monaco.editor.IEditorDecorationsCollection | null>(null);

  const highlightSource = useCallback((target: WorkerFileLines | null, reveal: boolean): boolean => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const model = editor?.getModel();
    if (!editor || !monaco || !model) return false;
    if (!target) {
      decorationsRef.current?.clear();
      return true;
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
    if (reveal) {
      editor.revealLinesInCenter(start, end, monaco.editor.ScrollType.Immediate);
      editor.setPosition({ lineNumber: start, column: 1 });
    }
    return true;
  }, []);

  useEffect(() => {
    if (showingPreview) {
      editorRef.current = null;
      monacoRef.current = null;
      decorationsRef.current = null;
      return;
    }
    const applied = view ? view.sourceTargetApplied : localSourceApplied.current;
    const shouldReveal = !!sourceTargetLines && !applied;
    const updated = highlightSource(sourceTargetLines, shouldReveal);
    if (updated && shouldReveal) {
      if (view) {
        view.sourceTargetApplied = true;
        if (editorRef.current) view.scroll.source = editorRef.current.getScrollTop();
      } else {
        localSourceApplied.current = true;
      }
    }
  }, [highlightSource, revealNonce, showingPreview, sourceTargetLines, view]);

  const plainFallback = <PlainSource content={content} message="Syntax highlighting is unavailable. Showing plain source." />;
  const source = (
    <PreviewBoundary key="source" fallback={plainFallback}>
      <Editor
        beforeMount={configureMonacoWorkers}
        path={modelPath}
        value={content}
        language={language}
        theme={theme}
        height="100%"
        loading={<LoadingSource content={content} />}
        onMount={(editor, monaco) => {
          editorRef.current = editor;
          monacoRef.current = monaco;
          decorationsRef.current = editor.createDecorationsCollection();
          const applied = view ? view.sourceTargetApplied : localSourceApplied.current;
          const shouldReveal = !!sourceTargetLines && !applied;
          if (sourceTargetLines) {
            window.requestAnimationFrame(() => {
              if (editorRef.current !== editor) return;
              editor.layout();
              if (highlightSource(sourceTargetLines, shouldReveal) && shouldReveal) {
                if (view) {
                  view.sourceTargetApplied = true;
                  view.scroll.source = editor.getScrollTop();
                } else {
                  localSourceApplied.current = true;
                }
              } else if (view && !shouldReveal) {
                editor.setScrollTop(view.scroll.source);
              }
            });
          } else if (view) {
            editor.setScrollTop(view.scroll.source);
          }
          editor.onDidScrollChange((event) => {
            if (view) view.scroll.source = event.scrollTop;
          });
        }}
        options={{
          readOnly: true,
          domReadOnly: true,
          ariaLabel: `Source of ${path}`,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          glyphMargin: false,
          lineNumbersMinChars: String(lineCount).length + 1,
          overviewRulerBorder: false,
          scrollbar: { vertical: "auto", horizontal: "auto", verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
          fontSize: 13,
          padding: { top: 8, bottom: 8 },
          automaticLayout: true,
          // On a phone a long line would run off the screen, and scrolling it sideways meets the gesture for Back.
          wordWrap: phone ? "on" : "off",
        }}
      />
    </PreviewBoundary>
  );

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      {controlledMode === undefined && hasPreview && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
          <FileViewModeSwitch mode={mode} isMarkdown={isMarkdown} previewDisabled={markdownTooLarge} onChange={setMode} />
        </div>
      )}
      {markdownTooLarge && (
        <p role="status" className="border-b border-border bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
          Markdown rendering is disabled for large files. Showing source instead.
        </p>
      )}
      <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
        {content.length === 0 ? (
          <p role="status" className="p-6 text-center text-sm text-muted-foreground">
            This file is empty.
          </p>
        ) : showingPreview && rendered !== undefined ? (
          <PreviewBoundary key="rendered" fallback={<PlainSource content={content} message="Preview failed. Showing plain source." />}>
            <div ref={previewScroll} className="h-full overflow-auto p-4 sm:p-6" aria-label="Rendered preview">
              {rendered}
            </div>
          </PreviewBoundary>
        ) : showingPreview ? (
          <PreviewBoundary
            key="markdown"
            fallback={
              <PlainSource content={content} message="Markdown preview failed. Showing plain source; you can also switch to Source." />
            }
          >
            <div ref={markdownScrollRef} className="h-full overflow-auto p-4 sm:p-6" aria-label="Rendered Markdown">
              <MarkdownDocument content={markdownContent} markdown={markdown} onAnchorClick={handleAnchorClick} />
            </div>
          </PreviewBoundary>
        ) : (
          source
        )}
      </div>
    </div>
  );
}
