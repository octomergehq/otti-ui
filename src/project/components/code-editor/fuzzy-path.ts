/**
 * Go to file's matching, after VS Code's quick open (its `fuzzyScorer.ts`): a query's
 * characters in order anywhere in a path, scored by what they land on. A match gains for each character, more for each
 * one that follows the previous match, for the same case, at the start, after a separator (`/` most) and at a capital
 * inside a word. A match in the file's name wins over one across its folders, and one at the start of the name wins
 * over both; a query with a `/` matches across the whole path. Spaces split a query into parts that must each match.
 */

/** A file as the list shows it: its name (`label`) and its folder (`description`, empty at the top). */
export type FuzzyItem = { path: string; label: string; description: string; lowerPath: string; lowerLabel: string };
export type FuzzyQuery = { raw: string; pieces: Array<{ value: string; lower: string }>; hasSlash: boolean; lowerJoined: string };
export type FuzzyMatch = {
  item: FuzzyItem;
  score: number;
  /** Indexes of the matched characters in the name and in the folder. */
  labelMatches: number[];
  descriptionMatches: number[];
};

const LABEL_PREFIX_SCORE = 1 << 17;
const LABEL_SCORE = 1 << 16;
const PATH_IDENTITY_SCORE = 1 << 18;

/** A path (`src/app.ts`, without the leading slash) as the matcher reads it. */
export function fuzzyItem(path: string): FuzzyItem {
  const slash = path.lastIndexOf("/");
  const label = path.slice(slash + 1);
  return { path, label, description: slash < 0 ? "" : path.slice(0, slash), lowerPath: path.toLowerCase(), lowerLabel: label.toLowerCase() };
}

/** A query's parts (split at spaces, backslashes read as slashes), or null for a query of spaces alone. */
export function fuzzyQuery(raw: string): FuzzyQuery | null {
  const pieces = raw
    .replace(/\\/g, "/")
    .split(/\s+/)
    .filter(Boolean)
    .map((value) => ({ value, lower: value.toLowerCase() }));
  if (!pieces.length) return null;
  return { raw, pieces, hasSlash: pieces.some((piece) => piece.value.includes("/")), lowerJoined: pieces.map((piece) => piece.lower).join("") };
}

function separatorBonus(code: number): number {
  if (code === 47 || code === 92) return 5; // / \
  // _ - . space ' " :
  if (code === 95 || code === 45 || code === 46 || code === 32 || code === 39 || code === 34 || code === 58) return 4;
  return 0;
}
const isUpper = (code: number) => code >= 65 && code <= 90;

/** The score of one query character at `index` of `target`, after `sequence` matched characters in a row; 0: no match. */
function charScore(queryChar: string, queryLower: string, target: string, targetLower: string, index: number, sequence: number): number {
  if (queryLower !== targetLower[index]) return 0;
  let score = 1;
  if (sequence > 0) score += Math.min(sequence, 3) * 6 + Math.max(0, sequence - 3) * 3;
  if (queryChar === target[index]) score += 1;
  if (index === 0) score += 8;
  else {
    const bonus = separatorBonus(target.charCodeAt(index - 1));
    if (bonus) score += bonus;
    else if (isUpper(target.charCodeAt(index)) && sequence === 0) score += 2;
  }
  return score;
}

/** The DP's tables, grown as needed and used again: one query at a time is scored. */
let scores = new Int32Array(1024);
let sequences = new Int32Array(1024);

/** VS Code's `scoreFuzzy`: the best alignment of `query` in `target`, its score (0: none) and the matched indexes. */
function scoreFuzzy(target: string, targetLower: string, query: string, queryLower: string): { score: number; positions: number[] } {
  const n = target.length;
  const m = query.length;
  if (!m || n < m) return { score: 0, positions: [] };
  if (scores.length < n * m) {
    scores = new Int32Array(n * m * 2);
    sequences = new Int32Array(n * m * 2);
  }
  for (let q = 0; q < m; q++) {
    const row = q * n;
    const previousRow = row - n;
    for (let t = 0; t < n; t++) {
      const current = row + t;
      const left = t > 0 ? scores[current - 1]! : 0;
      const diagonal = q > 0 && t > 0 ? scores[previousRow + t - 1]! : 0;
      const sequence = q > 0 && t > 0 ? sequences[previousRow + t - 1]! : 0;
      // Past the first character, only a character whose predecessor matched counts: the query stays in order.
      const score = !diagonal && q > 0 ? 0 : charScore(query[q]!, queryLower[q]!, target, targetLower, t, sequence);
      if (score && diagonal + score >= left) {
        sequences[current] = sequence + 1;
        scores[current] = diagonal + score;
      } else {
        sequences[current] = 0;
        scores[current] = left;
      }
    }
  }
  const positions: number[] = [];
  for (let q = m - 1, t = n - 1; q >= 0 && t >= 0; ) {
    if (sequences[q * n + t] === 0) t--;
    else {
      positions.push(t);
      q--;
      t--;
    }
  }
  return { score: scores[m * n - 1]!, positions: positions.reverse() };
}

