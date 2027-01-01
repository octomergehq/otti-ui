/**
 * A session's row: one line, its status as its icon (none before one that never ran), its name, and after the name
 * what the list doesn't say elsewhere, each mark at its fixed place. The user's own sessions and their teammates'
 * shared ones are rows alike; a teammate's is the lightest row in the list, grey, with its owner's initial,
 * and opens read-only on its team page. A teammate's session its owner archived is frozen: the archive's icon and
 * "archived"; one the reader keeps in their lists against the archive of every team they read it through carries the
 * team archive mark.
 *
 * `context` says what the row's heading already says, and so what it adds: under a project its branch's git mark
 * (`project`), under a branch heading nothing (`branch`), and without a project row above it the git mark and its
 * project's tile (`flat`). A sub-agent adds a git mark only where it works on another branch than its parent (`gitNew`).
 * A chat with something for the user to do has a circle for its icon once its agent is at rest (`ownStatusIndicator`), and what
 * it is in the tooltip of its name; one where that is snoozed, as a sub-agent whose question is, has a clock, and ends with the
 * day it is back. One that is done and still open keeps its place, dimmed, as an archived one does, with "Done" where its git
 * mark would be.
 * In the sidebar's list a row ends with when it was last active (`age`); the pages that list sessions in these rows
 * don't give it. A new chat whose first message still has files to upload ends with how far that is, in the tab that
 * uploads them.
 *
 * The rows are a tree (subagent-tree.ts): a session with sub-agents has an arrow (`RowArrow`), which opens one level
 * (Alt-click: every level under it), and its sub-agents hang on the session table's tree lines from its icon
 * (`TreeLines`). The arrow stands right before the icon, a sub-agent's on the line it hangs on. Closed, the row shows the
 * mark of the sub-agents at work below it, before its git mark, which opens the way to all of them.
 *
 * The list renders `SessionRowView` with everything it shows as props, memoized: a list update re-renders only the
 * rows whose session, branch or place changed. A row's menu mounts when it opens (`useMenuMount`); until then the
 * row has a plain button. The branch page and the team page list sessions in the same rows through `SessionRow`,
 * which reads the same props from their `SessionRowsProvider`.
 */
import { memo, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { Archive, Bot } from "lucide-react";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useSessionArchive } from "@/app/archive/session-archive";
import { cancelChatPrefetch, prefetchChat, prefetchChatOnRest } from "@/app/chat/chat-prefetch";
import { useFirstMessageUploaded } from "@/app/chat/use-first-message";
import { ChatActionsMenu, InlineChatRename, type ChatMenuSubagent } from "@/app/components/ChatActionsMenu";
import { useChatAttention } from "@/app/components/chat-attention";
import { subagentLocation } from "@/app/components/session-family";
import { doneNow } from "@/app/folders/folders";
import { bringChatsBack, moveChatsToDone } from "@/app/todos/done-chats";
import { backShort } from "@/app/todos/times";
import { useRowTodos } from "@/app/todos/todos";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import { Chevron, Highlighted, TreeLines } from "@/app/sessions/table-row-parts";
import { teamStatusPresentation, useViewerId } from "@/app/teams/team-ui";
import { markdownPlainText } from "../../../shared/markdown-text";
import { sessionExecutionOf, type SessionIndicatorKind, type SessionStatusIndicator } from "../../../shared/session-execution";
import { branchGitMark, listedBranchRow, teammateGitMark, useBranchRowState, type BranchRowState } from "./branch-state";
import { namesInWords, ownStatusIndicator, sessionDisplayName, sessionPlace, worksForOther, type ListSession, type OwnListSession, type ReaderPlace, type TeammateListSession } from "./list-data";
import { ChosenMenu } from "./list-selection";
import { MenuButton, useRowMenu } from "./menu";
import { branchProcessKey, useProcessCounts } from "./processes";
import type { Icon } from "./project-icons";
import { ProjectTile } from "./ProjectTile";
import { COLUMN, GitMarkView, gitMarkWidth, Indent, lineReach, Mark, MARK_GAP, mouseEnteredRow, OwnerInitial, PLACE, ROW_FRAME, ROW_HEIGHT, ROW_ICON, RowIcon, RowName, showWholeName, SubagentsMarkButton, subagentsMarkWidth, UnseenMark, nameRoom, roomStyle, subagentsWords } from "./row-parts";
import { useOpenRow, useShownOpen } from "./opening-row";
import { useRowActions, useRows, type BranchFacts } from "./rows-context";
import { DetailsMenuSub } from "./SessionDetails";
import { CHOSEN_ROW, QUIET_TEXT, SELECTED_ROW, TONE } from "./tones";
import { sameTreePlace, sameWork, subagentTree, type RowSubagents, type TreePlace } from "./subagent-tree";
import { TeammateSessionMenu, toggleArchiveForMe } from "./TeammateSessionMenu";
import { openCloseKeys } from "./tree-keyboard";

