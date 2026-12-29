/**
 * A command's output as the terminal it ran in shows it: the prompt (worker and directory, which whoever reads a published
 * chat isn't told, the time it started, `$` and the command, highlighted and wrapped as a terminal wraps it), then everything the command wrote, stdout and stderr in the
 * order it wrote them, colours and redraws applied; a block cursor while it runs, and the prompt again when it ended,
 * with how it ended on the right. A line from stderr keeps its text and gets a rose mark in the gutter. The terminal
 * follows the theme (`.terminal-surface`, globals.css): its palette reads on its surface in each, and a colour a program
 * chose itself is made to read there too.
 *
 * `tail` is the end of an open command in Commands, the width of the tab under the command's title bar, as tall as its
 * lines up to a dozen or so, following its end; `full` fills the Command tab and the processes dialog. The copy menu and
 * the wrap toggle sit with each place's own actions, never over the output.
 */
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { parseTerminalLines, type TerminalTextSegment, type TerminalTextStyle } from "@/lib/terminal-output";
import { cn } from "@/lib/utils";
import { ArrowDown, Check, CircleCheck, CircleStop, CircleX, Copy, SquareTerminal, TextQuote, TriangleAlert, WrapText } from "lucide-react";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { runEndedAt } from "./chat-sidebar/commands/process-runs";
import { processOutputTail, processOutputText, type ProcessOutputChunk } from "./process-output-buffer";
import type { ProcessRunStatus } from "./running-processes-banner";
import { highlightShellLines, type ShellToken, type ShellTokenKind } from "./shell-highlight";
import { isStaleRun } from "./stale-run";
import { formatTransferBytes } from "./transfer-display";
import { isActiveProcessStatus, type ProcessOutputState } from "./use-process-run-output";

/** What the terminal shows of a run: who ran what where, when, and how it ended. */
export type TerminalRun = {
  workerLabel?: string;
  command: string;
  cwd?: string;
  /** The directory as the prompt says it (`<slug>/<branch>/…`, `$OTTI_ROOT/…`), from the server. */
  cwdLabel?: string;
  startedAt: string;
  status: ProcessRunStatus;
  exitCode?: number;
  signal?: string;
  /** Its worker ended it because its machine's memory was running out. */
  outOfMemory?: boolean;
  completedAt?: string;
  updatedAt?: string;
  /** Why an unresolved run is unresolved. */
  error?: string;
  /** Its worker isn't reporting now: what it writes, or that it ended, shows once that worker is back. */
  stale?: boolean;
};

/** A tail lays out at most this much of a long output's end. */
const TAIL_CHARACTERS = 24_000;
const TAIL_LINES = 200;
/** The full reader lays out this much of a long output's end until the reader asks for all of it (about 30 ms of work
 * for each read that brings more). */
const FULL_CHARACTERS = 200_000;
/** A command longer than this many lines folds to its first `COMMAND_FOLD_SHOWN`, as the chat's code boxes fold. */
const COMMAND_FOLD_LINES = 12;
const COMMAND_FOLD_SHOWN = 8;
const STDOUT = 1;
const STDERR = 2;

const TOKEN_CLASSES: Record<ShellTokenKind, string | undefined> = {
  command: "font-medium text-slate-900 dark:text-slate-50",
  argument: "text-slate-700 dark:text-slate-300",
  flag: "text-slate-500 dark:text-slate-400",
  string: "text-amber-700 dark:text-amber-300",
  variable: "text-violet-700 dark:text-violet-300",
  assignment: "text-sky-700 dark:text-sky-300",
  operator: "text-slate-500 dark:text-slate-400",
  comment: "text-slate-500 italic dark:text-slate-400",
  space: undefined,
};

/** A time of day as a prompt shows it: 12:28:37, on a 24-hour clock. */
export function formatPromptTime(at: string | undefined): string {
  const date = at ? new Date(at) : null;
  if (!date || !Number.isFinite(date.getTime())) return "";
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
}

function formatFullTime(at: string | undefined): string | undefined {
  const date = at ? new Date(at) : null;
  return date && Number.isFinite(date.getTime()) ? date.toLocaleString() : undefined;
}

