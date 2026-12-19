/**
 * A file's change drawn by Pierre's diffs (@pierre/diffs), in the app's look (pierre-theme.ts): the two versions'
 * text, either absent where the file is added or deleted. The change is computed as Pierre's `parseDiffFromFile`
 * computes it (file-change.ts: jsdiff's line diff, bounded); Pierre colors the code (by the file's name) and marks the
 * words that changed within a line. A large change is computed off the page's main thread, and every diff is colored
 * there (diff-workers.ts, highlight-pool.ts): a diff shows plain until its colors arrive.
 *
 * - `ScrollingCodeDiff` fills its box and scrolls in it (Pierre's `CodeView`, which renders only the rows in view, so
 *   a file of any length opens at once): the Git page's diffs and the Code panel's compare.
 * - `CodeDiff` is as tall as its rows, in the page's flow (Pierre's `FileDiff`): diffs inside a chat or a card.
 *
 * Unchanged runs longer than the context around each change fold into a bar that opens them.
 */
import { useMemo, useRef, type CSSProperties } from "react";
import { preloadHighlighter, type FileDiffMetadata } from "@pierre/diffs";
import { CodeView, FileDiff, WorkerPoolContext, type CodeViewItem, type FileDiffOptions } from "@pierre/diffs/react";
import { cn } from "@/lib/utils";
import { useFileChange, useHighlightPool } from "./diff-workers";
import { CODE_THEMES, diffHostStyle, useCodeThemeType } from "./pierre-theme";

export { useFileChange, useFileChanges } from "./diff-workers";
export { previewFileChange, type FileChangeRequest } from "./file-change";

export type CodeDiffStyle = "split" | "unified";

/**
 * Shiki and its two themes load on the page (each a chunk of its own) once it is idle: a diff draws nothing until they
 * have, and then at once, its code plain until the highlighting workers color it.
 */
if (typeof window !== "undefined") {
  const preload = () => void preloadHighlighter({ themes: [CODE_THEMES.light, CODE_THEMES.dark], langs: [] }).catch(() => {});
  if ("requestIdleCallback" in window) window.requestIdleCallback(preload, { timeout: 3_000 });
  else setTimeout(preload, 1_000);
}

const SCROLLING_LINE_HEIGHT = 18;

/** What a diff shows while its change is computed. */
function Comparing({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <div role="status" aria-busy className={cn("flex items-center justify-center px-6 py-8 text-center text-sm text-muted-foreground", className)} style={style}>
      Comparing…
    </div>
  );
}

/**
 * One file's change in a box it fills, scrolling in it: split (the old and the new version side by side) or
 * unified (one column, with the old and the new line numbers). Long lines wrap.
 */
export function ScrollingCodeDiff({
  path,
  original,
  modified,
  diffStyle,
  className,
  style,
}: {
  path: string;
  original: string | null;
  modified: string | null;
  diffStyle: CodeDiffStyle;
  className?: string;
  style?: CSSProperties;
}) {
  const themeType = useCodeThemeType();
  const pool = useHighlightPool();
  const fileDiff = useFileChange(useMemo(() => ({ path, original, modified }), [path, original, modified]));
  // CodeView takes an item again only when its version moves.
  const version = useRef(0);
  const items = useMemo((): CodeViewItem<undefined>[] => {
    version.current += 1;
    return fileDiff ? [{ id: "change", type: "diff", fileDiff, version: version.current }] : [];
  }, [fileDiff]);
  const options = useMemo(
    () => ({
      theme: CODE_THEMES,
      themeType,
      diffStyle,
      overflow: "wrap" as const,
      disableFileHeader: true,
      stickyHeaders: false,
      itemMetrics: { lineHeight: SCROLLING_LINE_HEIGHT },
    }),
    [themeType, diffStyle],
  );
  if (!fileDiff) return <Comparing className={className} style={style} />;
  // Nothing to draw (the same text twice, as a file renamed or with its mode changed has, or an empty file): Pierre
  // would show an empty box, so this says so instead.
  if (!fileDiff.hunks.length)
    return (
      <div role="status" className={cn("flex items-center justify-center px-6 py-8 text-center text-sm text-muted-foreground", className)} style={style}>
        {original || modified ? "No changes to the file's text." : "The file is empty."}
      </div>
    );
  return (
    <WorkerPoolContext.Provider value={pool}>
      <CodeView
        items={items}
        options={options}
        className={cn("overflow-auto overscroll-contain", className)}
        style={{ ...diffHostStyle({ lineHeight: SCROLLING_LINE_HEIGHT }), ...style }}
      />
    </WorkerPoolContext.Provider>
  );
}

/** The space a diff keeps above and below its rows (Pierre's `spacing`, without a file header). */
const DIFF_PADDING = 8;

/**
 * One file's change (`useFileChange`) as tall as its rows, unified unless `diffStyle` says split; null while it is
 * computed, which keeps `pendingRows` rows' height (unwrapped) and says so. `lineNumbers` false leaves the line
 * numbers out (a snippet's own count would be wrong) and marks lines with + and −. `background` is under the code,
 * the page's by default. Until Pierre has drawn it (its highlighter loads with the first diff), it keeps the height of
 * its rows unwrapped, so what is under it doesn't jump when it shows.
 */
export function CodeDiff({
  fileDiff,
  pendingRows = 1,
  diffStyle = "unified",
  lineNumbers = true,
  fontSize,
  lineHeight = 18,
  background,
  className,
}: {
  fileDiff: FileDiffMetadata | null;
  pendingRows?: number;
  diffStyle?: CodeDiffStyle;
  lineNumbers?: boolean;
  fontSize?: number;
  lineHeight?: number;
  background?: string;
  className?: string;
}) {
  const themeType = useCodeThemeType();
  const pool = useHighlightPool();
  const options = useMemo(
    (): FileDiffOptions<undefined, undefined> => ({
      theme: CODE_THEMES,
      themeType,
      diffStyle,
      overflow: "wrap",
      disableFileHeader: true,
      disableLineNumbers: !lineNumbers,
      diffIndicators: lineNumbers ? "bars" : "classic",
    }),
    [themeType, diffStyle, lineNumbers],
  );
  const rows = fileDiff ? (diffStyle === "split" ? fileDiff.splitLineCount : fileDiff.unifiedLineCount) : pendingRows;
  const style = useMemo(
    () => ({ ...diffHostStyle({ fontSize, lineHeight, background }), minHeight: rows ? rows * lineHeight + 2 * DIFF_PADDING : undefined }),
    [fontSize, lineHeight, background, rows],
  );
  if (!fileDiff)
    return (
      <div role="status" aria-busy className={cn("px-3 py-2 text-muted-foreground", className)} style={style}>
        Comparing…
      </div>
    );
  return (
    <WorkerPoolContext.Provider value={pool}>
      <FileDiff fileDiff={fileDiff} options={options} className={className} style={style} />
    </WorkerPoolContext.Provider>
  );
}