/** The project of a row that no project row above it names. */
export type RowProject = { icon: Icon; label: string };

export type SessionRowProps = {
  session: ListSession;
  /** The words of a name looked for in the list, which its name marks. */
  marked?: readonly string[];
  /** Whole columns of indent: 1 under a project or a caption, one more per sub-agent level. */
  level: number;
  /** Its level in the list's tree (`aria-level`) where that isn't one more than `level`: the branch page's sessions are
   * indented a column for their arrows, without a project row above them. */
  ariaLevel?: number;
  /** It stands apart from what is above it: a group that ended there. */
  apart?: boolean;
  context: "project" | "branch" | "flat";
  /** `flat`: its project, shown as its tile; absent for one without a project. */
  project?: RowProject;
  /** When it was last active, or was made where the list is sorted by that: `2h`, and in words. Empty for a sub-agent,
   * whose other marks stand where its session's do; absent on a page whose rows end with their git mark. */
  age?: string;
  ageWords?: string;
  /** A sub-agent listed under its parent. */
  nested?: boolean;
  /** Its place in its conversation's tree: its depth, its lines, its sub-agents and whether their group is open. */
  tree: TreePlace;
  /** The sub-agents at work below it, at any depth: its mark while their group is closed. */
  work?: RowSubagents;
  /** Its git mark says what the row above it in the tree doesn't: a main session's, or a sub-agent's on another branch. */
  gitNew?: boolean;
  /** The row's key in the list (its keyboard focus). */
  rowKey: string;
  /** The key of the row above it in the tree: a sub-agent's parent, a session's project. */
  parentKey?: string;
  /** The row can be dragged into a folder of the list (list-drag.ts). */
  draggable?: boolean;
};

/** What a row shows besides its place in the list: the list works it out for every row and passes it down. */
export type SessionRowState = {
  /** The session is the one open (the user's, or a teammate's on its team page), or the one a phone's sidebar came from. */
  active: boolean;
  /** Its page is on the screen: not while a phone's sidebar is. */
  onScreen: boolean;
  /** A main chat of the user's with something they haven't seen. */
  unseen: boolean;
  /** The row takes the list's one tab stop. */
  tabStop: boolean;
  /** How many chats are chosen, this one among them (list-selection.tsx); 0 where it isn't. */
  chosen?: number;
  /** What the list knows of the session's branch (the user's own sessions on a project), and the branch it makes of it. */
  facts: BranchFacts | null;
  branch: BranchRowState;
};

/** How far in a rename field's text starts: its border and padding. */
const RENAME_INSET = 13;

const CALM_KINDS = new Set<SessionIndicatorKind>(["idle", "stopped", "finished", "snoozed"]);
/** Whose icon is of what waits for the user, and doesn't say that the agent works meanwhile: the name's tooltip does. */
const WORKS_ON_KINDS = new Set<SessionIndicatorKind>(["questionRunning", "draftRunning"]);
const NO_WORDS: readonly string[] = [];

/**
 * A session's row on a page that lists sessions in the sidebar's rows (the branch page): what the row shows, read
 * from the page's `SessionRowsProvider`. A branch the page's facts don't describe is read from the project's branch
 * list (its git mark and its menu's branch group), as the page has it.
 */
export function SessionRow(props: SessionRowProps) {
  const rows = useRows();
  const attention = useChatAttention();
  const own = props.session.kind === "own";
  const { projectId, branchName } = sessionPlace(props.session);
  const facts = own && projectId && branchName ? rows.branchFacts(projectId, branchName) : null;
  const listed = useMemo(() => (facts && branchName ? listedBranchRow(branchName, facts) : null), [facts, branchName]);
  const queried = useBranchRowState(own ? projectId : null, branchName, { archiving: facts?.archiving, enabled: !listed && props.context !== "flat", listed: facts?.state });
  const active = own ? rows.activeSessionId === props.session.id : rows.activeTeamSessionId === props.session.id;
  const unseen = own && !props.session.parentSessionId && attention.isUnseen(props.session.id);
  return <SessionRowView {...props} active={active} onScreen={active} unseen={unseen} tabStop={rows.tabStopKey === props.rowKey} facts={facts} branch={listed ?? queried} />;
}

const sameProject = (left: RowProject | undefined, right: RowProject | undefined) => left === right || (!!left && !!right && left.label === right.label && left.icon === right.icon);