/** A length of time as the processes' lists say it, with tenths under ten seconds: 0.4s, 9.8s, 41s, 2m 18s, 3h 5m, 2d 4h. */
function formatRunDuration(milliseconds: number): string {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return "";
  if (milliseconds < 100) return "0s";
  if (milliseconds < 10_000) return `${(Math.floor(milliseconds / 100) / 10).toFixed(1)}s`;
  const total = Math.floor(milliseconds / 1000);
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}m ${total % 60}s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** The directory the prompt names: the server's label, else the path itself. */
const promptDirectory = (run: Pick<TerminalRun, "cwd" | "cwdLabel">) => run.cwdLabel ?? run.cwd ?? "";

/** The plain text the copy menu copies: the prompt and command, the output as the terminal shows it, or both. */
export function terminalCopyTexts(run: TerminalRun, output: ProcessOutputState | null): { command: string; output: string; both: string } {
  const lines = output ? parseTerminalLines(output.output.chunks.map((chunk) => ({ text: chunk.text, tag: 0 }))) : [];
  const text = lines.map((line) => line.segments.map((segment) => segment.text).join("")).join("\n").replace(/\n+$/, "");
  const prompt = [run.workerLabel, promptDirectory(run), formatPromptTime(run.startedAt), "$"].filter(Boolean).join(" ");
  return { command: run.command, output: text, both: `${prompt} ${run.command}${text ? `\n${text}` : ""}` };
}

function segmentStyle(style: TerminalTextStyle): { style: CSSProperties; className?: string } {
  const foreground = style.inverse ? (style.background ?? "var(--terminal-bg)") : style.foreground;
  const background = style.inverse ? (style.foreground ?? "var(--terminal-fg)") : style.background;
  // The palette's colours read on the terminal's surface as they are; a colour the program chose itself, and any text
  // over a background it chose, is made to read in either theme.
  const own = background || foreground?.startsWith("rgb(") ? readableColors(foreground ?? "var(--terminal-fg)", background ?? "var(--terminal-bg)") : null;
  const decorations = [style.underline ? "underline" : "", style.strikethrough ? "line-through" : ""].filter(Boolean);
  return {
    style: {
      ...(own
        ? ({ "--own-light": own.light, "--own-dark": own.dark } as CSSProperties)
        : foreground
          ? { color: foreground }
          : style.dim
            ? { color: "var(--terminal-dim)" }
            : {}),
      ...(background ? { backgroundColor: background } : {}),
      ...(style.bold ? { fontWeight: 600 } : {}),
      ...(style.italic ? { fontStyle: "italic" } : {}),
      ...(decorations.length ? { textDecorationLine: decorations.join(" ") } : {}),
      ...(style.hidden ? { visibility: "hidden" } : {}),
    },
    ...(own ? { className: "terminal-own-color" } : {}),
  };
}

type Theme = "light" | "dark";
type Rgb = readonly number[];

const rgbOf = (hex: string): Rgb => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));

/** The terminal's colours in each theme, as `.terminal-surface` in globals.css gives them (keep the two in step); the
 * surface as sRGB. */
const PALETTES: Record<Theme, Record<string, Rgb>> = {
  light: palette([249, 251, 252], {
    "terminal-fg": "#1e293b",
    "ansi-black": "#1e293b",
    "ansi-red": "#b91c1c",
    "ansi-green": "#15803d",
    "ansi-yellow": "#a16207",
    "ansi-blue": "#1d4ed8",
    "ansi-magenta": "#a21caf",
    "ansi-cyan": "#0e7490",
    "ansi-white": "#475569",
    "ansi-bright-black": "#64748b",
    "ansi-bright-red": "#dc2626",
    "ansi-bright-green": "#047857",
    "ansi-bright-yellow": "#b45309",
    "ansi-bright-blue": "#2563eb",
    "ansi-bright-magenta": "#9333ea",
    "ansi-bright-cyan": "#0f766e",
    "ansi-bright-white": "#0f172a",
  }),
  dark: palette([11, 19, 34], {
    "terminal-fg": "#e2e8f0",
    "ansi-black": "#475569",
    "ansi-red": "#f87171",
    "ansi-green": "#4ade80",
    "ansi-yellow": "#facc15",
    "ansi-blue": "#60a5fa",
    "ansi-magenta": "#e879f9",
    "ansi-cyan": "#22d3ee",
    "ansi-white": "#e2e8f0",
    "ansi-bright-black": "#94a3b8",
    "ansi-bright-red": "#fca5a5",
    "ansi-bright-green": "#86efac",
    "ansi-bright-yellow": "#fde047",
    "ansi-bright-blue": "#93c5fd",
    "ansi-bright-magenta": "#f0abfc",
    "ansi-bright-cyan": "#67e8f9",
    "ansi-bright-white": "#f8fafc",
  }),
};

