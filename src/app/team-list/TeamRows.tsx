/**
 * The team page's rows: the sidebar's row grammar on a wide page. A session is one line: its status as its icon, its
 * name, the sub-agents at work behind their mark, then what the wide page adds in fixed columns: its owner and status
 * in words ("Priya Shah · waiting for Priya", "You · working"), where it works, its branch's review and the time. Every
 * status has its colour here: whose a session is stands in words, so a teammate's row is not the sidebar's lightest
 * grey (that is the sidebar's member view; this is the team's).
 *
 * Built from the sidebar's parts (row-parts.tsx, its card, menus and keyboard) rather than `SessionRow`, whose
 * teammate's row is grey by design and has no wide columns. The reader's own session opens their chat and has their
 * menu (`ChatActionsMenu`) with "For everyone in <team>": Archive for <team>… and Remove from <team>… (its owner may)
 * and, where they may, Archive branch for <team>…; another member's opens read-only in the team and has a teammate's
 * menu (`TeammateSessionMenu`). E archives the focused conversation as the
 * sidebar's E does: the reader's own (Archive chat, read-only), another member's for the reader alone (Archive for
 * me). Neither leaves the page: it shows the team's place, the same for every member.
 *
 * On the Archive tab a conversation's row says its owner by first name and who archived it for the team and
 * when ("Archived by Alex · Nov 18") instead of its status in words, marks new work since (Active again), and has the
 * archive's menu (`TeamArchiveSessionMenu`): Open, Unarchive for me, and the team's Unarchive for <team> and Remove from
 * <team>….
 *
 * Columns give way as the page narrows: the branch first, then the owner's name and status words (the initial stays);
 * on the Archive tab, who archived it gives way to when. The branch's column is 190 px, 240 px where no
 * heading names the repository and it names it too. On a phone the menu button always shows and there is no card. The
 * card is the sidebar's, with what it says of the reader's own sessions read as the sidebar reads it (their shares,
 * their processes); it opens under the row, right of the names, so it never covers the row it describes.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { Archive, ArchiveRestore, ArrowUpRight, Bot, CircleCheck, ExternalLink, EyeOff, FolderGit2, GitBranch, LoaderCircle, MessageCircleQuestion, MessageSquare, MessagesSquare, MoreHorizontal } from "lucide-react";
import { api } from "@/api/client";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useSessionArchive } from "@/app/archive/session-archive";
import { getChatSessionHref } from "@/app/chat/session-navigation";
import { ChatActionsMenu, type ChatMenuSubagent } from "@/app/components/ChatActionsMenu";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import { buildSessionFamilies, subagentLocation } from "@/app/components/session-family";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { BranchName } from "@/app/sidebar/BranchName";
import { branchGitMark, teammateGitMark, useBranchRowState, type BranchGitMark } from "@/app/sidebar/branch-state";
import { sessionDisplayName, type ListSession, type OwnListSession } from "@/app/sidebar/list-data";
import { MenuItem, MenuSeparator, RowMenu } from "@/app/sidebar/menu";
import { Cell, GitMarkView, HOVER_BUTTON, Indent, mouseEnteredRow, OwnerInitial, RowName, SubagentsMarkButton, subagentsWords } from "@/app/sidebar/row-parts";
import { SessionCard, useCardHost, type CardPlacement } from "@/app/sidebar/RowCard";
import { SessionRowsProvider, useRows, type RowsContext } from "@/app/sidebar/rows-context";
import type { SubagentGroups } from "@/app/sidebar/subagent-groups";
import { familyFacts, groupsToWork, groupsUnder, subagentTree, type TreePlace } from "@/app/sidebar/subagent-tree";
import { Chevron, TreeLines } from "@/app/sessions/table-row-parts";
import { TeammateSessionMenu, toggleArchiveForMe } from "@/app/sidebar/TeammateSessionMenu";
import { QUIET_TEXT, TONE } from "@/app/sidebar/tones";
import { openCloseKeys, useRowsKeyboard } from "@/app/sidebar/tree-keyboard";
import { archiveForMe, unarchiveForMe } from "@/app/teams/reader-choices";
import { OwnSharesProvider } from "@/app/teams/share-indicators";
import { TeamBranchActionsMenu } from "@/app/teams/team-branch-actions";
import { TeamMenuDialogs, TeamSessionMenuGroup, teamArchivedByWords, type TeamMenuDialog, type TeamSessionTarget } from "@/app/teams/team-session-actions";
import { AppLink, PersonAvatar, shortRelativeTime, teamStatusPresentation } from "@/app/teams/team-ui";
import { personFirstName, sessionExecutionOf } from "../../../shared/session-execution";
import { isTeamWorkspaceKey, teamBranchPath, teamSessionPath } from "../../../shared/teams";
import { repositoryShortName, STATUS_CAPTIONS, type TeamBranchInfo, type TeamRowEntry, type TeamSection, type TeamSectionHeader } from "./team-list-model";
import type { TeamConversationArchive, TeamItem } from "./team-list-data";

/** A row of the team page: one line, the sidebar's 16 px columns from the left, its columns 10 px apart, a line
 * between rows, the list's hover and the keyboard's ring. On a touch screen the menu button keeps its room at the end. */
export const TEAM_ROW =
  "group/row relative flex min-w-0 select-none items-center border-t border-border px-3 text-xs outline-none first:border-t-0 hover:bg-muted data-[menu=open]:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 touch:pr-[34px]";
/** The name's room before the columns, and the same while the menu button shows: the button takes the time's place. */
export const NAME_ROOM = { "--room": "10px", "--room-hover": "10px" } as CSSProperties;
/** The last column, the time: the menu button takes its place while the row is pointed at, focused or its menu open. */
export const LAST_PLACE = "mouse:group-hover/row:invisible mouse:group-focus-visible/row:invisible mouse:group-data-[menu=open]/row:invisible";
/** The Archive tab's review column, the last where the row is wide enough to say who archived it: the menu
 * button takes its place there; narrower, the time when it was archived is last, and gives way to it. */