/** Whether a row shows the same: its session object (the list keeps it while it is unchanged), its place, its state. */
function sameRow(left: SessionRowProps & SessionRowState, right: SessionRowProps & SessionRowState): boolean {
  return (
    left.session === right.session &&
    left.marked === right.marked &&
    left.level === right.level &&
    left.ariaLevel === right.ariaLevel &&
    (left.apart ?? false) === (right.apart ?? false) &&
    left.context === right.context &&
    (left.nested ?? false) === (right.nested ?? false) &&
    (left.gitNew ?? true) === (right.gitNew ?? true) &&
    left.rowKey === right.rowKey &&
    left.parentKey === right.parentKey &&
    (left.draggable ?? false) === (right.draggable ?? false) &&
    left.active === right.active &&
    left.onScreen === right.onScreen &&
    left.unseen === right.unseen &&
    left.tabStop === right.tabStop &&
    (left.chosen ?? 0) === (right.chosen ?? 0) &&
    left.facts === right.facts &&
    left.branch === right.branch &&
    left.age === right.age &&
    left.ageWords === right.ageWords &&
    sameProject(left.project, right.project) &&
    sameTreePlace(left.tree, right.tree) &&
    sameWork(left.work, right.work)
  );
}

/** A session's row, with what it shows as props: the list's rows. */
export const SessionRowView = memo(function SessionRowView(props: SessionRowProps & SessionRowState) {
  return props.session.kind === "own" ? <OwnSessionRow {...props} session={props.session} /> : <TeammateRow {...props} session={props.session} />;
}, sameRow);

/** Keys a row answers to itself: Enter opens its session, the menu key (or Shift+F10) opens its menu, E archives
 * (or unarchives) one of the user's own conversations, or a teammate's for the user alone
 * (Archive for me), and D moves one of their own to Done, or brings it back. */
function rowKeys(event: KeyboardEvent<HTMLDivElement>, link: HTMLAnchorElement | null, openMenu: () => void, letters: { e?: () => void; d?: () => void }) {
  if (event.target !== event.currentTarget) return;
  const letter = event.altKey || event.ctrlKey || event.metaKey ? undefined : letters[event.key.toLowerCase() as keyof typeof letters];
  if (event.key === "Enter") {
    event.preventDefault();
    link?.click();
  } else if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
    event.preventDefault();
    openMenu();
  } else if (letter) {
    event.preventDefault();
    letter();
  }
}

/**
 * The places a row's marks take, from its end, and the room its name keeps: when it was last active (`age`), its
 * project's tile (`project`), then its branch's git mark, or what stands in its place (`git`: how wide it is, null for
 * nothing), and before the git mark's cell, which a row without one keeps, so that they stand where they do on the
 * other rows, the owner's initial and the sub-agents at work (`subagents`: how wide their mark is, null for none). The
 * last of them gives way to the row's one button, its menu's, while that shows (Archive chat is in the menu); a row
 * without an age or a tile ends with its git mark. The sub-agents' mark is a control, which the button never covers.
 * `team`: a teammate's row carries the team archive mark in the git mark's place, as its icon alone beside a tile.
 */
function places({ age, project, initial, git, subagents, team = false }: { age: string | undefined; project: boolean; initial: boolean; git: number | null; subagents: number | null; team?: boolean }) {
  const agePlace = age ? PLACE.age : null;
  const beforeAge = age === undefined ? PLACE.git.right : PLACE.age.right + PLACE.age.width + MARK_GAP;
  const tile = project ? { right: beforeAge, width: PLACE.tile.width } : null;
  const gitRight = tile ? tile.right + tile.width + MARK_GAP : beforeAge;
  const shown = team ? (project ? TEAM_MARK_ICON : TEAM_MARK_WIDTH) : git;
  const gitPlace = shown === null ? null : { right: gitRight, width: shown };
  // The git mark's cell, wider where its mark is (`↑12`): what comes before it starts past it.
  const cell = gitRight + Math.max(PLACE.git.width, shown ?? 0);
  const people = { right: cell + MARK_GAP, width: PLACE.people.width };
  const subs = { right: (initial ? people.right + people.width : cell) + MARK_GAP, width: subagents ?? PLACE.subs.width };
  return {
    age: agePlace,
    tile,
    git: gitPlace,
    gitLast: age === undefined && !tile,
    people,
    subs,
    room: nameRoom([agePlace, tile, gitPlace, initial && people, subagents !== null && subs]),
  };
}

/** The team archive mark's icon alone (beside a tile): its 10 px icon in its chip. */
const TEAM_MARK_ICON = 16;
/** The team archive mark with its team's name, cut where it is long (`TeamArchiveChip`). */
const TEAM_MARK_WIDTH = 48;
/** A word in the git mark's place ("Archived", "Done", "Wednesday"), at 10.5 px in Inter: the widest of them fits. */
const wordWidth = (word: string) => Math.ceil(word.length * 6.6 + 2);

/** The end of a row in the sidebar's list: its project's tile, where no row above it names the project, and its age. */
function EndMarks({ marks, project, age }: { marks: ReturnType<typeof places>; project: RowProject | undefined; age: string | undefined }) {
  return (
    <>
      {marks.tile && project ? (
        <Mark place={marks.tile} last={age === undefined}>
          <ProjectTile icon={project.icon} size={14} />
        </Mark>
      ) : null}
      {marks.age && age ? (
        <Mark place={marks.age} align="end" last>
          <span className={cn("list-caps shrink-0 text-[10.5px] tabular-nums", QUIET_TEXT)}>{age}</span>
        </Mark>
      ) : null}
    </>
  );
}

