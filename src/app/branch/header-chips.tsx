/**
 * The marks of the branch header: the review, the links and Shared, as chips on
 * wide screens and as items of the header's menu on a phone. The branch's git
 * state is the Git view's button (`branch-views.tsx`).
 */
import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  CloudDownload,
  CloudOff,
  Copy,
  ExternalLink,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestCreate,
  GitPullRequestDraft,
  Link2,
  Loader2,
  Search,
  Users,
  type LucideIcon,
} from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { useRelabelledWorkItems, WorkItemIcon } from "@/app/components/WorkItemLinks";
import { relativeTime } from "@/app/teams/team-ui";
import { cn } from "@/lib/utils";
import { workItemShortLabel, type WorkItem } from "../../../shared/work-items";
import { capitalized, REVIEW_STATE_WORDS, type BranchReviewState, type BranchReviewView } from "./branch-review";
import { plural, type GitException } from "./branch-git";
import { PRODUCT_NAME } from "@/app/product-name";
import { AppLink } from "@/app/teams/team-ui";
import { teamPath } from "../../../shared/teams";

/** A header chip: 24 px, round, 11 px words on 16 px lines: a label that truncates clips to its line,
 * and an 11 px line would cut off its descenders (the g of a GitLab link). */
export const HEADER_CHIP =
  "inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-[11px] font-medium leading-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [&_svg]:size-3.5 [&_svg]:shrink-0";
/** A neutral chip that opens or goes somewhere. */
export const HEADER_CHIP_NEUTRAL = "border-border text-foreground hover:bg-muted/80 data-[state=open]:bg-muted";

const REVIEW_TONES: Record<BranchReviewState | "link" | "none", string> = {
  open: "border-emerald-600/40 text-emerald-700 hover:bg-emerald-500/10 dark:border-emerald-400/40 dark:text-emerald-400",
  draft: "border-border text-muted-foreground hover:bg-muted/80",
  merged: "border-violet-600/40 text-violet-700 hover:bg-violet-500/10 dark:border-violet-400/40 dark:text-violet-400",
  closed: "border-red-600/40 text-red-700 hover:bg-red-500/10 dark:border-red-400/40 dark:text-red-400",
  link: HEADER_CHIP_NEUTRAL,
  none: "border-dashed border-border text-muted-foreground hover:bg-muted/80 hover:text-foreground",
};

/** A state's words in the review's details: the darker shade of its colour, for contrast. */
const REVIEW_STATE_TEXT: Record<BranchReviewState, string> = {
  open: "text-emerald-700 dark:text-emerald-400",
  draft: "text-muted-foreground",
  merged: "text-violet-700 dark:text-violet-400",
  closed: "text-red-700 dark:text-red-400",
};

const REVIEW_ICONS: Record<BranchReviewState, LucideIcon> = { open: GitPullRequest, draft: GitPullRequestDraft, merged: GitMerge, closed: GitPullRequestClosed };

function reviewIcon(review: BranchReviewView): LucideIcon {
  return review.kind === "provider" ? REVIEW_ICONS[review.state] : GitPullRequest;
}

/**
 * Create pull request in the review's "none" case: only where the project's provider can create
 * one. It opens the review with the provider into the primary branch, or finds the open one
 * (`createBranchReviewRequest`); the branch's record is set at once.
 */
export type ReviewCreate = {
  /** The title it starts with: the open chat's name, else the branch's. */
  title: string;
  /** Why it can't be created now (the remote has no branch of this name yet); null when it can. */
  reason: string | null;
  /** Opens the review; answers it as the header draws it. */
  onCreate: (title: string) => Promise<BranchReviewView>;
};

/**
 * What the header knows of a branch without a review: its noun, the git state in sentences (`facts`, the popover's),
 * what of it concerns a review (`reviewFacts`: the branch's own commits against the primary branch, what the phone
 * menu says beside its Git item, which says the rest), and Create pull request where the provider can. `unknown`: why
 * nothing says whether it has one (the project's URL and its repository part): it reads as unknown, not none.
 */
