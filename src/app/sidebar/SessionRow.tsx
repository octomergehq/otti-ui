/**
 * A session's row: one line, its status as its icon, its name, and after the name
 * what the list doesn't say elsewhere, each mark at its fixed place. The user's own sessions and their teammates'
 * shared ones are rows alike; a teammate's is the lightest row in the list, grey, with its owner's initial,
 * and opens read-only on its team page. A teammate's session its owner archived is frozen: the archive's icon and
 * "archived"; one the reader keeps in their lists against the archive of every team they read it through carries the
 * team archive mark.
 *
 * `context` says what the row's heading already says, and so what it adds: under a project its branch's git mark
 * (`project`), under a branch heading nothing (`branch`), and without a project row above it the git mark and its
 * project's tile (`flat`). A sub-agent adds a git mark only where it works on another branch than its parent (`gitNew`).
 * In the sidebar's list a row ends with when it was last active (`age`); the pages that list sessions in these rows
 * don't give it.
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
import type { Icon } from "./project-icons";
import { ProjectTile } from "./ProjectTile";
import { Cell, COLUMN, GitMarkView, gitMarkWidth, Indent, Mark, MARK_GAP, mouseEnteredRow, OwnerInitial, PLACE, ROW_FRAME, ROW_HEIGHT, RowName, SubagentsMarkButton, subagentsMarkWidth, UnseenMark, nameRoom, roomStyle, subagentsWords } from "./row-parts";
import { useOpenRow, useShownOpen } from "./opening-row";
import { useRowActions, useRows, type BranchFacts } from "./rows-context";
import { QUIET_TEXT, SELECTED_ROW, TONE } from "./tones";
import { sameTreePlace, sameWork, subagentTree, type RowSubagents, type TreePlace } from "./subagent-tree";
import { TeammateSessionMenu, toggleArchiveForMe } from "./TeammateSessionMenu";
import { openCloseKeys } from "./tree-keyboard";

/** The project of a row that no project row above it names. */
export type RowProject = { icon: Icon; label: string };

export type SessionRowProps = {
  session: ListSession;
  /** Whole columns of indent: 1 under a project or a caption, one more per sub-agent level. */
  level: number;
  /** Its level in the list's tree (`aria-level`) where that isn't one more than `level`: the branch page's sessions are
   * indented a column for their chevrons, without a project row above them. */
  ariaLevel?: number;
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
  /** The row's key in the list (its keyboard focus and its card). */
  rowKey: string;
  /** The key of the row above it in the tree: a sub-agent's parent, a session's project. */
  parentKey?: string;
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
  return <SessionRowView {...props} active={active} onScreen={active} unseen={unseen} tabStop={rows.tabStopKey === props.rowKey} facts={facts} branch={listed ?? queried} />;
}

const sameProject = (left: RowProject | undefined, right: RowProject | undefined) => left === right || (!!left && !!right && left.label === right.label && left.icon === right.icon);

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
    left.onScreen === right.onScreen &&
    left.unseen === right.unseen &&
    left.tabStop === right.tabStop &&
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
/** "Archived" in the git mark's place: 44 px at 10.5 px in Inter, and a little to spare. */
const ARCHIVED_WIDTH = 46;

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

