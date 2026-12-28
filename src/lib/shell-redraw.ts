import type { IMarker, Terminal } from "@xterm/xterm";

/**
 * A shell writes the command line it edits for the width its terminal has: it moves on to the next row where the line
 * reaches the edge, and when the width changes it goes up as many rows as the line took, erases them, and writes the line
 * anew. But what it wrote is shown at other widths later: a shell opened on a phone and then on a desktop, or in a list of
 * commands, whose rows have no width. There the line takes fewer rows, or more, so that these moves would erase output
 * above the line, overwrite its start, or leave parts of it behind.
 *
 * So here a redraw goes to where the line starts on this screen, and a row ends where this screen's does. `shellRedraws`
 * puts that in place of the shell's own moves, as steps that a `RedrawScreen` follows: sequences no program uses
 * (`CSI > step y`), with more moves than are needed, of which the screen takes those that lead to the right place.
 *
 * Only the line a shell edits is changed, never what a program prints: bash (readline) and zsh turn bracketed paste on
 * while they edit one, and off to run it. A cursor moved by rows within a line stays as it was written until the shell
 * draws the line again, but goes no higher than the line.
 */

/* eslint-disable no-control-regex -- a terminal's sequences are control characters */

const UP = "\u001b[A";
const DOWN = "\u001b[B";
const RIGHT = "\u001b[C";
const LEFT = "\u001b[D";
const ERASE_BELOW = "\u001b[J";
const ERASE_RIGHT = "\u001b[K";
/** What zsh starts each prompt with, before it erases what is below. */
const ZSH_PLAIN = "\u001b[0m\u001b[27m\u001b[24m";
/** zsh writes this at the edge, and its next character twice. */
const ZSH_NEXT_ROW = " \r\u001b[K";
/** More rows than a command line takes on the narrowest screen. */
const MOST_ROWS = 40;

const STEPS = {
  done: 0,
  /** The line a shell edits, or its prompt, starts here. */
  start: 1,
  /** To the start of the line the cursor is in. */
  toLine: 2,
  /** To the start of the prompt, which may have several lines, by the moves the shell made… */
  toPrompt: 3,
  /** …and on to the start of the line that leads to, which may take more rows here. */
  further: 4,
  /** Back over a blank, which has started a new row if this screen's was full. */
  back: 5,
  /** It is a shell that edits the line: until it runs it, the cursor goes no higher than the line's start. */
  shell: 6,
  run: 7,
} as const;
const step = (name: keyof typeof STEPS) => `\u001b[>${STEPS[name]}y`;
const OVER_BLANK = `${step("back")}${LEFT}${RIGHT}`;

