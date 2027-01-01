/**
 * One header for every page of a branch, grown from the chat's top bar: 48 px, beside the sidebar on wide screens and
 * across the top on a phone.
 *
 * | Part | On a chat | On Code, Git, Shell, Settings and the branch page |
 * | --- | --- | --- |
 * | Title | the session's name | the branch's name |
 * | Under it | project / branch | project · the remote's host |
 * | Beside the title | the review, the session's links | the review, the branch's sessions' links |
 * | Right | sub-agents, the views (Git, Shell, Code, Settings), Shared, the menu | Chats (n) and the same views, New chat, Shared, the menu |
 *
 * The review and the links say what the branch is; on the right is what can be opened. A teammate's session has the
 * same header with only Git and Code, and nothing where Shared would be: its menu says it is read-only. Every part
 * keeps its place from one header to the next; where the header is narrow it folds (`useHeaderFold`), down to the
 * phone's shape: the title, its context and a menu that holds the marks and the views. On a phone a chat's views are in
 * its modal (`panel`, the button that opens it), not in the menu.
 *
 * On a large desktop a chat's header ends where the chat's sidebar starts (`besideSidebar`),
 * and has no views and no sub-agents (they are the sidebar's tabs) but New chat.
 */
import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import type { ChatHeaderSessionLink } from "@/app/components/MobileChatHeader";
import { BranchName } from "@/app/sidebar/BranchName";
import { FlagMark } from "@/app/sidebar/row-parts";
import { MenuItem, MenuSeparator } from "@/app/sidebar/menu";
import { cn } from "@/lib/utils";
import type { WorkItem } from "../../../shared/work-items";
import type { BranchReviewView } from "./branch-review";
import { BranchViewMenuItems, BranchViews, type BranchViewsProps } from "./branch-views";
import { HEADER_CHIP, HEADER_CHIP_NEUTRAL, LinkChips, LinkMenuItems, ReviewChip, ReviewMenuItem, SharedChip, type HeaderSharing, type NoReview } from "./header-chips";
import { ParentSessionLink, ParentSessionMenuItem, SubagentsMenu, type HeaderSubagents } from "./header-subagents";
import { HEADER_FOLD, useHeaderFold } from "./use-header-fold";

export type HeaderReviewPart = { review: BranchReviewView | null; none: NoReview | null; branchName?: string };
/** New chat on the branch: New Chat with the project and the branch chosen (`useOpenNewChat`), unless it says why not. */
export type HeaderNewChat = { onOpen: () => void; disabledReason?: string };
/**
 * What the header's menu gets: `details`, the marks and the views as items where the header has no room for them
 * (`compact`); `sharing`, who reads it, said under Share… there. The compact bar (below `md`) and the wide bar each
 * render their own menu. A compact chat menu also lists the chat's sub-agents, as Sub-agents (n) (`subagents`).
 */
export type HeaderMenuInput = { details: ReactNode; compact: boolean; sharing?: string };

export type BranchHeaderProps = {
  /** `page`: in the app's fixed header. `dialog`: Latest's preview, the compact bar at every width. */
  placement?: "page" | "dialog";
  /** The compact bar's first button: the phone's way back, or the preview's close button. */
  leading?: ReactNode;
  title: string;
  /** The title is the branch's name: in the monospace face, its namespace giving way first. */
  titleIsBranch?: boolean;
  /** A chat that is flagged for the user: its dot before the title. */
  flagged?: boolean;
  /** A mark after the title: an archived session's Archived chip. */
  titleMark?: ReactNode;
  /** The line under the title. */
  context: ReactNode;
  /** The same in words, for tooltips. */
  contextText: string;
  /** A subagent's parent: its context line starts with the way back to it. */
  parentSession?: ChatHeaderSessionLink;
  onNavigateToSession?: (sessionId: string) => void;
  review?: HeaderReviewPart | null;
  links?: readonly WorkItem[];
  /** The chat's sub-agents: the wide bar's sub-agents menu. Where the header is compact, the chat's menu lists them
   * (Sub-agents (n), a dialog on a phone), not its details. */
  subagents?: HeaderSubagents;
  /** The branch's views, with Git saying its git state; none on a teammate's session or a workspace chat. */
  views?: BranchViewsProps;
  newChat?: HeaderNewChat;
  shared?: HeaderSharing;
  /** Before Shared or Read-only on wide screens. */
  actions?: ReactNode;
  menu?: (input: HeaderMenuInput) => ReactNode;
  /** Before the menu in the compact bar: what opens the chat's modal on a phone. */
  panel?: ReactNode;
  /** The chat's sidebar is beside the header on a large desktop: the wide bar ends where it
   * starts (`--chat-sidebar-width`). */
  besideSidebar?: boolean;
};

