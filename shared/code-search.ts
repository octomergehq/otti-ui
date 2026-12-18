/**
 * The code viewer's Go to file and Search: what they ask the server, what
 * it answers, and the matching itself, which the server's search thread runs over a branch's files and the browser
 * runs to check a query as it is typed. No dependencies: the browser bundle imports it.
 *
 * Matching is VS Code's, line by line: a literal or a regular expression (JavaScript's, with the `u` flag where the
 * pattern allows it), case-sensitive or not, and whole words as Monaco's find reads them (a match whose ends touch a
 * word separator, whitespace or the line's ends), so the matches the editor marks are the ones the search counted.
 */

export const CODE_SEARCH_LIMITS = {
  /** Characters of a query, and of each of the include and exclude fields. */
  queryChars: 1000,
  globChars: 1000,
  /** Comma-separated patterns in each of the include and exclude fields. */
  globs: 64,
  /** Lines with matches one search answers; past them it stops (`limitHit`). */
  matchLines: 2000,
  /** A file larger than this isn't searched: the editor reads 1 MiB of a file. */
  fileBytes: 1024 * 1024,
  /** File content one search reads in all; files past it aren't searched (`incomplete`). */
  searchBytes: 128 * 1024 * 1024,
  /** Characters of a matching line a result carries, and the context kept before its first match (VS Code's 26). */
  previewChars: 240,
  previewContext: 26,
  /** Match ranges one line's result carries (its `matchCount` counts them all). */
  lineRanges: 100,
} as const;

/** Files Go to file lists at most (`/code/files`); past them the list is cut (`truncated`). */
export const CODE_FILE_LIST_LIMIT = 50_000;

/** Monaco's word separators (its `USUAL_WORD_SEPARATORS`): whole words end at these, at whitespace and at line ends. */
export const CODE_SEARCH_WORD_SEPARATORS = "`~!@#$%^&*()-=+[{]}\\|;:'\",.<>/?";

export type CodeSearchOptions = {
  isRegex: boolean;
  matchCase: boolean;
  wholeWord: boolean;
};

/** A search: its text and options, and the files to include and to exclude (comma-separated globs, as VS Code's
 * fields read them: `src`, `*.ts`, `docs/**`, `./server` for the checkout's own top folder). */
export type CodeSearchQuery = CodeSearchOptions & {
  query: string;
  include: string;
  exclude: string;
};

/** One line with matches: its text from `previewStart` (at most `previewChars` of it), and the matches in it. */
export type CodeSearchLine = {
  /** 1-based. */
  line: number;
  preview: string;
  /** Where `preview` starts in the line (UTF-16 offset): a match's column in the editor is `previewStart + start + 1`. */
  previewStart: number;
  /** Text other than indentation was left out before `preview`, or text after it. */
  cutBefore: boolean;
  cutAfter: boolean;
  /** The matches within `preview`: [start, end) offsets into it. */
  ranges: Array<[number, number]>;
};

export type CodeSearchFile = {
  /** The viewer's form of the path: `/src/app.ts`. */
  path: string;
  /** Every match in the file, also those past the lines it lists. */
  matchCount: number;
  lines: CodeSearchLine[];
};

export type CodeSearchResponse = {
  /** In the files list's order: folders before files, by name. */
  files: CodeSearchFile[];
  matchCount: number;
  /** The search stopped at `matchLines` lines: later files may match too. */
  limitHit: boolean;
  /** Files read; files that matched the include and exclude fields but weren't searched (larger than `fileBytes`,
   * not text). */
  searchedFiles: number;
  skippedFiles: number;
  /** Files past the content budget, the time budget, or the files list's limit weren't searched. */
  incomplete: boolean;
};

/** Every file of a branch for Go to file (`/code/files`), in the viewer's form (`/src/app.ts`). */
export type CodeFileListResponse = { files: string[]; truncated: boolean };

/** A query the server or the browser can't search for, said for people. */
export class CodeSearchQueryError extends Error {}

