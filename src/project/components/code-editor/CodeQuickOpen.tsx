import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { AlertCircle, CornerDownLeft, Loader2, RefreshCw, Search } from "lucide-react";
import { FileTypeIcon } from "@/app/pierre/file-icon";
import { cn } from "@/lib/utils";
import { codeFileName, displayCodeFolder, displayCodePath } from "./code-file";
import { fuzzyItem, fuzzyMatches, fuzzyQuery } from "./fuzzy-path";

/** The branch's files as Go to file has them: read when it first opens, and again on a refresh. */
export type CodeFileListState =
  | { status: "idle" | "loading"; files: readonly string[] | null; truncated: boolean }
  | { status: "ready"; files: readonly string[]; truncated: boolean }
  | { status: "error"; files: readonly string[] | null; truncated: boolean; error: string };

/** Matches shown at most; typing more narrows them. */
const SHOWN = 200;
/** Recently opened files shown before anything is typed. */
const RECENT = 30;

/** A query's line (`app.ts:12`, `app.ts:12:5`, `:12`), as VS Code's Go to file reads one, and the rest of it. */
function parseGoTo(raw: string): { text: string; line: number | null; column: number | null } {
  const match = /^(.*?):(\d+)(?::(\d+))?\s*$/.exec(raw);
  if (!match) return { text: raw.trim(), line: null, column: null };
  return { text: match[1]!.trim(), line: Math.max(1, Number(match[2])), column: match[3] ? Math.max(1, Number(match[3])) : null };
}

type Item =
  | { kind: "file"; path: string; label: string; description: string; labelMatches: number[]; descriptionMatches: number[]; group: string | null }
  | { kind: "line"; line: number; column: number | null };