/** An arrow takes clicks across the row's height. On a phone its target is 56 px wide, a sub-agent's 52 px, from the column before the icon to the
 * name, never over it; on a row at the first level that is the row's box's edge, and past it the row's own (`edgeTap`). */
const ARROW_TARGET = "before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-[''] max-md:before:-inset-y-[10px]";
/** The arrow's place in its row's icon's cell (`RowIcon`): before the icon, or in the cell of a chat that never ran, which
 * has none; a sub-agent's on the tree's line, the column before its icon, all of which takes clicks. */
const ARROW_PLACE = {
  before: "-left-4 max-md:before:-left-[16px] max-md:before:-right-[24px]",
  inside: "left-0 max-md:before:-left-[32px] max-md:before:-right-[8px]",
  line: "-left-6 before:-right-2 max-md:before:-left-[4px] max-md:before:-right-[32px]",
} as const;

/** The arrow of a session with sub-agents. */
function RowArrow({ open, place, name, onToggle }: { open: boolean; place: keyof typeof ARROW_PLACE; name: string; onToggle: (deep: boolean) => void }) {
  return <Chevron expandable open={open} onToggle={onToggle} label={`the sub-agents of ${name}`} className={cn("pointer-events-auto absolute top-0", ARROW_TARGET, ARROW_PLACE[place])} />;
}

/** A tap on a row's own surface, outside what it holds: on a phone the list's padding is a transparent border of the
 * row (list.css), where a tap is the arrow's of a row at the first level, whose target reaches it; anywhere else (the
 * link's rounded corners) it is the row's chat's, as the rest of the row's. */
function edgeTap(event: MouseEvent<HTMLDivElement>, level: number, tree: TreePlace, toggle: (deep: boolean) => void, link: HTMLAnchorElement | null) {
  const row = event.currentTarget;
  if (event.target !== row) return;
  const onBorder = event.clientX < row.getBoundingClientRect().left + row.clientLeft;
  if (onBorder && tree.children > 0 && level === 1) toggle(false);
  else link?.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, view: window, shiftKey: event.shiftKey, metaKey: event.metaKey, ctrlKey: event.ctrlKey }));
}

/**
 * A row's start: its indent, its lines (the session table's, from under the icon of the session above it), its icon, and
 * its arrow where it has sub-agents. A sub-agent's arrow stands in a gap of the line it hangs on, which then doesn't turn
 * in: right before the icon there was no room for the line's curve, which ran into the arrow.
 */
function RowStart({ level, tree, name, icon, onToggle }: { level: number; tree: TreePlace; name: string; icon: ReactNode; onToggle: (deep: boolean) => void }) {
  const arrow = tree.children > 0;
  const onLine = arrow && tree.depth > 0;
  return (
    <>
      <TreeLines depth={tree.depth} last={tree.last} stem={tree.open && arrow} step={COLUMN} offset={(level - tree.depth - 1) * COLUMN} gap={onLine ? "7px" : undefined} reach={lineReach(icon !== null)} />
      <Indent level={level} />
      <RowIcon>
        {arrow ? <RowArrow open={tree.open} place={onLine ? "line" : icon !== null ? "before" : "inside"} name={name} onToggle={onToggle} /> : null}
        {icon}
      </RowIcon>
    </>
  );
}

/** What stands before a session's name: its status, with the dot of something unseen, or the archive's icon. Null before one
 * that never ran: a sub-agent without its session above it then has the bot. */
function rowIcon({ archived = false, indicator, unseen = false, alone = false, grey = false }: { archived?: boolean; indicator: SessionStatusIndicator; unseen?: boolean; alone?: boolean; grey?: boolean }): ReactNode {
  if (archived) return <Archive className={cn(ROW_ICON, TONE.dim)} aria-label="Archived" />;
  if (indicator.kind === "idle") return unseen ? <UnseenMark onIcon={false} /> : alone ? <Bot className={cn(ROW_ICON, TONE.dim)} aria-label="Sub-agent" /> : null;
  return (
    <>
      {unseen ? <UnseenMark onIcon /> : null}
      <SessionStatusIcon indicator={indicator} palette="list" grey={grey} className={ROW_ICON} />
    </>
  );
}