/** The query as a search's address holds it (`/code/search?q=…`). */
export function codeSearchParams(query: CodeSearchQuery): URLSearchParams {
  const params = new URLSearchParams({ q: query.query });
  if (query.isRegex) params.set("regex", "1");
  if (query.matchCase) params.set("case", "1");
  if (query.wholeWord) params.set("word", "1");
  if (query.include.trim()) params.set("include", query.include);
  if (query.exclude.trim()) params.set("exclude", query.exclude);
  return params;
}

/** A search's address read back; refuses what no search takes. */
export function parseCodeSearchParams(params: URLSearchParams): CodeSearchQuery {
  const query = params.get("q") ?? "";
  const include = params.get("include") ?? "";
  const exclude = params.get("exclude") ?? "";
  if (!query) throw new CodeSearchQueryError("Type something to search for.");
  if (query.length > CODE_SEARCH_LIMITS.queryChars) throw new CodeSearchQueryError(`A search is at most ${CODE_SEARCH_LIMITS.queryChars} characters.`);
  if (include.length > CODE_SEARCH_LIMITS.globChars || exclude.length > CODE_SEARCH_LIMITS.globChars)
    throw new CodeSearchQueryError(`The files to include and to exclude are at most ${CODE_SEARCH_LIMITS.globChars} characters each.`);
  const flag = (name: string) => params.get(name) === "1";
  return { query, isRegex: flag("regex"), matchCase: flag("case"), wholeWord: flag("word"), include, exclude };
}

/** A search ready to run: one global, multiline expression. */
export type CompiledCodeSearch = { regex: RegExp; wholeWord: boolean };

/** Monaco's `escapeRegExpCharacters`: what a literal search escapes (never `-` or `/`, which `u` refuses escaped). */
const escapeRegExpCharacters = (value: string) => value.replace(/[\\{}*+?|^$.[\]()]/g, "\\$&");

/** The expression a query searches with. A pattern the `u` flag refuses (`\-`, `\_`) is tried without it, as people
 * write them; one neither reads is refused with JavaScript's reason. */
export function compileCodeSearch(query: Pick<CodeSearchQuery, "query"> & CodeSearchOptions): CompiledCodeSearch {
  if (!query.query) throw new CodeSearchQueryError("Type something to search for.");
  if (query.query.length > CODE_SEARCH_LIMITS.queryChars) throw new CodeSearchQueryError(`A search is at most ${CODE_SEARCH_LIMITS.queryChars} characters.`);
  const source = query.isRegex ? query.query : escapeRegExpCharacters(query.query);
  const flags = `gm${query.matchCase ? "" : "i"}`;
  try {
    return { regex: new RegExp(source, `${flags}u`), wholeWord: query.wholeWord };
  } catch {
    try {
      return { regex: new RegExp(source, flags), wholeWord: query.wholeWord };
    } catch (error) {
      const reason = error instanceof Error ? error.message.replace(/^Invalid regular expression:\s*/i, "") : "";
      throw new CodeSearchQueryError(reason ? `Invalid regular expression: ${reason}` : "Invalid regular expression");
    }
  }
}

const SEPARATORS = new Set(Array.from(CODE_SEARCH_WORD_SEPARATORS, (character) => character.charCodeAt(0)));
/** A word's end as Monaco's find reads it: a separator, a space or tab, or a line break. */
const isBoundary = (code: number) => SEPARATORS.has(code) || code === 32 || code === 9 || code === 10 || code === 13;

/** Whether `[start, end)` of `line` is a whole word as Monaco's find reads it (`leftIsWordBounday`,
 * `rightIsWordBounday`): each end at the line's end, next to a word's end, or a word's end itself. */
export function isWholeWordMatch(line: string, start: number, end: number): boolean {
  const left = start === 0 || isBoundary(line.charCodeAt(start - 1)) || (end > start && isBoundary(line.charCodeAt(start)));
  const right = end === line.length || isBoundary(line.charCodeAt(end)) || (end > start && isBoundary(line.charCodeAt(end - 1)));
  return left && right;
}

/** The matches in one line: how many, and the first `keep` of them, [start, end) each. Empty matches count for
 * nothing, and with whole words a match inside a longer word neither. */