export type NoReview = { noun: string; facts: string[]; reviewFacts: string[]; unknown?: string; create?: ReviewCreate };

/** The review's accessible name: "Pull request #418, open", "Pull request #12, linked by a chat", "No pull request",
 * "Pull request unknown". */
export function reviewLabel(review: BranchReviewView | null, none: NoReview | null): string {
  if (!review) return none?.unknown ? `${capitalized(none.noun)} unknown` : `No ${none?.noun ?? "review"}`;
  const noun = capitalized(review.noun);
  if (review.kind === "provider") return `${noun} ${review.shortLabel}, ${REVIEW_STATE_WORDS[review.state].toLowerCase()}`;
  return `${noun} ${review.shortLabel}, linked by a chat; its state is unknown`;
}

function CopyLinkButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      onClick={() => {
        void navigator.clipboard.writeText(url).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied" : "Copy link"}
    </Button>
  );
}

/** Create pull request's form: its title, editable, and the button; a refusal says why, under it. */
function CreateReviewForm({ noun, create, onCreated }: { noun: string; create: ReviewCreate; onCreated: (review: BranchReviewView) => void }) {
  const [title, setTitle] = useState(create.title);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const blocked = !!create.reason;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending || blocked || !title.trim()) return;
    setPending(true);
    setError(null);
    try {
      onCreated(await create.onCreate(title.trim()));
    } catch (cause) {
      setError(apiErrorMessage(cause, `Could not create the ${noun}`));
    } finally {
      setPending(false);
    }
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-1.5 border-t pt-2">
      <label htmlFor={titleId} className="block text-xs text-muted-foreground">
        Title
      </label>
      <Input id={titleId} value={title} onChange={(event) => setTitle(event.target.value)} disabled={pending || blocked} maxLength={256} className="h-8 text-sm" />
      {create.reason ? <p className="text-xs text-muted-foreground">{create.reason}</p> : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="xs" disabled={pending || blocked || !title.trim()}>
        {pending ? <Loader2 className="animate-spin" /> : <GitPullRequestCreate />}
        Create {noun}
      </Button>
    </form>
  );
}