function palette(surface: Rgb, colours: Record<string, string>): Record<string, Rgb> {
  return { "terminal-bg": surface, ...Object.fromEntries(Object.entries(colours).map(([name, hex]) => [name, rgbOf(hex)])) };
}

/** A colour as the terminal shows it in `theme`: a palette variable's, or the program's own `rgb(r g b)`. */
function resolve(color: string, theme: Theme): Rgb | null {
  const variable = /^var\(--([\w-]+)\)$/.exec(color)?.[1];
  if (variable) return PALETTES[theme][variable] ?? null;
  const match = /^rgb\((\d+) (\d+) (\d+)\)$/.exec(color);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

const MIN_CONTRAST = 4.5;

function luminance(rgb: Rgb): number {
  const linear = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function contrast(a: Rgb, b: Rgb): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter! + 0.05) / (darker! + 0.05);
}

/** Text in `foreground` over `background` as `theme` shows them, moved a tenth at a time toward black or white
 * (whichever stands out more from the background) until it reads at 4.5:1, as terminals with a minimum contrast ratio
 * do; null for a colour the terminal can't resolve. */
function readableIn(foreground: string, background: string, theme: Theme): string | null {
  const text = resolve(foreground, theme);
  const behind = resolve(background, theme);
  if (!text || !behind) return null;
  const end = contrast([0, 0, 0], behind) >= contrast([255, 255, 255], behind) ? 0 : 255;
  for (let step = 0; step <= 10; step++) {
    const moved = text.map((channel) => Math.round(channel + ((end - channel) * step) / 10));
    if (contrast(moved, behind) >= MIN_CONTRAST) return `rgb(${moved.join(" ")})`;
  }
  return `rgb(${end} ${end} ${end})`;
}

/** Readable text colours, by the pair they were worked out for (a gradient in true colour brings many: when there are
 * too many they are worked out again). */
const readable = new Map<string, { light: string; dark: string } | null>();

/** Text in `foreground` over `background` as each theme can show it. */
function readableColors(foreground: string, background: string): { light: string; dark: string } | null {
  const key = `${foreground} ${background}`;
  let known = readable.get(key);
  if (known === undefined) {
    const light = readableIn(foreground, background, "light");
    const dark = readableIn(foreground, background, "dark");
    known = light && dark ? { light, dark } : null;
    if (readable.size >= 4096) readable.clear();
    readable.set(key, known);
  }
  return known;
}

function renderSegments(segments: TerminalTextSegment[]): ReactNode[] {
  return segments.map((segment, index) => {
    if (Object.keys(segment.style).length === 0) return segment.text;
    const { style, className } = segmentStyle(segment.style);
    return (
      <span key={index} style={style} className={className}>
        {segment.text}
      </span>
    );
  });
}

function ShellTokens({ tokens }: { tokens: ShellToken[] }) {
  return (
    <>
      {tokens.map((token, index) => {
        const className = TOKEN_CLASSES[token.kind];
        return className ? (
          <span key={index} className={className}>
            {token.text}
          </span>
        ) : (
          token.text
        );
      })}
    </>
  );
}

/** A line of output. Rows are compared by their text and styles (`signature`), so a new read re-renders only what changed. */
type Row = { segments: TerminalTextSegment[]; stderr: boolean; signature: string };

const TerminalRow = memo(
  function TerminalRow({ row, first, last, cursor }: { row: Row; first: boolean; last: boolean; cursor?: ReactNode }) {
    return (
      <div className="relative min-h-[1lh]">
        {row.stderr ? (
          <span
            aria-hidden="true"
            className={cn(
              "absolute -left-[9px] w-0.5 bg-rose-500/70 dark:bg-rose-400/80 [.terminal-full_&]:-left-3",
              first ? "top-0.5 rounded-t-full" : "top-0",
              last ? "bottom-0.5 rounded-b-full" : "bottom-0",
            )}
          />
        ) : null}
        {renderSegments(row.segments)}
        {cursor}
      </div>
    );
  },
  (previous, next) =>
    previous.row.signature === next.row.signature &&
    previous.row.stderr === next.row.stderr &&
    previous.first === next.first &&
    previous.last === next.last &&
    previous.cursor === next.cursor,
);