function OwnSessionRow({ session, level, ariaLevel, context, project, age, ageWords, nested = false, tree, work, gitNew = true, rowKey, parentKey, active: open, onScreen, unseen, tabStop, facts, branch }: SessionRowProps & SessionRowState & { session: OwnListSession }) {
  const actions = useRowActions();
  const active = useShownOpen(session.id, open);
  const openRow = useOpenRow(session.id, open);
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
  // A main session's git mark, but under its branch's heading; a sub-agent's only where it works on another branch than
  // its parent.
  const git = archived ? null : (nested ? gitNew : context !== "branch") ? branchGitMark(branch, { working: (facts?.busy ?? 0) > 0 }) : null;
  // The mark of a closed group: what it hides of the sub-agents at work below it.
  const mark = !tree.open && work ? work : undefined;
  // E archives the user's own top-level sessions (a sub-agent archives with its main session), and unarchives an
  // archived one, as the menu's Archive chat does: the row shows no Archive button of its own.
  const archivable = isMain && !nested;
  const toggleArchive = () => {
    actions.hideCard(rowKey);
    void (archived ? sessionArchive.unarchive([session.id]) : sessionArchive.archive([session.id]));
  };
  const marks = places({ age, project: !!project, initial: false, git: archived ? ARCHIVED_WIDTH : git ? gitMarkWidth(git) : null, subagents: mark ? subagentsMarkWidth(mark.active) : null });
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
      aria-label={[name, archived ? "archived" : indicator.label, unseen ? "unseen" : null, git ? git.label : null, mark ? subagentsWords(mark) : null, project ? `in ${project.label}` : null, ageWords].filter(Boolean).join(", ")}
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
          if (!onScreen) prefetchChatOnRest(session.id, { projectId, branchName });
        }
      }}
      onBlur={() => {
        actions.hideCard(rowKey);
        cancelChatPrefetch(session.id);
      }}
      onPointerEnter={(event) => {
        if (!mouseEnteredRow(event)) return;
        actions.showCard(rowKey, event.currentTarget);
        if (!onScreen) prefetchChatOnRest(session.id, { projectId, branchName });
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
          openRow(event, destination, { projectId, branchName });
        }}
        // Pressed (a touch has no hover): the chat loads from here, before the click opens it.
        onPointerDown={(event) => {
          if (!onScreen && event.button === 0 && !event.shiftKey && !event.metaKey && !event.ctrlKey) void prefetchChat(session.id, { projectId, branchName });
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
        <Mark place={marks.git} align="end" last={marks.gitLast}>
          <span className={cn("min-w-0 truncate text-[10.5px]", QUIET_TEXT)}>Archived</span>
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
      <EndMarks marks={marks} project={project} age={age} />
      {menu.mounted ? (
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
      isOpenChat={onScreen}
      onRename={onRename}
      onPreview={rows.onPreview && !nested ? (opener) => rows.onPreview?.(session.id, opener) : undefined}
      previewDisabled={rows.previewDisabled}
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

function TeammateRow({ session, level, ariaLevel, context, project, age, ageWords, nested = false, tree, work, gitNew = true, rowKey, parentKey, active: open, tabStop }: SessionRowProps & SessionRowState & { session: TeammateListSession }) {
  const actions = useRowActions();
  const active = useShownOpen(session.id, open);
  const openRow = useOpenRow(session.id, open);
  const destination = { to: APP_ROUTE_PATHS.teamSession, params: { team: session.team.slug, sessionId: session.id } } as const;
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
  const git = !team && (nested ? gitNew : context !== "branch") ? teammateGitMark(session.review) : null;
  const mark = !tree.open && work ? work : undefined;
  const marks = places({ age, project: !!project, initial: !nested, git: git ? gitMarkWidth(git) : null, subagents: mark ? subagentsMarkWidth(mark.active) : null, team: !!team });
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
      aria-label={[name, `${session.owner.name}'s ${nested ? "sub-agent" : "chat"}`, frozen ? "archived" : status.words, team?.words, git ? git.label : null, mark ? subagentWords : null, project ? `in ${project.label}` : null, ageWords].filter(Boolean).join(", ")}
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
        {...destination}
        tabIndex={-1}
        aria-hidden="true"
        draggable={false}
        aria-current={active ? "page" : undefined}
        onClick={(event) => {
          actions.hideCard(rowKey);
          openRow(event, destination);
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
      {menu.mounted ? (
        <TeammateSessionMenu session={session} displayName={name} nested={nested} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} />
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

/** A row that leaves the list hides its card. */
function useCardHide(rowKey: string) {
  const actions = useRowActions();
  useEffect(() => () => actions.hideCard(rowKey), [actions, rowKey]);
}
