/**
 * A session's row: one line, its status as its icon, its name, and after the name
 * what the list doesn't say elsewhere, each mark at its fixed place. The user's own sessions and their teammates'
 * shared ones are rows alike; a teammate's is the lightest row in the list, grey, with its owner's initial,
 * and opens read-only on its team page. A teammate's session its owner archived is frozen: the archive's icon and
 * "archived"; one the reader keeps in their lists against the archive of every team they read it through carries the
 * team archive mark.
 *
 * `context` says what the row's heading already says, and so what it adds: under a project its branch's git mark
 * (`project`), under a branch heading nothing (`branch`), and without project rows its project's name in a last
 * column (`flat`). A sub-agent adds a git mark only where it works on another branch than its parent (`gitNew`).
 *
 * The rows are a tree (subagent-tree.ts): a session with sub-agents has a chevron in the column before its icon,
 * which opens one level (Alt-click: every level under it), and its sub-agents hang on the session table's tree lines
 * from its icon (`TreeLines`, the chevron in a gap of its own line). Closed, it shows the mark of the sub-agents at
 * work below it, before its git mark, which opens the way to all of them.
 *
 * The list renders `SessionRowView` with everything it shows as props, memoized: a list update re-renders only the
 * rows whose session, branch or place changed. A row's menu mounts when it opens (`useMenuMount`); until then the
 * row has a plain button. The branch page and the team page list sessions in the same rows through `SessionRow`,
 * which reads the same props from their `SessionRowsProvider`.
 */
import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Link } from "@richie-router/react";
import { Archive, Bot, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useSessionArchive } from "@/app/archive/session-archive";
import { cancelChatPrefetch, prefetchChat, prefetchChatOnRest } from "@/app/chat/chat-prefetch";
import { getChatSessionAppearance } from "@/app/chat/session-appearance";
import { ChatActionsMenu, InlineChatRename, type ChatMenuSubagent } from "@/app/components/ChatActionsMenu";
import { useChatAttention } from "@/app/components/chat-attention";
import { subagentLocation } from "@/app/components/session-family";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import { Chevron, TreeLines } from "@/app/sessions/table-row-parts";
import { teamStatusPresentation, useViewerId } from "@/app/teams/team-ui";
import { sessionExecutionOf, sessionStatusIndicator } from "../../../shared/session-execution";
import { branchGitMark, listedBranchRow, teammateGitMark, useBranchRowState, type BranchRowState } from "./branch-state";
import { namesInWords, sessionDisplayName, sessionPlace, type ListSession, type OwnListSession, type ReaderPlace, type TeammateListSession } from "./list-data";
import { MenuButton, useRowMenu } from "./menu";
import { branchProcessKey, useProcessCounts } from "./processes";
import { Cell, COLUMN, GitMarkView, gitMarkWidth, Indent, Mark, MARK_GAP, mouseEnteredRow, OwnerInitial, PLACE, ROW_FRAME, ROW_HEIGHT, RowName, SubagentsMarkButton, subagentsMarkWidth, UnseenMark, nameRoom, roomStyle, subagentsWords } from "./row-parts";
import { useRowActions, useRows, type BranchFacts } from "./rows-context";
import { QUIET_TEXT, SELECTED_ROW, TONE } from "./tones";
import { sameTreePlace, sameWork, subagentTree, type RowSubagents, type TreePlace } from "./subagent-tree";
import { TeammateSessionMenu, toggleArchiveForMe } from "./TeammateSessionMenu";
import { openCloseKeys } from "./tree-keyboard";