const WIDE_LAST_PLACE =
  "@min-[44rem]/team:mouse:group-hover/row:invisible @min-[44rem]/team:mouse:group-focus-visible/row:invisible @min-[44rem]/team:mouse:group-data-[menu=open]/row:invisible";

type TeamRows = {
  team: { slug: string; name: string; role: "admin" | "member" };
  viewerId: string | null;
  tabStopKey: string | null;
  onRowFocus: (key: string) => void;
  card?: { show: (key: string, element: HTMLElement) => void; hide: (key: string) => void };
  /** A session's sub-agents' group (subagent-tree.ts): its chevron opens or closes it (`deep`, Alt-click: every level
   * under it), its mark opens the way to every sub-agent at work under it, its "n more" shows ten more. */
  toggleGroup: (session: ListSession, open: boolean, deep: boolean) => void;
  openWork: (session: ListSession) => void;
  showMore: (sessionId: string) => void;
  /** The reader's own listed sessions on a branch that still hold execution: what Delete branch… is refused for. */
  ownBusy: (projectId: string, branchName: string) => number;
  /** The processes running on one of the reader's own branches, for its menu's Delete branch…. */
  branchProcesses: (projectId: string, branchName: string) => number;
  /** All of a session's sub-agents the page has, each with its depth under it, for Sub-agents (n) in the reader's own
   * session's menu. */
  descendants: (sessionId: string) => Array<{ item: TeamItem; depth: number }>;
  parentName: (sessionId: string) => string | undefined;
  /** "n more": a group's next page. */
  onMore: (group: string) => void;
  now: number;
};

const RowsContextOfTeam = createContext<TeamRows | null>(null);
function useTeamRows(): TeamRows {
  const value = useContext(RowsContextOfTeam);
  if (!value) throw new Error("The team page's rows need their list");
  return value;
}

/** Keys a row answers to itself: Enter opens it, the menu key (or Shift+F10) opens its menu, and E archives (or
 * unarchives) a conversation as the sidebar's rows do (`archiveKey`). */
function rowKeys(event: KeyboardEvent<HTMLDivElement>, link: HTMLAnchorElement | null, openMenu?: () => void, archiveKey?: () => void) {
  if (event.target !== event.currentTarget) return;
  if (event.key === "Enter") {
    event.preventDefault();
    link?.click();
  } else if (openMenu && (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey))) {
    event.preventDefault();
    openMenu();
  } else if (archiveKey && (event.key === "e" || event.key === "E") && !event.altKey && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    archiveKey();
  }
}

/** The width of a column: a chevron's or an icon's cell. */
const COLUMN = 16;
/** The rows' padding before their first column (`TEAM_ROW`'s `px-3`): where the tree's lines start. */
const ROW_START = 12;

/** On a phone the chevron's target is 44 px wide and as tall as the row (36 px), around its 16 px cell. */
const PHONE_CHEVRON_TARGET = "max-md:before:absolute max-md:before:-inset-x-[14px] max-md:before:-inset-y-[10px] max-md:before:content-['']";

/** The sidebar's tree in a team row (SessionRow's): the lines from the icon of the session above it, its indent, and
 * the chevron of a session with sub-agents in the column before its icon, in a gap of its own line. */
function TreePart({ level, tree, name, onToggle }: { level: number; tree: TreePlace; name: string; onToggle: (deep: boolean) => void }) {
  return (
    <>
      <TreeLines depth={tree.depth} last={tree.last} stem={tree.open && tree.children > 0} step={COLUMN} offset={ROW_START + (level - tree.depth - 1) * COLUMN} gap={tree.children > 0 ? "7px" : undefined} />
      {tree.children > 0 ? (
        <>
          <Indent level={level - 1} step={COLUMN} />
          <Chevron expandable open={tree.open} onToggle={onToggle} label={`the sub-agents of ${name}`} size={COLUMN} className={PHONE_CHEVRON_TARGET} />
        </>
      ) : (
        <Indent level={level} step={COLUMN} />
      )}
    </>
  );
}

/**
 * What a row shows in its review column, as the sidebar's rows draw it: the reader's own session its
 * branch's git mark (the review, its state's icon and label in its colour, with the amber dot while something isn't
 * pushed; else what the remote doesn't have, or the merge), a teammate's session its branch's review alone. Its card
 * says it in words and links the review.
 */
function useRowGitMark(session: ListSession, branch: TeamBranchInfo | undefined, shown: boolean): BranchGitMark | null {
  const rows = useTeamRows();
  const target = shown && session.kind === "own" && session.target.type === "project" ? session.target : null;
  const state = useBranchRowState(target?.projectId, target?.branchName, { enabled: !!target });
  if (!shown) return null;
  if (session.kind === "own") return target ? branchGitMark(state, { working: rows.ownBusy(target.projectId, target.branchName) > 0 }) : null;
  return teammateGitMark(branch?.review);
}

/** A git mark in the 52 px review column, cut with an ellipsis where its label is longer. */
function GitMarkCell({ mark, className }: { mark: BranchGitMark | null; className?: string }) {
  return (
    <span className={cn("ml-2.5 flex w-[52px] min-w-0 shrink-0 items-center", className)} title={mark?.label}>
      {mark ? <GitMarkView mark={mark} /> : null}
    </span>
  );
}

/** Where a session works, linking its branch's team page: its branch, and its repository's short name where no
 * heading names the repository (up to 86 px of it, the rest for the branch). An account workspace conversation (no
 * branch) says so, linking nothing: it has no branch page. */