function NewChatButton({ newChat, short }: { newChat: HeaderNewChat; short: boolean }) {
  return (
    <button
      type="button"
      onClick={newChat.onOpen}
      disabled={!!newChat.disabledReason}
      aria-label={short ? "New chat on this branch" : undefined}
      title={newChat.disabledReason ?? "New chat on this branch"}
      className={cn(HEADER_CHIP, HEADER_CHIP_NEUTRAL, "h-7 cursor-pointer text-xs disabled:cursor-not-allowed disabled:opacity-50", short ? "w-7 justify-center px-0" : "px-2.5")}
    >
      <Plus aria-hidden="true" />
      {short ? null : <span>New chat</span>}
    </button>
  );
}

/** Whether the branch header's review slot renders anything (a review, or the "no review" mark). */
function hasReviewMark(review: HeaderReviewPart | null | undefined): review is HeaderReviewPart {
  return Boolean(review && (review.review || review.none));
}

/** The review and link chips moved into the header's menu when the bar is too narrow for them, while the views stay. */
function ChipMenuDetails({ review, links }: Pick<BranchHeaderProps, "review" | "links">) {
  const showReview = hasReviewMark(review);
  if (!showReview && !links?.length) return null;
  return (
    <>
      {showReview ? <ReviewMenuItem review={review.review} none={review.none} /> : null}
      {links?.length ? <LinkMenuItems items={links} /> : null}
    </>
  );
}

/** The marks and the views as the menu's items, where the header has no room for them: each view goes to its page.
 * The sub-agents are the chat menu's own Sub-agents (n). */
function CompactMenuDetails(props: BranchHeaderProps) {
  const { parentSession, onNavigateToSession, review, links, newChat, views } = props;
  const showReview = hasReviewMark(review);
  const marks = [
    parentSession ? <ParentSessionMenuItem key="parent" parent={parentSession} onNavigate={onNavigateToSession} /> : null,
    showReview ? <ReviewMenuItem key="review" review={review.review} none={review.none} /> : null,
    links?.length ? <LinkMenuItems key="links" items={links} /> : null,
  ].filter(Boolean);
  if (!marks.length && !newChat && !views) return null;
  return (
    <>
      {marks}
      {marks.length && (views || newChat) ? <MenuSeparator /> : null}
      {newChat ? (
        <MenuItem icon={<Plus />} reason={newChat.disabledReason} onSelect={newChat.onOpen}>
          New chat
        </MenuItem>
      ) : null}
      {views ? <BranchViewMenuItems {...views} /> : null}
    </>
  );
}

/** The title and its context: the compact bar's, and the wide header's. */
function TitleBlock({ props, compact }: { props: BranchHeaderProps; compact: boolean }) {
  const { title, titleIsBranch, flagged, titleMark, context, contextText, parentSession, onNavigateToSession } = props;
  return (
    <div className="min-w-0 overflow-x-clip text-left" title={`${title} — ${contextText}`}>
      {titleIsBranch ? (
        <BranchName
          data-header-line=""
          name={title}
          title={title}
          namespaceClassName=""
          className={cn("font-semibold tracking-tight text-foreground", compact ? "text-[15px] leading-5" : "text-[13px] leading-4")}
        />
      ) : titleMark || flagged ? (
        <div data-header-line="" className="flex min-w-0 items-center gap-1.5">
          {flagged ? (
            <span role="img" aria-label="Flagged" title="Flagged" className="flex shrink-0">
              <FlagMark onIcon={false} />
            </span>
          ) : null}
          <p className={cn("min-w-0 truncate font-semibold tracking-tight text-foreground", compact ? "text-base leading-5" : "text-sm leading-4")}>{title}</p>
          {titleMark}
        </div>
      ) : (
        <p data-header-line="" className={cn("truncate font-semibold tracking-tight text-foreground", compact ? "text-base leading-5" : "text-sm leading-4")}>
          {title}
        </p>
      )}
      <div data-header-line="" className={cn("flex min-w-0 items-center gap-1 overflow-x-clip text-muted-foreground", compact ? "text-sm leading-4" : "text-xs leading-4")}>
        {parentSession && !compact ? (
          <>
            <ParentSessionLink parent={parentSession} onNavigate={onNavigateToSession} />
            <span aria-hidden="true" className="shrink-0">
              ·
            </span>
          </>
        ) : null}
        {context}
      </div>
    </div>
  );
}

