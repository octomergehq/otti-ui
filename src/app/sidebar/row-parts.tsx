/**
 * The parts every row of the list is made of: one line, its icon, its name and, at its end, its marks.
 *
 * From the left, columns of 24 px (`COLUMN`), an icon's 16 px cell and 8 px to its name: what is in a project or a folder
 * stands one column in, its icon under the first letter of that one's name, whether it is a chat, a project or a folder. So
 * what is side by side shares one line of icons and one of names, and every icon there looks 14 px wide (`ROW_ICON`): a
 * project's tile, a folder, an emoji, a chat's status. The arrow of a chat with sub-agents stands before its icon, a
 * sub-agent's on the tree's line.
 *
 * Marks sit at fixed places from the right, the same kind of mark in the same place down the whole list,
 * whatever else a row has; a name takes the room up to its row's first mark. Their icons are 12 px. An icon is centred on
 * the capitals beside it (`list-caps`, list.css).
 *
 * On a touch screen the row's menu button always shows, at the row's end, and every mark keeps its place one button further
 * in (`--row-menu`, set by the list). A row with a second line under its name has both in the middle of its first
 * (`--row-middle`, `NOTED_ROW`).
 */
import type { CSSProperties, PointerEvent, ReactNode } from "react";
import { ArrowUp, Bot, ChevronRight, GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft, LoaderCircle, MessageCircleQuestion, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BranchReview } from "../../../shared/branch-state";
import type { BranchGitMark } from "./branch-state";
import { QUIET_TEXT, TONE } from "./tones";

/** The list's width of a column: an icon's cell and the space to its name. */
export const COLUMN = 24;
/** The element that scrolls the sidebar's chats. The scrollbar's thumb keeps one colour: one set on hover would restyle every row, as
 * its custom property is inherited. */
export const LIST_SURFACE =
  "relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-1 pb-[max(0.625rem,env(safe-area-inset-bottom))] max-md:overflow-x-hidden max-md:pb-20 [--row-menu:0px] touch:[--row-menu:30px] scrollbar-thin scrollbar-track-transparent scrollbar-thumb-muted-foreground/20";

/** An icon before a name. Its drawing leaves a part of its box free: at 16 px, with this line, its circle or its folder is
 * 14.5 px wide, which beside a project's 14 px tile, a filled square, looks the same size. */
export const ROW_ICON = "size-4 stroke-[1.75]";

/**
 * Whether the mouse entered a row itself. React also enters a row when the pointer enters one of its portaled children,
 * its menu, which doesn't count: the reader isn't pointing at the row.
 */
export function mouseEnteredRow(event: PointerEvent<Element>): boolean {
  return event.pointerType === "mouse" && event.target instanceof Node && event.currentTarget.contains(event.target);
}

/**
 * A row's whole name in its tooltip while the row cuts it: set as the mouse enters, when the name has the room it keeps
 * beside the row's buttons. A name that fits has no tooltip, which would only repeat it. The row's `link` carries it, as
 * it covers the name; the name is the element marked `data-row-name`. `more`: what else it says, whether or not the name is
 * cut.
 */
export function showWholeName(row: Element, link: HTMLElement | null, name: string, more?: string) {
  const shown = row.querySelector("[data-row-name]");
  if (!link || !shown) return;
  const title = [shown.scrollWidth > shown.clientWidth ? name : null, more].filter(Boolean).join("\n");
  if (title) link.title = title;
  else link.removeAttribute("title");
}

/**
 * The places of marks, as distances from the row's right edge to a mark's right edge, and their widths. A row's last
 * place gives way to its buttons while they show (`Mark`'s `last`), as a project's status does; the marks before it
 * stand clear of the buttons, so none of them steps aside.
 */
export const PLACE = {
  /** The last place of a session in the list: when it was last active (ends here). `59m` fills it; `11mo` starts in the
   * gap before it. */
  age: { right: 6, width: 22 },
  /** A session's project, as its tile, where no row above it says it: before the age. */
  tile: { width: 14 },
  /** The last place of a branch heading, and of a session on a page whose rows say no age: the git mark (ends here), which
   * stands before the age and the tile where a row has them. The width is its icon's cell; a wider mark (`↑12`) grows
   * from it towards the name (`gitMarkWidth`). */
  git: { right: 6, width: 12 },
  /** The last place of a quiet row: a count (centred). */
  status: { right: 4, width: 16 },
  /** Whose it is, a teammate's initial: before the git mark's cell, also on a row without a git mark. */
  people: { width: 14 },
  /** Sub-agents at work, a control (ends here): before the git mark's cell, and before a teammate's initial. */
  subs: { width: 22 },
} as const;
/** The space between a name and its row's first mark, and between two marks. */
export const MARK_GAP = 8;
/** The room a name leaves while the row's menu button shows. */
export const MENU_ROOM = 32;