function WhereCell({ repositoryLabel, repositoryKey, branchName, place }: { repositoryLabel?: string; repositoryKey: string; branchName: string | null; place: boolean }) {
  const { team } = useTeamRows();
  if (branchName === null)
    return (
      <span title={`${repositoryLabel ?? "No project"}: a chat without a project, which has no branch, code or Git`} className="flex min-w-0 max-w-full items-center gap-1 text-[10.5px] text-slate-600 dark:text-slate-300">
        <span className="min-w-0 truncate">{place && repositoryLabel ? repositoryLabel : "No project"}</span>
      </span>
    );
  return (
    <AppLink
      href={teamBranchPath(team.slug, repositoryKey, branchName)}
      tabIndex={-1}
      title={`${place && repositoryLabel ? `${repositoryLabel}: ` : ""}${branchName}. Open the branch's team page`}
      onClick={(event) => event.stopPropagation()}
      className="relative z-[1] flex min-w-0 max-w-full items-center gap-1 text-[10.5px] text-slate-600 hover:underline dark:text-slate-300"
    >
      {place && repositoryLabel ? (
        <span className="max-w-[86px] shrink-0 truncate font-medium">{repositoryShortName(repositoryLabel)}</span>
      ) : null}
      {place && repositoryLabel ? <span aria-hidden="true" className={TONE.t3}>·</span> : null}
      <BranchName name={branchName} className="min-w-0 flex-1 leading-4" title={branchName} />
    </AppLink>
  );
}

/** The Archive tab's mark of new work in a conversation since it was archived for the team: the work stays
 * in the archive, so nothing comes back into anyone's sidebar by itself; the mark shows the team it is moving again. */
function ActiveAgainMark() {
  return (
    <span
      title="New work since it was archived. It stays in the archive."
      className={cn(
        "ml-1.5 inline-flex shrink-0 items-center gap-1 rounded-full border border-cyan-600/30 bg-cyan-600/[0.06] px-1.5 text-[10px] font-medium leading-4 dark:border-cyan-400/30 dark:bg-cyan-400/[0.08]",
        TONE.liveText,
      )}
    >
      <LoaderCircle className="size-3" aria-hidden="true" />
      Active again
    </span>
  );
}

