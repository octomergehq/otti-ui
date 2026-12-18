/**
 * A file's change drawn by Pierre's diffs (@pierre/diffs), in the app's look (pierre-theme.ts): the two versions'
 * text, either absent where the file is added or deleted. Pierre diffs them (jsdiff), highlights the code (Shiki, by
 * the file's name) and marks the words that changed within a line.
 *
 * - `ScrollingCodeDiff` fills its box and scrolls in it (Pierre's `CodeView`, which renders only the rows in view, so
 *   a file of any length opens at once): the Git page's diffs and the Code panel's compare.
 * - `CodeDiff` is as tall as its rows, in the page's flow (Pierre's `FileDiff`): diffs inside a chat or a card.
 *
 * Unchanged runs longer than the context around each change fold into a bar that opens them.
 */
import { useMemo, useRef, type CSSProperties } from "react";
import { parseDiffFromFile, preloadHighlighter, type FileDiffMetadata } from "@pierre/diffs";
import { CodeView, FileDiff, type CodeViewItem, type FileDiffOptions } from "@pierre/diffs/react";
import { cn } from "@/lib/utils";
import { CODE_THEMES, diffHostStyle, useCodeThemeType } from "./pierre-theme";

export type CodeDiffStyle = "split" | "unified";

/**
 * Shiki and its two themes load (each a chunk of its own) once the page is idle: a diff draws nothing until they
 * have, and then at once, its code plain until its language's grammar loads too.
 */
if (typeof window !== "undefined") {
  const preload = () => void preloadHighlighter({ themes: [CODE_THEMES.light, CODE_THEMES.dark], langs: [] }).catch(() => {});
  if ("requestIdleCallback" in window) window.requestIdleCallback(preload, { timeout: 3_000 });
  else setTimeout(preload, 1_000);
}

/**
 * The change from `original` to `modified` of the file at `path` (whose name picks the highlighting), with `context`
 * unchanged lines around each change (Infinity: all of them). A side that is null is absent: the file was added or
 * deleted.
 */
export function parseFileChange(path: string, original: string | null, modified: string | null, context?: number): FileDiffMetadata {
  const side = (contents: string | null) => (contents === null ? null : { name: path, contents });
  // Pierre needs one side: neither is an empty file's.
  const before = original === null && modified === null ? side("") : side(original);
  const after = side(modified);
  return parseDiffFromFile(before, after, context === undefined ? undefined : { context });
}

const SCROLLING_LINE_HEIGHT = 18;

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
  // CodeView takes an item again only when its version moves.
  const version = useRef(0);
  const fileDiff = useMemo(() => parseFileChange(path, original, modified), [path, original, modified]);
  const items = useMemo((): CodeViewItem<undefined>[] => {
    version.current += 1;
    return [{ id: "change", type: "diff", fileDiff, version: version.current }];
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
  // Nothing to draw (the same text twice, as a file renamed or with its mode changed has, or an empty file): Pierre
  // would show an empty box, so this says so instead.
  if (!fileDiff.hunks.length)
    return (
      <div role="status" className={cn("flex items-center justify-center px-6 py-8 text-center text-sm text-muted-foreground", className)} style={style}>
        {original || modified ? "No changes to the file's text." : "The file is empty."}
      </div>
    );
  return (
    <CodeView
      items={items}
      options={options}
      className={cn("overflow-auto overscroll-contain", className)}
      style={{ ...diffHostStyle({ lineHeight: SCROLLING_LINE_HEIGHT }), ...style }}
    />
  );
}

/** The space a diff keeps above and below its rows (Pierre's `spacing`, without a file header). */
const DIFF_PADDING = 8;

/**
 * One file's change (`parseFileChange`) as tall as its rows, unified unless `diffStyle` says split. `lineNumbers`
 * false leaves the line numbers out (a snippet's own count would be wrong) and marks lines with + and −.
 * `background` is under the code, the page's by default. Until Pierre has drawn it (its highlighter loads with the
 * first diff), it keeps the height of its rows unwrapped, so what is under it doesn't jump when it shows.
 */
export function CodeDiff({
  fileDiff,
  diffStyle = "unified",
  lineNumbers = true,
  fontSize,
  lineHeight = 18,
  background,
  className,
}: {
  fileDiff: FileDiffMetadata;
  diffStyle?: CodeDiffStyle;
  lineNumbers?: boolean;
  fontSize?: number;
  lineHeight?: number;
  background?: string;
  className?: string;
}) {
  const themeType = useCodeThemeType();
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
  const rows = diffStyle === "split" ? fileDiff.splitLineCount : fileDiff.unifiedLineCount;
  const style = useMemo(
    () => ({ ...diffHostStyle({ fontSize, lineHeight, background }), minHeight: rows ? rows * lineHeight + 2 * DIFF_PADDING : undefined }),
    [fontSize, lineHeight, background, rows],
  );
  return <FileDiff fileDiff={fileDiff} options={options} className={className} style={style} />;
}
