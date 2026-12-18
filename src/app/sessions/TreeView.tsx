/**
 * The session table's Tree view: the table's rows as
 * an outline, without column headers. Each sub-agent hangs on the tree's lines from the status icon of the session
 * that started it, its chevron on its line (`TreeLines`, `Chevron`), and each row says only what is new about it
 * (`whatIsNew`): a top-level row its project (on All sessions), a branch other than its project's primary one, its
 * review and its tags; a sub-agent the project and branch where they differ from its parent's, and a review its
 * parent doesn't have. The time on the right is the order's (Created when it orders by creation, else the latest
 * activity in it); the row's menu shows on hover. Checkboxes show on hover, and stay while a row is
 * checked (select mode).
 *
 * On a phone (`PhoneTreeRow`) the Tree is the page: two-line rows at least 44 px tall (48 for top-level rows), the
 * name on up to two lines with its time, what is new under it; 16 px a level, the indent stopping at five levels; the
 * chevron's target the row's left 44 px; the menu button always there; a separator between top-level rows. The
 * top-level row of an open group sticks under the app's bar while its rows scroll by (sticky positioning; a tap on it
 * then scrolls back to it). In select mode a checkbox takes the place of the status icon of the user's own rows, and a
 * tap checks or clears the row.
 */
import { memo, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { useChatTags } from "@/app/components/chat-tags";
import { ChatTagBadges, taggedWords } from "@/app/components/chat-tag-badges";
import { useChatAttention } from "@/app/components/chat-attention";
import { GitMarkView } from "@/app/sidebar/row-parts";
import { sessionDisplayName, sessionPlace } from "@/app/sidebar/list-data";
import { openCloseKeys } from "@/app/sidebar/tree-keyboard";
import { QUIET_TEXT, TONE } from "@/app/sidebar/tones";
import { shortRelativeTime } from "@/app/teams/team-ui";
import { SESSION_TABLE_GROUP_MORE } from "../../../shared/session-table";
import type { ChatTag } from "../../../shared/chat-tags";
import { ActiveTime, BranchCell, Chevron, familyWords, Highlighted, liveStateOf, ParentLink, RowLink, RowMenu, RowStatusIcon, SessionLink, SubagentsCount, TO_ROW_LINK, TreeLines, useRowElement, useRowFacts, useRowStatus, whatIsNew } from "./table-row-parts";
import type { TableLine, TableRow } from "./table-tree";

/** A level of the desktop Tree: 20 px; of the phone's: 16 px, the sidebar's column, up to five levels. */
export const TREE_STEP = 20;
export const PHONE_STEP = 16;
export const PHONE_CAP = 5;
/** Where a phone row's tree lines start: its 8 px padding, so that a sub-agent hangs from the centre of its parent's
 * icon (the chevron's column, then the icon; an unseen dot on a row with a chevron sits on the icon's corner). */
const PHONE_OFFSET = 8;
const NO_WORDS: readonly string[] = [];
const NO_TAGS: readonly ChatTag[] = [];

/** The row's background as a variable, which the chevron takes over the tree's line it sits on. */
const ROW_BACKGROUND =
  "[--row-bg:var(--background)] hover:[--row-bg:var(--muted)] data-[menu=open]:[--row-bg:var(--muted)] data-[selected=true]:[--row-bg:color-mix(in_oklab,var(--color-cyan-600)_6%,var(--background))] dark:data-[selected=true]:[--row-bg:color-mix(in_oklab,var(--color-cyan-400)_6%,var(--background))] bg-(--row-bg)";

export type TreeRowProps = {
  row: TableRow;
  parentRow: TableRow | null;
  depth: number;
  last: string;
  expandable: boolean;
  open: boolean;
  position: number;
  setSize: number;
  /** The row ends a top-level group: a little room before the next top-level row. */
  endsGroup: boolean;
  showProject: boolean;
  primaryBranch: (projectId: string | null) => string | null;
  /** The time on the right: when it was created, or the latest activity in it. */
  time: "created" | "active";
  /** The search's words, marked in a matching row's name. */
  words: readonly string[];
  selected: boolean;
  /** Rows are checked: every row's checkbox shows (select mode). */
  selectMode: boolean;
  tabStop: boolean;
  now: number;
  onFocusRow: (key: string) => void;
  onToggle: (key: string, range: boolean) => void;
  onToggleGroup: (key: string, open: boolean, deep: boolean) => void;
};

/** What is new about a row, as a quiet line or inline after its name: its project and branch, its git mark, its tags (a
 * top-level row's: as many as fit whole, two at most, one on a phone, then "+n"; on a desktop pointing at them shows
 * them all where some don't show whole, and a click on them opens the session as the row does). */
function NewFacts({ row, parentRow, showProject, primaryBranch, projectName, git, tags, phone }: {
  row: TableRow;
  parentRow: TableRow | null;
  showProject: boolean;
  primaryBranch: (projectId: string | null) => string | null;
  projectName: string;
  git: ReturnType<typeof useRowFacts>["git"];
  tags: readonly ChatTag[];
  phone: boolean;
}) {
  const fresh = whatIsNew(row, parentRow, { showProject, primaryBranch });
  const place = sessionPlace(row.session);
  const parts: ReactNode[] = [];
  if (fresh.project) parts.push(<span key="project" className={cn("min-w-0 shrink-0 truncate", phone ? "max-w-[45%]" : "max-w-56", TONE.t2)}>{projectName}</span>);
  if (fresh.branch && place.branchName)
    parts.push(
      <span key="branch" className="flex min-w-0 shrink items-center font-mono">
        {fresh.project ? <span aria-hidden="true" className="mr-1.5 text-slate-300 dark:text-slate-600">·</span> : null}
        <BranchCell session={row.session} tone={QUIET_TEXT} />
      </span>,
    );
  if (fresh.review && git) parts.push(<span key="git" className="flex shrink-0 items-center" title={git.label}><GitMarkView mark={git} /></span>);
  if (!row.parentKey && tags.length)
    parts.push(
      phone ? (
        <ChatTagBadges key="tags" tags={tags} max={1} />
      ) : (
        <ChatTagBadges key="tags" tags={tags} max={2} reveal box={(box) => <SessionLink session={row.session} tabIndex={-1} draggable={false} {...box} />} />
      ),
    );
  return parts.length ? <>{parts}</> : null;
}

/** A desktop Tree's row: one line, 36 px for a top-level row, 30 for a sub-agent. */
export const TreeRowView = memo(function TreeRowView({
  row,
  parentRow,
  depth,
  last,
  expandable,
  open,
  position,
  setSize,
  endsGroup,
  showProject,
  primaryBranch,
  time,
  words,
  selected,
  selectMode,
  tabStop,
  now,
  onFocusRow,
  onToggle,
  onToggleGroup,
}: TreeRowProps) {
  const attention = useChatAttention();
  const tagStore = useChatTags();
  const { key, session, subagents, parent } = row;
  const { element, link, menu } = useRowElement();
  const facts = useRowFacts(row, attention.isUnseen);
  const { own, name, owner, unseen, git, projectName } = facts;
  const status = useRowStatus(session);
  const context = !row.match;
  const selectable = own && !context;
  const top = depth === 0;
  const sessionTags = own && !row.parentKey ? tagStore.tagsOf(session.id) : NO_TAGS;
  const familyLabel = subagents && subagents.total > 0 ? familyWords(subagents, owner ? `${owner}'s answer` : undefined) : null;
  const toggleGroup = (deep: boolean) => onToggleGroup(key, !open, deep);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (expandable && openCloseKeys(event, open, () => toggleGroup(false))) return;
    if (event.key === "Enter") {
      event.preventDefault();
      link.current?.click();
    } else if (event.key === " " && selectable) {
      event.preventDefault();
      onToggle(key, event.shiftKey);
    } else if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
      event.preventDefault();
      menu.onOpenChange(true);
    }
  };
  const label = [name, session.parentSessionId ? "sub-agent" : null, context ? "shown as the way to matches under it" : null, owner ? `${owner}'s session` : null, status.words, unseen ? "unseen" : null, familyLabel, taggedWords(sessionTags)]
    .filter(Boolean)
    .join(", ");
  const at = time === "created" && session.createdAt ? session.createdAt : null;
  return (
    <div
      ref={element}
      role="treeitem"
      aria-label={label}
      aria-level={depth + 1}
      aria-expanded={expandable ? open : undefined}
      aria-posinset={position}
      aria-setsize={setSize}
      aria-selected={selectable ? selected : undefined}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={key}
      data-parent-key={row.parentKey ?? undefined}
      data-selected={selected || undefined}
      data-menu={menu.open ? "open" : undefined}
      className={cn(
        "group/row relative flex min-w-0 select-none items-center gap-2 pr-2 pl-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60",
        ROW_BACKGROUND,
        top ? "h-9 border-t border-border first:border-t-0" : "h-[30px]",
        endsGroup && "box-content pb-1",
      )}
      onFocus={() => onFocusRow(key)}
      onKeyDown={onKeyDown}
    >
      <RowLink session={session} linkRef={link} />
      <span className={cn("relative z-[1] flex w-4 shrink-0 justify-center", !selectMode && !selected && "invisible group-hover/row:visible group-focus-visible/row:visible")}>
        {selectable || (!own && !context) ? (
          <Checkbox
            tabIndex={-1}
            checked={selected}
            disabled={!own}
            aria-label={own ? `Select ${name}` : `${name} is ${owner}'s: only its owner can mark or tag it`}
            title={own ? undefined : "A teammate's session: only its owner can mark or tag it"}
            onMouseDown={(event) => event.shiftKey && event.preventDefault()}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onToggle(key, event.shiftKey);
            }}
            className="size-3.5 rounded-[3px] border-muted-foreground/50 shadow-none [&_svg]:size-3"
          />
        ) : null}
      </span>
      <span className={cn("relative flex min-w-0 flex-1 items-center self-stretch", TO_ROW_LINK)} style={{ paddingLeft: depth * TREE_STEP }}>
        <TreeLines depth={depth} last={last} stem={open && row.children > 0} step={TREE_STEP} elbow={top ? "18px" : "15px"} />
        <Chevron expandable={expandable} open={open} onToggle={toggleGroup} label={`the sub-agents of ${name}`} size={TREE_STEP} masked />
        <RowStatusIcon row={row} unseen={unseen} className="relative z-[1] mr-1.5" />
        <span
          className={cn(
            "min-w-0 shrink truncate pr-0.5",
            top ? "text-[13px] font-medium tracking-[-0.003em]" : "text-[12.5px]",
            context ? QUIET_TEXT : unseen ? "font-semibold text-foreground" : top && own ? TONE.t1 : TONE.t2,
          )}
          title={name}
        >
          <Highlighted text={name} words={context ? NO_WORDS : words} />
        </span>
        {subagents && subagents.total > 0 && familyLabel ? (
          <SubagentsCount family={subagents} label={familyLabel} expanded={open} onToggle={expandable ? toggleGroup : null} quiet={context || !own} className="ml-0.5" />
        ) : null}
        <span className={cn("ml-2 flex min-w-0 shrink items-center gap-1.5 text-[11px]", context && "opacity-60")}>
          {parent ? <ParentLink parent={parent} /> : null}
          <NewFacts row={row} parentRow={parentRow} showProject={showProject} primaryBranch={primaryBranch} projectName={projectName} git={git} tags={sessionTags} phone={false} />
        </span>
      </span>
      <span className={cn("relative z-[1] w-[46px] shrink-0 text-right text-[10.5px] tabular-nums", QUIET_TEXT, TO_ROW_LINK)}>
        {at ? (
          <time dateTime={at} title={`Created ${new Date(at).toLocaleString()}`}>
            {shortRelativeTime(at, now)}
          </time>
        ) : (
          <ActiveTime row={row} now={now} />
        )}
      </span>
      <span className="relative flex w-5 shrink-0 items-center self-stretch">
        <RowMenu menu={menu} row={row} name={name} parentName={parent ? sessionDisplayName({ ...parent }) : parentRow ? sessionDisplayName(parentRow.session) : null} branch={facts.branch} facts={facts.facts} />
      </span>
    </div>
  );
});

