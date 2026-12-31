/**
 * The building blocks of a tool call's parts: the code box
 * that holds input and output, the label/value details under it, the small
 * disclosures inside a part ("Show all 412 lines", "Transfer details") and
 * the flag that tells result renderers they sit inside a part.
 *
 * Flat by design: only code and output sit in a box, with no
 * shadow and no other border. Text keeps its contrast without opacity.
 */
import { createContext, useContext, useId, useMemo, type ReactNode } from "react";
import { ChevronDown, ChevronRight, ChevronUp, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { endlessWordClass, shortAddress } from "@/lib/endless-words";
import { useChatExpansion } from "./chat-expansion-state";
import { ansiLines, renderAnsiSegments } from "./ansi-output";
import { rawToolJson } from "./invalid-tool";

const ToolPartContext = createContext(false);
const StreamingBodyContext = createContext(false);

/** Opening a streaming call reveals all arriving content, not another line preview. */
export function StreamingBodyScope({ streaming, children }: { streaming: boolean; children: ReactNode }) {
  return <StreamingBodyContext.Provider value={streaming}>{children}</StreamingBodyContext.Provider>;
}

/** Whether the body is a call the model still writes (`StreamingBodyScope`): it then shows all it has, uncut. */
export function useStreamingBody(): boolean {
  return useContext(StreamingBodyContext);
}

/**
 * Marks its children as the body of a tool part: result renderers show
 * their complete content open and flat, without their own collapsed line,
 * card or header (the part has the header).
 */
export function ToolPartScope({ children }: { children: ReactNode }) {
  return <ToolPartContext.Provider value={true}>{children}</ToolPartContext.Provider>;
}

/** Whether a renderer sits inside a tool part (`ToolPartScope`). */
export function useToolPart(): boolean {
  return useContext(ToolPartContext);
}

/**
 * A result that is long enough to start as one line outside a part: the
 * line opens to the same flat content that a part shows at once.
 */
export function ResultPanel({
  icon: Icon,
  summary,
  tone,
  children,
}: {
  icon: LucideIcon;
  /** The line outside a part: what the result is, with its counts. */
  summary: ReactNode;
  tone?: "muted" | "failure";
  children: ReactNode;
}) {
  const flat = useToolPart();
  const [expanded, setExpanded] = useChatExpansion("panel");
  if (flat) return <div className="min-w-0 space-y-1.5">{children}</div>;
  return (
    <div className="chat-max-width w-full min-w-0">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
        className={cn(
          "inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-sm py-1 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          tone === "failure" ? "text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300" : "text-muted-foreground hover:text-foreground",
        )}
      >
        <Icon aria-hidden className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">{summary}</span>
        {expanded ? <ChevronDown aria-hidden className="size-3 shrink-0" /> : <ChevronRight aria-hidden className="size-3 shrink-0" />}
      </button>
      {expanded ? <div className="mt-1 min-w-0 space-y-1.5">{children}</div> : null}
    </div>
  );
}

/** `pass`/`addition`: emerald-700 (dark 400); `deletion`: red-600 (dark 400); `dim`: muted-foreground. */
export type CodeTone = "default" | "addition" | "deletion" | "pass" | "dim";

export const CODE_TONE_CLASSES: Record<CodeTone, string | undefined> = {
  default: undefined,
  addition: "text-emerald-700 dark:text-emerald-400",
  pass: "text-emerald-700 dark:text-emerald-400",
  deletion: "text-red-600 dark:text-red-400",
  dim: "text-muted-foreground",
};

/** One line of a code box. `gutter` is a line number or a diff sign, shown in a non-selectable column. */
export type CodeRow = { content: ReactNode; tone?: CodeTone; gutter?: string };

export const CODE_BOX_CLASS =
  "rounded-lg border border-border bg-muted/45 px-3 py-[9px] font-mono text-xs leading-[19px] text-slate-800 dark:text-slate-200";

function splitTextLines(text: string): string[] {
  const lines = text.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

export type CodeBoxProps = {
  /** Plain text; ignored when `rows` are given. */
  text?: string;
  /** What a plain `text` reads as until "Show all": with its long addresses cut (`shortAddress`). */
  folded?: string;
  /** Read terminal colors and rewrites in `text`. */
  ansi?: boolean;
  /** Prepared lines: diffs, numbered file lines. */
  rows?: CodeRow[];
  /** Lines shown before "Show all N lines". */
  lines?: number;
  /**
   * Which lines a long box shows: its first lines (`end`, for input and
   * files), or its first and last lines around "…" (`middle`, for output,
   * whose summary is usually at the end).
   */
  elide?: "end" | "middle";
  /** Keeps "Show all" open when the row is virtualized away; unique within its part. */
  expansionKey?: string;
  /** A small label above the box ("stderr"). */
  label?: string;
  /** Wrap long lines (default) or scroll them horizontally. */
  wrap?: boolean;
  className?: string;
};

/**
 * A code box: 1 px border, 8 px radius, muted at 45% behind 12/19 px Fira
 * Code (slate-800, dark slate-200), 9 × 12 px padding. Longer text shows its
 * first `lines` lines (or its first and last ones) and "Show all N lines"; a
 * text that is only cut within its lines (`folded`) says "Show all".
 */
export function CodeBox({ text = "", folded = text, ansi = false, rows, lines = 12, elide = "end", expansionKey = "code", label, wrap = true, className }: CodeBoxProps): ReactNode {
  const [expanded, setExpanded] = useChatExpansion(`code-box:${expansionKey}`);
  const id = useId();
  const allRows = useMemo<CodeRow[]>(() => {
    if (rows) return rows;
    if (ansi) return ansiLines(text).map((segments) => ({ content: renderAnsiSegments(segments) }));
    return splitTextLines(text).map((line) => ({ content: line }));
  }, [rows, ansi, text]);
  const endless = useMemo(() => endlessWordClass(rows ? rows.map(({ content }) => (typeof content === "string" ? content : "")).join("\n") : text), [rows, text]);
  const streaming = useStreamingBody();
  const limit = streaming ? Infinity : Math.max(2, lines);
  const manyLines = allRows.length > limit;
  const cut = !streaming && folded !== text;
  const long = manyLines || cut;
  let shown: Array<CodeRow | "elided"> = allRows;
  if (long && !expanded) {
    if (cut) {
      shown = folded.split("\n", limit).map((line) => ({ content: line }));
    } else if (elide === "middle") {
      const head = Math.ceil((limit - 1) / 3);
      const tail = limit - 1 - head;
      shown = [...allRows.slice(0, head), "elided", ...allRows.slice(allRows.length - tail)];
    } else {
      shown = allRows.slice(0, limit);
    }
  }
  const hasGutter = allRows.some((row) => row.gutter !== undefined);
  const gutterWidth = hasGutter ? Math.max(...allRows.map((row) => row.gutter?.length ?? 0)) : 0;
  return (
    <div className={cn("min-w-0", className)}>
      {label ? <div className="mb-1 text-xs text-muted-foreground">{label}</div> : null}
      <pre
        id={id}
        className={cn(
          CODE_BOX_CLASS,
          wrap ? "whitespace-pre-wrap [overflow-wrap:anywhere]" : "overflow-x-auto whitespace-pre",
          endless,
        )}
      >
        {shown.map((row, index) => {
          const last = index === shown.length - 1;
          if (row === "elided") {
            return (
              <span key="elided" className="text-muted-foreground" title={`${allRows.length - limit + 1} lines hidden`}>
                {"…"}
                {last ? "" : "\n"}
              </span>
            );
          }
          return (
            <span key={index} className={CODE_TONE_CLASSES[row.tone ?? "default"]}>
              {hasGutter ? (
                <span aria-hidden className="select-none text-muted-foreground" style={{ display: "inline-block", minWidth: `${gutterWidth + 1}ch` }}>
                  {row.gutter ?? ""}
                </span>
              ) : null}
              {row.content}
              {last ? "" : "\n"}
            </span>
          );
        })}
      </pre>
      {long ? (
        <PartLinkButton aria-controls={id} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
          {expanded ? <ChevronUp aria-hidden className="size-3" /> : <ChevronDown aria-hidden className="size-3" />}
          {expanded ? (manyLines ? "Show fewer lines" : "Show less") : manyLines ? `Show all ${allRows.length.toLocaleString("en-US")} lines` : "Show all"}
        </PartLinkButton>
      ) : null}
    </div>
  );
}

/** A small text button under a box: 12 px slate-600 (dark slate-300). */
export function PartLinkButton({ className, children, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "mt-1.5 inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs text-slate-600 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-slate-300",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Label/value details under a code box: labels 12 px muted-foreground, values 11.5 px Fira Code slate-700 (dark slate-200). */
export function DetailList({ items, className }: { items: Array<[label: string, value: ReactNode] | null | undefined | false>; className?: string }): ReactNode {
  const shown = items.filter((item): item is [string, ReactNode] => !!item && item[1] !== undefined && item[1] !== null && item[1] !== "");
  if (!shown.length) return null;
  return (
    <dl className={cn("mt-1.5 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-px text-xs leading-[19px]", className)}>
      {shown.map(([label, value], index) => (
        <div key={`${label}:${index}`} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="m-0 font-mono text-[11.5px] text-slate-700 [overflow-wrap:anywhere] dark:text-slate-200">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A compact tool-like row for notices: details are mounted only after explicit expansion. */
export function ToolDisclosureRow({ label, icon, summary, action, expansionKey, children }: {
  label: string;
  icon?: ReactNode;
  summary?: ReactNode;
  action?: ReactNode;
  expansionKey: string;
  children: ReactNode;
}): ReactNode {
  const [expanded, setExpanded] = useChatExpansion(`tool-disclosure:${expansionKey}`);
  const id = useId();
  return (
    <div className="min-w-0">
      <div className="flex min-h-7 min-w-0 items-center gap-1.5">
        <PartLinkButton
          className="mt-0 min-w-0 flex-1 py-1 text-left text-[12.5px]"
          aria-expanded={expanded}
          aria-controls={expanded ? id : undefined}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? <ChevronDown aria-hidden className="size-3 shrink-0" /> : <ChevronRight aria-hidden className="size-3 shrink-0" />}
          {icon}
          {/* The summary gives way first; a label that is wider than the row ends before the action, not under it. */}
          <span className="flex min-w-0 flex-1 items-center gap-1">
            <span className="max-w-full shrink-0 truncate font-medium text-foreground">{label}</span>
            {summary ? <span className="min-w-0 truncate text-muted-foreground">{summary}</span> : null}
          </span>
        </PartLinkButton>
        {action}
      </div>
      {expanded ? <div id={id} className="ml-4 border-l border-border pl-3 pb-1">{children}</div> : null}
    </div>
  );
}

/** A disclosure inside a part ("Transfer details", "Run details"); its state survives virtualization. */
export function PartDisclosure({ label, expansionKey, children }: { label: string; expansionKey: string; children: ReactNode }): ReactNode {
  const [expanded, setExpanded] = useChatExpansion(`part-disclosure:${expansionKey}`);
  const id = useId();
  return (
    <div className="min-w-0">
      <PartLinkButton aria-expanded={expanded} aria-controls={expanded ? id : undefined} onClick={() => setExpanded((value) => !value)}>
        {expanded ? <ChevronDown aria-hidden className="size-3" /> : <ChevronRight aria-hidden className="size-3" />}
        {label}
      </PartLinkButton>
      {expanded ? (
        <div id={id} className="mt-1.5">
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** A plain line inside a part ("No output"): 12.5 px muted-foreground. */
export function PartNote({ icon, tone, children, className }: { icon?: ReactNode; tone?: "muted" | "failure" | "addition" | "warning"; children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-start gap-1.5 text-[12.5px] leading-5",
        tone === "failure" ? "text-red-600 dark:text-red-400"
          : tone === "addition" ? "text-emerald-700 dark:text-emerald-400"
          : tone === "warning" ? "text-amber-700 dark:text-amber-400"
          : "text-muted-foreground",
        className,
      )}
    >
      {icon ? <span className="mt-[3px] flex shrink-0 [&_svg]:size-3.5">{icon}</span> : null}
      <div className="min-w-0 [overflow-wrap:anywhere]">{children}</div>
    </div>
  );
}

/** "runId" and "run_id" read "run id". */
export function fieldLabel(key: string): string {
  return key
    .replace(/(?:_ms|Ms)$/, "")
    .replace(/_/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .trim() || key;
}

function fieldValue(key: string, value: number | boolean | null): string {
  if (typeof value === "number" && /(?:_ms|Ms)$/.test(key)) return `${value} ms`;
  return String(value);
}

/** Complete JSON in a code box: the raw payload behind a readable view. Until "Show all" its long addresses are cut. */
export function JsonBox({ value, expansionKey = "json", label, lines = 12 }: { value: unknown; expansionKey?: string; label?: string; lines?: number }) {
  const [text, folded] = useMemo(() => [rawToolJson(value), rawToolJson(value, shortAddress)], [value]);
  return <CodeBox text={text} folded={folded} expansionKey={expansionKey} label={label} lines={lines} />;
}

/**
 * A record's fields as label/values (short scalars) and code boxes (text
 * with line breaks or longer than a line, and nested values as JSON). A long
 * address, such as a page's, shows its start until "Show all". For inputs and
 * results without a dedicated view. `renderValue` gives a field a
 * view of its own among the label/values, such as a path as a link to its file
 * (tool-file-link.tsx); where it answers undefined or null, the field shows as
 * above.
 */
export function RecordFields({
  value,
  omit = [],
  expansionKey = "field",
  renderValue,
}: {
  value: Record<string, unknown>;
  omit?: string[];
  expansionKey?: string;
  renderValue?: (key: string, value: unknown) => ReactNode;
}) {
  const details: Array<[string, ReactNode]> = [];
  const boxes: ReactNode[] = [];
  for (const [key, entry] of Object.entries(value)) {
    if (omit.includes(key) || entry === undefined) continue;
    const label = fieldLabel(key);
    const own = renderValue?.(key, entry);
    if (own !== undefined && own !== null) {
      details.push([label, own]);
      continue;
    }
    if (typeof entry === "string") {
      if (entry.includes("\n") || entry.length > 160) boxes.push(<CodeBox key={key} label={label} text={entry} folded={shortAddress(entry)} expansionKey={`${expansionKey}:${key}`} />);
      else details.push([label, entry === "" ? '""' : entry]);
    } else if (typeof entry === "number" || typeof entry === "boolean" || entry === null) {
      details.push([label, fieldValue(key, entry)]);
    } else {
      boxes.push(<JsonBox key={key} label={label} value={entry} expansionKey={`${expansionKey}:${key}`} />);
    }
  }
  if (!details.length && !boxes.length) return null;
  return (
    <div className="min-w-0 space-y-1.5">
      {details.length ? <DetailList items={details} className="mt-0" /> : null}
      {boxes}
    </div>
  );
}