function OwnSessionRow({ session, marked = NO_WORDS, level, ariaLevel, apart, context, project, age, ageWords, nested = false, tree, work, gitNew = true, rowKey, parentKey, draggable, active: open, onScreen, unseen, tabStop, chosen = 0, facts, branch }: SessionRowProps & SessionRowState & { session: OwnListSession }) {
  const actions = useRowActions();
  const active = useShownOpen(session.id, open);
  const openRow = useOpenRow(session.id, open);
  const link = useRef<HTMLAnchorElement>(null);
  const element = useRef<HTMLDivElement | null>(null);
  const menu = useRowMenu(element);
  const several = useSeveral(chosen, menu.mounted);
  const [renaming, setRenaming] = useState(false);
  const name = sessionDisplayName(session);
  const { projectId, branchName } = sessionPlace(session);
  const sessionArchive = useSessionArchive();
  const isMain = !session.parentSessionId;
  // An archived conversation is listed only while it is the open chat (the list's Keep rule):
  // dimmed, with the archive icon and "Archived" where its git mark would be.
  const archived = !!session.archive;
  // A team's own chat that works for another member: what it asks is theirs to answer, and the row carries their initial.
  const other = worksForOther(session);
  const todos = useRowTodos(session);
  const indicator = ownStatusIndicator(session, todos?.status);
  // Everything there is to do here is snoozed: what is back first.
  const snoozed = indicator.kind === "snoozed" ? todos?.next : undefined;
  const calm = !unseen && CALM_KINDS.has(indicator.kind);
  // Done while it is open: it goes to the others that are once another chat opens.
  const doneHere = !archived && !!session.done && !session.inDone;
  // A main session's git mark, but under its branch's heading; a sub-agent's only where it works on another branch than
  // its parent.
  const git = archived || doneHere || snoozed ? null : (nested ? gitNew : context !== "branch") ? branchGitMark(branch, { working: (facts?.busy ?? 0) > 0 }) : null;
  // The mark of a closed group: what it hides of the sub-agents at work below it.
  const mark = !tree.open && work ? work : undefined;
  // E archives the user's own top-level sessions (a sub-agent archives with its main session), and unarchives an
  // archived one, as the menu's Archive chat does: the row shows no Archive button of its own.
  const archivable = isMain && !nested;
  const toggleArchive = () => {
    if (actions.archiveChosen(session.id)) return;
    void (archived ? sessionArchive.unarchive([session.id]) : sessionArchive.archive([session.id]));
  };
  const toggleDone = () => {
    if (actions.moveChosenDone(session.id)) return;
    const change = session.done || doneNow(session.id) ? bringChatsBack : moveChatsToDone;
    change([{ id: session.id, name, target: session.target }]);
  };
  // What stands where the git mark would be, in a word: that it is archived or done, or when what there is to do comes back.
  const word = archived ? "Archived" : doneHere ? "Done" : snoozed ? backShort(snoozed.snoozedUntil) : null;
  // While this tab uploads the files of its first message, how far that is stands in the place of its age.
  const uploaded = useFirstMessageUploaded(session.id);
  const shownAge = snoozed ? undefined : age && uploaded ? uploaded : age;
  const marks = places({ age: shownAge, project: !!project, initial: !nested && !!other, git: word ? wordWidth(word) : git ? gitMarkWidth(git) : null, subagents: mark ? subagentsMarkWidth(mark.active) : null });
  const destination =
    session.target.type === "project"
      ? { to: APP_ROUTE_PATHS.branchChat, params: { projectId: session.target.projectId, branchName: session.target.branchName, sessionId: session.id } }
      : { to: APP_ROUTE_PATHS.workspaceChat, params: { sessionId: session.id } };
  const toggle = (deep: boolean) => actions.toggleGroup(session, tree.open, deep);
  if (renaming)
    return (
      // The field's text stands where the name did.
      <div className={cn("flex items-center", ROW_HEIGHT.session)} style={{ paddingLeft: (level + 1) * COLUMN - RENAME_INSET }}>
        <InlineChatRename chat={session} initialName={session.name || name} onDone={() => setRenaming(false)} className="py-0.5 pr-1" />
      </div>
    );
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={ariaLevel ?? level + 1}
      aria-selected={chosen > 0 || active}
      aria-expanded={tree.children > 0 ? tree.open : undefined}
      aria-label={[name, other ? `works for ${other.name}` : null, archived ? "archived" : session.done ? "done" : indicator.label, unseen ? "unseen" : null, git ? git.label : null, mark ? subagentsWords(mark, other ? `${other.name}'s answer` : undefined) : null, project ? `in ${project.label}` : null, uploaded ? `${uploaded} uploaded` : ageWords].filter(Boolean).join(", ")}
      aria-keyshortcuts={archivable ? (archived ? "E" : "E D") : undefined}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-parent-key={parentKey}
      data-selected={active || undefined}
      data-chosen={chosen > 0 || undefined}
      data-menu={menu.open ? "open" : undefined}
      data-archived={archived || undefined}
      draggable={(draggable && !archived) || undefined}
      className={cn(ROW_FRAME, nested ? ROW_HEIGHT.sub : ROW_HEIGHT.session, apart && "mt-1", active && SELECTED_ROW, chosen > 0 && CHOSEN_ROW)}
      style={roomStyle(marks.room)}
      onFocus={(event) => {
        actions.onRowFocus(rowKey);
        // The keyboard resting on a chat loads it, as the pointer does (chat-prefetch.ts).
        if (!onScreen && event.target === event.currentTarget && event.currentTarget.matches(":focus-visible")) prefetchChatOnRest(session.id, { projectId, branchName });
      }}
      onBlur={() => cancelChatPrefetch(session.id)}
      onPointerEnter={(event) => {
        if (!mouseEnteredRow(event)) return;
        const more = snoozed ? [indicator.description, markdownPlainText(snoozed.text)].filter(Boolean).join("\n") : indicator.kind === "todo" || WORKS_ON_KINDS.has(indicator.kind) ? indicator.label : undefined;
        showWholeName(event.currentTarget, link.current, name, more);
        if (!onScreen) prefetchChatOnRest(session.id, { projectId, branchName });
      }}
      onPointerLeave={() => cancelChatPrefetch(session.id)}
      onKeyDown={(event) => {
        if (tree.children > 0 && openCloseKeys(event, tree.open, () => toggle(false))) return;
        rowKeys(event, link.current, () => menu.onOpenChange(true), archivable ? { e: toggleArchive, d: archived ? undefined : toggleDone } : {});
      }}
      onClick={(event) => edgeTap(event, level, tree, toggle, link.current)}
    >
      <Link
        ref={link}
        {...destination}
        tabIndex={-1}
        aria-hidden="true"
        draggable={false}
        aria-current={active ? "page" : undefined}
        onClick={(event) => {
          // The click chooses the row, or opens its chat.
          if (actions.choose(event, rowKey)) return event.preventDefault();
          openRow(event, destination, { projectId, branchName });
        }}
        // Pressed (a touch has no hover): the chat loads from here, before the click opens it.
        onPointerDown={(event) => {
          if (!onScreen && event.button === 0 && !event.shiftKey && !event.metaKey && !event.ctrlKey) void prefetchChat(session.id, { projectId, branchName });
        }}
        className="absolute inset-0 rounded-md"
      />
      <RowStart level={level} tree={tree} name={name} icon={rowIcon({ archived, indicator, unseen, alone: !isMain && !nested })} onToggle={toggle} />
      {/* One weight for every row: the selected background says which is open, the dot what is unseen, and the
          name's tone what is at rest; a name that turned bold reflowed its row on every switch. An archived row is
          dimmed, also while it is open, and so is one that is done in its place. */}
      <RowName className={archived || doneHere ? QUIET_TEXT : !active && (nested || calm) ? TONE.t2 : TONE.t1}>
        <Highlighted text={name} words={marked} />
      </RowName>
      {other && !nested ? (
        <Mark place={marks.people}>
          <OwnerInitial name={other.name} />
        </Mark>
      ) : null}
      {word && marks.git ? (
        <Mark place={marks.git} align="end" last={marks.gitLast}>
          <span className={cn("min-w-0 truncate text-[10.5px]", QUIET_TEXT)}>{word}</span>
        </Mark>
      ) : null}
      {git && marks.git ? (
        <Mark place={marks.git} align="end" last={marks.gitLast}>
          <span title={git.label} className="flex shrink-0">
            <GitMarkView mark={git} />
          </span>
        </Mark>
      ) : null}
      {mark ? (
        <Mark place={marks.subs} align="end" interactive>
          <SubagentsMarkButton active={mark.active} running={mark.running} asking={mark.asking} grey={false} onToggle={() => actions.openWork(session)} label={`Show ${subagentsWords(mark)}`} />
        </Mark>
      ) : null}
      <EndMarks marks={marks} project={project} age={shownAge} />
      {menu.mounted && several ? (
        <ChosenMenu label={`Chat actions for ${name} and the others selected`} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} />
      ) : menu.mounted ? (
        <OwnSessionMenu
          session={session}
          name={name}
          nested={nested}
          onScreen={onScreen}
          facts={facts}
          branch={branch}
          open={menu.open}
          onOpenChange={menu.onOpenChange}
          onActiveChange={menu.setActive}
          onRename={() => setRenaming(true)}
        />
      ) : (
        <MenuButton label={`Chat actions for ${name}`} title="Chat actions" onOpen={() => menu.onOpenChange(true)} />
      )}
    </div>
  );
}