export type SessionRowProps = {
  session: ListSession;
  /** Whole columns of indent: 1 under a project or a caption, one more per sub-agent level. */
  level: number;
  /** Its level in the list's tree (`aria-level`) where that isn't one more than `level`: the branch page's sessions are
   * indented a column for their chevrons, without a project row above them. */
  ariaLevel?: number;
  context: "project" | "branch" | "flat";
  /** `flat`: the project's name, in a column as wide as the list's longest (at most 72 px). */
  label?: { text: string; width: number };
  /** A sub-agent listed under its parent. */
  nested?: boolean;
  /** Its place in its conversation's tree: its depth, its lines, its sub-agents and whether their group is open. */
  tree: TreePlace;
  /** The sub-agents at work below it, at any depth: its mark while their group is closed. */
  work?: RowSubagents;
  /** Its git mark says what the row above it in the tree doesn't: a main session's, or a sub-agent's on another branch. */
  gitNew?: boolean;
  /** The row's key in the list (its keyboard focus and its card). */
  rowKey: string;
  /** The key of the row above it in the tree: a sub-agent's parent, a session's project. */
  parentKey?: string;
};

/** What a row shows besides its place in the list: the list works it out for every row and passes it down. */
export type SessionRowState = {
  /** The session is the one open (the user's, or a teammate's on its team page). */
  active: boolean;
  /** A main chat of the user's with something they haven't seen. */
  unseen: boolean;
  /** The row takes the list's one tab stop. */
  tabStop: boolean;
  /** What the list knows of the session's branch (the user's own sessions on a project), and the branch it makes of it. */
  facts: BranchFacts | null;
  branch: BranchRowState;
};

const CALM_KINDS = new Set(["idle", "stopped", "done"]);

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
  return <SessionRowView {...props} active={active} unseen={unseen} tabStop={rows.tabStopKey === props.rowKey} facts={facts} branch={listed ?? queried} />;
}

const sameLabel = (left: SessionRowProps["label"], right: SessionRowProps["label"]) => left === right || (!!left && !!right && left.text === right.text && left.width === right.width);

/** Whether a row shows the same: its session object (the list keeps it while it is unchanged), its place, its state. */
function sameRow(left: SessionRowProps & SessionRowState, right: SessionRowProps & SessionRowState): boolean {
  return (
    left.session === right.session &&
    left.level === right.level &&
    left.ariaLevel === right.ariaLevel &&
    left.context === right.context &&
    (left.nested ?? false) === (right.nested ?? false) &&
    (left.gitNew ?? true) === (right.gitNew ?? true) &&
    left.rowKey === right.rowKey &&
    left.parentKey === right.parentKey &&
    left.active === right.active &&
    left.unseen === right.unseen &&
    left.tabStop === right.tabStop &&
    left.facts === right.facts &&
    left.branch === right.branch &&
    sameLabel(left.label, right.label) &&
    sameTreePlace(left.tree, right.tree) &&
    sameWork(left.work, right.work)
  );
}

/** A session's row, with what it shows as props: the list's rows. */
export const SessionRowView = memo(function SessionRowView(props: SessionRowProps & SessionRowState) {
  return props.session.kind === "own" ? <OwnSessionRow {...props} session={props.session} /> : <TeammateRow {...props} session={props.session} />;
}, sameRow);

/** Keys a row answers to itself: Enter opens its session, the menu key (or Shift+F10) opens its menu, and E archives
 * (or unarchives) one of the user's own conversations, or a teammate's for the user alone
 * (Archive for me). */
function rowKeys(event: KeyboardEvent<HTMLDivElement>, link: HTMLAnchorElement | null, openMenu: () => void, archiveKey?: () => void) {
  if (event.target !== event.currentTarget) return;
  if (event.key === "Enter") {
    event.preventDefault();
    link?.click();
  } else if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
    event.preventDefault();
    openMenu();
  } else if (archiveKey && (event.key === "e" || event.key === "E") && !event.altKey && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    archiveKey();
  }
}

/** A click the browser opens elsewhere (a new tab or window), which leaves the sidebar as it is. */
const opensElsewhere = (event: MouseEvent) => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;

