/**
 * A file's change as Pierre's diffs draw it (`FileDiffMetadata`), from the two versions' text: what Pierre's
 * `parseDiffFromFile` computes (jsdiff's line diff as a unified patch, which Pierre parses), bounded. A line diff (Myers)
 * costs about the square of the lines it finds changed. Up to its engine's `maxEditLength` changed lines (a line
 * replaced counts twice: removed and added) the change is exactly jsdiff's; past it the lines are matched by
 * `matchLines` (line-match.ts), fast at any size.
 *
 * The exact engine is jsdiff's JavaScript (`JSDIFF`, a second for 3,000 changed lines) on the page, and in the diff
 * worker `@pierre/patches`, a WebAssembly line diff whose patches are jsdiff's to the byte, 13 to 50 times faster
 * (workers/parse-worker.ts).
 *
 * Plain functions: the page runs them for small changes (diff-workers.ts) and the diff worker for the rest, so both
 * give the same result.
 */
import { processFile, type FileContents, type FileDiffMetadata } from "@pierre/diffs";
import { createTwoFilesPatch, formatPatch, type StructuredPatchHunk } from "diff";
import { lineTokens, matchLines, uncommonLineCount } from "./line-match";

/** The change from `original` to `modified` of the file at `path` (whose name picks the highlighting), with `context`
 * unchanged lines around each change (Infinity: all of them; jsdiff's 4 by default). A side that is null is absent:
 * the file was added or deleted. */
export type FileChangeRequest = { path: string; original: string | null; modified: string | null; context?: number };

/**
 * What computes a change exactly: `patch` writes jsdiff's `createTwoFilesPatch` of the two texts, or undefined when it
 * gives up past `maxEditLength` changed lines. An engine that can't give up (`bounded` false) is run only on a change
 * known to be within `maxEditLength`, where its cost is bounded too.
 */
export type ExactDiff = {
  maxEditLength: number;
  bounded: boolean;
  patch(oldName: string, newName: string, oldText: string, newText: string, context: number | undefined): string | undefined;
};

/** jsdiff, which gives up past 3,000 changed lines: about a second of its work. */
export const JSDIFF: ExactDiff = {
  maxEditLength: 3_000,
  bounded: true,
  patch: (oldName, newName, oldText, newText, context) =>
    createTwoFilesPatch(oldName, newName, oldText, newText, undefined, undefined, { ...(context === undefined ? {} : { context }), maxEditLength: 3_000 }),
};

/** The name of a side that is absent, as parseDiffFromFile names it. */
const MISSING_FILE_NAME = "/dev/null";

export function computeFileChange({ path, original, modified, context }: FileChangeRequest, exact: ExactDiff = JSDIFF): FileDiffMetadata {
  const side = (contents: string | null): FileContents | null => (contents === null ? null : { name: path, contents });
  // Pierre needs one side: neither is an empty file's.
  const oldFile = original === null && modified === null ? side("") : side(original);
  const newFile = side(modified);
  const before = oldFile ?? { name: MISSING_FILE_NAME, contents: "" };
  const after = newFile ?? { name: MISSING_FILE_NAME, contents: "" };
  // As parseDiffFromFile: the exact patch of the two texts, which Pierre parses with the texts themselves, while the
  // change is within the engine's bound; else the patch of `matchLines`' alignment.
  const oldLines = lineTokens(before.contents);
  const newLines = lineTokens(after.contents);
  const bound = exact.maxEditLength;
  const exactPatch = () => exact.patch(before.name, after.name, before.contents, after.contents, context);
  let patch: string | undefined;
  let matched: Int32Array | undefined;
  // At most every line changes: the bound holds whatever the change.
  if (oldLines.length + newLines.length <= bound) patch = exactPatch();
  else {
    // At least the lines only one version has change: past the bound, no exact diff.
    const fewestChanges = uncommonLineCount(oldLines, newLines);
    if (fewestChanges <= bound) {
      if (exact.bounded) patch = exactPatch();
      else {
        // An engine that can't give up runs on a change that `matchLines` aligns within the bound: the exact diff has
        // no more changes than any alignment. Otherwise that alignment is the change.
        matched = matchLines(oldLines, newLines, false);
        if (oldLines.length + newLines.length - matched.length <= bound) patch = exactPatch();
      }
    }
    // A change jsdiff gave up on, with few lines only one version has: jsdiff's diff of the lines both have would give
    // up too.
    if (patch === undefined) matched ??= matchLines(oldLines, newLines, fewestChanges > bound);
  }
  patch ??= formatPatch({
    oldFileName: before.name,
    newFileName: after.name,
    oldHeader: undefined,
    newHeader: undefined,
    hunks: patchHunks(oldLines, newLines, matched ?? matchLines(oldLines, newLines), context ?? 4),
  });
  const fileDiff = processFile(patch, { oldFile: before, newFile: after });
  if (!fileDiff) throw new Error(`Could not compare the two versions of ${path}`);
  if (oldFile === null) {
    fileDiff.type = "new";
    fileDiff.prevName = undefined;
  } else if (newFile === null) {
    fileDiff.type = "deleted";
    fileDiff.prevName = undefined;
  }
  return fileDiff;
}

