import { forwardRef, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { AlertCircle, CaseSensitive, ChevronRight, Ellipsis, Regex, WholeWord } from "lucide-react";
import { FileTypeIcon } from "@/app/pierre/file-icon";
import { LoadingBar } from "@/components/ui/loading-bar";
import { cn } from "@/lib/utils";
import type { CodeSearchFile, CodeSearchLine, CodeSearchOptions } from "../../../../shared/code-search";
import { codeFileName, displayCodeFolder } from "./code-file";
import type { CodeSearch } from "./use-code-search";

/** A match the editor shows (the last one opened), marked in the results. */
export type CodeSearchActiveMatch = { path: string; line: number } | null;

const ROW = "flex h-[22px] w-full min-w-0 items-center text-left text-[13px] outline-none pointer-coarse:h-8 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
/** The match's color in the results, as the editor marks it (`code-search-match`). */
const MATCH = "rounded-[2px] bg-orange-400/30 text-foreground dark:bg-orange-400/35";

const OPTIONS: ReadonlyArray<{ option: keyof CodeSearchOptions; label: string; Icon: typeof CaseSensitive }> = [
  { option: "matchCase", label: "Match Case", Icon: CaseSensitive },
  { option: "wholeWord", label: "Match Whole Word", Icon: WholeWord },
  { option: "isRegex", label: "Use Regular Expression", Icon: Regex },
];

/** A count with its noun: 1 result, 12 files. */
const count = (value: number, noun: string) => `${value.toLocaleString()} ${noun}${value === 1 ? "" : "s"}`;

/**
 * The Search tab of the code viewer's sidebar, drawn as VS Code's Search view: the query
 * with Match Case, Match Whole Word and Use Regular Expression in its field, files to include and to exclude behind
 * ⋯, and the results by file, each file's matching lines with the matches marked. A click on a line opens the file
 * with the match selected. The arrow keys move through the results (Left and Right fold a file), Enter opens one, and
 * Down from the query goes to the first.
 */
export const CodeSearchView = forwardRef<HTMLInputElement, {
  search: CodeSearch;
  collapsed: ReadonlySet<string>;
  onToggleFile: (path: string) => void;
  active: CodeSearchActiveMatch;
  onOpenMatch: (path: string, line: CodeSearchLine) => void;
}>(function CodeSearchView({ search, collapsed, onToggleFile, active, onOpenMatch }, inputRef) {
  const { fields, details, result, status, error } = search;
  const treeRef = useRef<HTMLDivElement>(null);
  // The row Tab reaches in the results (roving focus): the last one focused, else the first.
  const [current, setCurrent] = useState<string | null>(null);
  const rowKeys = useMemo(() => {
    const keys: string[] = [];
    for (const file of result?.files ?? []) {
      keys.push(`file:${file.path}`);
      if (!collapsed.has(file.path)) for (const line of file.lines) keys.push(`match:${file.path}:${line.line}`);
    }
    return keys;
  }, [collapsed, result]);
  const tabbable = current && rowKeys.includes(current) ? current : (rowKeys[0] ?? null);
  useEffect(() => setCurrent(null), [result]);

  const rows = () => [...(treeRef.current?.querySelectorAll<HTMLElement>("[data-search-row]") ?? [])];
  const focusRow = (row: HTMLElement | undefined) => {
    if (!row) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: "nearest" });
  };
  const onTreeKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const row = (event.target as HTMLElement).closest<HTMLElement>("[data-search-row]");
    if (!row) return;
    const all = rows();
    const at = all.indexOf(row);
    const file = row.dataset.searchRow === "file" ? row.dataset.path : undefined;
    const move = (next: HTMLElement | undefined) => {
      event.preventDefault();
      focusRow(next);
    };
    if (event.key === "ArrowDown") move(all[at + 1]);
    else if (event.key === "ArrowUp") {
      if (at === 0) {
        event.preventDefault();
        (inputRef as { current: HTMLInputElement | null } | null)?.current?.focus();
      } else move(all[at - 1]);
    } else if (event.key === "Home") move(all[0]);
    else if (event.key === "End") move(all[all.length - 1]);
    else if (event.key === "ArrowRight" && file !== undefined) {
      event.preventDefault();
      if (collapsed.has(file)) onToggleFile(file);
      else focusRow(all[at + 1]);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (file !== undefined) {
        if (!collapsed.has(file)) onToggleFile(file);
      } else focusRow(all.find((other) => other.dataset.searchRow === "file" && other.dataset.path === row.dataset.path));
    }
  };

  const onQueryKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      search.rerun();
    } else if (event.key === "ArrowDown" && !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
      const first = rows()[0];
      if (first) {
        event.preventDefault();
        focusRow(first);
      }
    }
  };

  const fileCount = result?.files.length ?? 0;
  let summary: ReactNode = null;
  if (error) {
    summary = (
      <p role="alert" className="flex items-start gap-1.5 text-destructive [overflow-wrap:anywhere]">
        <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        {error}
      </p>
    );
  } else if (result && fields.query) {
    summary = (
      <>
        <p>{result.matchCount === 0 ? "No results found." : `${count(result.matchCount, "result")} in ${count(fileCount, "file")}`}</p>
        {result.limitHit && <p className="text-amber-700 dark:text-amber-300">Only the first {count(result.files.reduce((sum, file) => sum + file.lines.length, 0), "matching line")} are shown. Search for something more specific to see the rest.</p>}
        {result.incomplete && <p className="text-amber-700 dark:text-amber-300">Not every file was searched: the branch is larger than one search reads. Narrow it with files to include.</p>}
        {result.skippedFiles > 0 && <p>{count(result.skippedFiles, "file")} larger than 1 MiB or not text {result.skippedFiles === 1 ? "wasn't" : "weren't"} searched.</p>}
      </>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 space-y-1.5 px-2 pt-2 pb-1.5">
        <div className="flex items-center gap-1">
          <div className="flex h-7 min-w-0 flex-1 items-center rounded-md border border-input bg-background pr-0.5 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30">
            <input
              ref={inputRef}
              type="text"
              value={fields.query}
              onChange={(event) => search.setFields({ query: event.target.value })}
              onKeyDown={onQueryKeyDown}
              placeholder="Search"
              aria-label="Search the branch's files"
              spellCheck={false}
              autoComplete="off"
              className="h-full min-w-0 flex-1 bg-transparent px-2 text-[13px] outline-none placeholder:text-muted-foreground pointer-coarse:text-base"
            />
            {OPTIONS.map(({ option, label, Icon }) => (
              <button
                key={option}
                type="button"
                aria-pressed={fields[option]}
                aria-label={label}
                title={label}
                onClick={() => search.toggle(option)}
                className={cn(
                  "flex size-[22px] shrink-0 items-center justify-center rounded text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                  fields[option] && "bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/60 hover:bg-sky-500/20 hover:text-sky-700 dark:text-sky-300 dark:hover:text-sky-300",
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-expanded={details}
            aria-controls="code-search-details"
            aria-label="Files to include and exclude"
            title="Files to include and exclude"
            onClick={() => search.setDetails(!details)}
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
              (details || fields.include || fields.exclude) && "text-foreground",
            )}
          >
            <Ellipsis className="size-4" aria-hidden="true" />
          </button>
        </div>
        {details && (
          <div id="code-search-details" className="space-y-1.5">
            <GlobField label="files to include" placeholder="e.g. src, *.ts, ./docs" value={fields.include} onChange={(include) => search.setFields({ include })} onEnter={search.rerun} />
            <GlobField label="files to exclude" placeholder="e.g. *.test.ts, drizzle" value={fields.exclude} onChange={(exclude) => search.setFields({ exclude })} onEnter={search.rerun} />
          </div>
        )}
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <LoadingBar active={status === "searching"} label="Searching" />
        {summary && <div className={cn("shrink-0 space-y-1 px-3 pb-1.5 text-xs text-muted-foreground", status === "searching" && "opacity-70")}>{summary}</div>}
        {result && fileCount > 0 && fields.query && (
          <div
            ref={treeRef}
            role="tree"
            aria-label="Search results"
            aria-busy={status === "searching"}
            onKeyDown={onTreeKeyDown}
            className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2 transition-opacity", status === "searching" && "opacity-70")}
          >
            {result.files.map((file) => (
              <SearchFileRows
                key={file.path}
                file={file}
                open={!collapsed.has(file.path)}
                active={active?.path === file.path ? active.line : null}
                tabbable={tabbable}
                onFocusRow={setCurrent}
                onToggle={() => onToggleFile(file.path)}
                onOpen={(line) => onOpenMatch(file.path, line)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

function GlobField({ label, placeholder, value, onChange, onEnter }: { label: string; placeholder: string; value: string; onChange: (value: string) => void; onEnter: () => void }) {
  return (
    <label className="block space-y-0.5">
      <span className="block px-0.5 text-[11px] text-muted-foreground">{label}</span>
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onEnter();
          }
        }}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        className="h-7 w-full rounded-md border border-input bg-background px-2 text-[13px] outline-none placeholder:text-muted-foreground/70 focus:border-ring focus:ring-2 focus:ring-ring/30 pointer-coarse:text-base"
      />
    </label>
  );
}

/** A matching line as the results show it: the text around its matches, the matches marked. Short of room the text
 * after the first match gives way first (cut at its end), then the text before it (cut from its start), and the first
 * match last: a line that fits shows whole, and the first match shows however long the line and narrow the sidebar. */
function LinePreview({ line }: { line: CodeSearchLine }) {
  const [first, firstEnd] = line.ranges[0] ?? [0, 0];
  // Laid out right to left (below), its spaces and tabs would move: the bidirectional algorithm puts the spaces that end
  // a line, and every tab, at the line's own (right-to-left) level. No-break spaces stay where they are.
  const before = line.preview.slice(0, first).replace(/\t/g, "\u00a0\u00a0").replace(/ /g, "\u00a0");
  const after: ReactNode[] = [];
  let at = firstEnd;
  line.ranges.slice(1).forEach(([start, end], index) => {
    if (start > at) after.push(line.preview.slice(at, start));
    after.push(
      <mark key={index} className={MATCH}>
        {line.preview.slice(start, end)}
      </mark>,
    );
    at = end;
  });
  if (at < line.preview.length) after.push(line.preview.slice(at));
  if (line.cutAfter)
    after.push(
      <span key="cut" className="text-muted-foreground">
        …
      </span>,
    );
  return (
    <span className="flex min-w-0 flex-1 overflow-hidden whitespace-pre [tab-size:2]">
      {(before || line.cutBefore) && (
        // Right to left, so that a cut's ellipsis goes at its start; the inner span keeps the text's own order.
        <span className="min-w-0 shrink overflow-hidden text-left text-ellipsis whitespace-pre [direction:rtl]">
          <span className="[direction:ltr] [unicode-bidi:embed]">
            {line.cutBefore && <span className="text-muted-foreground">…</span>}
            {before}
          </span>
        </span>
      )}
      <mark className={cn(MATCH, "shrink-0")}>{line.preview.slice(first, firstEnd)}</mark>
      {after.length > 0 && <span className="min-w-0 shrink-[1000] overflow-hidden text-ellipsis whitespace-pre">{after}</span>}
    </span>
  );
}

function SearchFileRows({
  file,
  open,
  active,
  tabbable,
  onFocusRow,
  onToggle,
  onOpen,
}: {
  file: CodeSearchFile;
  open: boolean;
  /** The line of this file the editor shows from the results, if any. */
  active: number | null;
  tabbable: string | null;
  onFocusRow: (key: string) => void;
  onToggle: () => void;
  onOpen: (line: CodeSearchLine) => void;
}) {
  const name = codeFileName(file.path);
  const folder = displayCodeFolder(file.path);
  const fileKey = `file:${file.path}`;
  return (
    <div role="none">
      <button
        type="button"
        role="treeitem"
        aria-expanded={open}
        aria-level={1}
        data-search-row="file"
        data-path={file.path}
        tabIndex={tabbable === fileKey ? 0 : -1}
        onFocus={() => onFocusRow(fileKey)}
        onClick={onToggle}
        title={file.path.replace(/^\/+/, "")}
        className={cn(ROW, "gap-1 pr-2 pl-1 text-foreground/90 hover:bg-muted/70")}
      >
        <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-100", open && "rotate-90")} aria-hidden="true" />
        <FileTypeIcon name={name} />
        <span className="shrink-0 truncate pl-0.5">{name}</span>
        {folder && <span className="min-w-0 flex-1 truncate pl-1 text-[12px] text-muted-foreground">{folder}</span>}
        <span className="ml-auto shrink-0 rounded-full bg-muted px-1.5 text-[11px] leading-4 tabular-nums text-muted-foreground">{file.matchCount.toLocaleString()}</span>
      </button>
      {open && (
        <div role="group">
          {file.lines.map((line) => {
            const key = `match:${file.path}:${line.line}`;
            const current = active === line.line;
            return (
              <button
                key={line.line}
                type="button"
                role="treeitem"
                aria-level={2}
                aria-current={current ? "true" : undefined}
                data-search-row="match"
                data-path={file.path}
                tabIndex={tabbable === key ? 0 : -1}
                onFocus={() => onFocusRow(key)}
                onClick={() => onOpen(line)}
                title={`${file.path.replace(/^\/+/, "")}:${line.line}`}
                className={cn(ROW, "gap-2 pr-2 pl-[38px]", current ? "bg-foreground/[0.07] text-foreground dark:bg-foreground/[0.11]" : "text-foreground/85 hover:bg-muted/70")}
              >
                <LinePreview line={line} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