/** The room a name leaves for marks: the farthest mark's left edge and 8 px, at least 6 px. */
export function nameRoom(marks: ReadonlyArray<{ right: number; width: number } | false | null | undefined>): number {
  return marks.reduce<number>((room, mark) => (mark ? Math.max(room, mark.right + mark.width + MARK_GAP) : room), 6);
}

/** How wide a count is drawn in a mark (10.5 px, weight 550, tabular figures): 7 px a figure and a `k`, and at most 3 px
 * a separator, as Chromium draws Inter. */
function textWidth(count: string): number {
  let width = 0;
  for (const char of count) width += /[\p{Nd}k]/u.test(char) ? 7 : 3;
  return Math.ceil(width);
}
const countWidth = (count: number) => textWidth(count.toLocaleString());

/** A count in a few figures: 1,893 as `1.9k`, 24,310 as `24k`. */
export function shortCount(count: number): string {
  if (count < 1000) return String(count);
  const thousands = count / 1000;
  return `${thousands < 9.95 ? thousands.toFixed(1).replace(/\.0$/, "") : Math.round(thousands)}k`;
}

/** How wide a git mark is drawn (`GitMarkView`): its icon's cell, or `↑` and its count. A mark the estimate misses
 * still ends on its line and grows towards the name: its holder doesn't shrink (`shrink-0`). */
export function gitMarkWidth(mark: BranchGitMark): number {
  return mark.kind === "ahead" && mark.commits ? PLACE.git.width + 2 + countWidth(mark.commits) : PLACE.git.width;
}

/** How wide the sub-agents' mark is drawn (`SubagentsMarkButton`): its icon and count, at least its place. */
export function subagentsMarkWidth(active: number): number {
  return Math.max(PLACE.subs.width, 12 + 2 + countWidth(active));
}

/** A row's heights: 28 px for a session, 30 px for a project, 26 px for a sub-agent, 24 px for a heading and the
 * quietest rows; 36 px for a finger, on a phone and on any touch screen (`touch`, styles/globals.css). */
export const ROW_HEIGHT = {
  project: "h-[30px] touch:h-9",
  session: "h-7 touch:h-9",
  sub: "h-[26px] touch:h-9",
  heading: "h-6 touch:h-8",
  quiet: "h-7 touch:h-9",
  more: "h-6 touch:h-9",
} as const;

/** The height of a session's row that has more under its name (`RowNote`, SessionRow.tsx), whose first line stays as tall as a
 * row: its first item is `FIRST_LINE`. */
export const NOTED_ROW = "flex-wrap [--row-middle:14px] touch:[--row-middle:18px]";
export const FIRST_LINE = cn("w-0 shrink-0", ROW_HEIGHT.session);

/** A row's frame: one line, 12 px text (a group's name sets its own 12.5 px), 14 px on a phone, the list's hover, the keyboard's ring.
 * The size is the row's own, so a row looks the same in the list, on the branch page and on the team page. */
export const ROW_FRAME =
  "group/row relative flex min-w-0 select-none items-center rounded-md text-xs max-md:text-sm outline-none hover:bg-muted data-[menu=open]:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset";

/** The name's room, as CSS variables the name's padding reads: `--room`, and `--room-hover` while the menu button shows.
 * `level`: a group's columns of indent, where the line of a drag beside it starts (list.css). */
export function roomStyle(room: number, hoverRoom = Math.max(room, MENU_ROOM), level = 0): CSSProperties {
  return { "--room": `${room}px`, "--room-hover": `${hoverRoom}px`, ...(level ? { "--row-level": level } : {}) } as CSSProperties;
}

/** Indent: whole columns from the list's edge. */
export function Indent({ level, step = COLUMN }: { level: number; step?: number }) {
  return level > 0 ? <span aria-hidden="true" className="shrink-0" style={{ width: level * step }} /> : null;
}