/**
 * The menu of one of the user's sessions, mounted while it shows (`ChatActionsMenu`): what it acts on and says is
 * read here, as it opens, not by the row (its sub-agents and parent, the branch's processes, Preview).
 */
function OwnSessionMenu({
  session,
  name,
  nested,
  onScreen,
  facts,
  branch,
  open,
  onOpenChange,
  onActiveChange,
  onRename,
}: {
  session: OwnListSession;
  name: string;
  nested: boolean;
  onScreen: boolean;
  facts: BranchFacts | null;
  branch: BranchRowState;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onActiveChange: (active: boolean) => void;
  onRename: () => void;
}) {
  const rows = useRows();
  const { projectId, branchName } = sessionPlace(session);
  const processes = useProcessCounts(projectId);
  const family = rows.ownFamilies;
  // All of them, at any depth, each under the one that started it, with where each works: the menu's Sub-agents (n).
  const subagents: ChatMenuSubagent[] = subagentTree(family, session.id).map(({ session: child, depth }) => ({
    id: child.id,
    name: sessionDisplayName(child),
    target: child.target,
    location: subagentLocation(session.target, child.target, rows.projectSlug),
    execution: child.execution,
    agentRunning: child.agentRunning,
    agentWaiting: child.agentWaiting,
    depth,
  }));
  const parent = family.parentOf(session.id);
  return (
    <ChatActionsMenu
      chat={parent ? { ...session, parentName: sessionDisplayName(parent) } : session}
      displayName={name}
      isOpenChat={onScreen}
      onRename={onRename}
      onPreview={rows.onPreview && !nested ? (opener) => rows.onPreview?.(session.id, opener) : undefined}
      previewDisabled={rows.previewDisabled}
      open={open}
      onOpenChange={onOpenChange}
      onActiveChange={onActiveChange}
      details={<DetailsMenuSub session={session} subagentsListed />}
      subagents={subagents}
      branch={
        projectId && branchName
          ? {
              target: { projectId, projectSlug: rows.projectSlug(projectId) ?? "", branchName },
              state: branch,
              facts: { sessions: facts?.sessions ?? null, busy: facts?.busy ?? 0, ownBusy: sessionExecutionOf(session).busy, processes: processes.byBranch[branchProcessKey(projectId, branchName)] ?? 0 },
            }
          : undefined
      }
    />
  );
}

