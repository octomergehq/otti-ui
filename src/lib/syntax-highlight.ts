/**
 * Syntax highlighting for code the app shows as text: the setup checklist's terminal commands ("Follow from anywhere",
 * `HighlightedCode`).
 * Shiki tokenizes the code with VS Code's grammars and GitHub's light and dark themes colour it. Shiki's JavaScript
 * regex engine runs the grammars: the product's script policy (`script-src 'self'`, which the server sets) refuses
 * the WebAssembly its Oniguruma engine needs.
 *
 * Nothing of Shiki loads before the first code to highlight: it sits behind dynamic imports, which the product's
 * build puts in chunks of their own, loaded when they first run.
 */
import type { ThemedTokenWithVariants, TokenStyles } from "shiki/core";

/** The languages code is highlighted in. */
export type CodeLanguage = "bash";

/** Shiki's grammar for each language. */
const GRAMMARS = { bash: "shellscript" } as const satisfies Record<CodeLanguage, string>;
const THEMES = { light: "github-light-default", dark: "github-dark-default" } as const;
/** Longer code shows plain: tokenizing it would hold up the page. */
const MAX_HIGHLIGHTED_LENGTH = 100_000;

/**
 * A run of a line's text with its colours in the light and dark themes (none where it takes the page's text colour),
 * or, `mark`, a place where the marked value appears.
 */
export type CodeSegment = { text: string; light?: string; dark?: string; mark?: boolean };

/** Shiki, loaded: the code's lines as coloured segments, which hold the code's text line for line. */
export type Highlighter = { readonly highlight: (code: string, language: CodeLanguage) => CodeSegment[][] };

let loaded: Highlighter | null = null;
let loading: Promise<Highlighter> | null = null;

/** The highlighter once it has loaded, so a later render highlights at once. */
export function loadedHighlighter(): Highlighter | null {
  return loaded;
}