/** A session's row. */
function TeamSessionRow({ entry }: { entry: Extract<TeamRowEntry, { kind: "session" }> }) {
  const rows = useTeamRows();
  const { item, level, nested, tree, work, columns, branch, archive } = entry;
  const { row, session } = item;
  const link = useRef<HTMLAnchorElement>(null);
  const element = useRef<HTMLDivElement>(null);
  // The card opens under the row from its sub-agents' column (above it where there is no room below): beside the name
  // it would cover what the row offers, the sub-agents' disclosure first.
  const cardAnchor = useRef<HTMLSpanElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [teamDialog, setTeamDialog] = useState<TeamMenuDialog | null>(null);
  const sessionArchive = useSessionArchive();
  const own = session.kind === "own";
  const teammate = session.kind === "teammate" ? session : null;
  const name = sessionDisplayName(session);
  const status = teamStatusPresentation(row, rows.viewerId);
  const who = own ? "You" : row.owner.name;
  // The Archive tab says whose it is by first name, and who archived it for the team and when.
  const archived = columns.owner === "archive";
  const archivedBy = archive && !nested ? teamArchivedByWords(archive, rows.viewerId, rows.now) : null;
  // A sub-agent says where it works when that isn't where its conversation's main session works: in the column where
  // the section has one, else after its name (under a branch's heading, on a branch's page).
  const otherRepository = row.repositoryKey !== entry.mainRepositoryKey;
  const elsewhere = nested && (otherRepository || row.branchName !== entry.mainBranch);
  const showWhere = columns.where !== "none" && (!nested || elsewhere);
  const whereAfterName = columns.where === "none" && elsewhere;
  const at = row.activeAt;
  const gitMark = useRowGitMark(session, branch, columns.review && !nested);
  // The mark of a closed group: what it hides of the sub-agents at work below it.
  const mark = !tree.open && work ? work : undefined;
  const subagentWords = mark ? subagentsWords(mark, own ? "your answer" : `${row.owner.name}'s answer`) : "";
  const toggle = (deep: boolean) => rows.toggleGroup(session, tree.open, deep);
  const anchor = () => cardAnchor.current ?? element.current;
  // E, the sidebar's key: on Active a conversation's row archives it, the reader's
  // own (read-only: Archive chat, a main session's) or another member's for the reader alone (Archive for me), and
  // unarchives it again. Neither takes it off this page. A sub-agent archives with its conversation; the Archive tab's
  // rows have their menu.
  const ownArchived = session.kind === "own" && !!session.archive;
  const archiveKey =
    nested || archive || (session.kind === "own" && session.parentSessionId)
      ? undefined
      : teammate
        ? () => void toggleArchiveForMe(teammate, name)
        : () => void (ownArchived ? sessionArchive.unarchive([session.id]) : sessionArchive.archive([session.id]));
  // Closed, the menu gives the focus back to the row itself (`RowMenu`).
  const onMenuOpenChange = (open: boolean) => {
    setMenuOpen(open);
    if (open) rows.card?.hide(entry.key);
  };
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={entry.depth}
      aria-expanded={tree.children > 0 ? tree.open : undefined}
      aria-label={[
        name,
        `${own ? "your" : `${row.owner.name}'s`} ${nested ? "sub-agent" : "chat"}`,
        status.words,
        archive?.activeAgain && !nested ? "active again" : null,
        archivedBy,
        showWhere || whereAfterName ? row.branchName : null,
        gitMark?.label ?? null,
        mark ? subagentWords : null,
      ]
        .filter(Boolean)
        .join(", ")}
      aria-keyshortcuts={archiveKey ? "E" : undefined}
      tabIndex={rows.tabStopKey === entry.key ? 0 : -1}
      data-list-row=""
      data-row-key={entry.key}
      data-parent-key={entry.parentKey}
      data-menu={menuOpen ? "open" : undefined}
      className={cn(TEAM_ROW, nested ? "h-7 touch:h-9" : "h-[30px] touch:h-9")}
      style={NAME_ROOM}
      onFocus={(event) => {
        rows.onRowFocus(entry.key);
        if (event.target === event.currentTarget && event.currentTarget.matches(":focus-visible")) rows.card?.show(entry.key, anchor()!);
      }}
      onBlur={() => rows.card?.hide(entry.key)}
      onPointerEnter={(event) => mouseEnteredRow(event) && rows.card?.show(entry.key, anchor()!)}
      onPointerLeave={(event) => event.pointerType === "mouse" && rows.card?.hide(entry.key)}
      onKeyDown={(event) => {
        if (tree.children > 0 && openCloseKeys(event, tree.open, () => toggle(false))) return;
        rowKeys(event, link.current, () => setMenuOpen(true), archiveKey);
      }}
    >
      {session.kind === "own" && session.target.type === "project" ? (
        <Link
          ref={link}
          to={APP_ROUTE_PATHS.branchChat}
          params={{ projectId: session.target.projectId, branchName: session.target.branchName, sessionId: session.id }}
          tabIndex={-1}
          aria-hidden="true"
          draggable={false}
          onClick={() => rows.card?.hide(entry.key)}
          className="absolute inset-0"
        />
      ) : (
        <Link
          ref={link}
          to={APP_ROUTE_PATHS.teamSession}
          params={{ team: rows.team.slug, sessionId: session.id }}
          tabIndex={-1}
          aria-hidden="true"
          draggable={false}
          onClick={() => rows.card?.hide(entry.key)}
          className="absolute inset-0"
        />
      )}
      <TreePart level={level} tree={tree} name={name} onToggle={toggle} />
      <Cell>
        {row.archived ? (
          // Frozen: its owner archived it, or its branch. Their own archive, never the team's: it stays
          // here, read-only, with the archive's icon in its status's place, dimmed, as the sidebar's row shows it.
          <Archive className={cn("size-3", TONE.dim)} aria-label="Archived" />
        ) : (
          <SessionStatusIcon
            indicator={status.indicator}
            palette="list"
            fallback={nested ? <Bot className={cn("size-3", TONE.dim)} aria-label="Sub-agent" /> : <MessageSquare className={cn("size-3", TONE.dim)} aria-label="Idle" />}
          />
        )}
      </Cell>
      {archive?.activeAgain && !nested ? (
        // Active again right after the name, which gives way to it.
        <span className="pointer-events-none flex min-w-0 flex-1 items-center pl-0.5 pr-2.5">
          <span className={cn("list-caps min-w-0 truncate", TONE.t1)}>{name}</span>
          <ActiveAgainMark />
        </span>
      ) : (
        <span className="flex min-w-0 flex-1 items-center">
          {/* On the wide row the owner's words, the branch and the time are quieter, so the name leads whatever its
              status; the status has its icon's colour and its words. A sub-agent's row stays a shade lighter. */}
          <RowName className={nested ? TONE.t2 : TONE.t1}>{name}</RowName>
          {whereAfterName ? (
            <span className="flex max-w-[45%] shrink-0 items-center gap-1 pr-2.5 text-[10.5px] text-slate-600 dark:text-slate-300">
              {otherRepository ? <span className="max-w-[86px] shrink-0 truncate font-medium">{repositoryShortName(entry.repositoryLabel ?? row.repositoryKey)}</span> : null}
              {otherRepository ? <span aria-hidden="true" className={TONE.t3}>·</span> : null}
              {row.branchName === null ? (
                <span className="min-w-0 flex-1 truncate leading-4">No project</span>
              ) : (
                <BranchName name={row.branchName} className="min-w-0 flex-1 leading-4" title={row.branchName} />
              )}
            </span>
          ) : null}
        </span>
      )}
      {/* The sub-agents at work, right after the name: the time is the last place here. */}
      <span ref={cardAnchor} className="flex w-[26px] shrink-0 items-center justify-end self-stretch">
        {mark ? (
          <span className="relative z-[1] flex">
            <SubagentsMarkButton active={mark.active} running={mark.running} asking={mark.asking} grey={false} onToggle={() => rows.openWork(session)} label={`Show ${subagentWords}`} />
          </span>
        ) : null}
      </span>
      {archived ? (
        <>
          {/* Whose it is, by first name, then who archived it for the team and when; narrower, the initial alone, and
              when it was archived at the row's end. A sub-agent's row says its status. */}
          <span className="ml-2.5 hidden w-[110px] min-w-0 shrink-0 items-center gap-1.5 text-[11px] text-slate-600 @min-[36rem]/team:flex dark:text-slate-300">
            {nested ? null : <OwnerInitial name={row.owner.name} />}
            <span className="list-caps min-w-0 truncate">{nested ? status.words : own ? "You" : personFirstName(row.owner.name)}</span>
          </span>
          <span className="ml-2.5 flex w-3.5 shrink-0 @min-[36rem]/team:hidden">{nested ? null : <OwnerInitial name={row.owner.name} />}</span>
          <span className="list-caps ml-2.5 hidden w-[190px] min-w-0 shrink-0 truncate text-[11px] text-slate-600 @min-[44rem]/team:block dark:text-slate-300" title={archivedBy ?? undefined}>
            {archivedBy}
          </span>
        </>
      ) : (
        <>
          {/* Whose it is and how it does, in words where the page is wide; the initial alone where it is narrow. */}
          <span className={cn("ml-2.5 hidden min-w-0 shrink-0 items-center gap-1.5 text-[11px] text-slate-600 @min-[36rem]/team:flex dark:text-slate-300", columns.owner === "person" ? "w-[200px]" : "w-[150px]")}>
            {columns.owner === "person" && !nested ? <OwnerInitial name={row.owner.name} /> : null}
            <span className="list-caps min-w-0 truncate">{columns.owner === "person" && !nested ? `${who} · ${status.words}` : status.words}</span>
          </span>
          {columns.owner === "person" ? <span className="ml-2.5 flex w-3.5 shrink-0 @min-[36rem]/team:hidden">{nested ? null : <OwnerInitial name={row.owner.name} />}</span> : null}
        </>
      )}
      {columns.where !== "none" ? (
        <span className={cn("ml-2.5 hidden min-w-0 shrink-0 @min-[54rem]/team:flex", columns.where === "place" ? "w-[240px]" : "w-[190px]")}>
          {showWhere ? <WhereCell repositoryLabel={entry.repositoryLabel} repositoryKey={row.repositoryKey} branchName={row.branchName} place={columns.where === "place" || (nested && otherRepository)} /> : null}
        </span>
      ) : null}
      {columns.review ? <GitMarkCell mark={gitMark} className={archived ? WIDE_LAST_PLACE : undefined} /> : null}
      {archived ? (
        archive && !nested ? (
          <time
            dateTime={archive.archivedAt}
            title={`Archived ${new Date(archive.archivedAt).toLocaleString()}`}
            className={cn("list-caps ml-2.5 w-10 shrink-0 text-right text-[10.5px] tabular-nums @min-[44rem]/team:hidden", QUIET_TEXT, LAST_PLACE)}
          >
            {shortRelativeTime(archive.archivedAt, rows.now)}
          </time>
        ) : (
          <span className="ml-2.5 w-10 shrink-0 @min-[44rem]/team:hidden" />
        )
      ) : (
        <time dateTime={at} title={new Date(at).toLocaleString()} className={cn("list-caps ml-2.5 w-10 shrink-0 text-right text-[10.5px] tabular-nums", QUIET_TEXT, LAST_PLACE)}>
          {shortRelativeTime(at, rows.now)}
        </time>
      )}
      {archive ? (
        <TeamArchiveSessionMenu
          session={session}
          owner={row.owner}
          name={name}
          archive={archive}
          frozen={!!row.archived}
          nested={nested}
          open={menuOpen}
          onOpenChange={onMenuOpenChange}
          onTeamDialog={setTeamDialog}
        />
      ) : session.kind === "own" ? (
        <OwnSessionMenu
          session={session}
          owner={row.owner}
          name={name}
          frozen={!!row.archived}
          nested={nested}
          open={menuOpen}
          onOpenChange={onMenuOpenChange}
          branch={branch}
          onTeamDialog={setTeamDialog}
        />
      ) : (
        <TeammateSessionMenu session={session} displayName={name} open={menuOpen} onOpenChange={onMenuOpenChange} nested={nested} teamPage />
      )}
      <TeamMenuDialogs dialog={teamDialog} onClose={() => setTeamDialog(null)} />
    </div>
  );
}