function TeammateRow({ session, marked = NO_WORDS, level, ariaLevel, apart, context, project, age, ageWords, nested = false, tree, work, gitNew = true, rowKey, parentKey, draggable, active: open, tabStop, chosen = 0 }: SessionRowProps & SessionRowState & { session: TeammateListSession }) {
  const actions = useRowActions();
  const active = useShownOpen(session.id, open);
  const openRow = useOpenRow(session.id, open);
  const destination = { to: APP_ROUTE_PATHS.teamSession, params: { team: session.team.slug, sessionId: session.id } } as const;
  const viewerId = useViewerId();
  const link = useRef<HTMLAnchorElement>(null);
  const element = useRef<HTMLDivElement | null>(null);
  const menu = useRowMenu(element);
  const several = useSeveral(chosen, menu.mounted);
  const name = sessionDisplayName(session);
  const status = teamStatusPresentation(session, viewerId);
  // Frozen by its owner (they archived it, or its branch): it stays in the reader's lists, read-only, "archived" in
  // words and the archive's icon in its status's place, dimmed, as an archived row of the user's own shows it.
  const frozen = !!session.archived;
  // The team archive mark, on a conversation's main row (a sub-agent goes where its conversation goes).
  const team = nested ? null : teamArchiveMark(session.place);
  // A teammate's git mark is their branch's review alone: no dot, `↑n` or merge mark, since what they haven't
  // pushed or merged is about their checkout, not the user's. A sub-agent's only where it is on another branch.
  // The team archive mark takes its place; Details in its menu says the review.
  const git = !team && (nested ? gitNew : context !== "branch") ? teammateGitMark(session.review) : null;
  const mark = !tree.open && work ? work : undefined;
  const marks = places({ age, project: !!project, initial: !nested, git: git ? gitMarkWidth(git) : null, subagents: mark ? subagentsMarkWidth(mark.active) : null, team: !!team });
  // One of them asks the teammate, not the reader.
  const subagentWords = mark ? subagentsWords(mark, `${session.owner.name}'s answer`) : "";
  const toggle = (deep: boolean) => actions.toggleGroup(session, tree.open, deep);
  // E: Archive for me (or Unarchive for me), as the row's menu does it, on a conversation's main row.
  const toggleForMe = nested ? undefined : () => void toggleArchiveForMe(session, name);
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={ariaLevel ?? level + 1}
      aria-selected={chosen > 0 || active}
      aria-expanded={tree.children > 0 ? tree.open : undefined}
      aria-label={[name, `${session.owner.name}'s ${nested ? "sub-agent" : "chat"}`, frozen ? "archived" : status.words, team?.words, git ? git.label : null, mark ? subagentWords : null, project ? `in ${project.label}` : null, ageWords].filter(Boolean).join(", ")}
      aria-keyshortcuts={toggleForMe ? "E" : undefined}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-parent-key={parentKey}
      data-teammate-session=""
      data-selected={active || undefined}
      data-chosen={chosen > 0 || undefined}
      data-menu={menu.open ? "open" : undefined}
      data-archived={frozen || undefined}
      draggable={draggable || undefined}
      className={cn(ROW_FRAME, nested ? ROW_HEIGHT.sub : ROW_HEIGHT.session, apart && "mt-1", active && SELECTED_ROW, chosen > 0 && CHOSEN_ROW)}
      style={roomStyle(marks.room)}
      onFocus={() => actions.onRowFocus(rowKey)}
      onPointerEnter={(event) => mouseEnteredRow(event) && showWholeName(event.currentTarget, link.current, name)}
      onKeyDown={(event) => {
        if (tree.children > 0 && openCloseKeys(event, tree.open, () => toggle(false))) return;
        rowKeys(event, link.current, () => menu.onOpenChange(true), { e: toggleForMe });
      }}
      onClick={(event) => edgeTap(event, level, tree, toggle, link.current)}
    >
      <Link
        ref={link}
        {...destination}
        tabIndex={-1}
        aria-hidden="true"
        draggable={false}
        aria-current={active ? "page" : undefined}
        onClick={(event) => {
          if (actions.choose(event, rowKey)) return event.preventDefault();
          openRow(event, destination);
        }}
        className="absolute inset-0 rounded-md"
      />
      <RowStart level={level} tree={tree} name={name} icon={rowIcon({ archived: frozen, indicator: status.indicator, grey: true })} onToggle={toggle} />
      <RowName className={cn(active ? TONE.t1 : QUIET_TEXT)}>
        <Highlighted text={name} words={marked} />
      </RowName>
      {!nested ? (
        <Mark place={marks.people}>
          <OwnerInitial name={session.owner.name} />
        </Mark>
      ) : null}
      {team && marks.git ? (
        // In the git mark's place; beside a project's tile its icon alone.
        <Mark place={marks.git} align="end" last={marks.gitLast}>
          <TeamArchiveChip label={project ? null : team.label} />
        </Mark>
      ) : null}
      {git && marks.git ? (
        <Mark place={marks.git} align="end" last={marks.gitLast}>
          <span title={git.label} className="flex shrink-0">
            <GitMarkView mark={git} />
          </span>
        </Mark>
      ) : null}
      {mark ? (
        <Mark place={marks.subs} align="end" interactive>
          <SubagentsMarkButton active={mark.active} running={mark.running} asking={mark.asking} grey onToggle={() => actions.openWork(session)} label={`Show ${subagentWords}`} />
        </Mark>
      ) : null}
      <EndMarks marks={marks} project={project} age={age} />
      {menu.mounted && several ? (
        <ChosenMenu label={`Actions for ${name} and the others selected`} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} />
      ) : menu.mounted ? (
        <TeammateSessionMenu session={session} displayName={name} nested={nested} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} details={<DetailsMenuSub session={session} />} />
      ) : (
        <MenuButton label={`Actions for ${session.owner.name}'s ${nested ? "sub-agent" : "chat"} ${name}`} title="Actions" onOpen={() => menu.onOpenChange(true)} />
      )}
    </div>
  );
}

