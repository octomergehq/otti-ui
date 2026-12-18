/**
 * The unchanged lines of a change too long for jsdiff's exact line diff (file-change.ts): fast at any size, and
 * still the fewest changes wherever that is cheap to find.
 *
 * - The lines both versions start and end with are unchanged.
 * - A line only one version has is changed: no line of the other can match it. Without those lines, jsdiff's diff
 *   (Myers) of the rest is usually short (a generated file rewritten line by line leaves almost nothing), and its
 *   matches are the fewest changes of the whole.
 * - When even that is too long, the lines each version has once (in order in both) anchor the rest, as in patience
 *   diff; between two anchors the same steps repeat, and a stretch nothing anchors counts as replaced.
 */
import { diffArrays } from "diff";

/** The longest diff (in changed lines) the whole change, and then each stretch between anchors, may take. */
const WHOLE_EDIT_LENGTH = 3_000;
const STRETCH_EDIT_LENGTH = 256;
/** How deep stretches between anchors are anchored again. */
const MAX_DEPTH = 24;

/** A text's lines as jsdiff's line diff takes them: each with its line break (\n or \r\n), the last one without when
 * the text doesn't end in one. */
export function lineTokens(text: string): string[] {
  const parts = text.split(/(\n|\r\n)/);
  if (!parts[parts.length - 1]) parts.pop();
  const lines: string[] = [];
  for (let index = 0; index < parts.length; index++) {
    if (index % 2) lines[lines.length - 1] += parts[index]!;
    else lines.push(parts[index]!);
  }
  return lines;
}

/** How many lines only one version has: the fewest a diff of them can change. */
export function uncommonLineCount(oldLines: string[], newLines: string[]): number {
  const inOld = new Set(oldLines);
  const inNew = new Set(newLines);
  let count = 0;
  for (const line of oldLines) if (!inNew.has(line)) count++;
  for (const line of newLines) if (!inOld.has(line)) count++;
  return count;
}

/** The unchanged lines from `oldLines` to `newLines`: pairs of an old and a new line index, flat and ascending.
 * `diffWhole`: try jsdiff's diff of the lines both versions have over the whole change first (pointless when jsdiff
 * already gave up on the whole change and few lines are only one version's). */
export function matchLines(oldLines: string[], newLines: string[], diffWhole = true): Int32Array {
  const ids = new Map<string, number>();
  const idOf = (line: string) => {
    let id = ids.get(line);
    if (id === undefined) ids.set(line, (id = ids.size));
    return id;
  };
  const matcher = new LineMatcher(Int32Array.from(oldLines, idOf), Int32Array.from(newLines, idOf), ids.size, diffWhole);
  matcher.matchRange(0, oldLines.length, 0, newLines.length, 0);
  return Int32Array.from(matcher.pairs);
}

class LineMatcher {
  readonly pairs: number[] = [];
  /** Per line id, within the range being matched: its count and last index in each version, valid while `seen` holds
   * the range's stamp. */
  private readonly oldCount: Int32Array;
  private readonly newCount: Int32Array;
  private readonly oldAt: Int32Array;
  private readonly newAt: Int32Array;
  private readonly seen: Int32Array;
  private stamp = 0;

  constructor(
    private readonly a: Int32Array,
    private readonly b: Int32Array,
    idCount: number,
    private readonly diffWhole: boolean,
  ) {
    this.oldCount = new Int32Array(idCount);
    this.newCount = new Int32Array(idCount);
    this.oldAt = new Int32Array(idCount);
    this.newAt = new Int32Array(idCount);
    this.seen = new Int32Array(idCount);
  }