/** Loads the highlighter once; after a failure, the next call tries again. */
export function loadHighlighter(): Promise<Highlighter> {
  loading ??= createHighlighter().then(
    (highlighter) => (loaded = highlighter),
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

async function createHighlighter(): Promise<Highlighter> {
  const [{ codeToTokensWithThemes, createShikiInternal }, { createJavaScriptRegexEngine }] = await Promise.all([
    import("shiki/core"),
    import("shiki/engine/javascript"),
  ]);
  const shiki = await createShikiInternal({
    langs: [import("shiki/langs/shellscript.mjs")],
    themes: [import("shiki/themes/github-light-default.mjs"), import("shiki/themes/github-dark-default.mjs")],
    engine: createJavaScriptRegexEngine(),
  });
  // Text in a theme's own text colour takes the page's instead.
  const foreground = { light: shiki.getTheme(THEMES.light).fg.toLowerCase(), dark: shiki.getTheme(THEMES.dark).fg.toLowerCase() };
  const colour = (style: TokenStyles | undefined, themeForeground: string) =>
    style?.color && style.color.toLowerCase() !== themeForeground ? style.color : undefined;
  const segment = (token: ThemedTokenWithVariants): CodeSegment =>
    // Blank text shows no colour.
    /\S/.test(token.content)
      ? { text: token.content, light: colour(token.variants.light, foreground.light), dark: colour(token.variants.dark, foreground.dark) }
      : { text: token.content };
  return {
    highlight: (code, language) =>
      codeToTokensWithThemes(shiki, code, { lang: GRAMMARS[language], themes: THEMES }).map((tokens) => joinSegments(tokens.map(segment))),
  };
}

/** Joins neighbouring segments of the same colours, and blank ones into the one before them. */
function joinSegments(segments: CodeSegment[]): CodeSegment[] {
  const joined: CodeSegment[] = [];
  for (const segment of segments) {
    const last = joined.at(-1);
    if (last && ((last.light === segment.light && last.dark === segment.dark) || !/\S/.test(segment.text))) last.text += segment.text;
    else joined.push({ ...segment });
  }
  return joined;
}

/**
 * The code's lines as segments: coloured when `highlighter` is there and can colour the code, plain otherwise, with
 * each place `mark` appears marked. Their text is the code's, line for line: joined with newlines, they are the code.
 */
export function highlightCode(highlighter: Highlighter | null, code: string, language: CodeLanguage, mark?: string): CodeSegment[][] {
  const texts = code.split("\n");
  const coloured = colouredLines(highlighter, code, language, texts);
  const lines = coloured ? (language === "bash" ? coloured.map((line, index) => placeholdersInOneColour(line, texts[index] ?? "")) : coloured) : texts.map(plainLine);
  return mark ? lines.map((line, index) => markLine(line, texts[index] ?? "", mark)) : lines;
}

const plainLine = (text: string): CodeSegment[] => (text ? [{ text }] : []);

/** The coloured lines, or null when the code can't be coloured. A line whose segments don't hold its text is plain. */
function colouredLines(highlighter: Highlighter | null, code: string, language: CodeLanguage, texts: string[]): CodeSegment[][] | null {
  if (!highlighter || code.length > MAX_HIGHLIGHTED_LENGTH) return null;
  let lines: CodeSegment[][];
  try {
    lines = highlighter.highlight(code, language);
  } catch {
    return null;
  }
  if (lines.length !== texts.length) return null;
  return lines.map((line, index) => {
    const text = texts[index] ?? "";
    return line.map((segment) => segment.text).join("") === text ? line : plainLine(text);
  });
}

/** A run of a line's text, from `from` to `to`, and how it shows: one segment of these colours, or marked. */
type Run = { from: number; to: number; style: Omit<CodeSegment, "text"> };

/** The line with each run (in order, apart) as one segment of its style, cutting the segments around it. */
function restyleRuns(line: CodeSegment[], text: string, runs: readonly Run[]): CodeSegment[] {
  if (!runs.length) return line;
  const restyled: CodeSegment[] = [];
  // The segment that holds the next character to copy, and where it starts in the line.
  let index = 0;
  let start = 0;
  const copy = (from: number, to: number) => {
    while (from < to) {
      let segment = line[index];
      while (segment && start + segment.text.length <= from) {
        start += segment.text.length;
        segment = line[++index];
      }
      if (!segment) return;
      const end = Math.min(to, start + segment.text.length);
      restyled.push({ ...segment, text: text.slice(from, end) });
      from = end;
    }
  };
  let from = 0;
  for (const run of runs) {
    copy(from, run.from);
    restyled.push({ ...run.style, text: text.slice(run.from, run.to) });
    from = run.to;
  }
  copy(from, text.length);
  return restyled;
}

/** The line with each place `mark` appears as one marked segment. */
function markLine(line: CodeSegment[], text: string, mark: string): CodeSegment[] {
  if (!mark) return line;
  const runs: Run[] = [];
  for (let at = text.indexOf(mark); at !== -1; at = text.indexOf(mark, at + mark.length)) runs.push({ from: at, to: at + mark.length, style: { mark: true } });
  return restyleRuns(line, text, runs);
}

/** A placeholder in a command, a value to put in its place: `<session-id>`, `<project>`. */
const PLACEHOLDER = /<[A-Za-z][A-Za-z0-9_-]*>/g;

/**
 * The shell grammar reads a placeholder as two redirections around a word, which leaves it in three colours or more:
 * each placeholder of the line is one segment in its name's colour instead, as the other words of the command are.
 */
function placeholdersInOneColour(line: CodeSegment[], text: string): CodeSegment[] {
  const runs: Run[] = [];
  for (const match of text.matchAll(PLACEHOLDER)) {
    const from = match.index;
    // The colours of the segment that holds the name's first character.
    let end = 0;
    const name = line.find((segment) => (end += segment.text.length) > from + 1);
    runs.push({ from, to: from + match[0].length, style: { ...(name?.light ? { light: name.light } : {}), ...(name?.dark ? { dark: name.dark } : {}) } });
  }
  return restyleRuns(line, text, runs);
}