export type PhoneTreeRowProps = Omit<TreeRowProps, "selectMode" | "endsGroup"> & {
  /** Select mode: a checkbox takes the status icon's place, a tap checks the row. */
  selecting: boolean;
  /** The row sticks under the app's bar while its group scrolls by. */
  sticky: boolean;
};

/** A phone's Tree row: two lines (the name on up to two, with its time; what is new under it), at least 44 px. */
export const PhoneTreeRow = memo(function PhoneTreeRow({
  row,
  parentRow,
  depth,
  last,
  expandable,
  open,
  position,
  setSize,
  showProject,
  primaryBranch,
  time,
  words,
  selected,
  selecting,
  sticky,
  tabStop,
  now,
  onFocusRow,
  onToggle,
  onToggleGroup,
}: PhoneTreeRowProps) {
  const attention = useChatAttention();
  const tagStore = useChatTags();
  const { key, session, subagents, parent } = row;
  const { element, link, menu } = useRowElement();
  const facts = useRowFacts(row, attention.isUnseen);
  const { own, name, owner, unseen, git, projectName } = facts;
  const status = useRowStatus(session);
  const context = !row.match;
  const selectable = own && !context;
  const top = depth === 0;
  const sessionTags = own && !row.parentKey ? tagStore.tagsOf(session.id) : NO_TAGS;
  const [stuck, setStuck] = useState(false);
  const familyLabel = subagents && subagents.total > 0 ? familyWords(subagents, owner ? `${owner}'s answer` : undefined) : null;
  const toggleGroup = (deep: boolean) => onToggleGroup(key, !open, deep);
  // What is at work in it now: its own agent, or one under it.
  const live = liveStateOf(status.indicator.kind) === "running" || (subagents?.running ?? 0) > 0;
  const at = time === "created" && session.createdAt ? session.createdAt : null;

  // A sticky row is stuck while the line above it (`sentinel`, its group's start) has scrolled out above it.
  const sentinel = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const marker = sentinel.current;
    const rowElement = element.current;
    if (!sticky || !marker || !rowElement) {
      setStuck(false);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      setStuck(!entry.isIntersecting && entry.boundingClientRect.bottom <= rowElement.getBoundingClientRect().top + 1);
    });
    observer.observe(marker);
    return () => observer.disconnect();
  }, [sticky, element]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (expandable && openCloseKeys(event, open, () => toggleGroup(false))) return;
    if (event.key === "Enter") {
      event.preventDefault();
      link.current?.click();
    } else if (event.key === " " && selectable) {
      event.preventDefault();
      onToggle(key, false);
    }
  };
  const label = [name, session.parentSessionId ? "sub-agent" : null, context ? "shown as the way to matches under it" : null, owner ? `${owner}'s session` : null, status.words, unseen ? "unseen" : null, familyLabel, taggedWords(sessionTags)]
    .filter(Boolean)
    .join(", ");
  const fresh = (
    <NewFacts row={row} parentRow={parentRow} showProject={showProject} primaryBranch={primaryBranch} projectName={projectName} git={git} tags={sessionTags} phone />
  );
  return (
    <>
      {sticky ? <span ref={sentinel} aria-hidden="true" className="block h-0" /> : null}
      <div
        ref={element}
        role="treeitem"
        aria-label={label}
        aria-level={depth + 1}
        aria-expanded={expandable ? open : undefined}
        aria-posinset={position}
        aria-setsize={setSize}
        aria-selected={selectable ? selected : undefined}
        tabIndex={tabStop ? 0 : -1}
        data-list-row=""
        data-row-key={key}
        data-parent-key={row.parentKey ?? undefined}
        data-selected={selected || undefined}
        data-menu={menu.open ? "open" : undefined}
        data-stuck={stuck || undefined}
        className={cn(
          "group/row relative flex min-w-0 select-none items-start pl-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60",
          ROW_BACKGROUND,
          top ? "min-h-12 py-2 [--elbow:17px]" : "min-h-11 py-[7px] [--elbow:16px]",
          top && "border-t border-border",
          sticky && "sticky top-0 z-[3] data-[stuck=true]:border-b data-[stuck=true]:shadow-[0_6px_12px_-8px_rgb(15_23_42/0.3)]",
        )}
        onFocus={() => onFocusRow(key)}
        onKeyDown={onKeyDown}
        onClick={(event) => {
          // A tap on the row while it is stuck brings its group's start back; in select mode it checks the row.
          if (stuck) {
            event.preventDefault();
            sentinel.current?.scrollIntoView({ block: "start", behavior: "smooth" });
          } else if (selecting && selectable) {
            event.preventDefault();
            onToggle(key, false);
          }
        }}
      >
        {selecting && selectable ? null : <RowLink session={session} linkRef={link} onOpen={(event) => (stuck ? event.preventDefault() : undefined)} />}
        <TreeLines depth={depth} last={last} stem={open && row.children > 0} step={PHONE_STEP} cap={PHONE_CAP} elbow="var(--elbow)" offset={PHONE_OFFSET} />
        {expandable ? (
          // The chevron's target: 44 px around it, the row's left 44 px for a top-level row.
          <button
            type="button"
            tabIndex={-1}
            aria-label={`${open ? "Hide" : "Show"} the sub-agents of ${name}`}
            aria-expanded={open}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              toggleGroup(false);
            }}
            className="absolute inset-y-0 z-[2] w-11 cursor-pointer"
            style={{ left: Math.max(0, Math.min(depth, PHONE_CAP) * PHONE_STEP - 6) }}
          />
        ) : null}
        <span aria-hidden="true" className="shrink-0" style={{ width: Math.min(depth, PHONE_CAP) * PHONE_STEP }} />
        <span className={cn("relative flex h-[18px] w-4 shrink-0 items-center", expandable && "bg-(--row-bg)")}>
          {expandable ? <ChevronDown className={cn("size-[13px] text-muted-foreground transition-transform duration-150 motion-reduce:transition-none", !open && "-rotate-90")} aria-hidden="true" /> : null}
        </span>
        <span className="relative z-[1] mr-2 flex h-[18px] w-4 shrink-0 items-center justify-center">
          {selecting && selectable ? (
            <Checkbox tabIndex={-1} checked={selected} aria-label={`Select ${name}`} className="pointer-events-none size-4 rounded-[4px] shadow-none" />
          ) : (
            <RowStatusIcon row={row} unseen={unseen} />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start gap-2.5">
            <span
              className={cn(
                "line-clamp-2 min-w-0 flex-1 leading-[18px] [overflow-wrap:anywhere]",
                top ? "text-[14.5px] font-medium tracking-[-0.005em]" : "text-[14px]",
                context ? QUIET_TEXT : unseen ? "font-semibold text-foreground" : top && own ? TONE.t1 : TONE.t2,
              )}
            >
              <Highlighted text={name} words={context ? NO_WORDS : words} />
            </span>
            <span className={cn("shrink-0 text-xs leading-[18px] tabular-nums", live && !at ? cn("font-semibold", TONE.liveText) : QUIET_TEXT)}>
              {at ? shortRelativeTime(at, now) : live ? "now" : <ActiveTime row={row} now={now} />}
            </span>
          </span>
          {(subagents && subagents.total > 0) || parent || fresh ? (
            <span className={cn("mt-[3px] flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap text-xs leading-4", QUIET_TEXT, context && "opacity-70")}>
              {subagents && subagents.total > 0 && familyLabel ? (
                <SubagentsCount family={subagents} label={familyLabel} expanded={open} onToggle={null} inertNote={null} quiet={context || !own} className="-ml-1 h-4" />
              ) : null}
              {parent ? <ParentLink parent={parent} /> : null}
              {fresh}
            </span>
          ) : null}
        </span>
        <span className="relative -mt-2 flex h-[34px] w-10 shrink-0 items-center justify-center">
          <RowMenu menu={menu} row={row} name={name} parentName={parent ? sessionDisplayName({ ...parent }) : parentRow ? sessionDisplayName(parentRow.session) : null} branch={facts.branch} facts={facts.facts} />
        </span>
      </div>
    </>
  );
});