/**
 * The reader's own session's menu: the sidebar's (`ChatActionsMenu`, with its branch's group), and, on a conversation's
 * row, "For everyone in <team>": Archive for <team>… and Remove from <team>…, which its owner may, and
 * where they may (a team admin, or a member whose work on it the team reads), Archive branch for <team>….
 */
function OwnSessionMenu({
  session,
  owner,
  name,
  frozen,
  nested,
  open,
  onOpenChange,
  branch,
  onTeamDialog,
}: {
  session: OwnListSession;
  owner: { id: string; name: string };
  name: string;
  /** The reader archived it, or its branch (its row's `archived`): the team's confirmation says it stays archived. */
  frozen: boolean;
  nested: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branch?: TeamBranchInfo;
  onTeamDialog: (dialog: TeamMenuDialog) => void;
}) {
  const rows = useTeamRows();
  const { projectSlug } = useRows();
  const target = session.target.type === "project" ? session.target : null;
  const state = useBranchRowState(target?.projectId, target?.branchName, { enabled: open });
  const execution = sessionExecutionOf(session);
  const subagents: ChatMenuSubagent[] = rows.descendants(session.id).map(({ item: { session: child }, depth }) => ({
    id: child.id,
    name: sessionDisplayName(child),
    target: child.kind === "own" ? child.target : session.target,
    // Where the reader's own sub-agent works; a teammate's session among them has no checkout of the reader's to name.
    location: child.kind === "own" ? subagentLocation(session.target, child.target, projectSlug) : undefined,
    execution: child.execution,
    agentRunning: child.agentRunning,
    agentWaiting: child.agentWaiting,
    depth,
  }));
  const parentName = rows.parentName(session.id);
  const team = { slug: rows.team.slug, name: rows.team.name };
  return (
    <ChatActionsMenu
      chat={parentName ? { ...session, parentName } : session}
      displayName={name}
      open={open}
      onOpenChange={onOpenChange}
      subagents={subagents}
      branch={
        target
          ? {
              target: { projectId: target.projectId, projectSlug: "", branchName: target.branchName },
              state,
              facts: { sessions: null, busy: rows.ownBusy(target.projectId, target.branchName), ownBusy: execution.busy, processes: rows.branchProcesses(target.projectId, target.branchName) },
            }
          : undefined
      }
      extraItems={
        nested ? undefined : (
          <TeamSessionMenuGroup
            team={team}
            session={{ team, sessionId: session.id, name, owner, own: true, frozen }}
            // Archived for the team on its own (a branch's team page lists such rows among the live ones).
            sessionArchived={(session.teamArchives ?? []).some((archive) => archive.team.slug === team.slug && archive.scope === "session")}
            branch={branch?.canManage ? { team, repositoryKey: branch.repositoryKey, branchName: branch.branchName } : null}
            onDialog={onTeamDialog}
          />
        )
      }
    />
  );
}

/**
 * A conversation's menu on the Archive tab: Open; for another member's, Unarchive for me (back in the
 * reader's own list, still in the team's archive), or Archive for me where the reader keeps it in their list; and, for
 * the team's admins and its owner (`canManage`), "For everyone in <team>": Unarchive for <team> and Remove from
 * <team>…. A sub-agent's row opens it; its conversation's actions are on the conversation's row.
 */
