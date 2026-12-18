/**
 * The Git panel's bars (repository-diff-panel.tsx). At its top, one bar over Compare and History alike: where you are,
 * the view (Compare or History) and, in Compare, the branch it compares with and its tab (Files changed, Commits,
 * Working tree, each with its count) and, where the bar has room, what the tab changes; then Refresh. Beside a chat the
 * view has a head of its own, with Expand and Close (`BranchViewPanel`, a team's `TeamBranchViewPanel`): there the view
 * and the branch stand in the head in place of the view's name and Refresh before Expand (`head`, as Code's toolbar
 * does, panel-head.tsx), and only Compare's tabs stay in a bar under it. A commit opened in the place of Compare's list
 * (a narrow panel) takes the tabs' place too: its own header leads back to them (`commitInPlace`).
 *
 * At its bottom, what to do with what the view shows: under History and Commits the branch against its remote with Pull
 * and Push (`RepositoryRemoteBar`); under Files changed the uncommitted changes with Commit… (`RepositoryCommitBar`);
 * under Working tree its commit form.
 */
import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, ChevronDown, GitBranch, GitCommitHorizontal, GitCompareArrows, History, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { CHAT_HEADER_STALE_SNAPSHOT_REASON } from "./chat-header-repository-state";
import { PANEL_HEAD_BUTTON, type PanelHeadSlots } from "./panel-head";
import { LineCounts } from "./repository-changed-files";
import type { BranchChoice, RepositoryComparePayload } from "./repository-source";

export type RepositoryView = "compare" | "history";
export type RepositoryCompareTab = "files" | "commits" | "worktree";
type Changes = { filesChanged: number; additions: number; deletions: number };
type Compared = Pick<RepositoryComparePayload, "filesChanged" | "additions" | "deletions" | "ahead" | "behind" | "mergeBase">;