/**
 * The places a row's marks take, and the room its name keeps. Its one button is the menu button (Archive session is
 * in its menu). Under a project or a branch heading the last place shows the row's git mark, or what stands in
 * its place (`git`: how wide it is, null for nothing), and gives way to the menu button while that shows; before its
 * cell, which a row without one keeps, so that they stand where they do on the other rows, come the owner's initial
 * and the sub-agents at work (`subagents`: how wide their mark is, null for none), a control the button never covers.
 * `team`: a teammate's row carries the team archive mark, in the git mark's place, or where a row has none (a list
 * without project rows) as its icon alone before the owner's initial.
 */
function places({
  context,
  label,
  initial,
  git,
  subagents,
  team = false,
}: {
  context: SessionRowProps["context"];
  label?: SessionRowProps["label"];
  initial: boolean;
  git: number | null;
  subagents: number | null;
  team?: boolean;
}) {
  if (context === "flat" && label) {
    const project = { right: 4, width: label.width };
    const subs = { right: label.width + 10, width: subagents ?? PLACE.subs.width };
    const people = { right: label.width + 38, width: PLACE.people.width };
    const teamMark = team ? { right: label.width + 56, width: TEAM_MARK_ICON } : null;
    // The menu button shows over the end of the project's name, which ends before it then (`ProjectLabel`).
    return { project, subs, people, git: null, team: teamMark, room: nameRoom([project, subagents !== null && subs, initial && people, teamMark]) };
  }
  const shown = team ? TEAM_MARK_WIDTH : git;
  const gitPlace = shown === null ? null : { right: PLACE.git.right, width: shown };
  // The git mark's cell, wider where its mark is (`↑12`): what comes before it starts past it.
  const cell = PLACE.git.right + Math.max(PLACE.git.width, shown ?? 0);
  const people = { right: cell + MARK_GAP, width: PLACE.people.width };
  const subs = { right: (initial ? people.right + people.width : cell) + MARK_GAP, width: subagents ?? PLACE.subs.width };
  return { project: null, subs, people, git: gitPlace, team: team ? gitPlace : null, room: nameRoom([gitPlace, initial && people, subagents !== null && subs]) };
}

/** The team archive mark's icon alone (a list without project rows): its 10 px icon in its chip. */
const TEAM_MARK_ICON = 16;
/** The team archive mark with its team's name, cut where it is long (`TeamArchiveChip`). */
const TEAM_MARK_WIDTH = 48;
/** "Archived" in the git mark's place: 44 px at 10.5 px in Inter, and a little to spare. */
const ARCHIVED_WIDTH = 46;
/** While the menu button shows on a desktop, the project's name in the last place (4 px from the row's edge) ends 2 px
 * before the button (2 to 22 px): 20 px in. */
const LABEL_BESIDE_MENU = "md:group-hover/row:pr-[20px] md:group-focus-visible/row:pr-[20px] md:group-data-[menu=open]/row:pr-[20px]";

/**
 * A list without project rows ends a row with its project's name, in the last place, where the menu button
 * shows over its end. The button is a quiet icon on the row's own background, which the name showed
 * through: while it shows, the name ends before it, cut where it is long. On a phone the button always shows and the
 * name stands past it (`--row-menu`).
 */
function ProjectLabel({ place, text }: { place: { right: number; width: number }; text: string }) {
  return (
    <Mark place={place}>
      {/* Smaller than the name, so centring alone sits it above the name's baseline: one pixel down lines them up. */}
      <span className={cn("min-w-0 translate-y-px truncate text-[10.5px]", QUIET_TEXT, LABEL_BESIDE_MENU)}>{text}</span>
    </Mark>
  );
}

/** On a phone the chevron's target is as tall as the row (36 px) and 44 px wide: 12 px before its 16 px cell and its
 * icon's 16 px after it, never the name. On a top-level row of the list the row's edge takes the first 8 px (list.css,
 * `edgeTap`). */
const PHONE_CHEVRON_TARGET = "max-md:before:absolute max-md:before:-left-[12px] max-md:before:-right-[16px] max-md:before:-inset-y-[10px] max-md:before:content-['']";

