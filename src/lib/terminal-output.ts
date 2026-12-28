import { followRedraws, shellRedraws } from "./shell-redraw";

export type TerminalTextStyle = {
  foreground?: string;
  background?: string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  inverse?: boolean;
  hidden?: boolean;
};

export type TerminalTextSegment = {
  text: string;
  style: TerminalTextStyle;
};

type TerminalCell = { character: string; style: TerminalTextStyle } | undefined;

const ESC = "\u001b";
const CSI = "\u009b";
const OSC = "\u009d";
const CONTROL_STRING_INTRODUCERS = new Set(["\u0090", "\u0098", "\u009e", "\u009f"]);

const ANSI_COLORS = [
  "var(--ansi-black)",
  "var(--ansi-red)",
  "var(--ansi-green)",
  "var(--ansi-yellow)",
  "var(--ansi-blue)",
  "var(--ansi-magenta)",
  "var(--ansi-cyan)",
  "var(--ansi-white)",
  "var(--ansi-bright-black)",
  "var(--ansi-bright-red)",
  "var(--ansi-bright-green)",
  "var(--ansi-bright-yellow)",
  "var(--ansi-bright-blue)",
  "var(--ansi-bright-magenta)",
  "var(--ansi-bright-cyan)",
  "var(--ansi-bright-white)",
] as const;