/** The 16 px cell of an icon. */
export function Cell({ children, className, ...marks }: { children?: ReactNode; className?: string; "data-row-icon"?: string }) {
  return (
    <span className={cn("pointer-events-none relative flex size-4 shrink-0 items-center justify-center", className)} {...marks}>
      {children}
    </span>
  );
}

/** What stands before a row's name: its icon, or the room of one. With the 2 px a name starts with, a column. */
export function RowIcon({ children }: { children?: ReactNode }) {
  return (
    <Cell className="mr-1.5" data-row-icon="">
      {children}
    </Cell>
  );
}

/** How far the line of a sub-agent turns in from the one it hangs on (`TreeLines`' `reach`): up to its icon or, without one,
 * its name. One with an arrow has that on the line instead (`RowStart`, SessionRow.tsx). */
export function lineReach(icon: boolean): number {
  return icon ? 15 : 36.5;
}

/**
 * A group's first cell (a project's or a folder's row): what the group is, its tile, and in its place, while the row is
 * pointed at, with a drag too, or focused, the arrow that says a click opens or closes it. On a touch screen nothing points
 * at a row: the tile stays.
 */
export function GroupCell({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <RowIcon>
      <span className="flex mouse:group-hover/row:hidden mouse:group-focus-visible/row:hidden mouse:group-data-[menu=open]/row:hidden mouse:group-data-[drop=into]/row:hidden">{children}</span>
      <ChevronRight aria-hidden="true" className={cn("hidden size-3 mouse:group-hover/row:block mouse:group-focus-visible/row:block mouse:group-data-[menu=open]/row:block mouse:group-data-[drop=into]/row:block", open && "rotate-90", TONE.t3)} />
    </RowIcon>
  );
}

/**
 * The end of a closed group's row: how many sessions it holds, and before that what it hides of the user's own work
 * (`mark`, 12 px). Both give way to the row's buttons.
 */
export function ClosedGroupMarks({ count, mark }: { count: number; mark: ReactNode }) {
  const places = closedGroupPlaces(count);
  return (
    <>
      <Mark place={places.mark} align="center" last>
        {mark}
      </Mark>
      {places.count ? (
        <Mark place={places.count} align="end" last>
          <span className={cn("list-caps text-[10.5px] tabular-nums", QUIET_TEXT)}>{shortCount(count)}</span>
        </Mark>
      ) : null}
    </>
  );
}

function closedGroupPlaces(count: number) {
  const counted = count > 0 ? { right: 6, width: textWidth(shortCount(count)) } : null;
  return { count: counted, mark: { right: counted ? counted.right + counted.width + 6 : 6, width: 12 } };
}

/** The room a closed group's name leaves for `ClosedGroupMarks`. */
export const closedGroupRoom = (count: number) => nameRoom([closedGroupPlaces(count).mark]);

/** The name, cut at its end where it doesn't fit, never wrapped; its padding leaves the marks their room. */
export function RowName({ children, className, title }: { children: ReactNode; className?: string; title?: string }) {
  return (
    <span
      className={cn(
        "pointer-events-none min-w-0 flex-1 pl-0.5",
        "pr-[calc(var(--room,6px)_+_var(--row-menu,0px))] mouse:group-hover/row:pr-(--room-hover) mouse:group-focus-visible/row:pr-(--room-hover) mouse:group-data-[menu=open]/row:pr-(--room-hover)",
      )}
      title={title}
    >
      <span data-row-name="" className={cn("list-caps block overflow-clip text-ellipsis whitespace-nowrap", className)}>
        {children}
      </span>
    </span>
  );
}

/**
 * A mark at its place. `last` hides it while the row's buttons take the last place (a pointer on the row, the
 * keyboard on it, its menu open), with a mouse; on a touch screen the buttons always show and every mark stands one button
 * further in (`--row-menu`). `interactive` lets it take clicks.
 */