/** What a teammate's row marks of its teams' archives: the reader keeps it in
 * their lists against the archive of every team they read it through (`kept`), or a page that lists it anyway shows
 * it where those archives put it away for them (the branch page; the sidebar's list holds none such). `label` names
 * the team ("Acme"), or how many archived it; `words` say it for the row's label. Null where neither. */
function teamArchiveMark(place: ReaderPlace): { label: string; words: string } | null {
  if (!place.kept && !(place.archived && place.reason === "team")) return null;
  const names = [...new Set(place.teamArchives.map((archive) => archive.team.name))];
  if (!names.length) return null;
  const teams = namesInWords(names);
  return { label: names.length === 1 ? names[0]! : `${names.length} teams`, words: place.kept ? `archived for ${teams}, kept in your list` : `archived for ${teams}` };
}

/** The team archive mark: the archive's icon and the team's name, in the list's quiet tones, small enough for the git
 * mark's place, the name cut where it is long; the icon alone without a label (beside a project's tile). */
function TeamArchiveChip({ label }: { label: string | null }) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex h-3.5 min-w-0 items-center gap-[3px] rounded-[4px] bg-foreground/[0.06] px-[3px] text-[9.5px] font-semibold leading-none dark:bg-foreground/[0.1]", QUIET_TEXT)}
    >
      <Archive className={cn("size-2.5 shrink-0", TONE.dim)} />
      {label ? <span className="list-caps min-w-0 truncate">{label}</span> : null}
    </span>
  );
}

/** Whether a row's menu is the one of all chats chosen: as it was when it opened, until it is gone. */
function useSeveral(chosen: number, mounted: boolean): boolean {
  const several = useRef(false);
  if (!mounted) several.current = chosen > 1;
  return several.current;
}