/** A tap on a row's own surface, outside what it holds: on a phone the list's padding is a transparent border of the
 * row (list.css), where a tap is a top-level row's chevron's, which reaches it; anywhere else (the link's rounded
 * corners) it is the row's chat's, as the rest of the row's. */
function edgeTap(event: MouseEvent<HTMLDivElement>, tree: TreePlace, toggle: (deep: boolean) => void, link: HTMLAnchorElement | null) {
  const row = event.currentTarget;
  if (event.target !== row) return;
  const onBorder = event.clientX < row.getBoundingClientRect().left + row.clientLeft;
  if (onBorder && tree.children > 0 && tree.depth === 0) toggle(false);
  else link?.click();
}

/**
 * The tree's part of a row, left of its icon: its lines (the session table's, from the icon of the session above it,
 * in 16 px columns), its indent, and its chevron where it has sub-agents, in the column before its icon (on its own
 * line, which leaves it a gap). A row without sub-agents keeps its icon where it was.
 */
function TreePart({ level, tree, name, onToggle }: { level: number; tree: TreePlace; name: string; onToggle: (deep: boolean) => void }) {
  // The main session's chevron column is the one before its icon; its sub-agents' lines start from its icon.
  const offset = (level - tree.depth - 1) * COLUMN;
  return (
    <>
      <TreeLines depth={tree.depth} last={tree.last} stem={tree.open && tree.children > 0} step={COLUMN} offset={offset} gap={tree.children > 0 ? "7px" : undefined} />
      {tree.children > 0 ? (
        <>
          <Indent level={level - 1} />
          <Chevron expandable open={tree.open} onToggle={onToggle} label={`the sub-agents of ${name}`} size={COLUMN} className={PHONE_CHEVRON_TARGET} />
        </>
      ) : (
        <Indent level={level} />
      )}
    </>
  );
}