export function Mark({
  place,
  children,
  align = "start",
  last = false,
  interactive = false,
  className,
}: {
  place: { right: number; width: number };
  children: ReactNode;
  align?: "start" | "center" | "end";
  last?: boolean;
  interactive?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "absolute top-[var(--row-middle,50%)] z-[1] flex h-4 -translate-y-1/2 items-center",
        align === "center" ? "justify-center" : align === "end" ? "justify-end" : "justify-start",
        !interactive && "pointer-events-none",
        last && "mouse:group-hover/row:invisible mouse:group-focus-visible/row:invisible mouse:group-data-[menu=open]/row:invisible",
        className,
      )}
      style={{ right: `calc(${place.right}px + var(--row-menu, 0px))`, width: place.width }}
    >
      {children}
    </span>
  );
}

/**
 * A row's own click: one on the row, not one in a menu, popover or dialog a part of the row opened. Those render in
 * portals, outside the row in the page, but their events still pass through the row in React's tree.
 */
export function ownClick<E extends { currentTarget: Element; target: EventTarget | null }>(handler: () => void) {
  return (event: E) => {
    if (event.target instanceof Node && event.currentTarget.contains(event.target)) handler();
  };
}

/** The row's hover button: the last place while the row is pointed at or focused; always there on a touch screen. A quiet
 * icon on the row's own background, darkening under the pointer and while its menu is open (the boxed white
 * buttons outweighed the row they sit on). */
export const HOVER_BUTTON =
  "absolute right-[2px] top-[var(--row-middle,50%)] z-[2] flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[5px] text-slate-600 transition-colors hover:bg-foreground/[0.08] hover:text-foreground data-[state=open]:bg-foreground/[0.08] data-[state=open]:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 dark:text-slate-300 dark:hover:bg-foreground/[0.12] dark:hover:text-foreground invisible mouse:group-hover/row:visible mouse:group-focus-visible/row:visible mouse:group-data-[menu=open]/row:visible data-[state=open]:visible touch:visible touch:size-7 [&_svg]:size-3.5";

/** The dot of a flagged chat, which the user is to open. On its icon's top-left corner, ringed in the list's background as the
 * git mark's dot is, or in the icon's place where it has none. */
export function FlagMark({ onIcon }: { onIcon: boolean }) {
  return <span aria-hidden="true" className={cn("inline-block size-1.5 shrink-0 rounded-full bg-cyan-600 dark:bg-cyan-400", onIcon && "absolute top-0 left-0 z-[1] ring-[1.5px] ring-background")} />;
}