/** A run of lines the two versions share (`removed` and `added` false), or that only one of them has. */
type LineRun = { lines: string[]; added: boolean; removed: boolean };

/**
 * The hunks of a patch from `oldLines` to `newLines` (lineTokens) whose unchanged lines are `matched` (pairs of old and
 * new line indexes, ascending), with `context` unchanged lines around each change: as jsdiff's `structuredPatch` makes
 * them from its line diff, a change's removed lines before its added ones.
 */
function patchHunks(oldLines: string[], newLines: string[], matched: Int32Array, context: number): StructuredPatchHunk[] {
  const runs: LineRun[] = [];
  let oldIndex = 0;
  let newIndex = 0;
  const changeTo = (oldEnd: number, newEnd: number) => {
    if (oldEnd > oldIndex) runs.push({ lines: oldLines.slice(oldIndex, oldEnd), added: false, removed: true });
    if (newEnd > newIndex) runs.push({ lines: newLines.slice(newIndex, newEnd), added: true, removed: false });
  };
  for (let pair = 0; pair < matched.length; ) {
    const oldStart = matched[pair]!;
    const newStart = matched[pair + 1]!;
    changeTo(oldStart, newStart);
    let length = 1;
    while (pair + 2 * length < matched.length && matched[pair + 2 * length] === oldStart + length && matched[pair + 2 * length + 1] === newStart + length) length++;
    runs.push({ lines: oldLines.slice(oldStart, oldStart + length), added: false, removed: false });
    oldIndex = oldStart + length;
    newIndex = newStart + length;
    pair += 2 * length;
  }
  changeTo(oldLines.length, newLines.length);
  // jsdiff's structuredPatch from here, on these runs.
  runs.push({ lines: [], added: false, removed: false });
  const contextLines = (lines: string[]) => lines.map((line) => ` ${line}`);
  const hunks: StructuredPatchHunk[] = [];
  let oldRangeStart = 0;
  let newRangeStart = 0;
  let range: string[] = [];
  let oldLine = 1;
  let newLine = 1;
  for (let index = 0; index < runs.length; index++) {
    const { lines, added, removed } = runs[index]!;
    if (added || removed) {
      if (!oldRangeStart) {
        const previous = runs[index - 1];
        oldRangeStart = oldLine;
        newRangeStart = newLine;
        if (previous) {
          range = context > 0 ? contextLines(previous.lines.slice(-context)) : [];
          oldRangeStart -= range.length;
          newRangeStart -= range.length;
        }
      }
      for (const line of lines) range.push(`${added ? "+" : "-"}${line}`);
      if (added) newLine += lines.length;
      else oldLine += lines.length;
      continue;
    }
    if (oldRangeStart) {
      if (lines.length <= context * 2 && index < runs.length - 2) range.push(...contextLines(lines));
      else {
        const contextSize = Math.min(lines.length, context);
        range.push(...contextLines(lines.slice(0, contextSize)));
        hunks.push({ oldStart: oldRangeStart, oldLines: oldLine - oldRangeStart + contextSize, newStart: newRangeStart, newLines: newLine - newRangeStart + contextSize, lines: range });
        oldRangeStart = 0;
        newRangeStart = 0;
        range = [];
      }
    }
    oldLine += lines.length;
    newLine += lines.length;
  }
  // A line without its newline (a file's last) is followed by \ No newline at end of file; the others lose theirs.
  for (const hunk of hunks)
    for (let index = 0; index < hunk.lines.length; index++) {
      const line = hunk.lines[index]!;
      if (line.endsWith("\n")) hunk.lines[index] = line.slice(0, -1);
      else hunk.lines.splice(++index, 0, "\\ No newline at end of file");
    }
  return hunks;
}