function OwnSessionRow({ session, level, ariaLevel, context, label, nested = false, tree, work, gitNew = true, rowKey, parentKey, active, unseen, tabStop, facts, branch }: SessionRowProps & SessionRowState & { session: OwnListSession }) {
  const actions = useRowActions();
  const link = useRef<HTMLAnchorElement>(null);
  const element = useRef<HTMLDivElement | null>(null);
  const menu = useRowMenu(element, () => actions.hideCard(rowKey));
  const [renaming, setRenaming] = useState(false);
  const name = sessionDisplayName(session);
  const { projectId, branchName } = sessionPlace(session);
  const sessionArchive = useSessionArchive();
  const isMain = !session.parentSessionId;
  // An archived conversation is listed only while it is the open chat (the list's Keep rule):
  // dimmed, with the archive icon and "Archived" where its git mark would be.
  const archived = !!session.archive;
  const execution = sessionExecutionOf(session);
  const indicator = sessionStatusIndicator(execution, { done: true });
  const calm = !unseen && CALM_KINDS.has(indicator.kind);
  const appearance = getChatSessionAppearance(session);
  const AppearanceIcon = appearance.icon;
  // Under a project a main session's git mark; a sub-agent's only where it works on another branch than its parent.
  const git = archived ? null : (nested ? gitNew : context === "project") ? branchGitMark(branch, { working: (facts?.busy ?? 0) > 0 }) : null;
  // The mark of a closed group: what it hides of the sub-agents at work below it.
  const mark = !tree.open && work ? work : undefined;
  // E archives the user's own top-level sessions (a sub-agent archives with its main session), and unarchives an
  // archived one, as the menu's Archive session does: the row shows no Archive button of its own.
  const archivable = isMain && !nested;
  const toggleArchive = () => {
    actions.hideCard(rowKey);
    void (archived ? sessionArchive.unarchive([session.id]) : sessionArchive.archive([session.id]));
  };
  const marks = places({ context, label, initial: false, git: archived ? ARCHIVED_WIDTH : git ? gitMarkWidth(git) : null, subagents: mark ? subagentsMarkWidth(mark.active) : null });
  const destination =
    session.target.type === "project"
      ? { to: APP_ROUTE_PATHS.branchChat, params: { projectId: session.target.projectId, branchName: session.target.branchName, sessionId: session.id } }
      : { to: APP_ROUTE_PATHS.workspaceChat, params: { sessionId: session.id } };
  useCardHide(rowKey);
  const toggle = (deep: boolean) => actions.toggleGroup(session, tree.open, deep);
  if (renaming)
    return (
      <div className={cn("flex items-center", ROW_HEIGHT.session)} style={{ paddingLeft: level * 16 }}>
        <InlineChatRename chat={session} initialName={session.name || name} onDone={() => setRenaming(false)} className="py-0.5 pr-1" />
      </div>
    );
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={ariaLevel ?? level + 1}
      aria-selected={active}
      aria-expanded={tree.children > 0 ? tree.open : undefined}
      aria-label={[name, archived ? "archived" : indicator.label, unseen ? "unseen" : null, git ? git.label : null, mark ? subagentsWords(mark) : null, label ? `in ${label.text}` : null].filter(Boolean).join(", ")}
      aria-keyshortcuts={archivable ? "E" : undefined}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-parent-key={parentKey}
      data-selected={active || undefined}
      data-menu={menu.open ? "open" : undefined}
      data-archived={archived || undefined}
      className={cn(ROW_FRAME, nested ? ROW_HEIGHT.sub : ROW_HEIGHT.session, active && SELECTED_ROW)}
      style={roomStyle(marks.room)}
      onFocus={(event) => {
        actions.onRowFocus(rowKey);
        if (event.target === event.currentTarget && event.currentTarget.matches(":focus-visible")) {
          actions.showCard(rowKey, event.currentTarget);
          // The keyboard resting on a chat loads it, as the pointer does (chat-prefetch.ts).
          if (!active) prefetchChatOnRest(session.id, { projectId, branchName });
        }
      }}
      onBlur={() => {
        actions.hideCard(rowKey);
        cancelChatPrefetch(session.id);
      }}
      onPointerEnter={(event) => {
        if (!mouseEnteredRow(event)) return;
        actions.showCard(rowKey, event.currentTarget);
        if (!active) prefetchChatOnRest(session.id, { projectId, branchName });
      }}
      onPointerLeave={(event) => {
        cancelChatPrefetch(session.id);
        if (event.pointerType === "mouse") actions.hideCard(rowKey);
      }}
      onKeyDown={(event) => {
        if (tree.children > 0 && openCloseKeys(event, tree.open, () => toggle(false))) return;
        rowKeys(event, link.current, () => menu.onOpenChange(true), archivable ? toggleArchive : undefined);
      }}
      onClick={(event) => edgeTap(event, tree, toggle, link.current)}
    >
      <Link
        ref={link}
        {...destination}
        tabIndex={-1}
        aria-hidden="true"
        draggable={false}
        aria-current={active ? "page" : undefined}
        onClick={(event) => {
          actions.hideCard(rowKey);
          // A modified click opens the chat where the browser puts it (a new tab or window): the list stays as it is.
          if (!opensElsewhere(event)) actions.onNavigate();
        }}
        // Pressed (a touch has no hover): the chat loads from here, before the click opens it.
        onPointerDown={(event) => {
          if (!active && event.button === 0 && !event.shiftKey && !event.metaKey && !event.ctrlKey) prefetchChat(session.id, { projectId, branchName });
        }}
        className="absolute inset-0 rounded-md"
      />
      <TreePart level={level} tree={tree} name={name} onToggle={toggle} />
      <Cell>
        {unseen && !archived ? <UnseenMark onIcon={tree.children > 0} /> : null}
        {archived ? (
          <Archive className={cn("size-3", TONE.dim)} aria-label="Archived" />
        ) : (
          <SessionStatusIcon
            indicator={indicator}
            palette="list"
            fallback={nested || !isMain ? <Bot className={cn("size-3", TONE.dim)} aria-label="Sub-agent" /> : <AppearanceIcon className={cn("size-3", appearance.kind === "chat" ? TONE.dim : appearance.colorClass)} aria-label="Idle" />}
          />
        )}
      </Cell>
      {/* One weight for every row: the selected background says which is open, the dot what is unseen, and the
          name's tone what is at rest; a name that turned bold reflowed its row on every switch. An archived row is
          dimmed, also while it is open. */}
      <RowName className={archived ? QUIET_TEXT : !active && (nested || calm) ? TONE.t2 : TONE.t1} title={undefined}>
        {name}
      </RowName>
      {archived && marks.git ? (
        <Mark place={marks.git} align="end" last>
          <span className={cn("min-w-0 truncate text-[10.5px]", QUIET_TEXT)}>Archived</span>
        </Mark>
      ) : null}
      {git && marks.git ? (
        <Mark place={marks.git} align="end" last>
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
      {marks.project && label ? <ProjectLabel place={marks.project} text={label.text} /> : null}
      {menu.mounted ? (
        <OwnSessionMenu
          session={session}
          name={name}
          nested={nested}
          active={active}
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
  active,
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
  active: boolean;
  facts: BranchFacts | null;
  branch: BranchRowState;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onActiveChange: (active: boolean) => void;
  onRename: () => void;
}) {
  const rows = useRows();
  const processes = useProcessCounts();
  const { projectId, branchName } = sessionPlace(session);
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
      isOpenChat={active}
      onRename={onRename}
      onPreview={rows.onPreview && !nested ? (opener) => rows.onPreview?.(session.id, opener) : undefined}
      previewDisabled={rows.previewDisabled}
      onOpenTags={rows.openTags}
      open={open}
      onOpenChange={onOpenChange}
      onActiveChange={onActiveChange}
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

function TeammateRow({ session, level, ariaLevel, context, label, nested = false, tree, work, gitNew = true, rowKey, parentKey, active, tabStop }: SessionRowProps & SessionRowState & { session: TeammateListSession }) {
  const actions = useRowActions();
  const viewerId = useViewerId();
  const link = useRef<HTMLAnchorElement>(null);
  const element = useRef<HTMLDivElement | null>(null);
  const menu = useRowMenu(element, () => actions.hideCard(rowKey));
  const name = sessionDisplayName(session);
  const status = teamStatusPresentation(session, viewerId);
  // Frozen by its owner (they archived it, or its branch): it stays in the reader's lists, read-only, "archived" in
  // words and the archive's icon in its status's place, dimmed, as an archived row of the user's own shows it.
  const frozen = !!session.archived;
  // The team archive mark, on a conversation's main row (a sub-agent goes where its conversation goes).
  const team = nested ? null : teamArchiveMark(session.place);
  // A teammate's git mark is their branch's review alone: no dot, `↑n` or merge mark, since what they haven't
  // pushed or merged is about their checkout, not the user's. A sub-agent's only where it is on another branch.
  // The team archive mark takes its place; the card says the review.
  const git = !team && (nested ? gitNew : context === "project") ? teammateGitMark(session.review) : null;
  const mark = !tree.open && work ? work : undefined;
  const marks = places({ context, label, initial: !nested, git: git ? gitMarkWidth(git) : null, subagents: mark ? subagentsMarkWidth(mark.active) : null, team: !!team });
  useCardHide(rowKey);
  // One of them asks the teammate, not the reader.
  const subagentWords = mark ? subagentsWords(mark, `${session.owner.name}'s answer`) : "";
  const toggle = (deep: boolean) => actions.toggleGroup(session, tree.open, deep);
  // E: Archive for me (or Unarchive for me), as the row's menu does it, on a conversation's main row.
  const toggleForMe = nested
    ? undefined
    : () => {
        actions.hideCard(rowKey);
        void toggleArchiveForMe(session, name);
      };
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={ariaLevel ?? level + 1}
      aria-selected={active}
      aria-expanded={tree.children > 0 ? tree.open : undefined}
      aria-label={[name, `${session.owner.name}'s session`, frozen ? "archived" : status.words, team?.words, git ? git.label : null, mark ? subagentWords : null, label ? `in ${label.text}` : null].filter(Boolean).join(", ")}
      aria-keyshortcuts={toggleForMe ? "E" : undefined}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-parent-key={parentKey}
      data-teammate-session=""
      data-selected={active || undefined}
      data-menu={menu.open ? "open" : undefined}
      data-archived={frozen || undefined}
      className={cn(ROW_FRAME, nested ? ROW_HEIGHT.sub : ROW_HEIGHT.session, active && SELECTED_ROW)}
      style={roomStyle(marks.room)}
      onFocus={(event) => {
        actions.onRowFocus(rowKey);
        if (event.target === event.currentTarget && event.currentTarget.matches(":focus-visible")) actions.showCard(rowKey, event.currentTarget);
      }}
      onBlur={() => actions.hideCard(rowKey)}
      onPointerEnter={(event) => mouseEnteredRow(event) && actions.showCard(rowKey, event.currentTarget)}
      onPointerLeave={(event) => event.pointerType === "mouse" && actions.hideCard(rowKey)}
      onKeyDown={(event) => {
        if (tree.children > 0 && openCloseKeys(event, tree.open, () => toggle(false))) return;
        rowKeys(event, link.current, () => menu.onOpenChange(true), toggleForMe);
      }}
      onClick={(event) => edgeTap(event, tree, toggle, link.current)}
    >
      <Link
        ref={link}
        to={APP_ROUTE_PATHS.teamSession}
        params={{ team: session.team.slug, sessionId: session.id }}
        tabIndex={-1}
        aria-hidden="true"
        draggable={false}
        aria-current={active ? "page" : undefined}
        onClick={(event) => {
          actions.hideCard(rowKey);
          if (!opensElsewhere(event)) actions.onNavigate();
        }}
        className="absolute inset-0 rounded-md"
      />
      <TreePart level={level} tree={tree} name={name} onToggle={toggle} />
      <Cell>
        {frozen ? (
          <Archive className={cn("size-3", TONE.dim)} aria-label="Archived" />
        ) : (
          <SessionStatusIcon indicator={status.indicator} palette="list" grey fallback={nested ? <Bot className={cn("size-3", TONE.dim)} aria-label="Sub-agent" /> : <MessageSquare className={cn("size-3", TONE.dim)} aria-label="Idle" />} />
        )}
      </Cell>
      <RowName className={cn(active ? TONE.t1 : QUIET_TEXT)}>{name}</RowName>
      {!nested ? (
        <Mark place={marks.people}>
          <OwnerInitial name={session.owner.name} />
        </Mark>
      ) : null}
      {team && marks.team ? (
        // In the git mark's place, the last, where the row has one; without project rows, its icon before the initial.
        <Mark place={marks.team} align="end" last={!!marks.git}>
          <TeamArchiveChip label={marks.git ? team.label : null} />
        </Mark>
      ) : null}
      {git && marks.git ? (
        <Mark place={marks.git} align="end" last>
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
      {marks.project && label ? <ProjectLabel place={marks.project} text={label.text} /> : null}
      {menu.mounted ? (
        <TeammateSessionMenu session={session} displayName={name} nested={nested} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} />
      ) : (
        <MenuButton label={`Actions for ${session.owner.name}'s session ${name}`} title="Actions" onOpen={() => menu.onOpenChange(true)} />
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

/** The team archive mark: the archive's icon and the team's name, in the list's quiet tones, small enough
 * for the git mark's place, the name cut where it is long; the icon alone without a label (a list without project
 * rows has no git place). */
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

/** A row that leaves the list hides its card. */
function useCardHide(rowKey: string) {
  const actions = useRowActions();
  useEffect(() => () => actions.hideCard(rowKey), [actions, rowKey]);
}