  matchRange(a0: number, a1: number, b0: number, b1: number, depth: number) {
    const { a, b, pairs } = this;
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) pairs.push(a0++, b0++);
    let tail = 0;
    while (a1 - tail > a0 && b1 - tail > b0 && a[a1 - tail - 1] === b[b1 - tail - 1]) tail++;
    if (a0 < a1 - tail && b0 < b1 - tail) this.matchMiddle(a0, a1 - tail, b0, b1 - tail, depth);
    for (let offset = 0; offset < tail; offset++) pairs.push(a1 - tail + offset, b1 - tail + offset);
  }

  /** A range that starts and ends with a change on both sides. */
  private matchMiddle(a0: number, a1: number, b0: number, b1: number, depth: number) {
    const { a, b, oldCount, newCount, oldAt, newAt, seen } = this;
    const stamp = ++this.stamp;
    for (let index = a0; index < a1; index++) {
      const id = a[index]!;
      if (seen[id] !== stamp) {
        seen[id] = stamp;
        oldCount[id] = 0;
        newCount[id] = 0;
      }
      oldCount[id]!++;
      oldAt[id] = index;
    }
    for (let index = b0; index < b1; index++) {
      const id = b[index]!;
      if (seen[id] !== stamp) {
        seen[id] = stamp;
        oldCount[id] = 0;
        newCount[id] = 0;
      }
      newCount[id]!++;
      newAt[id] = index;
    }
    // The lines both versions have, and jsdiff's diff of them while it is short enough.
    const oldShared: number[] = [];
    const newShared: number[] = [];
    for (let index = a0; index < a1; index++) if (newCount[a[index]!]! > 0) oldShared.push(index);
    for (let index = b0; index < b1; index++) if (oldCount[b[index]!]! > 0) newShared.push(index);
    if (!oldShared.length || !newShared.length) return;
    // A diff of few lines is short whatever it finds.
    const few = oldShared.length + newShared.length <= 2 * STRETCH_EDIT_LENGTH;
    const changes =
      few || depth || this.diffWhole
        ? diffArrays(
            oldShared.map((index) => a[index]!),
            newShared.map((index) => b[index]!),
            { maxEditLength: few ? Infinity : depth ? STRETCH_EDIT_LENGTH : WHOLE_EDIT_LENGTH },
          )
        : undefined;
    if (changes) {
      let oldIndex = 0;
      let newIndex = 0;
      for (const change of changes) {
        if (!change.added && !change.removed)
          for (let offset = 0; offset < change.count; offset++) this.pairs.push(oldShared[oldIndex + offset]!, newShared[newIndex + offset]!);
        if (!change.added) oldIndex += change.count;
        if (!change.removed) newIndex += change.count;
      }
      return;
    }
    if (depth >= MAX_DEPTH) return;
    // Anchors: the lines each side has once, in the longest order both sides agree on.
    const anchors = longestIncreasing(
      oldShared.filter((index) => oldCount[a[index]!] === 1 && newCount[a[index]!] === 1).map((index) => [index, newAt[a[index]!]!] as const),
    );
    let oldFrom = a0;
    let newFrom = b0;
    for (const [oldIndex, newIndex] of anchors) {
      this.matchRange(oldFrom, oldIndex, newFrom, newIndex, depth + 1);
      this.pairs.push(oldIndex, newIndex);
      oldFrom = oldIndex + 1;
      newFrom = newIndex + 1;
    }
    // Without anchors the stretch is replaced; after them, the rest is matched like the stretches between them.
    if (anchors.length) this.matchRange(oldFrom, a1, newFrom, b1, depth + 1);
  }
}

/** The longest run of `pairs` (in order of their first index) whose second indexes rise too (patience sorting). */
function longestIncreasing(pairs: ReadonlyArray<readonly [number, number]>): Array<readonly [number, number]> {
  const tails: number[] = [];
  const previous = new Int32Array(pairs.length);
  for (let index = 0; index < pairs.length; index++) {
    const value = pairs[index]![1];
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (pairs[tails[middle]!]![1] < value) low = middle + 1;
      else high = middle;
    }
    previous[index] = low ? tails[low - 1]! : -1;
    tails[low] = index;
  }
  const run: Array<readonly [number, number]> = [];
  for (let index = tails.length ? tails[tails.length - 1]! : -1; index >= 0; index = previous[index]!) run.push(pairs[index]!);
  return run.reverse();
}