export function BranchHeader(props: BranchHeaderProps) {
  const { placement = "page", leading, review, links = [], subagents, views, newChat, shared, actions, menu, panel, besideSidebar = false } = props;
  const fold = useHeaderFold(
    JSON.stringify([
      props.title,
      !!props.flagged,
      !!props.titleMark,
      props.contextText,
      props.parentSession?.name ?? null,
      review ? [review.review?.shortLabel ?? null, review.review?.kind === "provider" ? review.review.state : null, !!review.none] : null,
      links.map((item) => item.url),
      subagents ? [subagents.activity.count, !!subagents.activity.indicator] : null,
      views
        ? [
            views.git.ahead,
            views.git.behind,
            views.git.newCommits,
            views.git.changes ? [views.git.changes.additions, views.git.changes.deletions] : null,
            views.git.dot,
            views.page ? [views.page.current, views.page.chats ?? null] : null,
            // The open view's button is marked in a heavier face.
            views.chat?.panel?.active ?? null,
          ]
        : null,
      !!newChat,
      shared ? (shared.team?.name ?? true) : false,
      !!actions,
    ]),
  );
  const level = fold.level;
  const showReview = hasReviewMark(review);
  const hasMarks = showReview || links.length > 0;
  const hasCompactDetails = Boolean(props.parentSession || hasMarks || newChat || views);
  const compactMenu = menu ? menu({ details: hasCompactDetails ? <CompactMenuDetails {...props} /> : null, compact: true, sharing: shared?.summary }) : null;
  const inDialog = placement === "dialog";

  const compactBar = (
    <div
      className={cn(
        "grid h-12 grid-cols-[minmax(2.25rem,auto)_minmax(0,1fr)_auto] items-center gap-2 border-b border-border/60 px-3",
        // In the app's fixed header, the bar's background reaches the window's
        // edge and its menu stays beside the page's scrollbar place. It blurs
        // nothing under it: a blur gives the bar a layer of its own, which
        // Safari on iOS leaves blank for a moment when a chat's page jumps.
        inDialog
          ? "shrink-0"
          : "pointer-events-auto absolute inset-x-0 top-0 bg-background pr-[calc(0.75rem+var(--scrollbar-compensation))] shadow-xs md:hidden",
      )}
    >
      {leading ?? <div className="size-9 shrink-0" aria-hidden="true" />}
      <TitleBlock props={props} compact />
      <div className="-mr-1 flex shrink-0 items-center gap-1">
        {panel}
        {compactMenu ?? <div className="size-9 shrink-0" aria-hidden="true" />}
      </div>
    </div>
  );
  if (inDialog) return compactBar;

  const chipsInMenu = level >= HEADER_FOLD.chipsInMenu;
  const compactWide = level >= HEADER_FOLD.compact;
  const wideMenu = menu
    ? menu(
        compactWide
          ? { details: hasCompactDetails ? <CompactMenuDetails {...props} /> : null, compact: true, sharing: shared?.summary }
          : chipsInMenu
            ? { details: hasMarks ? <ChipMenuDetails review={review} links={links} /> : null, compact: false, sharing: shared?.summary }
            : { details: null, compact: false },
      )
    : <div className="size-9 shrink-0" aria-hidden="true" />;

  return (
    <>
      {compactBar}
      <div
        ref={fold.ref}
        className={cn(
          "pointer-events-auto absolute top-0 hidden h-12 min-w-0 items-center gap-2 border-b border-border/60 bg-background/95 px-4 shadow-xs backdrop-blur-xl md:left-[var(--app-sidebar-width)] md:flex",
          // The bar reaches the window's edge, its end beside the page's scrollbar place; or it ends at the chat's
          // sidebar, which is beside that place.
          besideSidebar ? "right-[calc(var(--chat-sidebar-width)+var(--scrollbar-compensation))]" : "right-0 pr-[calc(1rem+var(--scrollbar-compensation))]",
        )}
      >
        {compactWide ? (
          <>
            <div data-header-part="title" className="min-w-0 flex-1 overflow-x-clip">
              <TitleBlock props={props} compact={false} />
            </div>
            <div data-header-part="fixed" className="-mr-1 flex shrink-0 items-center">
              {wideMenu}
            </div>
          </>
        ) : (
          <>
            <div data-header-part="title" className="min-w-0 shrink overflow-x-clip">
              <TitleBlock props={props} compact={false} />
            </div>
            {!chipsInMenu && hasMarks ? (
              <div data-header-part="fixed" className="ml-1 flex shrink-0 items-center gap-1.5">
                {showReview ? <ReviewChip review={review.review} none={review.none} branchName={review.branchName} short={level >= HEADER_FOLD.marksIcons} /> : null}
                <LinkChips items={links} folded={level >= HEADER_FOLD.linksChip} short={level >= HEADER_FOLD.marksIcons} />
              </div>
            ) : null}
            <div data-header-part="fixed" className="ml-auto flex shrink-0 items-center gap-2">
              {subagents ? <SubagentsMenu subagents={subagents} onNavigate={props.onNavigateToSession} /> : null}
              {views ? <BranchViews {...views} iconsOnly={level >= HEADER_FOLD.viewIcons} /> : null}
              {newChat ? <NewChatButton newChat={newChat} short={level >= HEADER_FOLD.wordsShort} /> : null}
              {actions}
              {!chipsInMenu && shared ? <SharedChip {...shared} short={level >= HEADER_FOLD.wordsShort} /> : null}
              <div className="-mr-1 flex shrink-0 items-center">{wideMenu}</div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