function parseParameter(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value.replace(/^[<=>?]+/, ""), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clampColorChannel(value: number): number {
  return Math.max(0, Math.min(255, value));
}

function indexedColor(index: number): string | undefined {
  if (!Number.isInteger(index) || index < 0 || index > 255) return undefined;
  if (index < ANSI_COLORS.length) return ANSI_COLORS[index];

  if (index < 232) {
    const offset = index - 16;
    const levels = [0, 95, 135, 175, 215, 255];
    const red = levels[Math.floor(offset / 36)]!;
    const green = levels[Math.floor((offset % 36) / 6)]!;
    const blue = levels[offset % 6]!;
    return `rgb(${red} ${green} ${blue})`;
  }

  const level = 8 + (index - 232) * 10;
  return `rgb(${level} ${level} ${level})`;
}

const signatures = new WeakMap<TerminalTextStyle, string>();

function styleSignature(style: TerminalTextStyle): string {
  // Every cell written in one style shares its object: its signature is worked out once.
  const known = signatures.get(style);
  if (known !== undefined) return known;
  const signature = [
    style.foreground ?? "",
    style.background ?? "",
    style.bold ? "1" : "",
    style.dim ? "1" : "",
    style.italic ? "1" : "",
    style.underline ? "1" : "",
    style.strikethrough ? "1" : "",
    style.inverse ? "1" : "",
    style.hidden ? "1" : "",
  ].join("|");
  signatures.set(style, signature);
  return signature;
}

const PLAIN: TerminalTextStyle = {};

/** One row's cells as segments of one style each. */
function rowSegments(cells: TerminalCell[], segments: TerminalTextSegment[] = []): TerminalTextSegment[] {
  const append = (text: string, style: TerminalTextStyle = PLAIN) => {
    if (!text) return;
    const previous = segments.at(-1);
    if (previous && (previous.style === style || styleSignature(previous.style) === styleSignature(style))) previous.text += text;
    else segments.push({ text, style });
  };
  let end = cells.length;
  while (end > 0 && cells[end - 1] === undefined) end -= 1;
  for (let index = 0; index < end; index += 1) {
    const cell = cells[index];
    append(cell?.character ?? " ", cell?.style);
  }
  return segments;
}

function renderSegments(rows: TerminalCell[][]): TerminalTextSegment[] {
  const segments: TerminalTextSegment[] = [];
  rows.forEach((cells, rowIndex) => {
    rowSegments(cells, segments);
    if (rowIndex < rows.length - 1) {
      const previous = segments.at(-1);
      if (previous && styleSignature(previous.style) === styleSignature(PLAIN)) previous.text += "\n";
      else segments.push({ text: "\n", style: {} });
    }
  });
  return segments;
}

/**
 * Interpret captured terminal output into styled, stable text segments.
 *
 * SGR colors and common text styles are retained. Cursor movement, erasure,
 * carriage-return redraws, and backspaces are applied to the virtual screen.
 * OSC links and unsupported control functions are consumed without exposing
 * their escape bytes in the rendered text.
 */
export function parseTerminalOutput(input: string): TerminalTextSegment[] {
  return renderSegments(interpretTerminal(input).rows);
}

/** A line a terminal shows: its styled text, and the tags of the chunks that wrote to it (`parseTerminalLines`). */
export type TerminalLine = { segments: TerminalTextSegment[]; tags: number };

/**
 * Interprets output written in chunks as one terminal shows it, as `parseTerminalOutput` does, and says which chunks
 * wrote to each line: a chunk's `tag` is a bit (a command's stdout 1 and stderr 2, say), and a line's `tags` are the
 * bits of every chunk that wrote a character or a line break to it. A line erased whole forgets its tags. A shell's
 * command line, drawn again when its terminal's width changed, takes nothing of the output above it (shell-redraw.ts).
 */
export function parseTerminalLines(chunks: ReadonlyArray<{ text: string; tag: number }>): TerminalLine[] {
  const starts: number[] = [];
  const tags: number[] = [];
  const redraws = shellRedraws();
  let input = "";
  for (const chunk of chunks) {
    if (!chunk.text) continue;
    starts.push(input.length);
    tags.push(chunk.tag);
    input += redraws(chunk.text);
  }
  let current = 0;
  const tagAt = (index: number) => {
    while (current + 1 < starts.length && index >= starts[current + 1]!) current += 1;
    return tags[current] ?? 0;
  };
  const screen = interpretTerminal(input, tagAt);
  return screen.rows.map((cells, index) => ({ segments: rowSegments(cells), tags: screen.rowTags[index] ?? 0 }));
}

/** The virtual screen output leaves: its rows of cells, and with `tagAt` the tags of what wrote to each row. */
function interpretTerminal(input: string, tagAt?: (index: number) => number): { rows: TerminalCell[][]; rowTags: number[] } {
  const rows: TerminalCell[][] = [[]];
  const rowTags: number[] = [];
  let row = 0;
  let column = 0;
  let savedRow = 0;
  let savedColumn = 0;
  let editedRow: number | null = null;
  const redraws = followRedraws({ cursorRow: () => row, rowFull: () => false, wrapped: () => false, remember: () => (editedRow = row), remembered: () => editedRow });
  let style: TerminalTextStyle = {};
  const mark = (index: number) => {
    if (tagAt) rowTags[row] = (rowTags[row] ?? 0) | tagAt(index);
  };

  const ensureRow = (target: number): TerminalCell[] => {
    while (rows.length <= target) rows.push([]);
    return rows[target]!;
  };

  const eraseLine = (mode: number) => {
    const line = ensureRow(row);
    if (mode === 1) {
      const end = Math.min(column, line.length - 1);
      for (let index = 0; index <= end; index += 1) line[index] = undefined;
      return;
    }
    if (mode === 2) {
      rows[row] = [];
      rowTags[row] = 0;
      return;
    }
    for (let index = column; index < line.length; index += 1) line[index] = undefined;
  };

  const eraseDisplay = (mode: number) => {
    if (mode === 1) {
      for (let index = 0; index < row; index += 1) {
        rows[index] = [];
        rowTags[index] = 0;
      }
      const line = ensureRow(row);
      const end = Math.min(column, line.length - 1);
      for (let index = 0; index <= end; index += 1) line[index] = undefined;
      return;
    }
    if (mode === 2 || mode === 3) {
      for (let index = 0; index < rows.length; index += 1) {
        rows[index] = [];
        rowTags[index] = 0;
      }
      return;
    }
    eraseLine(0);
    rows.splice(row + 1);
    rowTags.splice(row + 1);
  };

  const updateStyle = (change: Partial<TerminalTextStyle>) => {
    style = { ...style, ...change };
    for (const key of Object.keys(style) as Array<keyof TerminalTextStyle>) {
      if (style[key] === undefined || style[key] === false) delete style[key];
    }
  };

  const readExtendedColor = (values: number[], start: number): { color?: string; consumed: number } => {
    if (values[start + 1] === 5 && values[start + 2] !== undefined) {
      return { color: indexedColor(values[start + 2]!), consumed: 2 };
    }
    if (values[start + 1] === 2 && values[start + 2] !== undefined && values[start + 3] !== undefined && values[start + 4] !== undefined) {
      const red = clampColorChannel(values[start + 2]!);
      const green = clampColorChannel(values[start + 3]!);
      const blue = clampColorChannel(values[start + 4]!);
      return { color: `rgb(${red} ${green} ${blue})`, consumed: 4 };
    }
    return { consumed: 0 };
  };

  const applySgr = (parameters: string) => {
    const values = parameters === "" ? [0] : parameters.split(";").map((value) => parseParameter(value, 0));
    for (let index = 0; index < values.length; index += 1) {
      const value = values[index]!;
      if (value === 0) style = {};
      else if (value === 1) updateStyle({ bold: true });
      else if (value === 2) updateStyle({ dim: true });
      else if (value === 3) updateStyle({ italic: true });
      else if (value === 4 || value === 21) updateStyle({ underline: true });
      else if (value === 7) updateStyle({ inverse: true });
      else if (value === 8) updateStyle({ hidden: true });
      else if (value === 9) updateStyle({ strikethrough: true });
      else if (value === 22) updateStyle({ bold: false, dim: false });
      else if (value === 23) updateStyle({ italic: false });
      else if (value === 24) updateStyle({ underline: false });
      else if (value === 27) updateStyle({ inverse: false });
      else if (value === 28) updateStyle({ hidden: false });
      else if (value === 29) updateStyle({ strikethrough: false });
      else if (value >= 30 && value <= 37) updateStyle({ foreground: ANSI_COLORS[value - 30] });
      else if (value === 38 || value === 48 || value === 58) {
        const extended = readExtendedColor(values, index);
        if (value === 38 && extended.color) updateStyle({ foreground: extended.color });
        if (value === 48 && extended.color) updateStyle({ background: extended.color });
        index += extended.consumed;
      } else if (value === 39) updateStyle({ foreground: undefined });
      else if (value >= 40 && value <= 47) updateStyle({ background: ANSI_COLORS[value - 40] });
      else if (value === 49) updateStyle({ background: undefined });
      else if (value >= 90 && value <= 97) updateStyle({ foreground: ANSI_COLORS[value - 90 + 8] });
      else if (value >= 100 && value <= 107) updateStyle({ background: ANSI_COLORS[value - 100 + 8] });
    }
  };

  const applyCsi = (parameters: string, command: string) => {
    if (command === "m") {
      applySgr(parameters);
      return;
    }
    const values = parameters.split(";");
    const first = parseParameter(values[0], 1);
    switch (command) {
      case "y":
        if (parameters.startsWith(">")) redraws.step(parseParameter(parameters, 0));
        break;
      case "A":
        if (redraws.goesUp()) row = Math.max(0, row - Math.max(1, first));
        break;
      case "B":
      case "e":
        if (!redraws.goesDown()) break;
        row += Math.max(1, first);
        ensureRow(row);
        break;
      case "C":
      case "a":
        if (redraws.goesRight()) column += Math.max(1, first);
        break;
      case "D":
        column = Math.max(0, column - Math.max(1, first));
        break;
      case "E":
        row += Math.max(1, first);
        column = 0;
        ensureRow(row);
        break;
      case "F":
        row = Math.max(0, row - Math.max(1, first));
        column = 0;
        break;
      case "G":
      case "`":
        column = Math.max(0, first - 1);
        break;
      case "H":
      case "f":
        row = Math.max(0, parseParameter(values[0], 1) - 1);
        column = Math.max(0, parseParameter(values[1], 1) - 1);
        ensureRow(row);
        break;
      case "d":
        row = Math.max(0, first - 1);
        ensureRow(row);
        break;
      case "J":
        eraseDisplay(parseParameter(values[0], 0));
        break;
      case "K":
        eraseLine(parseParameter(values[0], 0));
        break;
      case "P":
        ensureRow(row).splice(column, Math.max(1, first));
        break;
      case "@":
        ensureRow(row).splice(column, 0, ...Array<TerminalCell>(Math.max(1, first)).fill(undefined));
        break;
      case "X": {
        const line = ensureRow(row);
        const count = Math.max(1, first);
        for (let index = column; index < column + count && index < line.length; index += 1) line[index] = undefined;
        break;
      }
      case "s":
        savedRow = row;
        savedColumn = column;
        break;
      case "u":
        row = savedRow;
        column = savedColumn;
        ensureRow(row);
        break;
      default:
        break;
    }
  };

  const consumeCsi = (start: number): number => {
    for (let index = start; index < input.length; index += 1) {
      const code = input.charCodeAt(index);
      if (code >= 0x40 && code <= 0x7e) {
        applyCsi(input.slice(start, index), input[index]!);
        return index + 1;
      }
    }
    return input.length;
  };

  const consumeControlString = (start: number, allowBell: boolean): number => {
    for (let index = start; index < input.length; index += 1) {
      if (allowBell && input[index] === "\u0007") return index + 1;
      if (input[index] === "\u009c") return index + 1;
      if (input[index] === ESC && input[index + 1] === "\\") return index + 2;
    }
    return input.length;
  };

  for (let index = 0; index < input.length; ) {
    const character = input[index]!;
    if (character === ESC) {
      const next = input[index + 1];
      if (next === "[") {
        index = consumeCsi(index + 2);
        continue;
      }
      if (next === "]") {
        index = consumeControlString(index + 2, true);
        continue;
      }
      if (next === "P" || next === "X" || next === "^" || next === "_") {
        index = consumeControlString(index + 2, false);
        continue;
      }
      if (next === "7") {
        savedRow = row;
        savedColumn = column;
        index += 2;
        continue;
      }
      if (next === "8") {
        row = savedRow;
        column = savedColumn;
        ensureRow(row);
        index += 2;
        continue;
      }
      index += 2;
      while (index < input.length && input.charCodeAt(index - 1) >= 0x20 && input.charCodeAt(index - 1) <= 0x2f) index += 1;
      continue;
    }
    if (character === CSI) {
      index = consumeCsi(index + 1);
      continue;
    }
    if (character === OSC) {
      index = consumeControlString(index + 1, true);
      continue;
    }
    if (CONTROL_STRING_INTRODUCERS.has(character)) {
      index = consumeControlString(index + 1, false);
      continue;
    }
    if (character === "\u009c") {
      index += 1;
      continue;
    }
    if (character === "\n") {
      mark(index);
      row += 1;
      column = 0;
      ensureRow(row);
      index += 1;
      continue;
    }
    if (character === "\r") {
      column = 0;
      index += 1;
      continue;
    }
    if (character === "\b") {
      column = Math.max(0, column - 1);
      index += 1;
      continue;
    }
    if (character === "\t") {
      ensureRow(row)[column] = { character, style };
      mark(index);
      column += 1;
      index += 1;
      continue;
    }

    const codePoint = input.codePointAt(index)!;
    const width = codePoint > 0xffff ? 2 : 1;
    if ((codePoint >= 0 && codePoint < 0x20) || (codePoint >= 0x7f && codePoint <= 0x9f)) {
      index += width;
      continue;
    }
    ensureRow(row)[column] = { character: String.fromCodePoint(codePoint), style };
    mark(index);
    column += 1;
    index += width;
  }

  return { rows, rowTags };
}

/** Render captured terminal output as stable plain text for model context. */
export function normalizeTerminalOutput(input: string): string {
  return parseTerminalOutput(input)
    .map((segment) => segment.text)
    .join("");
}