/** Whether `lower`'s characters occur in order in `target` (cheap, before any scoring). */
function inOrder(target: string, lower: string): boolean {
  let at = 0;
  for (let index = 0; index < lower.length; index++) {
    at = target.indexOf(lower[index]!, at);
    if (at < 0) return false;
    at++;
  }
  return true;
}

/** One part of a query against one file (VS Code's `doScoreItemFuzzySingle`). */
function scorePiece(item: FuzzyItem, piece: { value: string; lower: string }, preferLabel: boolean): Omit<FuzzyMatch, "item"> | null {
  if (preferLabel || !item.description) {
    const lowerLabel = item.lowerLabel;
    const { score, positions } = scoreFuzzy(item.label, lowerLabel, piece.value, piece.lower);
    if (score) {
      const prefix = lowerLabel.startsWith(piece.lower);
      // A prefix of a short name over the same prefix of a longer one (`window.ts` before `windowActions.ts`).
      const base = prefix ? LABEL_PREFIX_SCORE + Math.round((piece.value.length / item.label.length) * 100) : LABEL_SCORE;
      return { score: base + score, labelMatches: prefix ? Array.from(piece.value, (_, index) => index) : positions, descriptionMatches: [] };
    }
  }
  if (!item.description) return null;
  const { score, positions } = scoreFuzzy(item.path, item.lowerPath, piece.value, piece.lower);
  if (!score) return null;
  const labelStart = item.description.length + 1;
  return {
    score,
    labelMatches: positions.filter((position) => position >= labelStart).map((position) => position - labelStart),
    descriptionMatches: positions.filter((position) => position < item.description.length),
  };
}

/** A file against a query, or null when the query doesn't match it. */
export function scoreFuzzyItem(item: FuzzyItem, query: FuzzyQuery): FuzzyMatch | null {
  if (!inOrder(item.lowerPath, query.lowerJoined)) return null;
  if (query.pieces.length === 1 && query.pieces[0]!.lower === item.lowerPath)
    return { item, score: PATH_IDENTITY_SCORE, labelMatches: Array.from(item.label, (_, index) => index), descriptionMatches: Array.from(item.description, (_, index) => index) };
  let score = 0;
  const labelMatches = new Set<number>();
  const descriptionMatches = new Set<number>();
  for (const piece of query.pieces) {
    const matched = scorePiece(item, piece, !query.hasSlash);
    if (!matched) return null;
    score += matched.score;
    for (const index of matched.labelMatches) labelMatches.add(index);
    for (const index of matched.descriptionMatches) descriptionMatches.add(index);
  }
  return { item, score, labelMatches: [...labelMatches].sort((a, b) => a - b), descriptionMatches: [...descriptionMatches].sort((a, b) => a - b) };
}

/** How spread out a name's matches are: compact first. */
const matchSpan = (matches: number[]) => (matches.length ? matches[matches.length - 1]! - matches[0]! + 1 : 0);

/** VS Code's `compareItemsByFuzzyScore`: the better match first. */
export function compareFuzzyMatches(a: FuzzyMatch, b: FuzzyMatch): number {
  if (a.score !== b.score && (a.score >= PATH_IDENTITY_SCORE || b.score >= PATH_IDENTITY_SCORE)) return b.score - a.score;
  if (a.score > LABEL_SCORE || b.score > LABEL_SCORE) {
    if (a.score !== b.score) return b.score - a.score;
    if (a.score < LABEL_PREFIX_SCORE && b.score < LABEL_PREFIX_SCORE) {
      const span = matchSpan(a.labelMatches) - matchSpan(b.labelMatches);
      if (span) return span;
    }
    if (a.item.label.length !== b.item.label.length) return a.item.label.length - b.item.label.length;
  }
  if (a.score !== b.score) return b.score - a.score;
  const aInLabel = a.labelMatches.length > 0;
  const bInLabel = b.labelMatches.length > 0;
  if (aInLabel !== bInLabel) return aInLabel ? -1 : 1;
  if (a.item.path.length !== b.item.path.length) return a.item.path.length - b.item.path.length;
  return a.item.path < b.item.path ? -1 : a.item.path > b.item.path ? 1 : 0;
}

/** The best `limit` matches of `query` among `items`, best first. */
export function fuzzyMatches(items: readonly FuzzyItem[], query: FuzzyQuery, limit: number): { matches: FuzzyMatch[]; total: number } {
  const found: FuzzyMatch[] = [];
  for (const item of items) {
    const matched = scoreFuzzyItem(item, query);
    if (matched) found.push(matched);
  }
  found.sort(compareFuzzyMatches);
  return { matches: found.slice(0, limit), total: found.length };
}