function TeamArchiveSessionMenu({
  session,
  owner,
  name,
  archive,
  frozen,
  nested,
  open,
  onOpenChange,
  onTeamDialog,
}: {
  session: ListSession;
  owner: { id: string; name: string };
  name: string;
  archive: TeamConversationArchive;
  /** Its owner archived it, or its branch (its row's `archived`). */
  frozen: boolean;
  nested: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTeamDialog: (dialog: TeamMenuDialog) => void;
}) {
  const rows = useTeamRows();
  const team = { slug: rows.team.slug, name: rows.team.name };
  const teammate = session.kind === "teammate" ? session : null;
  const href = session.kind === "own" ? getChatSessionHref(session.target, session.id) : teamSessionPath(team.slug, session.id);
  const label = teammate ? `Actions for ${owner.name}'s ${nested ? "sub-agent" : "chat"} ${name}` : `Actions for ${name}`;
  const subject = { target: { kind: "session" as const, sessionId: session.id }, name, ownerName: personFirstName(owner.name) };
  const target: TeamSessionTarget = { team, sessionId: session.id, name, owner, own: !teammate, frozen };
  return (
    <RowMenu
      open={open}
      onOpenChange={onOpenChange}
      label={label}
      trigger={
        <button
          type="button"
          tabIndex={-1}
          aria-label={label}
          title="Actions"
          data-row-menu-button=""
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          className={HOVER_BUTTON}
        >
          <MoreHorizontal />
        </button>
      }
    >
      <MenuItem icon={<ArrowUpRight />} href={href}>
        Open
      </MenuItem>
      {teammate && !nested ? (
        // Archived for the reader unless they kept it in their list (Unarchive for me): the team page's place says which.
        teammate.place.archived ? (
          <MenuItem icon={<ArchiveRestore />} hint={`Back in your list. It stays in ${team.name}'s archive.`} onSelect={() => void unarchiveForMe([subject])}>
            Unarchive for me
          </MenuItem>
        ) : (
          <MenuItem icon={<Archive />} onSelect={() => void archiveForMe([subject])}>
            Archive for me
          </MenuItem>
        )
      ) : null}
      {archive.canManage && !nested ? (
        <>
          <MenuSeparator />
          <TeamSessionMenuGroup team={team} session={target} sessionArchived branch={null} onDialog={onTeamDialog} />
        </>
      ) : null}
    </RowMenu>
  );
}

/** A section's heading, the first row of its box: a repository (with its page on the host), a member, or a status's
 * caption. */
export function SectionHeaderRow({ rowKey, header, tabStop, onFocusRow }: { rowKey: string; header: TeamSectionHeader; tabStop: boolean; onFocusRow: (key: string) => void }) {
  return (
    <div
      role="treeitem"
      aria-level={1}
      aria-label={headerLabel(header)}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      className="relative flex h-8 min-w-0 items-center gap-2 bg-muted px-3 text-xs font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 touch:h-9"
      onFocus={() => onFocusRow(rowKey)}
    >
      {header.kind === "repository" && isTeamWorkspaceKey(header.repository.key) ? (
        // A member's account workspace chats: no repository.
        <>
          <MessagesSquare className={cn("size-3.5 shrink-0", TONE.dim)} aria-hidden="true" />
          <span className="min-w-0 truncate" title={header.repository.label}>
            {header.repository.label}
          </span>
          <span className="flex-1" />
        </>
      ) : header.kind === "repository" ? (
        <>
          <FolderGit2 className={cn("size-3.5 shrink-0", TONE.dim)} aria-hidden="true" />
          <span className="min-w-0 truncate font-mono text-[12px]" title={header.repository.label}>
            {header.repository.label}
          </span>
          <span className="flex-1" />
          {header.repository.webUrl ? (
            <a href={header.repository.webUrl} target="_blank" rel="noreferrer noopener" tabIndex={-1} className="inline-flex shrink-0 items-center gap-1 text-[11px] font-normal text-slate-600 hover:text-foreground dark:text-slate-300">
              <ExternalLink className="size-3" aria-hidden="true" />
              Repository
            </a>
          ) : null}
        </>
      ) : header.kind === "member" ? (
        <>
          <PersonAvatar person={header.member} className="size-4 text-[9px]" />
          <span className="min-w-0 truncate">{header.member.name}</span>
          {header.you ? <span className={cn("font-normal", TONE.t3)}>you</span> : null}
        </>
      ) : (
        <>
          {header.bucket === 1 ? (
            <MessageCircleQuestion className={cn("size-3.5", TONE.ask)} aria-hidden="true" />
          ) : header.bucket === 2 ? (
            <LoaderCircle className={cn("size-3.5", TONE.live)} aria-hidden="true" />
          ) : (
            <CircleCheck className={cn("size-3.5", TONE.ok)} aria-hidden="true" />
          )}
          <span>{STATUS_CAPTIONS[header.bucket]}</span>
          <span className={cn("font-normal tabular-nums", TONE.t3)}>{header.count}</span>
        </>
      )}
    </div>
  );
}

function headerLabel(header: TeamSectionHeader): string {
  if (header.kind === "repository") return isTeamWorkspaceKey(header.repository.key) ? header.repository.label : `Repository ${header.repository.label}`;
  if (header.kind === "member") return `${header.member.name}${header.you ? " (you)" : ""}`;
  return `${STATUS_CAPTIONS[header.bucket]}, ${header.count}`;
}

/** A branch's heading, in the grouping by branch: its name, its review and, for whoever may, the team's actions on
 * it, which the menu key opens too. It opens the branch's team page. */