function rowsOf(chunks: readonly ProcessOutputChunk[]): Row[] {
  const lines = parseTerminalLines(chunks.map((chunk) => ({ text: chunk.text, tag: chunk.stream === "stderr" ? STDERR : STDOUT })));
  return lines.map((line) => ({
    segments: line.segments,
    stderr: (line.tags & STDERR) !== 0,
    signature: line.segments.map((segment) => `${segment.text}\u0000${JSON.stringify(segment.style)}`).join("\u0001"),
  }));
}

/** The terminal's rows: the output's lines (at most the last `characters` and `lines` of them), without the empty one
 * a final line break leaves. `open`: the last line has no line break yet. `cut`: earlier lines are not laid out. */
function useTerminalRows(output: ProcessOutputState, characters: number, lines: number): { rows: Row[]; open: boolean; cut: boolean } {
  return useMemo(() => {
    const source = processOutputTail(output.output, characters);
    let rows = rowsOf(source.chunks);
    const text = source.chunks.at(-1)?.text ?? "";
    const open = text !== "" && !text.endsWith("\n");
    // The screen's last row is where its cursor stands: empty after a final line break, and nothing printed leaves no row.
    if (rows.length && rows.at(-1)!.segments.length === 0) rows = rows.slice(0, -1);
    let cut = source.cut;
    if (rows.length > lines) {
      rows = rows.slice(-lines);
      cut = true;
    }
    return { rows, open: open && rows.length > 0, cut };
  }, [output.output, characters, lines]);
}

function Prompt({ run, time, dim = false, children }: { run: TerminalRun; time: string | undefined; dim?: boolean; children?: ReactNode }) {
  const directory = promptDirectory(run);
  const quiet = dim ? "text-slate-400 dark:text-slate-500" : "text-slate-500 dark:text-slate-400";
  return (
    <>
      {run.workerLabel ? (
        <>
          <span className={dim ? "text-green-600/80 dark:text-green-700" : "text-green-700 dark:text-green-400"}>{run.workerLabel}</span>{" "}
        </>
      ) : null}
      {directory ? (
        <>
          <span className={dim ? "text-blue-500/70 dark:text-blue-400/50" : "text-blue-700 dark:text-blue-400"} title={run.cwd}>
            {directory}
          </span>{" "}
        </>
      ) : null}
      <time className={quiet} dateTime={time} title={formatFullTime(time)}>
        {formatPromptTime(time)}
      </time>{" "}
      <span className={quiet}>$</span>
      {children}
    </>
  );
}

/** The prompt and the command: its first line after the prompt, the rest after `>`, folded past 12 lines. */
function CommandLines({ run }: { run: TerminalRun }) {
  const [unfolded, setUnfolded] = useState(false);
  const lines = useMemo(() => highlightShellLines(run.command), [run.command]);
  const texts = useMemo(() => run.command.split("\n"), [run.command]);
  const folded = !unfolded && lines.length > COMMAND_FOLD_LINES;
  const shown = folded ? COMMAND_FOLD_SHOWN : lines.length;
  return (
    <>
      <div>
        <Prompt run={run} time={run.startedAt}>
          {run.command ? " " : null}
          {lines[0] ? <ShellTokens tokens={lines[0]} /> : null}
        </Prompt>
      </div>
      {lines.slice(1, shown).map((tokens, index) => (
        <div key={index}>
          <span className="text-slate-500 dark:text-slate-400">&gt;</span>{" "}
          {tokens ? <ShellTokens tokens={tokens} /> : <span className="text-slate-700 dark:text-slate-300">{texts[index + 1]}</span>}
        </div>
      ))}
      {folded ? (
        <TerminalNote>
          <button type="button" onClick={() => setUnfolded(true)} className={NOTE_BUTTON}>
            {(lines.length - shown).toLocaleString()} more lines of the command · Show all
          </button>
        </TerminalNote>
      ) : null}
    </>
  );
}

/** A button in a note (Show all). */
const NOTE_BUTTON = "cursor-pointer rounded-sm hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 dark:hover:text-slate-200";