const TOKENS = new RegExp(
  [
    // A shell starts and stops editing a line; a program takes and leaves the whole screen.
    /(?<edits>\u001b\[\?2004[hl])|(?<full>\u001b\[\?(?:1049|1047|47)[hl])/,
    // zsh: a prompt, drawn again if it went up to it first.
    /(?<prompt>(?:\u001b\[\d{0,3}A){0,40}\r{1,3}(?:\u001b\[\d{0,3}A){0,40}\u001b\[0m\u001b\[27m\u001b\[24m\u001b\[J)/,
    // zsh: at the edge; and rows it goes up within the line.
    /(?<zshEdge> \r\u001b\[K(?!\r))|\u001b\[(?<rows>\d{1,2})A/,
    // zsh: before a prompt, a mark for output that ended without a new line, and blanks to the end of the row, which
    // lead to the next one only then.
    /(?<mark>\u001b\[1m\u001b\[7m[%#]\u001b\[27m\u001b\[1m\u001b\[0m) {0,1000}\r \r/,
    // readline: at the edge, after a blank; zsh: before the first character of a new row, which it writes again.
    /\r(?<next>[^\u0000-\u001f]|$)/,
    // readline: down to the line's last row, then up to its first, each row erased.
    /(?<redraw>(?:\r(?:\r\n){1,40})?\r\u001b\[K(?:\r\u001b\[A\u001b\[K){0,40}\r)/,
  ]
    .map((token) => token.source)
    .join("|"),
  "gsu",
);
type Token = Partial<Record<"edits" | "full" | "prompt" | "zshEdge" | "rows" | "mark" | "next" | "redraw", string>>;
/** readline writes a search in the history over the line, from its start. */
const SEARCH = /^\r\((?:failed )?(?:reverse-)?i-search\)/;

/** Puts the steps in place of the moves in a shell's output, given piece by piece in its order. A redraw that the end of a
 * piece cuts in two stays as it was written; a shell writes each in one go, so only a long output's pieces end so. */
export function shellRedraws(): (output: string) => string {
  let editing = false;
  let fullScreen = false;
  let zsh = false;
  let last = "";
  const to = (start: "toLine" | "toPrompt", moves: number) =>
    `${step(start)}${UP.repeat(Math.min(moves, MOST_ROWS))}${step("further")}${UP.repeat(MOST_ROWS)}${DOWN.repeat(MOST_ROWS)}${step("done")}\r`;
  return (output) => {
    const earlier = last;
    last = `${last}${output.slice(-64)}`.slice(-64);
    return output.replace(TOKENS, (token, ...rest) => {
      const found = rest.at(-1) as Token;
      const at = rest.at(-3) as number;
      const before = at < 64 ? `${earlier}${output.slice(0, at)}`.slice(-64) : output.slice(at - 64, at);
      if (found.full) {
        fullScreen = found.full.endsWith("h");
        return token;
      }
      if (fullScreen) return token;
      if (found.edits) {
        editing = found.edits.endsWith("h");
        // zsh has written its prompt by now, and said where it starts; readline writes it next.
        const then = editing ? step(zsh ? "shell" : "start") : step("run");
        if (!editing) zsh = false;
        return `${token}${then}`;
      }
      if (found.mark) {
        const written = before.replace(/\u001b\[[\d;]*m/g, "");
        return !written || /[\r\n]$/.test(written) ? "\r" : `${found.mark}\r\n`;
      }
      if (found.prompt) {
        const moves = [...found.prompt.matchAll(/\u001b\[(\d*)A/g)].reduce((rows, [, count]) => rows + Number(count || 1), 0);
        const drawn = editing ? `${to("toPrompt", moves)}${ZSH_PLAIN}${ERASE_BELOW}` : token;
        zsh = true;
        return `${drawn}${step("start")}`;
      }
      if (!editing) return token;
      if (found.redraw) return `${to("toLine", 0)}${ERASE_BELOW}`;
      if (found.zshEdge) return zsh ? ` ${OVER_BLANK}${ERASE_RIGHT}` : token;
      if (found.rows) return zsh ? UP.repeat(Math.min(Number(found.rows), MOST_ROWS)) : token;
      const { next = "" } = found;
      if (zsh) return next && before.endsWith(`${ZSH_NEXT_ROW}${next}`) ? "" : token;
      // A row shorter than 20 characters isn't at the edge of any screen.
      const atEdge = /[^\r\n]{19} $/.test(before) && !SEARCH.test(output.slice(at, at + 32));
      return atEdge ? `${step("shell")}${OVER_BLANK}${next}` : token;
    });
  };
}

/** Where the steps are followed. */
export type RedrawScreen = {
  cursorRow: () => number;
  /** Whether the cursor's row is full, so that the next character starts another. */
  rowFull: () => boolean;
  /** Whether a row goes on with the line of the row above it. */
  wrapped: (row: number) => boolean;
  /** Remembers the cursor's row in place of the one before; `remembered` says where that row is now, or null. */
  remember: () => void;
  remembered: () => number | null;
};

/** Follows the steps on `screen`, which asks before each move up, down or to the right whether to make it. */
export function followRedraws(screen: RedrawScreen) {
  /** The row a redraw goes to; null between redraws. */
  let target: number | null = null;
  let further = false;
  let shell = false;
  /** After the way back over a blank: whether that was one column too far, as from the end of a full row. */
  let tooFar: boolean | null = null;
  return {
    step(value: number) {
      if (value === STEPS.start) screen.remember();
      else if (value === STEPS.further) further = true;
      else if (value === STEPS.done) target = null;
      else if (value === STEPS.back) tooFar = screen.rowFull();
      else if (value === STEPS.shell) shell = true;
      else if (value === STEPS.run) shell = false;
      else if (value === STEPS.toLine || value === STEPS.toPrompt) {
        const row = screen.cursorRow();
        const start = screen.remembered();
        let line = row;
        while (line > 0 && screen.wrapped(line)) line -= 1;
        // The cursor, moved within the line at another width, may be above the line here.
        target = start !== null && (value === STEPS.toPrompt || row < start) ? start : line;
        further = false;
      }
    },
    goesUp() {
      const row = screen.cursorRow();
      if (target !== null) return row > target && (!further || screen.wrapped(row));
      const start = shell ? screen.remembered() : null;
      return start === null || row > start;
    },
    goesDown: () => target === null || screen.cursorRow() < target,
    goesRight() {
      const goes = tooFar ?? true;
      tooFar = null;
      return goes;
    },
  };
}

/** Has `term` show a shell's output at any width. What it returns is applied to the output before `term` writes it. */
export function followShellRedraws(term: Terminal): (output: string) => string {
  let start: IMarker | undefined;
  const redraws = followRedraws({
    cursorRow: () => term.buffer.active.baseY + term.buffer.active.cursorY,
    rowFull: () => term.buffer.active.cursorX >= term.cols,
    wrapped: (row) => term.buffer.active.getLine(row)?.isWrapped ?? false,
    remember: () => {
      start?.dispose();
      start = term.registerMarker(0);
    },
    remembered: () => (start && start.line >= 0 ? start.line : null),
  });
  term.parser.registerCsiHandler({ prefix: ">", final: "y" }, ([value]) => {
    redraws.step(Number(value));
    return true;
  });
  // The terminal leaves out a move whose handler returns true.
  term.parser.registerCsiHandler({ final: "A" }, () => !redraws.goesUp());
  term.parser.registerCsiHandler({ final: "B" }, () => !redraws.goesDown());
  term.parser.registerCsiHandler({ final: "C" }, () => !redraws.goesRight());
  return shellRedraws();
}