/** A group's "Show n more" in the Tree (and the Timeline's left column): on the tree's lines, at its rows' level, an
 * item of the tree that Up and Down reach and a click or Enter follows. The desktop Tree's lines start 34 px in (its
 * rows' padding and checkbox), the phone's 8 px. */
export function TreeMoreLine({ line, step, cap, phone, onMore, className }: { line: Extract<TableLine, { type: "more" }>; step: number; cap?: number; phone?: boolean; onMore: (key: string) => void; className?: string }) {
  const depth = Math.min(line.depth, cap ?? line.depth);
  const count = Math.min(line.remaining, SESSION_TABLE_GROUP_MORE);
  return (
    <div
      role="treeitem"
      aria-level={line.depth + 1}
      aria-label={`Show ${count} more${line.remaining > count ? ` of ${line.remaining.toLocaleString()}` : ""}`}
      tabIndex={-1}
      data-list-row=""
      data-row-key={line.key}
      data-parent-key={line.parentKey}
      onClick={() => onMore(line.parentKey)}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onMore(line.parentKey);
        }
      }}
      className={cn("group/more relative flex cursor-pointer items-center outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60", phone ? "min-h-11 pl-2" : "h-[30px] pl-[34px]", className)}
    >
      <TreeLines depth={line.depth} last={line.last} stem={false} step={step} cap={cap} offset={phone ? PHONE_OFFSET : 34} elbow={phone ? "22px" : "15px"} />
      <span aria-hidden="true" className="shrink-0" style={{ width: depth * step + step }} />
      <span className={cn("relative z-[1] inline-flex items-center gap-1 rounded px-1 group-hover/more:bg-muted group-hover/more:text-foreground", phone ? "text-[13px]" : "text-[11.5px]", TONE.t2)}>
        <ChevronDown className="size-3 text-muted-foreground" aria-hidden="true" />
        Show {count} more
        {line.remaining > count ? <span className="text-muted-foreground">of {line.remaining.toLocaleString()}</span> : null}
      </span>
    </div>
  );
}

/** A row on its way: a quiet bar at its level, on the tree's lines. */
export function TreeSkeletonLine({ line, step, cap, phone, className }: { line: Extract<TableLine, { type: "skeleton" }>; step: number; cap?: number; phone?: boolean; className?: string }) {
  const depth = Math.min(line.depth, cap ?? line.depth);
  return (
    <div role="none" aria-hidden="true" className={cn("relative flex items-center", phone ? "min-h-11 pl-2" : "h-[30px] pl-[34px]", className)}>
      <TreeLines depth={line.depth} last={line.last} stem={false} step={step} cap={cap} offset={phone ? PHONE_OFFSET : 34} elbow={phone ? "22px" : "15px"} />
      <span className="shrink-0" style={{ width: depth * step + step }} />
      <span className="h-2.5 w-40 max-w-[50%] rounded-full bg-muted motion-safe:animate-pulse" />
    </div>
  );
}