function TeamBranchHeadingRow({ entry }: { entry: Extract<TeamRowEntry, { kind: "branch" }> }) {
  const rows = useTeamRows();
  const link = useRef<HTMLAnchorElement>(null);
  const element = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const { branch } = entry;
  // The team's branch: its review alone, as every member's rows under it would show it.
  const gitMark = teammateGitMark(branch.review);
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={entry.depth}
      aria-label={[`Branch ${branch.branchName}`, gitMark?.label ?? null].filter(Boolean).join(", ")}
      tabIndex={rows.tabStopKey === entry.key ? 0 : -1}
      data-list-row=""
      data-row-key={entry.key}
      data-parent-key={entry.parentKey}
      data-menu={menuOpen ? "open" : undefined}
      className={cn(TEAM_ROW, "h-[26px] bg-muted/40 touch:h-8")}
      style={NAME_ROOM}
      onFocus={() => rows.onRowFocus(entry.key)}
      onKeyDown={(event) => rowKeys(event, link.current, branch.canManage ? () => setMenuOpen(true) : undefined)}
    >
      <AppLink ref={link} href={branch.path} tabIndex={-1} aria-hidden="true" className="absolute inset-0">
        <span className="sr-only">{branch.branchName}</span>
      </AppLink>
      <Cell>
        <GitBranch className={cn("size-3", TONE.dim)} aria-hidden="true" />
      </Cell>
      <span className="pointer-events-none min-w-0 flex-1 pl-0.5 pr-2.5">
        <BranchName name={branch.branchName} className={cn("text-[11.5px] leading-4", TONE.t2)} />
      </span>
      <GitMarkCell mark={gitMark} />
      <span className="ml-2.5 flex w-10 shrink-0 justify-end">
        {branch.canManage ? (
          <TeamBranchActionsMenu
            target={{ team: rows.team, repositoryKey: branch.repositoryKey, branchName: branch.branchName }}
            teamArchive={null}
            open={menuOpen}
            onOpenChange={setMenuOpen}
            returnFocus={() => element.current?.focus({ preventScroll: true })}
            className="relative z-[1] invisible group-hover/row:visible group-focus-within/row:visible group-focus-visible/row:visible group-data-[menu=open]/row:visible has-[[data-state=open]]:visible touch:visible"
          />
        ) : null}
      </span>
    </div>
  );
}

/** "n more": a group's next page (ten), or the page of the grouping by status ("Show more"). Quiet, nothing on
 * hover. */
export function MoreRow({
  rowKey,
  parentKey,
  depth,
  label,
  children,
  tabStop,
  onFocusRow,
  onActivate,
  level = 0,
  lines,
}: {
  rowKey: string;
  parentKey?: string;
  depth: number;
  label: string;
  children: ReactNode;
  tabStop: boolean;
  onFocusRow: (key: string) => void;
  onActivate: () => void;
  /** Columns of indent (a sub-agents' group's "n more", at its sub-agents' level), and the tree's lines it is on. */
  level?: number;
  lines?: ReactNode;
}) {
  return (
    <div
      role="treeitem"
      aria-level={depth}
      aria-label={label}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-parent-key={parentKey}
      className={cn(TEAM_ROW, "h-[26px] cursor-pointer touch:h-9")}
      style={NAME_ROOM}
      onClick={onActivate}
      onFocus={() => onFocusRow(rowKey)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        onActivate();
      }}
    >
      {lines}
      <Indent level={level} step={COLUMN} />
      <Cell />
      <RowName className={cn("text-[11px]", QUIET_TEXT)}>{children}</RowName>
    </div>
  );
}