/** A note inside the output about the output (what was left out): small sans-serif between dashed rules. */
function TerminalNote({ children }: { children: ReactNode }) {
  return (
    <div className="my-1 flex items-center gap-2 font-sans text-[10.5px] leading-4 whitespace-nowrap text-slate-500 before:flex-1 before:border-t before:border-dashed before:border-slate-300 after:flex-1 after:border-t after:border-dashed after:border-slate-300 dark:text-slate-400 dark:before:border-slate-700 dark:after:border-slate-700">
      {children}
    </div>
  );
}

/** How an ended run ended, as a right prompt says it: ✓ and its duration, ✗ and its exit code (or that memory ran out), or that it was stopped. */
function Ending({ run, output }: { run: TerminalRun; output: ProcessOutputState }) {
  const duration = formatRunDuration(Date.parse(runEndedAt(run, output) ?? "") - Date.parse(run.startedAt));
  const status = output.isLoading ? run.status : output.status;
  const exitCode = output.exitCode ?? run.exitCode;
  const signal = output.signal ?? run.signal;
  const icon = "size-3 shrink-0 self-center";
  const quiet = "text-slate-500 dark:text-slate-400";
  if (status === "cancelled" && !run.outOfMemory)
    return (
      <span className={cn("flex items-center gap-1.5 whitespace-nowrap", quiet)}>
        <CircleStop aria-hidden="true" className={icon} />
        stopped{signal ? <span>· {signal}</span> : null}
        {duration ? <span>· {duration}</span> : null}
      </span>
    );
  if (status === "exited" || (exitCode === 0 && status !== "failed"))
    return (
      <span className="flex items-center gap-1.5 whitespace-nowrap text-green-700 dark:text-green-400">
        <CircleCheck aria-hidden="true" className={icon} />
        <span className="sr-only">exit 0</span>
        <span className={quiet}>{duration}</span>
      </span>
    );
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap text-red-700 dark:text-red-400">
      <CircleX aria-hidden="true" className={icon} />
      {run.outOfMemory ? "out of memory" : exitCode !== undefined ? `exit ${exitCode}` : "failed"}
      {duration ? <span className={quiet}>· {duration}</span> : null}
    </span>
  );
}