/** The owner's initial on a teammate's session: before the git mark; the user's own rows have none. */
export function OwnerInitial({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-3.5 shrink-0 items-center justify-center rounded-full bg-muted text-[8px] font-bold leading-none text-slate-600 ring-1 ring-border dark:text-slate-300"
    >
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

/** A review's icon by its state: open, draft, merged, closed; a link r5d knows no state of has the open shape. */
export const REVIEW_MARK_ICON: Record<NonNullable<BranchReview["state"]> | "linked", LucideIcon> = {
  open: GitPullRequest,
  draft: GitPullRequestDraft,
  merged: GitMerge,
  closed: GitPullRequestClosed,
  linked: GitPullRequest,
};
/** A review's colour by its state: an open review emerald, a merge violet, a closed one red, a draft and a
 * link grey; small coloured text takes the darker shade (`okText`, `badText`), grey text `t2` where its row is
 * hovered or selected (`QUIET_TEXT`). */
export const REVIEW_MARK_TONE: Record<NonNullable<BranchReview["state"]> | "linked", string> = {
  open: TONE.okText,
  draft: QUIET_TEXT,
  merged: TONE.ask,
  closed: TONE.badText,
  linked: QUIET_TEXT,
};

/** A branch's git mark in its place: a failed deletion, a branch changing; the review's state icon (no
 * number: the tooltip and accessible name carry it), with the amber dot
 * while something isn't pushed; `↑n` for what the remote doesn't have; the amber dot of a project without a remote;
 * or the merge. Its tooltip and accessible name say it in words. */
export function GitMarkView({ mark }: { mark: BranchGitMark }) {
  switch (mark.kind) {
    case "deletion-failed":
      return <TriangleAlert className={cn("size-3", TONE.bad)} aria-label={mark.label} />;
    case "changing":
      return <LoaderCircle className={cn("size-3 animate-spin", TONE.dim)} aria-label={mark.label} />;
    case "review": {
      const state = mark.review.state ?? "linked";
      const Icon = REVIEW_MARK_ICON[state];
      return (
        <span role="img" aria-label={mark.label} className={cn("relative flex size-3 shrink-0 items-center justify-center", REVIEW_MARK_TONE[state])}>
          <Icon className="size-3 shrink-0" aria-hidden="true" />
          {mark.dot ? <span aria-hidden="true" className="absolute -top-0.5 left-2 size-1.5 rounded-full bg-amber-700 ring-[1.5px] ring-background dark:bg-amber-400" /> : null}
        </span>
      );
    }
    case "ahead":
      return (
        <span role="img" aria-label={mark.label} className={cn("flex items-center gap-0.5 text-[10.5px] font-[550] tabular-nums leading-none", TONE.warn)}>
          <ArrowUp className="size-3 shrink-0" aria-hidden="true" />
          {mark.commits ? <span className="list-caps">{mark.commits.toLocaleString()}</span> : null}
        </span>
      );
    case "unmerged":
      // The 12 px cell of an icon, with the dot in it: work not in the primary branch, without a remote.
      return (
        <span role="img" aria-label={mark.label} className="flex size-3 items-center justify-center">
          <span className="size-[7px] rounded-full bg-amber-700 dark:bg-amber-400" />
        </span>
      );
    case "merged":
      return <GitMerge className={cn("size-3", TONE.ask)} aria-label={mark.label} />;
  }
}

/**
 * Sub-agents at work: their count at any depth, and what the row hides of them, as a closed project shows it: the
 * violet question while one of them waits for the user's answer; else the cyan spinner while one of them runs, so a
 * session whose own agent finished doesn't look finished while its sub-agents work; else the cyan bot, while they wait
 * or are paused. That others run while one asks is in its label alone: a dot for it on the question looks like the dot
 * of a flagged chat. Grey on a teammate's session. On a closed row only; a click opens the way to every one of them
 * (`groupsToWork`).
 */
export function SubagentsMarkButton({
  active,
  running,
  asking,
  grey,
  onToggle,
  label,
}: {
  active: number;
  /** How many of them run (`agentRuns`): work, start, stop or recover, whatever else they do. */
  running: number;
  asking: boolean;
  grey: boolean;
  onToggle: () => void;
  label: string;
}) {
  const spinning = !asking && running > 0;
  const Icon = asking ? MessageCircleQuestion : spinning ? LoaderCircle : Bot;
  const tone = grey ? QUIET_TEXT : asking ? TONE.ask : TONE.liveText;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onToggle();
      }}
      className={cn(
        // A target as large as the buttons beside it: 20 px, 28 px on a phone. On a desktop its padding reaches past
        // the mark's place on both sides, so the icon and the count fill the place and end on its line, as the list's
        // other marks do; nothing squeezes them (a 12 px icon, like every other).
        "flex h-5 min-w-5 shrink-0 cursor-pointer items-center justify-end gap-0.5 rounded-[5px] px-0.5 text-[10.5px] font-[550] tabular-nums leading-none hover:bg-background/60 focus-visible:outline-none mouse:-mx-0.5 touch:h-7 touch:min-w-7",
        tone,
      )}
    >
      <Icon className={cn("size-3 shrink-0", grey ? TONE.dim : undefined, spinning && "animate-spin")} aria-hidden="true" />
      <span className="list-caps">{active}</span>
    </button>
  );
}

/**
 * The sub-agents' mark in words, for its label and its row's: "4 sub-agents at work, 2 running, one asks for
 * your answer". `answer` is whose answer one of them waits for, for a reader who isn't the owner ("Priya Shah's answer").
 */
export function subagentsWords({ active, running, asking }: { active: number; running: number; asking: boolean }, answer = "your answer"): string {
  return [`${active} ${active === 1 ? "sub-agent" : "sub-agents"} at work`, running > 0 ? `${running} running` : null, asking ? `one asks for ${answer}` : null]
    .filter((part) => part !== null)
    .join(", ");
}

/** A caption of the list: "Today", "Needs you 2", "Pinned". */
export function ListCaption({ children, count, className }: { children: ReactNode; count?: number; className?: string }) {
  return (
    <div role="presentation" className={cn("mt-1.5 flex h-[22px] items-center gap-1.5 pl-0.5 text-[11px] font-medium text-muted-foreground first:mt-0", className)}>
      <span>{children}</span>
      {count !== undefined ? <span className="font-normal tabular-nums">{count}</span> : null}
    </div>
  );
}