function plural(count: number, one: string, many = `${one}s`) {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

/** The segmented controls (the views, Compare's tabs) and their buttons: a phone's 44 px, a pointer's 28 px; in a panel's
 * head 28 px, as its other buttons are. A control wider than its line (Compare's tabs on the narrowest phones) wraps
 * its buttons. */
const SEGMENTS = "flex min-w-0 flex-wrap items-center rounded-md bg-muted p-0.5";
const SEGMENT =
  "inline-flex items-center justify-center gap-1.5 rounded px-2.5 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const SEGMENT_HEIGHT = "h-11 md:h-7";
const SEGMENT_ON = "bg-background text-foreground shadow-xs";
/** A line of facts in the bar: muted, one line. */
const FACTS = "flex min-w-0 shrink-0 items-center gap-x-1.5 whitespace-nowrap text-xs text-muted-foreground";

const VIEWS = [
  ["compare", "Compare", GitCompareArrows],
  ["history", "History", History],
] as const;

/**
 * Why a disabled button of the toolbar (Pull, Push) can't be used, where a reader finds it. Button's `disabled` takes
 * the pointer from the button, so a pointer resting on it would show nothing of its title: the reason is the title of
 * what holds it, which a pointer resting on it shows, and with `explain` a click or a tap on it (a phone has no
 * tooltips) says it in a toast titled so.
 */
export function UnavailableReason({ reason, explain, children }: { reason: string | null; explain?: string; children: ReactNode }) {
  if (!reason) return <>{children}</>;
  return (
    <span
      className="inline-flex shrink-0 cursor-not-allowed"
      title={reason}
      onClick={explain ? () => toast.info(explain, reason) : undefined}
    >
      {children}
    </span>
  );
}

/** Chooses the branch to compare with: searchable, the project's main branch first. */
function BranchPicker({
  value,
  choices,
  loading,
  title,
  inHead,
  onChange,
}: {
  value: string | null;
  choices: BranchChoice[];
  loading: boolean;
  title?: string;
  /** In a panel's head: as tall as its other buttons on every device. */
  inHead: boolean;
  onChange: (branch: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const filtered = choices.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Compare with: ${value ?? "choose a branch"}`}
          title={title}
          className={cn("min-w-0 max-w-56 justify-start gap-1.5 px-2 font-mono text-xs", inHead ? "h-8" : "h-11 md:h-8")}
        >
          <GitBranch
            className={cn("size-3.5 shrink-0 text-muted-foreground", inHead && "@max-[300px]/git-head:hidden")}
            aria-hidden="true"
          />
          <span className={cn("truncate", !value && "font-sans text-muted-foreground")}>{value ?? "Choose a branch"}</span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        aria-label="Choose a branch to compare with"
        className="flex max-h-[var(--radix-popover-content-available-height)] w-[min(26rem,calc(100vw-1.5rem))] flex-col overflow-hidden p-0"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          search.current?.focus();
        }}
      >
        <Command shouldFilter={false} className="min-h-0">
          <CommandInput ref={search} aria-label="Search branches" placeholder="Search branches…" value={query} onValueChange={setQuery} />
          <CommandList aria-label="Branches" className="min-h-0 max-h-72">
            <CommandEmpty>
              {loading ? "Loading branches…" : choices.length ? "No branches match your search." : "No other branches."}
            </CommandEmpty>
            <CommandGroup>
              {filtered.map(({ name }) => (
                <CommandItem
                  key={name}
                  value={name}
                  onSelect={() => {
                    onChange(name);
                    setOpen(false);
                  }}
                  className="min-h-11 gap-2 py-2 font-mono text-xs"
                >
                  <GitBranch className="size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1 break-all">{name}</span>
                  {name === value ? (
                    <>
                      <span className="sr-only">Selected</span>
                      <Check className="size-4 shrink-0" aria-hidden="true" />
                    </>
                  ) : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** What the comparison has found: nothing on the branch that the other lacks. */
export function comparisonIsEmpty(compared: Pick<Compared, "ahead" | "filesChanged">) {
  return compared.ahead === 0 && compared.filesChanged === 0;
}

/**
 * What the chosen tab changes, where the bar has room for it (and in its tabs' titles where it hasn't): the uncommitted
 * lines, or the branch's lines since it left the branch it is compared with, and how far behind that branch it is.
 */
function CompareFacts({
  branchName,
  base,
  tab,
  compared,
  uncommitted,
}: {
  branchName: string;
  base: string | null;
  tab: RepositoryCompareTab;
  compared?: Compared;
  uncommitted?: Changes;
}) {
  if (tab === "worktree")
    return uncommitted && uncommitted.filesChanged > 0 ? (
      <p className={cn(FACTS, "hidden @min-[1200px]:flex")}>
        <LineCounts additions={uncommitted.additions} deletions={uncommitted.deletions} />
        <span>uncommitted</span>
      </p>
    ) : null;
  if (!compared || !base || comparisonIsEmpty(compared)) return null;
  return (
    <p
      className={cn(FACTS, "hidden @min-[1200px]:flex")}
      title={
        compared.mergeBase
          ? `The changes on ${branchName} since it diverged from ${base} at ${compared.mergeBase}`
          : `${branchName} and ${base} share no history: the files compare their heads`
      }
    >
      <LineCounts additions={compared.additions} deletions={compared.deletions} />
      <span>{compared.mergeBase ? `since ${compared.mergeBase.slice(0, 7)}` : "no shared history"}</span>
      {compared.behind > 0 ? (
        <>
          <span aria-hidden="true">·</span>
          <span>{compared.behind.toLocaleString()} behind</span>
        </>
      ) : null}
    </p>
  );
}

/** How far apart the branch and the one it is compared with are, in words: the picker's and the tabs' titles. */
function distanceWords(base: string, compared: Compared | undefined) {
  return compared ? `${plural(compared.ahead, "commit")} ahead of ${base}, ${plural(compared.behind, "commit")} behind it` : null;
}

/** What the header's Git button marks with its grey dot, as the Branches page says it: the synced changes were read
 * from an older snapshot. In the panel's bottom bar. */
export function StaleNote() {
  return (
    <span className={FACTS} title={`${CHAT_HEADER_STALE_SNAPSHOT_REASON}.`}>
      <AlertCircle className="size-3.5" aria-hidden="true" />
      <span aria-hidden="true">Stale</span>
      <span className="sr-only">{CHAT_HEADER_STALE_SNAPSHOT_REASON}.</span>
    </span>
  );
}

export function RepositoryToolbar({
  branchName,
  view,
  onViewChange,
  compare,
  uncommitted,
  refreshing,
  onRefresh,
  head,
}: {
  branchName: string;
  view: RepositoryView;
  /** Opens a view; the open view again shows its list instead of a commit. */
  onViewChange: (view: RepositoryView) => void;
  /** Compare's branch to compare with and its tab, with what the comparison counted once read. */
  compare: {
    base: string | null;
    choices: BranchChoice[];
    choicesLoaded: boolean;
    onBaseChange: (branch: string) => void;
    tab: RepositoryCompareTab;
    onTabChange: (tab: RepositoryCompareTab) => void;
    compared?: Compared;
    /** A commit stands in the place of Compare's list (a panel too narrow to show it beside): the commit's header,
     * whose back button returns to the list, is the bar under the toolbar, and the tabs give way to it. */
    commitInPlace: boolean;
  };
  /** The uncommitted changes, once read: Working tree's count and lines. */
  uncommitted?: Changes;
  refreshing: boolean;
  onRefresh: () => void;
  /** The head of the panel beside a chat: the view and the branch it compares with stand in its title, Refresh among
   * its actions (null until it is laid out); none on the Git page, whose bar holds them. */
  head?: PanelHeadSlots | null;
}) {
  const { base, tab, compared } = compare;
  const distance = base ? distanceWords(base, compared) : null;
  const count = (value: number | undefined) => (value === undefined ? "" : ` (${value.toLocaleString()})`);
  const inHead = head !== undefined;
  // Where you are: the view, and the branch Compare compares with. In a narrow head, the views without their icons and
  // the picker without "with".
  const narrow = inHead ? "@max-[300px]/git-head:hidden" : undefined;
  const where = (
    <>
      <div className={cn(SEGMENTS, inHead && "shrink-0 flex-nowrap")} role="group" aria-label="Git view">
        {VIEWS.map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => onViewChange(value)}
            className={cn(SEGMENT, inHead ? "h-7" : SEGMENT_HEIGHT, "px-2", view === value && SEGMENT_ON)}
          >
            <Icon className={cn("size-3.5", narrow)} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      {view === "compare" ? (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn("shrink-0 text-xs text-muted-foreground", narrow)}>with</span>
          <BranchPicker
            value={base}
            choices={compare.choices}
            loading={!compare.choicesLoaded}
            title={distance ?? undefined}
            inHead={inHead}
            onChange={compare.onBaseChange}
          />
        </span>
      ) : null}
    </>
  );
  const refresh = (
    <Button
      type="button"
      variant="ghost"
      size={inHead ? "icon" : "icon-sm"}
      className={inHead ? PANEL_HEAD_BUTTON : "size-11 shrink-0 md:size-8"}
      onClick={onRefresh}
      disabled={refreshing}
      title="Refresh"
    >
      <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} aria-hidden="true" />
      <span className="sr-only">Refresh Git data</span>
    </Button>
  );
  const tabs =
    view === "compare" && !compare.commitInPlace ? (
      <>
        <div className={SEGMENTS} role="group" aria-label="Comparison view">
          {(
            [
              [
                "files",
                `Files changed${count(compared?.filesChanged)}`,
                base ? `The files ${branchName} changed since it diverged from ${base}` : undefined,
              ],
              [
                "commits",
                `Commits${count(compared?.ahead)}`,
                base ? `The commits on ${branchName} that ${base} lacks${distance ? ` (${distance})` : ""}` : undefined,
              ],
              ["worktree", `Working tree${count(uncommitted?.filesChanged)}`, `The changes on ${branchName} not committed yet`],
            ] as const
          ).map(([value, text, title]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              onClick={() => compare.onTabChange(value)}
              title={title}
              className={cn(SEGMENT, SEGMENT_HEIGHT, tab === value && SEGMENT_ON)}
            >
              {text}
            </button>
          ))}
        </div>
        <CompareFacts branchName={branchName} base={base} tab={tab} compared={compared} uncommitted={uncommitted} />
      </>
    ) : null;
  if (inHead)
    return (
      <>
        {head?.title
          ? createPortal(<div className="@container/git-head flex min-w-0 flex-1 items-center gap-2">{where}</div>, head.title)
          : null}
        {head?.actions ? createPortal(refresh, head.actions) : null}
        {/* Under the head, Compare's tabs; History, and a commit in the place of Compare's list, have none. */}
        {tabs ? <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2">{tabs}</div> : null}
      </>
    );
  return (
    // One row where it fits: where you are, Compare's tabs, Refresh at the end. Narrower, Refresh stays at the end of
    // the first row, beside where you are, and the tabs take the next row whole.
    <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-border px-3 py-2 @min-[720px]:grid-cols-[auto_minmax(0,1fr)_auto]">
      <div className="flex min-w-0 flex-wrap items-center gap-2">{where}</div>
      {tabs ? (
        <div className="col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-2 @min-[720px]:col-span-1 @min-[720px]:col-start-2 @min-[720px]:row-start-1">
          {tabs}
        </div>
      ) : null}
      <div className="col-start-2 row-start-1 flex self-start @min-[720px]:col-start-3">{refresh}</div>
    </div>
  );
}

/** The panel's bottom bar: a line of its own under the view, with the notes of what runs over it. */
export function RepositoryBottomBar({ notes, children }: { notes?: ReactNode; children: ReactNode }) {
  return (
    <div className="shrink-0 space-y-2 border-t border-border bg-background px-3 py-2">
      {notes}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">{children}</div>
    </div>
  );
}

/**
 * Under History and Compare's Commits: the branch against its remote (which opens History's list), then Pull and Push,
 * the owner's on a branch that isn't archived. Where the two don't fit one line, the words take the line above the
 * buttons rather than being cut.
 */
export function RepositoryRemoteBar({
  remote,
  stale,
  onShowHistory,
  actions,
  notes,
}: {
  /** The branch against its remote, in words; null while unknown. */
  remote: string | null;
  stale: boolean;
  onShowHistory: () => void;
  /** Pull and Push: none where the branch is read-only. */
  actions?: ReactNode;
  notes?: ReactNode;
}) {
  if (!remote && !stale && !actions && !notes) return null;
  return (
    <RepositoryBottomBar notes={notes}>
      <div className="flex min-w-0 items-center gap-2">
        {stale ? <StaleNote /> : null}
        {remote ? (
          <button
            type="button"
            onClick={onShowHistory}
            className="min-w-0 truncate rounded text-left text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={`${remote}. Open commit history`}
          >
            {remote}
          </button>
        ) : null}
      </div>
      {actions ? <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div> : null}
    </RepositoryBottomBar>
  );
}

/**
 * Under Compare's Files changed: the uncommitted changes and Commit…, which opens Working tree with its commit form,
 * the message to write first. Unavailable while there is nothing to commit.
 */
export function RepositoryCommitBar({
  uncommitted,
  stale,
  onCommit,
  notes,
}: {
  uncommitted?: Changes;
  stale: boolean;
  onCommit: () => void;
  notes?: ReactNode;
}) {
  const files = uncommitted?.filesChanged ?? 0;
  const reason = !uncommitted
    ? "Reading the uncommitted changes…"
    : files === 0
      ? "Nothing to commit: the working tree has no changes."
      : null;
  return (
    <RepositoryBottomBar notes={notes}>
      <div className="flex min-w-0 items-center gap-2">
        {stale ? <StaleNote /> : null}
        {uncommitted ? (
          files > 0 ? (
            <span className={FACTS}>
              <span className="font-medium text-foreground">{plural(files, "file")}</span>
              <LineCounts additions={uncommitted.additions} deletions={uncommitted.deletions} />
              <span>uncommitted</span>
            </span>
          ) : (
            <span className={FACTS}>No uncommitted changes</span>
          )
        ) : null}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <UnavailableReason reason={reason} explain="Nothing to commit">
          <Button
            type="button"
            size="sm"
            className="h-11 md:h-8"
            onClick={onCommit}
            disabled={Boolean(reason)}
            title={reason ?? "Write the commit message in Working tree, beside the uncommitted changes"}
          >
            <GitCommitHorizontal className="size-4" aria-hidden="true" />
            Commit…
          </Button>
        </UnavailableReason>
      </div>
    </RepositoryBottomBar>
  );
}