/** The review's details: who says so, its state, title and target, and the way to it on the host; without one, what is known and Create pull request where the provider can. */
export function ReviewDetails({ review: given, none, branchName }: { review: BranchReviewView | null; none: NoReview | null; branchName?: string }) {
  // A review just created shows at once, before the branch's state brings it.
  const [created, setCreated] = useState<BranchReviewView | null>(null);
  const review = given ?? created;
  if (!review) {
    return (
      <div className="space-y-2 text-sm">
        <p className="flex items-center gap-2 font-medium">
          <GitPullRequestCreate className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          {reviewLabel(null, none)}
        </p>
        {none?.unknown ? <p className="text-muted-foreground">{none.unknown}</p> : null}
        {none?.facts.length ? (
          <ul className="space-y-1 text-muted-foreground">
            {none.facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        ) : null}
        {none?.create ? <CreateReviewForm noun={none.noun} create={none.create} onCreated={setCreated} /> : null}
      </div>
    );
  }
  const Icon = reviewIcon(review);
  const noun = capitalized(review.noun);
  return (
    <div className="space-y-2 text-sm">
      <p className="flex min-w-0 items-center gap-2 font-medium">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {review.kind === "provider" ? `${noun} ${review.shortLabel}` : review.shortLabel}
          {review.kind === "provider" ? (
            <span className={cn("font-normal", REVIEW_STATE_TEXT[review.state])}>
              {" "}
              · {REVIEW_STATE_WORDS[review.state]}
            </span>
          ) : null}
        </span>
      </p>
      {review.title ? <p className="break-words">{review.title}</p> : null}
      {review.label !== review.shortLabel ? <p className="break-all font-mono text-xs text-muted-foreground">{review.label}</p> : null}
      {review.kind === "provider" ? (
        <>
          {review.target && branchName ? (
            <p className="text-xs text-muted-foreground">
              <span className="font-mono">{branchName}</span> into <span className="font-mono">{review.target}</span>
            </p>
          ) : null}
          {review.checkedAt ? <p className="text-xs text-muted-foreground">Checked {relativeTime(review.checkedAt)}</p> : null}
        </>
      ) : (
        <p className="text-muted-foreground">
          {review.session
            ? `Linked by the chat “${review.session.name}”${review.session.ownerName ? ` of ${review.session.ownerName}` : ""}.`
            : "Linked by a chat."}{" "}
          {PRODUCT_NAME} doesn't know its state on this host.
        </p>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        <Button asChild size="xs">
          <a href={review.url} target="_blank" rel="noreferrer noopener">
            {review.kind === "provider" ? `Open on ${review.provider}` : "Open"}
            <ExternalLink />
          </a>
        </Button>
        <CopyLinkButton url={review.url} />
      </div>
    </div>
  );
}

/**
 * The review's chip, which opens its details: a review with its state (from
 * the provider), one a session linked (no state), or none, where the branch
 * could have one (`none`: not the primary branch, a project with a remote).
 */
export function ReviewChip({
  review,
  none,
  branchName,
  className,
  fit = false,
  short = false,
}: {
  review: BranchReviewView | null;
  none: NoReview | null;
  branchName?: string;
  className?: string;
  /** The chip can be narrower than its content (a column of the Branches page): its state's word goes whole where it doesn't fit. */
  fit?: boolean;
  /** Icon only, where the header is narrow: the state's icon and colour stay, and its details open on click. */
  short?: boolean;
}) {
  const chipRef = useRef<HTMLButtonElement>(null);
  const wordRef = useRef<HTMLSpanElement>(null);
  const word = !short && review?.kind === "provider" ? REVIEW_STATE_WORDS[review.state] : null;
  const wordFits = useWordFits(fit && !!word, chipRef, wordRef, `${review?.shortLabel ?? ""} ${word ?? ""}`);
  if (!review && !none) return null;
  const Icon = review ? reviewIcon(review) : GitPullRequestCreate;
  const tone = review ? (review.kind === "provider" ? REVIEW_TONES[review.state] : REVIEW_TONES.link) : REVIEW_TONES.none;
  const label = reviewLabel(review, none);
  const iconOnly = !review || short;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          ref={chipRef}
          type="button"
          aria-label={`${label}. Details`}
          title={review?.title ? `${label}: ${review.title}` : label}
          className={cn(HEADER_CHIP, "cursor-pointer", iconOnly && "w-6 justify-center px-0", tone, className)}
        >
          <Icon aria-hidden="true" />
          {!short && review ? <span className="min-w-0 max-w-40 truncate tabular-nums">{review.shortLabel}</span> : null}
          {/* The state's word is never cut: where it doesn't fit whole (a column of the Branches page), it goes, and the
              icon and the label keep the state's colour; the title, the accessible name and the popover say it. */}
          {word ? (
            <span ref={wordRef} hidden={!wordFits} className="shrink-0">
              {word}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} collisionPadding={12} className="w-80 max-w-[calc(100vw-1.5rem)] p-3">
        <ReviewDetails review={review} none={none} branchName={branchName} />
      </PopoverContent>
    </Popover>
  );
}

/**
 * Whether a chip's state word fits whole beside its label, where the chip can be narrower than its content (`enabled`):
 * the chip's width with the word, as wide as its content (`max-content`, measured within the frame), against the room
 * its box leaves it, again whenever the box's size changes. A chip that is never narrower than its content (the
 * header's) keeps its word.
 */
function useWordFits(enabled: boolean, chipRef: RefObject<HTMLButtonElement | null>, wordRef: RefObject<HTMLSpanElement | null>, content: string): boolean {
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const chip = chipRef.current;
    const box = chip?.parentElement;
    if (!enabled || !chip || !box) {
      setFits(true);
      return;
    }
    const check = () => {
      const word = wordRef.current;
      const hidden = word?.hidden ?? false;
      const { width, maxWidth } = chip.style;
      if (word) word.hidden = false;
      chip.style.width = "max-content";
      chip.style.maxWidth = "none";
      const needed = chip.getBoundingClientRect().width;
      chip.style.width = width;
      chip.style.maxWidth = maxWidth;
      if (word) word.hidden = hidden;
      const style = getComputedStyle(box);
      const room = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setFits(needed <= room + 0.5);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(box);
    return () => observer.disconnect();
  }, [enabled, chipRef, wordRef, content]);
  return fits;
}

/** Each git exception's icon, in the Branches page's git column. */
export const GIT_EXCEPTION_ICONS: Record<GitException["kind"], LucideIcon> = {
  "not-pushed": ArrowUp,
  behind: ArrowDown,
  "new-commits": CloudDownload,
  "no-remote-branch": CloudOff,
  "remote-unavailable": AlertCircle,
  stale: AlertCircle,
};


/** A link's text for its tooltip and accessible name: "acme/api#42: Fix the login (opens in a new tab)". */
function linkDescription(item: WorkItem): string {
  return `${item.label}${item.title ? `: ${item.title}` : ""}`;
}

/** From this many links the list has a filter. */
const LINK_FILTER_FROM = 10;
/** Up to this many links show as themselves. */
export const LINK_CHIPS_MAX = 3;

/** A link's label in a list's row: a short one (`#42`) stays whole; a long one (a URL's host and path) ends in an
 * ellipsis, at 10 rem where a title follows it (the title keeps the rest of the row), else at the row's end. */
function linkLabelClass(beforeTitle: boolean): string {
  return cn("truncate tabular-nums", beforeTitle ? "max-w-40 shrink-0" : "min-w-0");
}

/** The links' list, with a filter from ten links on: each link's icon, short label and title. */
function LinksList({ items: given }: { items: readonly WorkItem[] }) {
  const items = useRelabelledWorkItems(given);
  const [filter, setFilter] = useState("");
  const filterId = useId();
  const shown = useMemo(() => {
    const words = filter.trim().toLowerCase();
    if (!words) return items;
    return items.filter((item) => [item.label, item.shortLabel ?? "", item.title ?? "", item.url].some((text) => text.toLowerCase().includes(words)));
  }, [filter, items]);
  return (
    <div className="flex max-h-[min(24rem,var(--radix-popover-content-available-height))] flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b px-3">
        <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="text-sm font-semibold">{plural(items.length, "link")}</span>
        {items.length >= LINK_FILTER_FROM ? (
          <label htmlFor={filterId} className="ml-auto flex min-w-0 items-center gap-1.5 text-muted-foreground">
            <Search className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="sr-only">Filter links</span>
            <Input
              id={filterId}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Filter"
              className="h-7 w-32 border-none bg-transparent px-1 text-xs shadow-none focus-visible:ring-1"
            />
          </label>
        ) : null}
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">
        {shown.map((item) => {
          const label = workItemShortLabel(item);
          const detail = item.title ?? (item.label !== label ? item.label : "");
          return (
            <li key={item.url}>
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer noopener"
                title={`${linkDescription(item)} (opens ${item.url})`}
                aria-label={`${linkDescription(item)} (opens in a new tab)`}
                className="flex h-8 min-w-0 items-center gap-2 rounded-md px-2 text-xs transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              >
                <WorkItemIcon item={item} className="size-3.5 shrink-0 text-muted-foreground" />
                <span className={cn(linkLabelClass(!!detail), "font-semibold")}>{label}</span>
                <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">{detail}</span>
                <ExternalLink className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
              </a>
            </li>
          );
        })}
        {shown.length === 0 ? <li className="px-2 py-3 text-center text-xs text-muted-foreground">No link matches “{filter.trim()}”.</li> : null}
      </ul>
    </div>
  );
}

/**
 * Links: up to three as themselves, else one chip with their number that opens
 * their list. `folded` puts two or three into the chip, where the header is
 * narrow; a single link stays itself while words still show, as its chip is no
 * wider than "1 link" and says more. `short` drops the words too: a single link
 * is its icon alone, more keep only their count, opening the list.
 */
export function LinkChips({ items: given, folded = false, short = false }: { items: readonly WorkItem[]; folded?: boolean; short?: boolean }) {
  // Labelled by the account's host rules (`!12` on a GitLab).
  const items = useRelabelledWorkItems(given);
  if (!items.length) return null;
  if (!short && (!folded || items.length === 1) && items.length <= LINK_CHIPS_MAX) {
    return items.map((item) => (
      <a
        key={item.url}
        href={item.url}
        target="_blank"
        rel="noreferrer noopener"
        title={`${linkDescription(item)} (opens ${item.url})`}
        aria-label={`${linkDescription(item)} (opens in a new tab)`}
        className={cn(HEADER_CHIP, HEADER_CHIP_NEUTRAL, "max-w-36")}
      >
        <WorkItemIcon item={item} className="text-muted-foreground" />
        <span className="min-w-0 truncate tabular-nums">{workItemShortLabel(item)}</span>
      </a>
    ));
  }
  const single = short && items.length === 1 ? items[0] : null;
  const label = single ? `${linkDescription(single)}. Show link` : `${plural(items.length, "link")}. Show them`;
  const tooltip = single ? linkDescription(single) : plural(items.length, "link");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={tooltip}
          className={cn(HEADER_CHIP, HEADER_CHIP_NEUTRAL, "cursor-pointer", single && "w-6 justify-center px-0")}
        >
          {single ? (
            <WorkItemIcon item={single} className="text-muted-foreground" />
          ) : (
            <>
              <Link2 aria-hidden="true" />
              <span className="tabular-nums">{short ? items.length : plural(items.length, "link")}</span>
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} collisionPadding={12} className="w-80 max-w-[calc(100vw-1.5rem)] p-0">
        <LinksList items={items} />
      </PopoverContent>
    </Popover>
  );
}

/** Who reads it: `summary` in words, with `onManage` where the user shares it; `team`: it is that team's own, which every
 * member works in. */
export type HeaderSharing = { summary: string; onManage?: () => void; team?: { slug: string; name: string } };

/** Who reads it: a neutral chip, people's grey, that opens the share dialog, or for a team's own names the team and opens
 * its page. */
export function SharedChip({ summary, onManage, team, short = false }: HeaderSharing & { short?: boolean }) {
  const label = onManage ? `${summary}. Manage sharing` : summary;
  const className = cn(HEADER_CHIP, HEADER_CHIP_NEUTRAL, "h-7 cursor-pointer text-xs disabled:cursor-default", short ? "w-7 justify-center px-0" : "px-2.5");
  if (team)
    return (
      <AppLink href={teamPath(team.slug)} aria-label={`${team.name}. ${label}`} title={label} className={className}>
        <Users aria-hidden="true" />
        {short ? null : <span className="max-w-32 truncate">{team.name}</span>}
      </AppLink>
    );
  return (
    <button
      type="button"
      onClick={onManage}
      disabled={!onManage}
      aria-haspopup="dialog"
      aria-label={label}
      title={label}
      className={className}
    >
      <Users aria-hidden="true" />
      {short ? null : <span>Shared</span>}
    </button>
  );
}

/** A menu item that discloses a list in place, as the phone's subagents do: the menu stays open. */
export function MenuDisclosure({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  return (
    <>
      <DropdownMenuItem
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        onSelect={(event) => {
          event.preventDefault();
          setExpanded((value) => !value);
        }}
        className="cursor-pointer"
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <ChevronDown aria-hidden="true" className={cn("transition-transform motion-reduce:transition-none", !expanded && "-rotate-90")} />
      </DropdownMenuItem>
      {expanded ? (
        <DropdownMenuGroup id={listId} aria-label={label} className="ml-4 border-l border-dashed border-border/70 pl-1">
          {children}
        </DropdownMenuGroup>
      ) : null}
    </>
  );
}

/** The phone's menu items for the links: up to three as items, more behind their number. */
export function LinkMenuItems({ items: given }: { items: readonly WorkItem[] }) {
  const items = useRelabelledWorkItems(given);
  if (!items.length) return null;
  const links = items.map((item) => (
    <DropdownMenuItem key={item.url} asChild>
      <a href={item.url} target="_blank" rel="noreferrer noopener" aria-label={`${linkDescription(item)} (opens in a new tab)`} className="cursor-pointer">
        <WorkItemIcon item={item} />
        <span className={linkLabelClass(!!item.title)}>{workItemShortLabel(item)}</span>
        {item.title ? <span className="min-w-0 truncate text-muted-foreground">{item.title}</span> : null}
      </a>
    </DropdownMenuItem>
  ));
  if (items.length <= LINK_CHIPS_MAX) return links;
  return (
    <MenuDisclosure icon={<Link2 />} label={plural(items.length, "link")}>
      {links}
    </MenuDisclosure>
  );
}

/** The phone's menu item for the review: it opens on the host; without one, what is known, and Create pull request where the provider can. */
export function ReviewMenuItem({ review, none }: { review: BranchReviewView | null; none: NoReview | null }) {
  if (!review && !none) return null;
  if (!review) {
    const create = none?.create;
    return (
      <>
        <DropdownMenuLabel className="flex items-start gap-2 text-xs font-normal text-muted-foreground">
          <GitPullRequestCreate className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-foreground">No {none?.noun ?? "review"}</span>
            {none?.reviewFacts.length ? <span className="block">{none.reviewFacts.join(" ")}</span> : null}
          </span>
        </DropdownMenuLabel>
        {create && none ? (
          <DropdownMenuItem
            disabled={!!create.reason}
            title={create.reason ?? undefined}
            onSelect={() => {
              // Titled as the popover's form starts; the review then opens from this menu.
              void create.onCreate(create.title).then(
                (made) => toast(`${capitalized(none.noun)} ${made.shortLabel} is open`, { description: made.title ?? undefined }),
                (cause) => toast.error(`Could not create the ${none.noun}`, apiErrorMessage(cause, "The provider refused it.")),
              );
            }}
            className="cursor-pointer"
          >
            <GitPullRequestCreate />
            <span className="min-w-0 flex-1">
              <span className="block">Create {none.noun}</span>
              {create.reason ? <span className="block text-xs text-muted-foreground">{create.reason}</span> : null}
            </span>
          </DropdownMenuItem>
        ) : null}
      </>
    );
  }
  const Icon = reviewIcon(review);
  return (
    <DropdownMenuItem asChild>
      <a href={review.url} target="_blank" rel="noreferrer noopener" aria-label={`${reviewLabel(review, none)} (opens in a new tab)`} className="cursor-pointer">
        <Icon />
        <span className="max-w-40 min-w-0 truncate tabular-nums">{review.shortLabel}</span>
        {/* The state's word is never cut; a long label is. */}
        <span className={cn("truncate text-muted-foreground", review.kind === "provider" ? "shrink-0" : "min-w-0")}>{review.kind === "provider" ? REVIEW_STATE_WORDS[review.state] : (review.title ?? capitalized(review.noun))}</span>
      </a>
    </DropdownMenuItem>
  );
}