function lineMatches(line: string, search: CompiledCodeSearch, keep: number): { ranges: Array<[number, number]>; count: number } {
  const { regex } = search;
  const ranges: Array<[number, number]> = [];
  let count = 0;
  regex.lastIndex = 0;
  for (let found = regex.exec(line); found; found = regex.exec(line)) {
    const start = found.index;
    const end = start + found[0].length;
    if (end === start) {
      // An empty match marks nothing (`^`, `\b`, `a*`): step past it.
      regex.lastIndex = start + 1;
      if (regex.lastIndex > line.length) break;
      continue;
    }
    if (search.wholeWord && !isWholeWordMatch(line, start, end)) {
      // A part of a longer word: the next match may start inside it.
      regex.lastIndex = start + 1;
      continue;
    }
    count++;
    if (ranges.length < keep) ranges.push([start, end]);
  }
  return { ranges, count };
}

/** Whether the code unit at `index` is the second half of a surrogate pair (a cut there would split a character). */
const isTrailSurrogate = (text: string, index: number) => {
  const code = text.charCodeAt(index);
  return code >= 0xdc00 && code <= 0xdfff;
};

/** The part of a matching line a result shows: its indentation left out, from a little before its first match, at
 * most `previewChars` long; the ranges moved into it. */
function previewOf(line: number, text: string, ranges: Array<[number, number]>): CodeSearchLine {
  const { previewChars, previewContext } = CODE_SEARCH_LIMITS;
  let indent = 0;
  while (indent < text.length && (text.charCodeAt(indent) === 32 || text.charCodeAt(indent) === 9)) indent++;
  const first = ranges[0]![0];
  let start = Math.min(indent, first);
  if (first - start > previewContext) start = first - previewContext;
  if (start > 0 && isTrailSurrogate(text, start)) start--;
  let end = Math.min(text.length, start + previewChars);
  if (end < text.length && isTrailSurrogate(text, end)) end--;
  const shown: Array<[number, number]> = [];
  for (const [from, to] of ranges) {
    if (from >= end) break;
    shown.push([from - start, Math.min(to, end) - start]);
  }
  return { line, preview: text.slice(start, end), previewStart: start, cutBefore: start > indent, cutAfter: end < text.length, ranges: shown };
}

/**
 * The lines of `text` with matches of `search`, in order, at most `maxLines` of them, and every match counted. The
 * whole text is scanned for the next match, and only a line it lands on is matched alone, so that a match never spans
 * lines (as VS Code's search reads them) and a file without matches costs one scan. Stops early, saying so, when
 * `deadline` (a `Date.now()`) has passed.
 */
export function searchText(text: string, search: CompiledCodeSearch, maxLines: number, deadline = Infinity): { lines: CodeSearchLine[]; matchCount: number; truncated: boolean; timedOut: boolean } {
  const { regex } = search;
  const lines: CodeSearchLine[] = [];
  let matchCount = 0;
  let lineNumber = 1;
  let lineStart = 0;
  for (let from = 0; from <= text.length; ) {
    regex.lastIndex = from;
    const found = regex.exec(text);
    if (!found) break;
    // The line the match starts on.
    for (let next = text.indexOf("\n", lineStart); next !== -1 && next < found.index; next = text.indexOf("\n", lineStart)) {
      lineStart = next + 1;
      lineNumber++;
    }
    const newline = text.indexOf("\n", lineStart);
    const lineEnd = newline === -1 ? text.length : newline;
    const contentEnd = lineEnd > lineStart && text.charCodeAt(lineEnd - 1) === 13 ? lineEnd - 1 : lineEnd;
    const line = text.slice(lineStart, contentEnd);
    const matched = lineMatches(line, search, CODE_SEARCH_LIMITS.lineRanges);
    if (matched.count > 0) {
      if (lines.length >= maxLines) return { lines, matchCount, truncated: true, timedOut: false };
      lines.push(previewOf(lineNumber, line, matched.ranges));
      matchCount += matched.count;
      if (Date.now() > deadline) return { lines, matchCount, truncated: false, timedOut: true };
    }
    if (newline === -1) break;
    from = newline + 1;
    lineStart = from;
    lineNumber++;
  }
  return { lines, matchCount, truncated: false, timedOut: false };
}