/** `text` with the characters at `matches` marked, as VS Code marks a quick open's matches. */
function Highlighted({ text, matches }: { text: string; matches: readonly number[] }) {
  if (!matches.length) return <>{text}</>;
  const parts: ReactNode[] = [];
  let at = 0;
  let index = 0;
  while (index < matches.length) {
    const start = matches[index]!;
    let end = start + 1;
    while (index + 1 < matches.length && matches[index + 1] === end) {
      index++;
      end++;
    }
    index++;
    if (start > at) parts.push(text.slice(at, start));
    parts.push(
      <span key={start} className="font-semibold text-sky-700 dark:text-sky-300">
        {text.slice(start, end)}
      </span>,
    );
    at = end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

/**
 * Go to file (⌘P, Ctrl+P), as VS Code's quick open: a field over the viewer, the
 * branch's files matched as one types (fuzzy, the file's name first), the recently opened ones first and before
 * anything is typed. `name:12` opens a file at line 12 and `:12` goes to line 12 of the open file. Up and Down choose,
 * Enter opens (⌘Enter or Ctrl+Enter in a tab of its own), Escape and a click elsewhere close it.
 */
export function CodeQuickOpen({
  files,
  recent,
  currentPath,
  canGoToLine,
  shortcut,
  onOpen,
  onGoToLine,
  onClose,
  onRetry,
}: {
  files: CodeFileListState;
  /** Recently opened files, the latest first, in the viewer's form (`/src/app.ts`). */
  recent: readonly string[];
  currentPath: string | null;
  /** The open file is text, so `:12` can go to its line. */
  canGoToLine: boolean;
  shortcut: string;
  onOpen: (path: string, line: number | null, column: number | null, newTab: boolean) => void;
  onGoToLine: (line: number, column: number | null) => void;
  /** `restoreFocus`: put the focus back where it was (Escape), not where a click outside put it. */
  onClose: (restoreFocus: boolean) => void;
  onRetry: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => inputRef.current?.focus({ preventScroll: true }), []);

  const items = useMemo(() => (files.files ?? []).map((path) => fuzzyItem(displayCodePath(path))), [files.files]);
  const known = useMemo(() => (files.status === "ready" ? new Set(files.files) : null), [files]);
  const goTo = parseGoTo(query);
  const { list, total } = useMemo((): { list: Item[]; total: number } => {
    const recentPaths = recent.filter((path) => path !== currentPath && (!known || known.has(path)));
    if (!goTo.text) {
      if (goTo.line !== null) return { list: canGoToLine ? [{ kind: "line", line: goTo.line, column: goTo.column }] : [], total: 0 };
      const shown = recentPaths.slice(0, RECENT).map(
        (path, index): Item => ({ kind: "file", path, label: codeFileName(path), description: displayCodeFolder(path), labelMatches: [], descriptionMatches: [], group: index === 0 ? "recently opened" : null }),
      );
      return { list: shown, total: shown.length };
    }
    const prepared = fuzzyQuery(goTo.text);
    if (!prepared) return { list: [], total: 0 };
    const { matches, total: found } = fuzzyMatches(items, prepared, SHOWN);
    const order = new Map(recentPaths.map((path, index) => [displayCodePath(path), index]));
    const fromHistory = matches.filter((match) => order.has(match.item.path));
    const others = matches.filter((match) => !order.has(match.item.path));
    const toItem = (match: (typeof matches)[number], group: string | null): Item => ({
      kind: "file",
      path: `/${match.item.path}`,
      label: match.item.label,
      description: match.item.description,
      labelMatches: match.labelMatches,
      descriptionMatches: match.descriptionMatches,
      group,
    });
    return {
      list: [...fromHistory.map((match, index) => toItem(match, index === 0 ? "recently opened" : null)), ...others.map((match, index) => toItem(match, index === 0 && fromHistory.length ? "file results" : null))],
      total: found,
    };
  }, [canGoToLine, currentPath, goTo.column, goTo.line, goTo.text, items, known, recent]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (index: number, newTab: boolean) => {
    const item = list[index];
    if (!item) return;
    if (item.kind === "line") onGoToLine(item.line, item.column);
    else onOpen(item.path, goTo.line, goTo.column, newTab);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    const step = (by: number) => {
      event.preventDefault();
      if (!list.length) return;
      setActive((current) => {
        const next = current + by;
        // The arrows go round, as VS Code's do; a page's step stops at the ends.
        if (Math.abs(by) === 1) return (next + list.length) % list.length;
        return Math.max(0, Math.min(list.length - 1, next));
      });
    };
    if (event.key === "ArrowDown") step(1);
    else if (event.key === "ArrowUp") step(-1);
    else if (event.key === "PageDown") step(10);
    else if (event.key === "PageUp") step(-10);
    else if (event.key === "Enter") {
      event.preventDefault();
      choose(active, event.metaKey || event.ctrlKey);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
    } else if (event.key === "Tab") event.preventDefault();
  };

  const loading = files.status === "loading" || files.status === "idle";
  let note: ReactNode = null;
  if (files.status === "error")
    note = (
      <div role="alert" className="flex items-center gap-2 px-3 py-2 text-[12.5px] text-destructive">
        <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{files.error}</span>
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={onRetry} className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-foreground hover:bg-muted">
          <RefreshCw className="size-3" aria-hidden="true" />
          Retry
        </button>
      </div>
    );
  else if (goTo.text && loading && !list.length)
    note = (
      <div role="status" className="flex items-center gap-2 px-3 py-2 text-[12.5px] text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        Reading the branch's files…
      </div>
    );
  else if (!list.length)
    note = (
      <div className="px-3 py-2 text-[12.5px] text-muted-foreground">
        {goTo.text
          ? "No matching files."
          : goTo.line !== null
            ? "Open a text file to go to a line in it."
            : "Type a file's name to open it, and add :12 to go to its line 12."}
      </div>
    );

  return (
    <div className="pointer-events-none absolute inset-x-0 top-2 z-40 flex justify-center px-2">
      <div
        role="dialog"
        aria-label="Go to file"
        className="pointer-events-auto flex w-full max-w-[38rem] flex-col overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-[0_12px_40px_-8px_rgba(15,23,42,0.35)] animate-in fade-in-0 zoom-in-[0.98] duration-100 dark:shadow-[0_12px_40px_-8px_rgba(0,0,0,0.7)]"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onClose(false);
        }}
        // A click anywhere in it but the field keeps the focus in the field (a click elsewhere closes it).
        onMouseDown={(event) => {
          if (event.target !== inputRef.current) event.preventDefault();
        }}
      >
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={list.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={list.length ? `${listId}-${active}` : undefined}
            aria-label="Go to file"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search files by name (add :12 to go to a line)"
            spellCheck={false}
            autoComplete="off"
            className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-muted-foreground pointer-coarse:text-base"
          />
          {loading && files.files && <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" aria-label="Reading the branch's files" />}
          <kbd className="hidden shrink-0 rounded bg-muted px-1.5 font-sans text-[10.5px] font-medium text-muted-foreground sm:block">{shortcut}</kbd>
        </div>
        <div ref={listRef} id={listId} role="listbox" aria-label="Files" className="max-h-[min(26rem,55vh)] overflow-y-auto overscroll-contain py-1 empty:hidden">
          {list.map((item, index) => (
            <div
              key={item.kind === "file" ? item.path : "line"}
              id={`${listId}-${index}`}
              data-index={index}
              role="option"
              aria-selected={index === active}
              onMouseMove={() => index !== active && setActive(index)}
              // The field keeps the focus: a click chooses without closing first.
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => choose(index, event.metaKey || event.ctrlKey)}
              className={cn(
                "flex h-[26px] cursor-pointer items-center gap-2 px-3 text-[13px] pointer-coarse:h-9",
                index === active ? "bg-foreground/[0.08] text-foreground dark:bg-foreground/[0.12]" : "text-foreground/90",
              )}
            >
              {item.kind === "line" ? (
                <>
                  <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">
                    Go to line {item.line.toLocaleString()}
                    {item.column ? `, column ${item.column.toLocaleString()}` : ""}
                  </span>
                  {currentPath && <span className="min-w-0 truncate text-[12px] text-muted-foreground">{codeFileName(currentPath)}</span>}
                </>
              ) : (
                <>
                  <FileTypeIcon name={item.label} />
                  <span className="shrink-0 truncate">
                    <Highlighted text={item.label} matches={item.labelMatches} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
                    <Highlighted text={item.description} matches={item.descriptionMatches} />
                  </span>
                  {item.group && <span className="shrink-0 pl-2 text-[11px] text-muted-foreground">{item.group}</span>}
                </>
              )}
            </div>
          ))}
        </div>
        {note}
        {(files.truncated || total > SHOWN) && !note && (
          <div className="border-t border-border px-3 py-1.5 text-[11.5px] text-muted-foreground">
            {total > SHOWN ? `The best ${SHOWN.toLocaleString()} of ${total.toLocaleString()} matches. Type more to narrow them.` : ""}
            {files.truncated ? `${total > SHOWN ? " " : ""}Only the branch's first ${(files.files?.length ?? 0).toLocaleString()} files are listed.` : ""}
          </div>
        )}
      </div>
    </div>
  );
}