/** Previews by change and row count (`previewFileChange`): a preview stays the same object while its change does. */
const previews = new WeakMap<FileDiffMetadata, Map<number, FileDiffMetadata>>();

/**
 * About the first `rows` rows of `fileDiff`'s unified view, as a change of their own, for a box that shows only its first
 * rows: Pierre lays out (and highlights) every row of the change it draws, which for a change of thousands of lines
 * takes seconds of the page's main thread. Each changed line it keeps keeps its partner (the line it pairs with for
 * the words that changed, by its place in its change), so its rows are drawn as the whole change draws them; that can
 * take up to twice `rows` rows. Only a change in one hunk from the files' first lines (a snippet's, with all its
 * context, as an edit call's) is previewed: another is returned whole, and so is one of no more rows.
 */
export function previewFileChange(fileDiff: FileDiffMetadata, rows: number): FileDiffMetadata {
  const hunk = fileDiff.hunks.length === 1 ? fileDiff.hunks[0] : undefined;
  if (!hunk || fileDiff.unifiedLineCount <= rows || hunk.collapsedBefore || hunk.deletionLineIndex || hunk.additionLineIndex) return fileDiff;
  let byRows = previews.get(fileDiff);
  const cached = byRows?.get(rows);
  if (cached) return cached;
  const hunkContent: typeof hunk.hunkContent = [];
  let left = rows;
  let deletionEnd = 0;
  let additionEnd = 0;
  let deletions = 0;
  let additions = 0;
  let splitLineCount = 0;
  for (const block of hunk.hunkContent) {
    if (left <= 0) break;
    if (block.type === "context") {
      const lines = Math.min(block.lines, left);
      hunkContent.push({ ...block, lines });
      left -= lines;
      splitLineCount += lines;
      deletionEnd = block.deletionLineIndex + lines;
      additionEnd = block.additionLineIndex + lines;
      continue;
    }
    // Unified, a change shows its removed lines, then its added ones; the first of each pair.
    const kept = Math.min(block.deletions, left);
    const added = kept < block.deletions ? Math.min(block.additions, kept) : Math.min(block.additions, Math.max(left - kept, Math.min(kept, block.additions)));
    hunkContent.push({ ...block, deletions: kept, additions: added });
    left -= kept + added;
    deletions += kept;
    additions += added;
    splitLineCount += Math.max(kept, added);
    deletionEnd = block.deletionLineIndex + kept;
    additionEnd = block.additionLineIndex + added;
  }
  const deletionLines = fileDiff.deletionLines.slice(0, deletionEnd);
  const additionLines = fileDiff.additionLines.slice(0, additionEnd);
  const unifiedLineCount = rows - left;
  const preview: FileDiffMetadata = {
    ...fileDiff,
    hunks: [
      {
        ...hunk,
        hunkContent,
        unifiedLineCount,
        splitLineCount,
        deletionCount: deletionEnd,
        additionCount: additionEnd,
        deletionLines: deletions,
        additionLines: additions,
        hunkSpecs: `@@ -${hunk.deletionStart},${deletionEnd} +${hunk.additionStart},${additionEnd} @@`,
        noEOFCRDeletions: false,
        noEOFCRAdditions: false,
      },
    ],
    unifiedLineCount,
    splitLineCount,
    deletionLines,
    additionLines,
    deletionCharacterCount: deletionLines.reduce((total, line) => total + line.length, 0),
    additionCharacterCount: additionLines.reduce((total, line) => total + line.length, 0),
    cacheKey: undefined,
  };
  if (!byRows) previews.set(fileDiff, (byRows = new Map()));
  byRows.set(rows, preview);
  return preview;
}