export function ProcessTerminal({
  run,
  output,
  variant,
  label,
  wrap = true,
  tabIndex = 0,
  className,
}: {
  run: TerminalRun;
  output: ProcessOutputState;
  variant: "tail" | "full";
  /** What the output is of, for assistive technology: the command's name. */
  label: string;
  /** Wrap long lines (a terminal does), or scroll them sideways. */
  wrap?: boolean;
  /** The output's place in the Tab order (it scrolls from the keyboard): -1 in a list that keeps one row's in it. */
  tabIndex?: number;
  className?: string;
}) {
  const tail = variant === "tail";
  const [all, setAll] = useState(false);
  const { rows, open, cut } = useTerminalRows(output, tail ? TAIL_CHARACTERS : all ? Infinity : FULL_CHARACTERS, tail ? TAIL_LINES : Infinity);
  const status = output.isLoading ? run.status : output.status;
  const active = isActiveProcessStatus(status);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [away, setAway] = useState<number | null>(null);

  // Follow the end while it grows, until the reader scrolls up; scrolling back down (or Follow output) follows again.
  useLayoutEffect(() => {
    const element = viewport.current;
    if (element && following.current) element.scrollTop = element.scrollHeight;
  }, [rows, active, wrap]);
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    // A new width rewraps the lines, and fonts arriving change their height: the end stays in view.
    const observer = new ResizeObserver(() => {
      if (following.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    if (content.current) observer.observe(content.current);
    return () => observer.disconnect();
  }, []);
  const follow = () => {
    const element = viewport.current;
    following.current = true;
    setAway(null);
    if (element) element.scrollTop = element.scrollHeight;
  };

  // What is left out before the first line shown: what the read skipped (a tail), what the page let go past its
  // buffer, and in the full reader what it does not lay out until asked to.
  const left = output.withheld ? null : output.skippedBytes > 0 ? `${formatTransferBytes(output.skippedBytes)} of earlier output not shown` : output.output.omittedCharacters > 0 ? `${output.output.omittedCharacters.toLocaleString()} earlier characters not shown` : null;
  const skipped = (
    <>
      {output.withheld ? <TerminalNote>Output hidden because it may contain a secret</TerminalNote> : null}
      {left ? <TerminalNote>{left}</TerminalNote> : null}
      {cut && !tail ? (
        <TerminalNote>
          <button type="button" onClick={() => setAll(true)} className={NOTE_BUTTON}>
            Earlier lines not shown · Show all
          </button>
        </TerminalNote>
      ) : cut && !left ? (
        <TerminalNote>Earlier output not shown</TerminalNote>
      ) : null}
    </>
  );
  const unresolved = status === "unresolved";
  const stale = isStaleRun({ status, stale: run.stale });
  const alert = stale
    ? { tone: "warn" as const, text: `${run.workerLabel ?? "Its worker"} isn't reporting. What this command writes, or how it ended, shows here once it does.` }
    : output.pollingError
      ? { tone: "bad" as const, text: `Output stream interrupted: ${output.pollingError}` }
      : unresolved
        ? { tone: "warn" as const, text: output.processError ?? run.error ?? "Its worker could not confirm that it stopped." }
        : null;
  const cursor = active ? (
    <span
      aria-hidden="true"
      className={cn("inline-block h-[1.15em] w-[0.6em] translate-y-[0.2em] rounded-[1px]", output.isLoading || unresolved || stale ? "shadow-[inset_0_0_0_1px_#94a3b8]" : "bg-slate-700 dark:bg-slate-300")}
    />
  ) : null;
  const newRows = away !== null ? Math.max(0, rows.length - away) : 0;

  return (
    <div
      className={cn(
        "terminal-surface relative flex min-h-0 flex-col overflow-hidden bg-[var(--terminal-bg)] font-mono text-[var(--terminal-fg)] [font-variant-ligatures:none]",
        tail ? "max-h-52 text-[11px] leading-4" : "terminal-full flex-1 text-xs leading-[19px]",
        className,
      )}
    >
      <div
        ref={viewport}
        role="region"
        aria-label={`Output of ${label}`}
        tabIndex={tabIndex}
        onScroll={(event) => {
          const element = event.currentTarget;
          const atEnd = element.scrollHeight - element.scrollTop - element.clientHeight < 24;
          if (atEnd !== following.current) {
            following.current = atEnd;
            setAway(atEnd ? null : rows.length);
          }
        }}
        className={cn(
          // A tail is as tall as its lines until it reaches its height; the full reader fills its place.
          "min-h-0 overflow-y-auto outline-none scrollbar-thin scrollbar-thumb-slate-300 focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-inset dark:scrollbar-thumb-slate-700",
          tail ? "shrink" : "flex-1",
          wrap ? "overflow-x-hidden" : "overflow-x-auto",
        )}
      >
        <div
          ref={content}
          className={cn(
            wrap ? "whitespace-pre-wrap [overflow-wrap:anywhere]" : "w-max min-w-full whitespace-pre",
            tail ? "py-2 pr-3 pl-3.5" : "py-3 pr-4 pl-5",
          )}
        >
          <CommandLines run={run} />
          {skipped}
          {rows.map((row, index) => (
            <TerminalRow
              key={index}
              row={row}
              first={!rows[index - 1]?.stderr}
              last={!rows[index + 1]?.stderr}
              cursor={open && index === rows.length - 1 ? cursor : undefined}
            />
          ))}
          {cursor && !open ? <div className="min-h-[1lh]">{cursor}</div> : null}
          {!active ? (
            // The prompt again, and how it ended at the line's end; where both don't fit, how it ended goes under it.
            <div className={cn("flex flex-wrap items-baseline gap-x-3", !wrap && "whitespace-pre")}>
              <span className="min-w-0">
                <Prompt run={run} time={runEndedAt(run, output)} dim />
              </span>
              {/* How it ended stays at the visible right edge, also while long lines scroll sideways. */}
              <span className={cn("ml-auto", !wrap && "sticky right-4 bg-[var(--terminal-bg)] pl-3")}>
                <Ending run={run} output={output} />
              </span>
            </div>
          ) : null}
        </div>
      </div>
      {away !== null && !tail ? (
        <button
          type="button"
          onClick={follow}
          className="absolute right-3.5 bottom-3.5 z-10 flex h-7 cursor-pointer items-center gap-1.5 rounded-full bg-background pr-3 pl-2.5 font-sans text-[11.5px] font-medium text-foreground shadow-[0_0_0_1px_var(--border),0_8px_20px_-6px_rgb(0_0_0/0.25)] outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-cyan-500 dark:shadow-[0_0_0_1px_var(--border),0_8px_20px_-6px_rgb(0_0_0/0.7)]"
          style={alert ? { bottom: "3rem" } : undefined}
        >
          <ArrowDown aria-hidden="true" className="size-3" />
          {active ? "Follow output" : "Go to the end"}
          {newRows > 0 ? <span className="font-normal text-muted-foreground">· {newRows.toLocaleString()} new {newRows === 1 ? "line" : "lines"}</span> : null}
        </button>
      ) : null}
      {alert ? (
        <div
          role="alert"
          className={cn(
            "flex shrink-0 items-center gap-1.5 border-t px-2.5 py-1.5 font-sans text-[11px] leading-[15px]",
            alert.tone === "bad"
              ? "border-red-200 bg-red-50 text-red-800 dark:border-red-400/30 dark:bg-red-950/90 dark:text-red-300"
              : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-400/30 dark:bg-amber-950/90 dark:text-amber-300",
          )}
        >
          {alert.tone === "bad" ? <CircleX aria-hidden="true" className="size-3 shrink-0" /> : <TriangleAlert aria-hidden="true" className="size-3 shrink-0" />}
          <span className="min-w-0">{alert.text}</span>
        </div>
      ) : null}
    </div>
  );
}

const WRAP_KEY = "r5d:terminal-wrap";

/** Whether the terminals wrap long lines (the default) or scroll them sideways: kept in this browser. */
export function useTerminalWrap(): [boolean, (wrap: boolean) => void] {
  const [wrap, setWrap] = useState(() => {
    try {
      return window.localStorage.getItem(WRAP_KEY) !== "off";
    } catch {
      return true;
    }
  });
  const change = (next: boolean) => {
    setWrap(next);
    try {
      window.localStorage.setItem(WRAP_KEY, next ? "on" : "off");
    } catch {
      // Storage may be unavailable (private windows): the choice lasts this page.
    }
  };
  return [wrap, change];
}

export function TerminalWrapToggle({ wrap, onChange, className }: { wrap: boolean; onChange: (wrap: boolean) => void; className?: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-pressed={wrap}
      aria-label="Wrap long lines"
      title={wrap ? "Long lines wrap: turn off to scroll them sideways" : "Wrap long lines"}
      onClick={() => onChange(!wrap)}
      className={cn("cursor-pointer text-muted-foreground", wrap && "bg-muted text-foreground", className)}
    >
      <WrapText />
    </Button>
  );
}

/** Copy, as a menu: the command and its output (as the terminal shows them), the command, or the output. `tabIndex`
 * for a list that keeps one row's actions in the Tab order. */
export function TerminalCopyMenu({ run, output, className, tabIndex }: { run: TerminalRun; output: ProcessOutputState | null; className?: string; tabIndex?: number }) {
  const [copied, setCopied] = useState<"done" | "failed" | null>(null);
  const reset = useRef<number | null>(null);
  useEffect(() => () => {
    if (reset.current !== null) window.clearTimeout(reset.current);
  }, []);
  const copy = (pick: "both" | "command" | "output") => {
    const text = terminalCopyTexts(run, output)[pick];
    void navigator.clipboard.writeText(text).then(
      () => setCopied("done"),
      () => setCopied("failed"),
    );
    if (reset.current !== null) window.clearTimeout(reset.current);
    reset.current = window.setTimeout(() => setCopied(null), 2000);
  };
  const outputText = output ? processOutputText(output.output) : "";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          tabIndex={tabIndex}
          aria-label={copied === "done" ? "Copied" : copied === "failed" ? "Copy failed" : "Copy"}
          title={copied === "failed" ? "Copy failed: the browser refused clipboard access" : "Copy the command or its output"}
          className={cn("cursor-pointer text-muted-foreground", className)}
        >
          {copied === "done" ? <Check className="text-green-600" /> : <Copy />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onSelect={() => copy("both")}>
          <Copy />
          Command and output
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => copy("command")}>
          <SquareTerminal />
          Command
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!outputText} onSelect={() => copy("output")}>
          <TextQuote />
          Output
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
