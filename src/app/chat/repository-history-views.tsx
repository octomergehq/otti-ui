/**
 * The Git page's committed history: the History drawn as a merge
 * graph like the landing page's `git log --graph` panel, one commit's
 * changes, and the branch compared with another branch, beside its working
 * tree's uncommitted changes. Each reads its branch through a
 * `RepositorySource` (repository-source.ts): the owner's project, or a team's
 * read of a shared session's branch. The
 * panel's toolbar (repository-toolbar.tsx) chooses the view, and Compare's
 * branch and tab: the views here are what shows under it.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Cloud, CloudOff, GitBranch, GitCommitHorizontal, GitMerge, Loader2, X } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { LoadingBar } from "@/components/ui/loading-bar";
import { cn } from "@/lib/utils";
import { useElementWidth } from "@/platform-hooks/use-element-width";
import { layoutRepositoryGraph, type RepositoryGraphRow } from "./repository-graph";
import { changedFileLabel, firstChangedFile, LineCounts, RepositoryChangedFiles } from "./repository-changed-files";
import { RepositoryDiffModeToggle } from "./repository-diff-mode";
import { RepositoryFileDiff, repositoryDiffText } from "./repository-file-diff";
import {
  repositoryReads,
  repositorySourceKey,
  type RepositoryCommitPayload,
  type RepositoryComparePayload,
  type RepositoryHistoryPayload,
  type RepositorySource,
} from "./repository-source";
import { comparisonIsEmpty, type RepositoryCompareTab } from "./repository-toolbar";

type RevisionChanges = Pick<RepositoryCommitPayload, "files" | "filesChanged" | "additions" | "deletions" | "filesTruncated">;
type GraphCommit = RepositoryComparePayload["commits"][number] & { status?: RepositoryHistoryPayload["commits"][number]["status"] };

/** Lane colors: 0 is the branch's own line, as main's on the landing page. */
const LANE_STYLES = [
  { line: "stroke-slate-400 dark:stroke-slate-500", dot: "fill-slate-500 dark:fill-slate-400", ring: "stroke-slate-600 dark:stroke-slate-300", pill: "border-border bg-muted/60 text-foreground" },
  { line: "stroke-violet-500", dot: "fill-violet-500", ring: "stroke-violet-600 dark:stroke-violet-400", pill: "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300" },
  { line: "stroke-cyan-600 dark:stroke-cyan-400", dot: "fill-cyan-600 dark:fill-cyan-400", ring: "stroke-cyan-700 dark:stroke-cyan-300", pill: "border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300" },
  { line: "stroke-amber-500", dot: "fill-amber-500", ring: "stroke-amber-600 dark:stroke-amber-400", pill: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  { line: "stroke-emerald-500", dot: "fill-emerald-500", ring: "stroke-emerald-600 dark:stroke-emerald-400", pill: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  { line: "stroke-rose-500", dot: "fill-rose-500", ring: "stroke-rose-600 dark:stroke-rose-400", pill: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300" },
  { line: "stroke-sky-500", dot: "fill-sky-500", ring: "stroke-sky-600 dark:stroke-sky-400", pill: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  { line: "stroke-fuchsia-500", dot: "fill-fuchsia-500", ring: "stroke-fuchsia-600 dark:stroke-fuchsia-400", pill: "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300" },
  { line: "stroke-lime-600 dark:stroke-lime-500", dot: "fill-lime-600 dark:fill-lime-500", ring: "stroke-lime-700 dark:stroke-lime-400", pill: "border-lime-500/40 bg-lime-500/10 text-lime-700 dark:text-lime-300" },
] as const;
const laneStyle = (color: number) => LANE_STYLES[color % LANE_STYLES.length]!;

/** Each row's height; the graph's lines run from its top edge to its bottom edge. */
const ROW_HEIGHT = 52;
/** The first lane's centre, and room right of the last. */
const GRAPH_PADDING = 12;
const LANE_GAP = { max: 18, min: 9 };

export function shortHash(hash: string) {
  return hash.slice(0, 7);
}

function formatCommitTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  const now = new Date();
  const options: Intl.DateTimeFormatOptions =
    date.toDateString() === now.toDateString()
      ? { hour: "numeric", minute: "2-digit" }
      : date.getFullYear() === now.getFullYear()
        ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
        : { year: "numeric", month: "short", day: "numeric" };
  return new Intl.DateTimeFormat(undefined, options).format(date);
}

function formatFullTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function plural(count: number, one: string, many = `${one}s`) {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

function curve(x1: number, y1: number, x2: number, y2: number) {
  if (x1 === x2) return `M${x1} ${y1}V${y2}`;
  const middle = (y1 + y2) / 2;
  return `M${x1} ${y1}C${x1} ${middle} ${x2} ${middle} ${x2} ${y2}`;
}

/** One row of the graph: the lines through it and the commit's node. */
function GraphLanes({ row, lanes, gap }: { row: RepositoryGraphRow; lanes: number; gap: number }) {
  const x = (lane: number) => GRAPH_PADDING + lane * gap;
  const middle = ROW_HEIGHT / 2;
  const width = GRAPH_PADDING * 2 + Math.max(0, lanes - 1) * gap;
  const node = laneStyle(row.color);
  return (
    <svg width={width} height={ROW_HEIGHT} viewBox={`0 0 ${width} ${ROW_HEIGHT}`} className="shrink-0 overflow-visible" aria-hidden="true">
      {row.lines.map((line, index) => {
        const [y1, y2] = line.kind === "pass" ? [0, ROW_HEIGHT] : line.kind === "in" ? [0, middle] : [middle, ROW_HEIGHT];
        return (
          <path
            key={index}
            d={curve(x(line.from), y1, x(line.to), y2)}
            className={cn("fill-none", laneStyle(line.color).line)}
            strokeWidth={2}
            strokeLinecap="round"
          />
        );
      })}
      {row.merge ? (
        <circle cx={x(row.lane)} cy={middle} r={5} className={cn("fill-background", node.ring)} strokeWidth={2} />
      ) : (
        <circle cx={x(row.lane)} cy={middle} r={4.5} className={cn("stroke-background", node.dot)} strokeWidth={2} />
      )}
    </svg>
  );
}

function RefPill({ className, title, children }: { className: string; title?: string; children: ReactNode }) {
  return (
    <span
      title={title}
      className={cn("inline-flex max-w-44 shrink-0 items-center gap-1 truncate rounded-full border px-2 py-0.5 font-mono text-[11px] leading-4", className)}
    >
      {children}
    </span>
  );
}

/** Branch heads and the remote's head at a commit, as `git log --decorate` shows them. */
function CommitRefs({ commit, color, branchName, remote }: { commit: GraphCommit; color: number; branchName: string; remote?: { head: string | null; mappedBranch: string } | null }) {
  const own = commit.branches.includes(branchName);
  const others = commit.branches.filter((name) => name !== branchName);
  const shown = others.slice(0, own ? 1 : 2);
  const hidden = others.slice(shown.length);
  const remoteHere = Boolean(remote?.head && remote.head === commit.hash);
  return (
    <span className="hidden min-w-0 items-center gap-1.5 @min-[640px]:flex">
      {own ? (
        <RefPill className="border-primary/40 bg-primary/10 text-primary" title={`${branchName} is here`}>
          <GitBranch className="size-3 shrink-0" aria-hidden="true" />
          <span className="sr-only">branch</span>
          <span className="truncate">{branchName}</span>
        </RefPill>
      ) : null}
      {remoteHere ? (
        <RefPill className={LANE_STYLES[6].pill} title={`The remote's ${remote!.mappedBranch} is here`}>
          <Cloud className="size-3 shrink-0" aria-hidden="true" />
          <span className="sr-only">remote</span>
          <span className="truncate">{remote!.mappedBranch}</span>
        </RefPill>
      ) : null}
      {shown.map((name) => (
        <RefPill key={name} className={laneStyle(color).pill} title={`${name} is here`}>
          <span className="sr-only">branch</span>
          <span className="truncate">{name}</span>
        </RefPill>
      ))}
      {hidden.length ? (
        <RefPill className="border-border bg-muted/60 text-muted-foreground" title={hidden.join("\n")}>
          +{hidden.length}
          <span className="sr-only">{hidden.length === 1 ? "branch" : "branches"}</span>
        </RefPill>
      ) : null}
    </span>
  );
}

/**
 * Scrolls `row` into view inside its list's own scrolling box only
 * (RememberedScroll). `scrollIntoView` and a focus that scrolls also move
 * the page, which scrolled the chat away under its sticky Synced changes
 * panel.
 */
function revealInList(row: HTMLElement) {
  const box = row.closest<HTMLElement>("[data-commit-scroller]");
  if (!box) return;
  const rowBounds = row.getBoundingClientRect();
  const bounds = box.getBoundingClientRect();
  if (rowBounds.top < bounds.top) box.scrollTop -= bounds.top - rowBounds.top;
  else if (rowBounds.bottom > bounds.bottom) box.scrollTop += rowBounds.bottom - bounds.bottom;
}

/**
 * Commits as a merge graph, newest first: one row each, with the lines of
 * the branches beside it (repository-graph.ts). Choosing a row opens the
 * commit.
 */
export function RepositoryCommitGraph({
  commits,
  branchName,
  remote,
  label,
  selectedHash,
  onOpenCommit,
}: {
  commits: GraphCommit[];
  branchName: string;
  remote?: { head: string | null; mappedBranch: string } | null;
  label: string;
  /** The commit open beside the list: marked, kept in view, and the arrow keys open the next one. */
  selectedHash?: string;
  onOpenCommit: (hash: string) => void;
}) {
  const layout = useMemo(() => layoutRepositoryGraph(commits), [commits]);
  const [listRef, width] = useElementWidth<HTMLOListElement>();
  // The graph takes at most about a third of the row; lanes close up to fit.
  const room = Math.max(GRAPH_PADDING * 3, (width || 960) * 0.32 - GRAPH_PADDING * 2);
  const gap = layout.lanes > 1 ? Math.max(LANE_GAP.min, Math.min(LANE_GAP.max, Math.floor(room / (layout.lanes - 1)))) : LANE_GAP.max;
  useEffect(() => {
    const row = selectedHash ? listRef.current?.querySelector<HTMLElement>(`[data-commit="${selectedHash}"]`) : null;
    if (row) revealInList(row);
  }, [selectedHash, listRef]);
  /** Up and down move between the rows; with a commit open beside the list, they open the commit moved to. */
  const moveWithKeys = (event: KeyboardEvent<HTMLOListElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const rows = [...(listRef.current?.querySelectorAll<HTMLButtonElement>("button[data-commit]") ?? [])];
    const at = rows.indexOf(event.target as HTMLButtonElement);
    const next = at < 0 ? undefined : rows[at + (event.key === "ArrowDown" ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
    revealInList(next);
    if (selectedHash) onOpenCommit(next.dataset.commit!);
  };
  return (
    <ol ref={listRef} aria-label={label} className="py-1.5" onKeyDown={moveWithKeys}>
      {commits.map((commit, index) => {
        const row = layout.rows[index]!;
        const selected = commit.hash === selectedHash;
        return (
          <li key={commit.hash}>
            <button
              type="button"
              data-commit={commit.hash}
              aria-current={selected ? "true" : undefined}
              onClick={() => onOpenCommit(commit.hash)}
              title={`Show the changes of ${shortHash(commit.hash)}`}
              style={{ height: ROW_HEIGHT }}
              className={cn(
                "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 pr-3 pl-1 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                selected && "bg-muted shadow-[inset_2px_0_0_var(--color-primary)] hover:bg-muted focus-visible:bg-muted",
              )}
            >
              <GraphLanes row={row} lanes={layout.lanes} gap={gap} />
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-medium leading-5">{commit.subject || "Untitled commit"}</span>
                <span className="flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
                  <span className="min-w-0 truncate" title={commit.authorEmail}>
                    {commit.authorName || commit.authorEmail || "Unknown author"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <time className="shrink-0" dateTime={commit.committedAt} title={formatFullTime(commit.committedAt)}>
                    {formatCommitTime(commit.committedAt)}
                  </time>
                  <span aria-hidden="true">·</span>
                  <code className="shrink-0 font-mono text-[11px]">{shortHash(commit.hash)}</code>
                </span>
              </span>
              <span className="flex min-w-0 items-center gap-1.5">
                <CommitRefs commit={commit} color={row.color} branchName={branchName} remote={remote} />
                {commit.status === "unpushed" ? (
                  <span
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                    title="Not pushed to the remote"
                  >
                    <CloudOff className="size-3" aria-hidden="true" />
                    <span className="hidden @min-[640px]:inline">Not pushed</span>
                    <span className="sr-only @min-[640px]:hidden">Not pushed</span>
                  </span>
                ) : null}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function remoteSummary(remote: { exists: boolean | null; ahead: number | null; behind: number | null; mappedBranch: string; error: string | null }): string {
  if (remote.error) return `Remote status unavailable: ${remote.error}`;
  if (remote.exists === false) return `${remote.mappedBranch} has not been pushed to the remote`;
  if (remote.exists === null) return "No remote branch is configured";
  const { ahead, behind } = remote;
  if (ahead === null || behind === null) return "Remote status unknown";
  if (ahead === 0 && behind === 0) return `Up to date with ${remote.mappedBranch}`;
  return `${ahead} ahead · ${behind} behind ${remote.mappedBranch}`;
}

function Status({ children, error }: { children: ReactNode; error?: boolean }) {
  return (
    <div
      role={error ? "alert" : "status"}
      className={cn("flex min-h-48 flex-1 items-center justify-center gap-2 px-6 text-center text-sm", error ? "text-destructive" : "text-muted-foreground")}
    >
      {error ? null : <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />}
      {children}
    </div>
  );
}

/** A scrolling list that is back where it was when a commit opened from it closes. */
function RememberedScroll({ memory, children }: { memory?: { current: number }; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroller.current && memory) scroller.current.scrollTop = memory.current;
  }, [memory]);
  return (
    <div
      ref={scroller}
      data-commit-scroller=""
      onScroll={(event) => {
        if (memory) memory.current = event.currentTarget.scrollTop;
      }}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      {children}
    </div>
  );
}

/** Panel width from which a commit opens beside its list instead of in its place. */
export const COMMIT_BESIDE_WIDTH = 1100;

/**
 * A commit list (History, Compare) and the commit opened from it: side by
 * side when the panel is wide enough (`side`), the list keeping its scroll
 * and marking the commit; otherwise the commit in the list's place. Each
 * side is a container of its own, so each lays out by its own width.
 */
export function RepositoryListWithCommit({ side, commit, children }: { side: boolean; commit: ReactNode; children: ReactNode }) {
  const open = Boolean(commit);
  return (
    <div className="flex flex-1 @min-[640px]:min-h-0">
      {!open || side ? (
        // Paint containment: as a narrow container beside the commit, Chrome
        // otherwise counts the whole list's height into the page's, and the
        // chat (which follows its page's bottom) scrolled away under its
        // sticky Synced changes panel.
        <div className={cn("@container flex min-h-0 min-w-0 flex-col [contain:paint]", open ? "w-[clamp(20rem,34%,32rem)] shrink-0 border-r border-border" : "flex-1")}>
          {children}
        </div>
      ) : null}
      {open ? <div className="@container flex min-h-0 min-w-0 flex-1 flex-col">{commit}</div> : null}
    </div>
  );
}

/** The branch's newest commits as a merge graph, under the panel's toolbar, which says the branch against its remote. */
export function RepositoryHistoryView({
  branchName,
  history,
  loading,
  error,
  loadingMore,
  scrollMemory,
  selectedHash,
  onShowMore,
  onOpenCommit,
}: {
  branchName: string;
  history: RepositoryHistoryPayload | undefined;
  loading: boolean;
  error: string | null;
  loadingMore: boolean;
  scrollMemory?: { current: number };
  /** The commit open beside the list. */
  selectedHash?: string;
  onShowMore: () => void;
  onOpenCommit: (hash: string) => void;
}) {
  if (error && !history) return <Status error>{error}</Status>;
  if (loading || !history) return <Status>Loading commit history…</Status>;
  return (
    <div className="flex min-h-80 flex-1 flex-col bg-background @min-[640px]:min-h-0">
      <RememberedScroll memory={scrollMemory}>
        {history.commits.length === 0 ? (
          <div className="flex min-h-48 items-center justify-center px-6 text-center text-sm text-muted-foreground">No commits yet.</div>
        ) : (
          <div className="mx-auto w-full max-w-5xl">
            <RepositoryCommitGraph
              commits={history.commits}
              branchName={branchName}
              remote={history.remote}
              label={`Commit history for ${branchName}`}
              selectedHash={selectedHash}
              onOpenCommit={onOpenCommit}
            />
          </div>
        )}
        {error ? (
          <p role="alert" className="border-t border-border px-4 py-3 text-center text-xs text-destructive">
            {error}
          </p>
        ) : null}
        {history.truncated ? (
          <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <span>Showing the newest {history.commits.length.toLocaleString()} commits.</span>
            {history.maxCommits < 1000 ? (
              <Button type="button" variant="outline" size="sm" className="h-11 md:h-7" onClick={onShowMore} disabled={loadingMore}>
                {loadingMore ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
                Show more
              </Button>
            ) : null}
          </div>
        ) : null}
      </RememberedScroll>
    </div>
  );
}

/**
 * The files `to` changes over `from` (null: a root commit's), with the
 * diff of the chosen one, laid out as the working tree's changes.
 */
function RepositoryRevisionDiff({ source, from, to, changes, empty }: { source: RepositorySource; from: string | null; to: string; changes: RevisionChanges; empty: string }) {
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const firstFile = firstChangedFile(changes.files);
  const file = changes.files.find(({ path }) => path === selectedPath) ?? firstFile;
  const fileQuery = useQuery({
    ...repositoryReads(source).revisionFileDiff({ from, to, path: file?.path, previousPath: file?.previousPath }),
    enabled: Boolean(file && !file.binary),
    // Two commits' files never change.
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    // The file on screen stays while the next one loads (its row shimmers, a bar runs over it).
    placeholderData: keepPreviousData,
  });
  const fileDiff = fileQuery.data;
  const fileError = fileQuery.error ? apiErrorMessage(fileQuery.error, `Could not load the diff for ${file?.path ?? "this file"}`) : null;
  const current = Boolean(fileDiff && file && fileDiff.path === file.path && fileDiff.to === to);
  const isText = (diff: NonNullable<typeof fileDiff>) =>
    (diff.original.kind === "text" || diff.original.kind === "missing") && (diff.modified.kind === "text" || diff.modified.kind === "missing");
  /** The chosen file's diff still loads; the last one shown stays meanwhile, if it is text (and of these commits). */
  const loadingFile = Boolean(file && !file.binary && !fileError && !current);
  const shownDiff = loadingFile && fileDiff && fileDiff.to === to && isText(fileDiff) ? fileDiff : null;
  const textDiff = (diff: NonNullable<typeof fileDiff>, label: string) => (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border bg-muted/30 px-3 py-2 font-mono text-xs text-foreground">
        <span className="min-w-0 basis-full [overflow-wrap:anywhere] @min-[640px]:flex-1 @min-[640px]:basis-auto @min-[640px]:truncate" title={label}>
          {label}
        </span>
        <span className="shrink-0 text-[10px] text-muted-foreground">
          {diff.original.kind === "missing" ? "missing" : `${diff.original.objectType} ${diff.original.mode}`}
          {" → "}
          {diff.modified.kind === "missing" ? "missing" : `${diff.modified.objectType} ${diff.modified.mode}`}
        </span>
        <RepositoryDiffModeToggle />
      </div>
      <RepositoryFileDiff
        path={diff.path}
        original={repositoryDiffText(diff.original)}
        modified={repositoryDiffText(diff.modified)}
        snapshotKey={`${repositorySourceKey(source)}:${from ?? "root"}:${to}`}
        className="min-h-0 flex-1"
      />
    </div>
  );

  if (!file) return <div className="flex min-h-48 flex-1 items-center justify-center px-6 text-center text-sm text-muted-foreground">{empty}</div>;
  return (
    <RepositoryChangedFiles
      files={changes.files}
      filesChanged={changes.filesChanged}
      truncated={changes.filesTruncated}
      selectedPath={file.path}
      loadingPath={loadingFile ? file.path : null}
      shownPath={shownDiff?.path ?? null}
      onSelect={setSelectedPath}
    >
      {file.binary ? (
        <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
          {file.path} is binary and cannot be shown as a diff.
        </div>
      ) : fileError ? (
        <div role="alert" className="flex h-full items-center justify-center px-6 text-center text-sm text-destructive">
          {fileError}
        </div>
      ) : loadingFile || !fileDiff || isText(fileDiff) ? (
        // The chosen file's diff, or while it loads the one on screen before it (the first one: nothing), a bar along
        // its top until the chosen one shows. One editor throughout, which takes the next file in.
        <div className="relative h-full min-h-0 min-w-0" aria-busy={loadingFile || undefined}>
          {current && fileDiff ? textDiff(fileDiff, changedFileLabel(file)) : shownDiff ? textDiff(shownDiff, shownDiff.path) : null}
          {loadingFile && (
            <span role="status" className="sr-only">
              Loading {file.path}…
            </span>
          )}
          <LoadingBar active={loadingFile} label={`Loading ${file.path}`} />
        </div>
      ) : (
        <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
          {fileDiff.original.kind === "oversized" || fileDiff.modified.kind === "oversized"
            ? `${fileDiff.path} is too large to show as a diff (${Math.round(fileDiff.maxBytesPerSide / 1024)} KB per-side limit).`
            : fileDiff.original.kind === "binary" || fileDiff.modified.kind === "binary"
              ? `${fileDiff.path} is binary and cannot be shown as a diff.`
              : `${fileDiff.path} uses a Git object type that cannot be shown as a diff.`}
        </div>
      )}
    </RepositoryChangedFiles>
  );
}

function ChangeTotals({ changes }: { changes: RevisionChanges }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <span className="font-medium text-foreground">{plural(changes.filesChanged, "file")} changed</span>
      <LineCounts additions={changes.additions} deletions={changes.deletions} />
    </span>
  );
}

/** One commit: its message and details, and the files it changes against its first parent. */
export function RepositoryCommitView({
  source,
  hash,
  backLabel,
  variant = "page",
  onBack,
  onOpenCommit,
}: {
  source: RepositorySource;
  hash: string;
  backLabel: string;
  /** `page` replaces the list it was opened from (← back); `pane` sits beside it (✕ closes). */
  variant?: "page" | "pane";
  onBack: () => void;
  onOpenCommit: (hash: string) => void;
}) {
  const { branchName } = source;
  const query = useQuery({
    ...repositoryReads(source).commit(hash),
    // A commit never changes.
    staleTime: Infinity,
    gcTime: 5 * 60_000,
  });
  const detail = query.data;
  const error = query.error ? apiErrorMessage(query.error, `Could not load commit ${shortHash(hash)}`) : null;
  const commit = detail?.commit;
  const body = commit ? commit.message.split("\n").slice(1).join("\n").trim() : "";
  const merge = (commit?.parents.length ?? 0) > 1;
  // This branch's own name first.
  const branches = commit ? [...commit.branches].sort((left, right) => Number(right === branchName) - Number(left === branchName)) : [];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1.5">
        {variant === "pane" ? (
          <span className="flex min-w-0 items-center gap-1.5 px-1 text-xs font-medium text-muted-foreground">
            <GitCommitHorizontal className="size-4 shrink-0" aria-hidden="true" />
            Commit
          </span>
        ) : (
          <Button type="button" variant="ghost" size="sm" className="h-11 shrink-0 gap-1.5 px-2 md:h-8" onClick={onBack}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            {backLabel}
          </Button>
        )}
        <span className="min-w-0 flex-1" />
        <code className="shrink-0 font-mono text-xs text-muted-foreground" title={hash}>
          {shortHash(hash)}
        </code>
        <CopyButton text={hash} title="Copy the commit's full id" variant="ghost" size="icon-xs" className="size-11 shrink-0 md:size-7" />
        {variant === "pane" ? (
          <Button type="button" variant="ghost" size="icon-xs" className="size-11 shrink-0 md:size-7" onClick={onBack} aria-label="Close the commit" title="Close the commit">
            <X className="size-4" aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      {error ? (
        <Status error>{error}</Status>
      ) : !detail || !commit ? (
        <Status>Loading commit {shortHash(hash)}…</Status>
      ) : (
        <>
          <section aria-label={`Commit ${shortHash(hash)}`} className="shrink-0 space-y-2 border-b border-border px-4 py-3">
            <h2 className="flex items-start gap-2 text-sm font-semibold leading-5 [overflow-wrap:anywhere]">
              {merge ? <GitMerge className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : <GitCommitHorizontal className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
              <span>{commit.subject || "Untitled commit"}</span>
            </h2>
            {body ? (
              <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
                {body}
                {commit.messageTruncated ? "\n…" : ""}
              </pre>
            ) : null}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-medium text-foreground" title={commit.authorEmail}>
                {commit.authorName || commit.authorEmail || "Unknown author"}
              </span>
              <span>
                committed <time dateTime={commit.committedAt}>{formatFullTime(commit.committedAt)}</time>
              </span>
              {commit.committerName && commit.committerName !== commit.authorName ? <span>by {commit.committerName}</span> : null}
              <span aria-hidden="true">·</span>
              <span className="inline-flex flex-wrap items-center gap-1">
                {commit.parents.length === 0 ? "No parent: the first commit" : merge ? "Merge of" : "Parent"}
                {commit.parents.map((parent, index) => (
                  <span key={parent} className="inline-flex items-center gap-1">
                    {index > 0 ? <span>and</span> : null}
                    <button
                      type="button"
                      onClick={() => onOpenCommit(parent)}
                      className="rounded font-mono text-[11px] text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      title={`Show commit ${parent}`}
                    >
                      {shortHash(parent)}
                    </button>
                  </span>
                ))}
              </span>
              {branches.length ? (
                <span className="inline-flex min-w-0 flex-wrap items-center gap-1">
                  {branches.slice(0, 3).map((name) => (
                    <RefPill key={name} className={name === branchName ? "border-primary/40 bg-primary/10 text-primary" : LANE_STYLES[0].pill}>
                      <span className="truncate">{name}</span>
                    </RefPill>
                  ))}
                  {branches.length > 3 ? (
                    <RefPill className="border-border bg-muted/60 text-muted-foreground" title={branches.slice(3).join("\n")}>
                      +{branches.length - 3}
                    </RefPill>
                  ) : null}
                </span>
              ) : null}
            </div>
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <ChangeTotals changes={detail} />
              {merge && detail.comparedWith ? <span>· against its first parent {shortHash(detail.comparedWith)}</span> : null}
            </p>
          </section>
          <RepositoryRevisionDiff key={hash} source={source} from={detail.comparedWith} to={commit.hash} changes={detail} empty="This commit changes no files." />
        </>
      )}
    </div>
  );
}

/** The branches to compare with: the project's other branches, its primary branch first, then by latest activity; for
 * a team's reader, the primary branch alone. */
export function useCompareBranchChoices(source: RepositorySource, enabled: boolean) {
  const query = useQuery({ ...repositoryReads(source).compareChoices(), enabled, staleTime: 60_000 });
  const choices = query.data;
  return { choices: choices ?? [], loaded: Boolean(choices), error: query.error ? apiErrorMessage(query.error, "Could not load the project's branches") : null };
}

/** A branch's head and the remote's head of its name as the server last compared them; null while unknown. */
export type StoredBranchHeads = { head: string | null; remoteHead: string | null };
const UNKNOWN_HEADS: StoredBranchHeads = { head: null, remoteHead: null };

/**
 * The project's branch heads as the branch state comparison last read them (`getProjectBranchHeads`). History and
 * Compare are keyed by the heads they show: when one moves, the
 * change feed's `heads` family reads the heads again and the view whose heads moved reads the history again, while a
 * head elsewhere in the project moving reads no history. The views wait for the heads (`settled`); where they can't be
 * read, a view reads without them and follows nothing until they can. A team's reader has the heads of the session's
 * branch and the primary branch, from the reader's facts, which its Git view reads again while it shows.
 */
export function useBranchHeads(source: RepositorySource) {
  const query = useQuery(repositoryReads(source).heads());
  const branches = query.data;
  const settled = !query.isPending;
  const { refetch } = query;
  return useMemo(() => {
    const byName = new Map((branches ?? []).map(({ branchName, head, remoteHead }) => [branchName, { head, remoteHead }]));
    return {
      settled,
      of: (name: string | null | undefined): StoredBranchHeads => (name ? byName.get(name) : undefined) ?? UNKNOWN_HEADS,
      refetch,
    };
  }, [branches, settled, refetch]);
}

/**
 * The branch compared with `base` while Compare shows (`enabled`): the branches to choose from, and the comparison,
 * keyed by the two branches' heads, so that a commit on either reads it again (useBranchHeads). The panel's toolbar
 * counts with it and Compare shows it.
 */
export function useRepositoryComparison(source: RepositorySource, base: string | null, enabled: boolean) {
  const { branchName } = source;
  const branches = useCompareBranchChoices(source, enabled);
  const heads = useBranchHeads(source);
  const query = useQuery({
    ...repositoryReads(source).compare(base, { head: heads.of(branchName).head, baseHead: heads.of(base).head }),
    enabled: enabled && Boolean(base) && heads.settled,
    staleTime: 30_000,
    // The comparison stays shown while a commit's is read; another base's never shows for this one (`compared`).
    placeholderData: keepPreviousData,
  });
  const compared = query.data && query.data.base.branch === base ? query.data : undefined;
  const error = query.error ? apiErrorMessage(query.error, `Could not compare ${branchName} with ${base}`) : null;
  return { branches, compared, error };
}
export type RepositoryComparison = ReturnType<typeof useRepositoryComparison>;

/**
 * The branch compared with another (the primary branch unless chosen), under the panel's toolbar, which chooses the
 * branch and the tab: the commits it has that the other lacks, its changes since the two diverged, and its working
 * tree's uncommitted changes on top of them, which need no other branch: their tab shows even before one is
 * chosen.
 */
export function RepositoryCompareView({
  source,
  base,
  tab,
  comparison,
  workingTree,
  scrollMemory,
  selectedHash,
  onOpenCommit,
}: {
  source: RepositorySource;
  base: string | null;
  tab: RepositoryCompareTab;
  comparison: RepositoryComparison;
  /** The uncommitted changes, with the commit form. */
  workingTree: ReactNode;
  scrollMemory?: { current: number };
  /** The commit open beside the comparison. */
  selectedHash?: string;
  onOpenCommit: (hash: string) => void;
}) {
  const { branchName } = source;
  const { branches, compared, error } = comparison;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {tab === "worktree" ? (
        workingTree
      ) : !base ? (
        <div className="flex min-h-48 flex-1 items-center justify-center px-6 text-center text-sm text-muted-foreground">
          {branches.error ?? `Choose a branch to compare ${branchName} with.`}
        </div>
      ) : error ? (
        <Status error>{error}</Status>
      ) : !compared ? (
        <Status>
          Comparing {branchName} with {base}…
        </Status>
      ) : comparisonIsEmpty(compared) ? (
        <div className="flex min-h-48 flex-1 flex-col items-center justify-center gap-1 px-6 text-center text-sm text-muted-foreground">
          <p className="font-medium text-foreground">
            {base} already has everything on {branchName}.
          </p>
          {compared.behind > 0 ? (
            <p>
              {base} is {plural(compared.behind, "commit")} ahead of {branchName}.
            </p>
          ) : (
            <p>The two branches are at the same commit.</p>
          )}
        </div>
      ) : tab === "files" ? (
        // Keyed by the base alone: a new commit keeps the file chosen, with its new diff.
        <RepositoryRevisionDiff
          key={compared.base.branch}
          source={source}
          from={compared.mergeBase ?? compared.base.head}
          to={compared.head}
          changes={compared}
          empty={`${branchName} changes no files that ${base} lacks.`}
        />
      ) : (
        <RememberedScroll memory={scrollMemory}>
          {compared.commits.length ? (
            <div className="mx-auto w-full max-w-5xl">
              <RepositoryCommitGraph
                commits={compared.commits}
                branchName={branchName}
                label={`Commits on ${branchName} that ${base} lacks`}
                selectedHash={selectedHash}
                onOpenCommit={onOpenCommit}
              />
            </div>
          ) : (
            <div className="flex min-h-48 items-center justify-center px-6 text-center text-sm text-muted-foreground">
              {branchName} has no commits that {base} lacks.
            </div>
          )}
          {compared.commitsTruncated ? (
            <p role="status" className="border-t border-border px-4 py-3 text-center text-xs text-muted-foreground">
              Showing the newest {compared.maxCommits.toLocaleString()} of {plural(compared.ahead, "commit")}.
            </p>
          ) : null}
        </RememberedScroll>
      )}
    </div>
  );
}