/** A row's card: the sidebar's, and the sub-agents the team can't read, which the list doesn't show. */
function TeamCard({ item, unreadable, teamName, onClose }: { item: TeamItem; unreadable: number; teamName: string; onClose?: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <SessionCard session={item.session} onClose={onClose} />
      {unreadable > 0 ? (
        <div className="flex items-center gap-2">
          <span className="flex w-3 shrink-0 justify-center">
            <EyeOff className={cn("size-3", TONE.dim)} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 leading-4">
            {unreadable === 1 ? "1 sub-agent isn't" : `${unreadable} sub-agents aren't`} shared with {teamName}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** The card under its row (`useCardHost`), as wide rows need it. */
const CARD_BELOW: CardPlacement = { side: "bottom" };

/**
 * The team page's rows, as one tree: the list is one stop in the tab order; Up and Down move through its rows,
 * Home and End to its ends, Right into a session's open sub-agents and Left back to the row above them; Enter opens a
 * row, and the menu key a session's menu. A section is a box, its heading the first row.
 */
export function TeamTree({
  label,
  sections,
  items,
  team,
  viewerId,
  unreadable,
  groups,
  onMore,
  now,
}: {
  label: string;
  sections: readonly TeamSection[];
  items: ReadonlyMap<string, TeamItem>;
  team: { slug: string; name: string; role: "admin" | "member" };
  viewerId: string | null;
  unreadable: Readonly<Record<string, number>>;
  /** The sub-agents' groups open in the page (subagent-groups.ts), which its model was laid out with. */
  groups: Pick<SubagentGroups, "setGroups" | "showMore">;
  onMore: (group: string) => void;
  now: number;
}) {
  const phone = useSidebarLayout() === "phone";
  const ownListed = useMemo(() => [...items.values()].some(({ session }) => session.kind === "own"), [items]);
  // The processes of the reader's own sessions, for their branch's menu: the sidebar's query (processes.ts,
  // use-branch-data.ts), whose answer the same key shares and the change feed refreshes. The card reads it itself.
  const processesQuery = api.getActiveProcessRuns.useQuery({ queryKey: ["getActiveProcessRuns", "sidebar"], queryData: { query: {} }, enabled: ownListed });
  const processes = useMemo(() => {
    const bySession = new Map<string, number>();
    const byBranch = new Map<string, number>();
    for (const process of processesQuery.data?.status === 200 ? processesQuery.data.payload.processes : []) {
      bySession.set(process.sessionId, (bySession.get(process.sessionId) ?? 0) + 1);
      if (process.target.type === "project") {
        const key = `${process.target.projectId}\u0000${process.target.branchName}`;
        byBranch.set(key, (byBranch.get(key) ?? 0) + 1);
      }
    }
    return { bySession, byBranch };
  }, [processesQuery.data]);
  const ownBusy = useCallback(
    (projectId: string, branchName: string) =>
      [...items.values()].filter(({ session }) => session.kind === "own" && session.target.type === "project" && session.target.projectId === projectId && session.target.branchName === branchName && sessionExecutionOf(session).busy).length,
    [items],
  );
  const entries = useMemo(() => sections.flatMap((section) => section.entries), [sections]);
  const byKey = useMemo(() => new Map(entries.map((entry) => [entry.key, entry])), [entries]);
  const keyboard = useRowsKeyboard(useMemo(() => entries.map((entry) => entry.key), [entries]));
  const host = useCardHost((key, close) => {
    const entry = byKey.get(key);
    return entry?.kind === "session" ? <TeamCard item={entry.item} unreadable={unreadable[entry.item.row.id] ?? 0} teamName={team.name} onClose={close} /> : null;
  }, !phone, CARD_BELOW);
  const families = useMemo(() => {
    const all = [...items.values()];
    return {
      all: buildSessionFamilies(all.map((item) => item.session)),
      own: buildSessionFamilies(all.flatMap((item) => (item.session.kind === "own" ? [item.session] : []))),
      teammates: buildSessionFamilies(all.flatMap((item) => (item.session.kind === "teammate" ? [item.session] : []))),
    };
  }, [items]);
  const rowsValue = useMemo<Partial<RowsContext>>(() => {
    // What the card calls a session's project: the reader's own by its slug, a teammate's by its repository.
    const labels = new Map<string, string>();
    for (const { row, session } of items.values()) {
      if (session.kind === "own" && session.target.type === "project" && row.projectSlug !== null) labels.set(session.target.projectId, row.projectSlug);
      else if (session.kind === "teammate" && session.readerProjectId) labels.set(session.readerProjectId, repositoryShortName(row.repositoryKey));
    }
    return {
      ownFamilies: families.own,
      teammateFamilies: families.teammates,
      projectLabel: (projectId) => (projectId === null ? "No project" : (labels.get(projectId) ?? "Project")),
      projectSlug: (projectId) => labels.get(projectId),
      // What the card says of an own session's branch: whether one of the reader's listed sessions still works on it.
      branchFacts: (projectId, branchName) => ({ sessions: null, busy: ownBusy(projectId, branchName), archiving: false, state: null }),
      teams: new Map([[team.slug, { name: team.name, role: team.role }]]),
    };
  }, [items, families, ownBusy, team]);
  const { setGroups, showMore } = groups;
  const value = useMemo<TeamRows>(
    () => ({
      team: { slug: team.slug, name: team.name, role: team.role },
      viewerId,
      tabStopKey: keyboard.tabStopKey,
      onRowFocus: keyboard.onRowFocus,
      card: phone ? undefined : { show: host.show, hide: host.hide },
      toggleGroup: (session, open, deep) => setGroups(deep ? groupsUnder(familyFacts(families.all, session), session.id) : [session.id], !open),
      openWork: (session) => setGroups(groupsToWork(familyFacts(families.all, session), session.id), true),
      showMore,
      ownBusy,
      branchProcesses: (projectId, branchName) => processes.byBranch.get(`${projectId}\u0000${branchName}`) ?? 0,
      descendants: (sessionId) => subagentTree(families.all, sessionId).flatMap(({ session, depth }) => {
        const item = items.get(session.id);
        return item ? [{ item, depth }] : [];
      }),
      parentName: (sessionId) => {
        const parent = families.all.parentOf(sessionId);
        return parent ? sessionDisplayName(parent) : undefined;
      },
      onMore,
      now,
    }),
    [team.slug, team.name, team.role, viewerId, keyboard.tabStopKey, keyboard.onRowFocus, phone, host.show, host.hide, setGroups, showMore, ownBusy, processes, items, families, onMore, now],
  );
  // The user's shares, for what the card says an own session is shared with: the sidebar's query, shared by its key.
  return (
    <OwnSharesProvider>
      <SessionRowsProvider value={rowsValue}>
        <RowsContextOfTeam.Provider value={value}>
          <div role="tree" aria-label={label} onKeyDown={keyboard.onKeyDown} className="@container/team flex flex-col gap-4">
            {sections.map((section) => (
              <div key={section.key} role="none" className="overflow-hidden rounded-[10px] border border-border bg-background">
                {section.entries.map((entry) => (
                  <EntryRow key={entry.key} entry={entry} />
                ))}
              </div>
            ))}
          </div>
          {host.card}
        </RowsContextOfTeam.Provider>
      </SessionRowsProvider>
    </OwnSharesProvider>
  );
}

/** A row of the tree, by its kind. */
function EntryRow({ entry }: { entry: TeamRowEntry }): ReactNode {
  const rows = useTeamRows();
  switch (entry.kind) {
    case "header":
      return <SectionHeaderRow rowKey={entry.key} header={entry.header} tabStop={rows.tabStopKey === entry.key} onFocusRow={rows.onRowFocus} />;
    case "session":
      return <TeamSessionRow entry={entry} />;
    case "branch":
      return <TeamBranchHeadingRow entry={entry} />;
    case "more":
      return (
        <MoreRow
          rowKey={entry.key}
          parentKey={entry.parentKey}
          depth={entry.depth}
          // Under the conversations' names, which stand one column in (the chevrons' column).
          level={1}
          label={entry.flat ? `Show ${entry.count} more of ${entry.remaining}` : `Show ${entry.count} more of the ${entry.remaining} not shown`}
          tabStop={rows.tabStopKey === entry.key}
          onFocusRow={rows.onRowFocus}
          onActivate={() => rows.onMore(entry.group)}
        >
          {entry.flat ? "Show more" : `${entry.count} more`}
        </MoreRow>
      );
    case "subagents-more":
      return (
        <MoreRow
          rowKey={entry.key}
          parentKey={entry.parentKey}
          depth={entry.depth}
          level={entry.level}
          lines={<TreeLines depth={entry.tree.depth} last={entry.tree.last} stem={false} step={COLUMN} offset={ROW_START + (entry.level - entry.tree.depth - 1) * COLUMN} />}
          label={`Show ${entry.count} more of the ${entry.remaining} sub-agents not shown`}
          tabStop={rows.tabStopKey === entry.key}
          onFocusRow={rows.onRowFocus}
          onActivate={() => rows.showMore(entry.sessionId)}
        >
          {`${entry.count} more`}
        </MoreRow>
      );
  }
}
