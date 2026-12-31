/**
 * A project's row: 30 px, its tile and its name in 12.5 px medium, a row that opens and closes.
 * A heading over its sessions by its place (the tile's column, its sessions indented under it) and half a step of
 * size and weight, not by bold: closed projects stack as one quiet list, and an open one stands apart from the next.
 * Open, it names its team (the chip); closed, it says how many sessions it holds and what it hides of the user's own
 * work, a question first, then something for them to do, then work, then something unseen. While it is pointed at
 * or focused, an arrow takes the tile's place, and `+` (New chat) and its menu the row's end: New chat, New branch…, Sessions,
 * Manage in All chats (All chats with the project's chip: other bulk work than the list's own is the table's),
 * Branches, Settings; Mark all as seen (while one of its sessions is unseen), Pin, Share…, Move up or down;
 * Archive project…, Delete project…. The chats without a project are a group like a project, and so is a team project
 * (`TeamProjectRow`: a repository the user reads teammates' sessions on and has no project for, or a member's account
 * workspace whose chats they share). An archived project is a dimmed row in All projects' archived projects'
 * group (ProjectsTab.tsx), which opens its put-away branches.
 *
 * The list's project rows are memoized on what they show, and mount their menu only while it shows.
 */
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Circle,
  EyeOff,
  ExternalLink,
  FolderGit2,
  FolderPlus,
  GitBranchPlus,
  ListTree,
  LoaderCircle,
  MessageCircleQuestion,
  MessagesSquare,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Settings,
  UserRound,
  Users,
} from "lucide-react";
import { queryClient } from "@/api/client";
import { cn } from "@/lib/utils";
import { countChats } from "@/app/chat-counts";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { NewBranchDialog } from "@/app/components/new-branch-dialog";
import type { SidebarReorderControls } from "@/app/components/SidebarOrdering";
import { openFolderDialog } from "@/app/folders/folder-dialogs";
import { useFolderTree } from "@/app/folders/folders";
import { ProjectFolderMenu } from "@/app/folders/MoveToFolder";
import { chooseNewChatSelection } from "@/app/chat/new-chat-selection";
import { useProjectMenu } from "@/app/project/project-actions";
import { projectTableHref } from "@/app/sessions/table-link";
import { Highlighted } from "@/app/sessions/table-row-parts";
import { changeTeamProjects } from "@/app/teams/sidebar-projects";
import { openTeamProjectDialog } from "@/app/teams/team-project-dialog";
import { MenuButton, MenuCaption, MenuItem, MenuSeparator, MenuSub, RowMenu, useRowMenu } from "./menu";
import { automaticIcon, type Icon } from "./project-icons";
import { NoProjectTile, ProjectTile } from "./ProjectTile";
import { ClosedGroupMarks, closedGroupRoom, GroupCell, HOVER_BUTTON, Indent, Mark, MENU_ROOM, ROW_FRAME, ROW_HEIGHT, ROW_ICON, RowIcon, RowName, ownClick, roomStyle } from "./row-parts";
import { useRowActions } from "./rows-context";
import { ownTeamEntry, TeamChip, teamChipWidth, useProjectTeams } from "./TeamChip";
import { QUIET_TEXT, SELECTED_ROW, TONE } from "./tones";
import { openCloseKeys } from "./tree-keyboard";
import type { SessionListGroup } from "./list-data";
import { newFolderRefusal } from "../../../shared/sidebar-folders";
import { isTeamWorkspaceKey, teamPath, teamRepositoryNames, teamRepositoryWebUrl } from "../../../shared/teams";

/** `team`: the team whose own it is, with the user's role in it; none for the user's own. */
export type ListProject = { id: string; slug: string; name: string; archive?: { status: "pending" | "archived"; archivedAt?: string | null } | null; team?: { slug: string; name: string; role: "admin" | "member" } | null };
/** A team project in the list: its group's key (`repo:<repository key>`), its
 * repository and the name its row shows. A member's account workspace (`repo:~<handle>`) is one too
 * (`isTeamWorkspaceKey` of its repository key): their shared workspace chats, without a repository. */
export type ListTeamProject = { kind: "team-project"; id: string; repositoryKey: string; label: string };
/** A team project's icon: its repository's letters, as the row names it. What its members chose for theirs is their own. */
export const teamProjectIcon = (project: Pick<ListTeamProject, "repositoryKey" | "label">): Icon => automaticIcon({ id: project.repositoryKey, slug: project.label });
/** The user's teams as the list's rows read them. */
export type ListTeams = ReadonlyMap<string, { name: string; role: "admin" | "member" }>;

const NO_TEAMS: readonly string[] = [];
/** A group's name (a project, a folder, No project): half a step above a session's 12 px regular. */
export const GROUP_NAME = cn("text-[12.5px] font-medium max-md:text-sm", TONE.t1);
/** A project's or a folder's row's room on hover: its two buttons, `+` and `⋯`. */
export const PROJECT_HOVER_ROOM = 52;
/** How far the team chip steps aside while the row's two buttons show. */
const CHIP_STEP = 44;
/** How far it steps aside while a row's one button (`⋯`: a member's workspace has no `+`) shows. */
const CHIP_STEP_ONE = 22;
/** The team chip's place: it steps aside for the row's buttons while they show, so it stays where it can
 * be clicked; on a touch screen the buttons always show, and it stays past them (`--row-menu`). Each width written out, as
 * Tailwind reads classes from the source. */
const CHIP_ASIDE = {
  two: "absolute top-1/2 z-[1] flex -translate-y-1/2 mouse:group-hover/row:[--chip-step:44px] mouse:group-focus-visible/row:[--chip-step:44px] mouse:group-data-[menu=open]/row:[--chip-step:44px]",
  one: "absolute top-1/2 z-[1] flex -translate-y-1/2 mouse:group-hover/row:[--chip-step:22px] mouse:group-focus-visible/row:[--chip-step:22px] mouse:group-data-[menu=open]/row:[--chip-step:22px]",
} as const;
/** On a touch screen both buttons always show: the row's marks keep their places past them. */
export const PHONE_BUTTONS = "touch:[--row-menu:62px]";

/** The end of a project whose archive is under way. */
const ARCHIVING_PLACE = { right: 6, width: 12 };

/** What a closed group hides of the user's own work: a question first, then something for them to do, then work, then something
 * unseen. */
export type Hidden = "asking" | "todo" | "running" | "unseen";

export function HiddenMark({ hides }: { hides: Hidden | null }) {
  if (hides === "asking") return <MessageCircleQuestion className={cn("size-3", TONE.ask)} aria-label="A chat asks for your answer" />;
  if (hides === "todo") return <Circle className={cn("size-3", TONE.ask)} aria-label="Something for you to do" />;
  if (hides === "running") return <LoaderCircle className={cn("size-3 animate-spin", TONE.live)} aria-label="Work in progress" />;
  if (hides === "unseen") return <span role="img" aria-label="Something you haven't seen" className="size-1.5 rounded-full bg-cyan-600 dark:bg-cyan-400" />;
  return null;
}

/** Of a closed group: its chats, or with none left, where they are (`elsewhere`). */
export const countWords = (count: number, elsewhere?: string) => `closed, ${(!count && elsewhere) || countChats(count)}`;

const HIDDEN_WORDS: Record<Hidden, string> = { asking: "a chat asks for your answer", todo: "something for you to do", running: "work in progress", unseen: "something you haven't seen" };
export const hiddenWords = (hides: Hidden | null): string | null => (hides ? HIDDEN_WORDS[hides] : null);

/** A project's name with the words of the name looked for (`marked`) in it. Where its repository's name alone has one of them,
 * that follows its own. */
function MarkedName({ label, repository, marked }: { label: string; repository?: string; marked: readonly string[] }) {
  const has = (name: string, word: string) => name.toLowerCase().includes(word);
  return (
    <>
      <Highlighted text={label} words={marked} />
      {repository && marked.some((word) => !has(label, word) && has(repository, word)) ? (
        <span className={cn("ml-1.5 font-normal", QUIET_TEXT)}>
          <Highlighted text={repository} words={marked} />
        </span>
      ) : null}
    </>
  );
}

export const ProjectRow = memo(function ProjectRow({
  project,
  icon,
  label,
  marked,
  open,
  onToggle,
  group,
  count,
  hides,
  elsewhere,
  level = 0,
  reorder,
  draggable = false,
  rowKey,
  parentKey,
  tabStop,
  current,
  teams,
  className,
}: {
  project: ListProject;
  icon: Icon;
  /** Its name (`projectDisplayName`). */
  label: string;
  /** The words of the name looked for, which it marks. */
  marked: readonly string[];
  open: boolean;
  /** Opens or closes the project's group (by the project's ID). */
  onToggle: (projectId: string) => void;
  group: SessionListGroup | undefined;
  /** Its chats, those in its folders included, and what they hide while it is closed. */
  count: number;
  hides: Hidden | null;
  /** Where the chats are that would be under it otherwise, in words. */
  elsewhere?: string;
  /** Whole columns of indent: how many folders it is in. */
  level?: number;
  reorder?: SidebarReorderControls;
  draggable?: boolean;
  rowKey: string;
  parentKey?: string;
  tabStop: boolean;
  /** A page of the project shows (its Branches, its Settings): the row is marked. */
  current: boolean;
  /** The user's teams: none, no chip. */
  teams: ListTeams;
  className?: string;
}) {
  const navigate = useNavigate();
  const actions = useRowActions();
  const element = useRef<HTMLDivElement>(null);
  const menu = useRowMenu(element);
  // While the chip's popover is open the row keeps its pointed-at layout, so the chip stays where it was opened.
  const [chipOpen, setChipOpen] = useState(false);
  const archiving = project.archive?.status === "pending";
  const toggle = () => onToggle(project.id);
  const newChat = () => {
    chooseNewChatSelection({ projectId: project.id, branchName: "" });
    navigate({ to: APP_ROUTE_PATHS.newChat });
  };
  const reading = useProjectTeams(project.id, group?.teams ?? NO_TEAMS, group?.hiddenTeams ?? NO_TEAMS, teams);
  // A team's own project always names its team, a closed one too: it is what tells it from the user's own.
  const ofTeam = project.team;
  const entries = useMemo(() => (ofTeam ? [ownTeamEntry(ofTeam)] : reading), [ofTeam, reading]);
  const chip = (open || !!ofTeam) && entries.length > 0;
  // The name keeps the room of what follows it: the chip while open (6 px from the edge, 8 px apart), the count of a
  // closed project and what it hides, or the spinner of an archive under way.
  const closedRoom = open || !chip ? 0 : closedGroupRoom(count);
  const room = chip ? teamChipWidth(entries) + 14 + closedRoom : archiving ? 26 : open ? 6 : closedGroupRoom(count);
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={level + 1}
      aria-expanded={open}
      aria-selected={current}
      aria-label={[label, open ? null : countWords(count, elsewhere), open ? null : hiddenWords(hides), archiving ? "its branches are being archived" : null].filter(Boolean).join(", ")}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-parent-key={parentKey}
      data-expandable=""
      data-selected={current || undefined}
      data-menu={menu.open || chipOpen ? "open" : undefined}
      draggable={draggable || undefined}
      className={cn(ROW_FRAME, ROW_HEIGHT.project, "cursor-pointer", PHONE_BUTTONS, current && SELECTED_ROW, className)}
      style={roomStyle(room, chip ? room + CHIP_STEP : Math.max(room, PROJECT_HOVER_ROOM), level)}
      onClick={ownClick(toggle)}
      onFocus={() => actions.onRowFocus(rowKey)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || openCloseKeys(event, open, toggle)) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggle();
        } else if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
          event.preventDefault();
          menu.onOpenChange(true);
        }
      }}
    >
      <Indent level={level} />
      <GroupCell open={open}>
        <ProjectTile icon={icon} size={14} />
      </GroupCell>
      <RowName className={GROUP_NAME}>
        <MarkedName label={label} repository={project.name.trim()} marked={marked} />
      </RowName>
      {chip ? (
        // While the row's two buttons show, the chip steps aside for them, so it stays where it can be
        // clicked. On a touch screen the buttons always show, and it stays aside.
        <span className={CHIP_ASIDE.two} style={{ right: `calc(${6 + closedRoom}px + var(--row-menu, 0px) + var(--chip-step, 0px))` }}>
          <TeamChip projectId={project.id} projectSlug={project.slug} repositoryKey={group?.repositoryKey ?? null} label={label} entries={entries} own={ofTeam ?? undefined} onOpenChange={setChipOpen} />
        </span>
      ) : null}
      {archiving ? (
        <Mark place={ARCHIVING_PLACE} align="center" last>
          <LoaderCircle className={cn("size-3 animate-spin", TONE.dim)} aria-label="Its branches are being archived" />
        </Mark>
      ) : !open ? (
        <ClosedGroupMarks count={count} mark={<HiddenMark hides={hides} />} />
      ) : null}
      <button
        type="button"
        tabIndex={-1}
        aria-label={`New chat in ${label}`}
        title="New chat"
        onClick={(event) => {
          event.stopPropagation();
          newChat();
        }}
        className={cn(HOVER_BUTTON, "right-[24px] touch:right-[32px]")}
      >
        <Plus />
      </button>
      {menu.mounted ? (
        <ProjectMenu project={project} label={label} reorder={reorder} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} onNewChat={newChat} />
      ) : (
        <MenuButton label={`Project actions for ${label}`} title="Project actions" onOpen={() => menu.onOpenChange(true)} />
      )}
    </div>
  );
});

function ProjectMenu({
  project,
  label,
  reorder,
  open,
  onOpenChange,
  onActiveChange,
  onNewChat,
}: {
  project: ListProject;
  label: string;
  reorder?: SidebarReorderControls;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onActiveChange: (active: boolean) => void;
  onNewChat: () => void;
}) {
  const navigate = useNavigate();
  const { tree } = useFolderTree();
  const [branchDialog, setBranchDialog] = useState(false);
  // Mark all as seen, Pin, Share…, Archive project… and Delete project…, with their dialogs: the project's own actions (project-actions.tsx).
  const projectMenu = useProjectMenu({ project, label });
  // A page of the project.
  const go = (to: typeof APP_ROUTE_PATHS.projectSessions | typeof APP_ROUTE_PATHS.projectBranches | typeof APP_ROUTE_PATHS.projectSettings) => {
    navigate({ to, params: { projectId: project.id } });
  };
  // Mounted while it shows, and while one of its dialogs is open.
  const active = open || branchDialog || projectMenu.active;
  useEffect(() => {
    onActiveChange(active);
  }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  return (
    <>
      <RowMenu
        open={open}
        onOpenChange={onOpenChange}
        label={`Actions for ${label}`}
        trigger={
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Project actions for ${label}`}
            title="Project actions"
            data-row-menu-button=""
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            className={HOVER_BUTTON}
          >
            <MoreHorizontal />
          </button>
        }
      >
        <MenuItem icon={<Plus />} onSelect={onNewChat}>
          New chat
        </MenuItem>
        <MenuItem icon={<GitBranchPlus />} onSelect={() => setBranchDialog(true)}>
          New branch…
        </MenuItem>
        <MenuItem icon={<MessagesSquare />} onSelect={() => go(APP_ROUTE_PATHS.projectSessions)}>
          Chats
        </MenuItem>
        <MenuItem icon={<ListTree />} href={projectTableHref(project.id)}>
          Manage in All chats
        </MenuItem>
        <MenuItem icon={<FolderGit2 />} onSelect={() => go(APP_ROUTE_PATHS.projectBranches)}>
          Branches
        </MenuItem>
        {/* A team's own project is its admins' to set up. */}
        {project.team && project.team.role !== "admin" ? null : (
          <MenuItem icon={<Settings />} onSelect={() => go(APP_ROUTE_PATHS.projectSettings)}>
            Settings
          </MenuItem>
        )}
        <MenuItem icon={<FolderPlus />} reason={newFolderRefusal(tree, { projectId: project.id })} onSelect={() => openFolderDialog({ kind: "new", parent: { projectId: project.id } })}>
          New folder…
        </MenuItem>
        {/* The desktop app: the project's folder on this computer, with a folder for each branch. */}
        {projectMenu.local}
        <MenuSeparator />
        {projectMenu.live}
        <ProjectFolderMenu project={{ id: project.id, label }} />
        {reorder ? (
          <MenuSub icon={<ArrowUpDown />} label="Move up or down">
            <MenuItem icon={<ArrowUp />} disabled={!reorder.canMoveUp} onSelect={reorder.onMoveUp}>
              Move up
            </MenuItem>
            <MenuItem icon={<ArrowDown />} disabled={!reorder.canMoveDown} onSelect={reorder.onMoveDown}>
              Move down
            </MenuItem>
            {reorder.manual ? (
              <MenuItem icon={<RotateCcw />} disabled={reorder.disabled} onSelect={reorder.onReset}>
                Sort by activity
              </MenuItem>
            ) : null}
          </MenuSub>
        ) : null}
        {projectMenu.archiveDelete ? <MenuSeparator /> : null}
        {projectMenu.archiveDelete}
      </RowMenu>
      {branchDialog ? (
        <NewBranchDialog
          projectId={project.id}
          open
          onOpenChange={(next) => !next && setBranchDialog(false)}
          onBranchCreated={() => {
            void queryClient.invalidateQueries({ queryKey: ["getProjectBranches", project.id] });
            void queryClient.invalidateQueries({ queryKey: ["getRecentChats"] });
          }}
        />
      ) : null}
      {projectMenu.dialogs}
    </>
  );
}

/** The chats without a project: a group like a project, with `+` for a new one, which opens New chat with No project
 * selected, as a project's `+` opens it with the project. */
export const WorkspaceRow = memo(function WorkspaceRow({
  open,
  onToggle,
  count,
  hides,
  elsewhere,
  rowKey,
  tabStop,
  className,
}: {
  open: boolean;
  /** Opens or closes the group (by its key, `workspace`). */
  onToggle: (key: string) => void;
  count: number;
  hides: Hidden | null;
  /** Where the chats are that would be under it otherwise, in words. */
  elsewhere?: string;
  rowKey: string;
  tabStop: boolean;
  className?: string;
}) {
  const navigate = useNavigate();
  const actions = useRowActions();
  const toggle = () => onToggle("workspace");
  const newChat = () => {
    chooseNewChatSelection({ workspace: true });
    navigate({ to: APP_ROUTE_PATHS.newChat });
  };
  return (
    <div
      role="treeitem"
      aria-level={1}
      aria-expanded={open}
      aria-label={["No project", open ? null : countWords(count, elsewhere), open ? null : hiddenWords(hides)].filter(Boolean).join(", ")}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-expandable=""
      className={cn(ROW_FRAME, ROW_HEIGHT.project, "cursor-pointer", PHONE_BUTTONS, className)}
      style={roomStyle(open ? 6 : closedGroupRoom(count), PROJECT_HOVER_ROOM)}
      onClick={ownClick(toggle)}
      onFocus={() => actions.onRowFocus(rowKey)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || openCloseKeys(event, open, toggle)) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggle();
        }
      }}
    >
      <GroupCell open={open}>
        <NoProjectTile />
      </GroupCell>
      <RowName className={GROUP_NAME}>No project</RowName>
      {!open ? <ClosedGroupMarks count={count} mark={<HiddenMark hides={hides} />} /> : null}
      <button
        type="button"
        tabIndex={-1}
        aria-label="New chat without a project"
        title="New chat"
        onClick={(event) => {
          event.stopPropagation();
          newChat();
        }}
        className={HOVER_BUTTON}
      >
        <Plus />
      </button>
    </div>
  );
});

/**
 * A team project's row: a repository the user reads teammates' sessions on and
 * has no live project for, a group among their projects in the same order. Its
 * team chip always shows, as the project is the team's; it marks nothing it hides (a teammate's status is theirs to act
 * on). On hover, `+` (New chat) and its menu, as a project's: a session of the user's starts in a project of theirs,
 * so New chat first adds the repository as one (team-project-dialog.tsx), whose group then takes this one's place.
 * Its menu: New chat…, Open in <team> for each team that lists sessions there, Open on its host, Hide from my sidebar
 * (for every one of those teams, with Undo), and Move up or down.
 *
 * A member's account workspace ("alice's workspace", `repo:~alice`) is a team
 * project without a repository: nobody starts a chat in someone else's workspace, so it has no `+` and no New chat…,
 * and no host to open it on. Its menu keeps Open in <team>, Hide from my sidebar and Move up or down.
 */
export const TeamProjectRow = memo(function TeamProjectRow({
  project,
  marked,
  open,
  onToggle,
  group,
  level = 0,
  reorder,
  draggable = false,
  rowKey,
  parentKey,
  tabStop,
  teams,
  className,
}: {
  project: ListTeamProject;
  /** The words of the name looked for, which it marks. */
  marked: readonly string[];
  open: boolean;
  /** Opens or closes the group (by its key, `repo:<repository key>`). */
  onToggle: (key: string) => void;
  group: SessionListGroup;
  /** Whole columns of indent: how many folders it is in. */
  level?: number;
  reorder?: SidebarReorderControls;
  draggable?: boolean;
  rowKey: string;
  parentKey?: string;
  tabStop: boolean;
  teams: ListTeams;
  className?: string;
}) {
  const actions = useRowActions();
  const element = useRef<HTMLDivElement>(null);
  const menu = useRowMenu(element);
  // While the chip's popover is open the row keeps its pointed-at layout, so the chip stays where it was opened.
  const [chipOpen, setChipOpen] = useState(false);
  const toggle = () => onToggle(project.id);
  const entries = useProjectTeams(null, group.teams, group.hiddenTeams, teams);
  const teamNames = entries.map((entry) => entry.name).join(" and ");
  // A member's account workspace: their shared workspace chats, where the reader starts nothing.
  const workspace = isTeamWorkspaceKey(project.repositoryKey);
  const newChat = workspace
    ? null
    : () =>
        openTeamProjectDialog({
          repositoryKey: project.repositoryKey,
          label: project.label,
          // The teams whose sessions the group holds (one that hid the project holds none here).
          teams: entries.filter((entry) => !entry.hidden).map((entry) => entry.name),
        });
  // The name keeps the chip's room (6 px from the edge, 8 px apart); while the row's buttons show (`+` and `⋯`, or a
  // workspace's `⋯` alone), the chip steps aside for them, as a project's does.
  const room = entries.length ? teamChipWidth(entries) + 14 : 6;
  const hoverRoom = entries.length ? room + (workspace ? CHIP_STEP_ONE : CHIP_STEP) : Math.max(room, workspace ? MENU_ROOM : PROJECT_HOVER_ROOM);
  const what = workspace ? "chats shared with" : "a project of";
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={level + 1}
      aria-expanded={open}
      aria-label={`${project.label}, ${teamNames ? `${what} ${teamNames}` : workspace ? "shared chats" : "a team project"}`}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-parent-key={parentKey}
      data-expandable=""
      data-menu={menu.open || chipOpen ? "open" : undefined}
      draggable={draggable || undefined}
      className={cn(ROW_FRAME, ROW_HEIGHT.project, "cursor-pointer", !workspace && PHONE_BUTTONS, className)}
      style={roomStyle(room, hoverRoom, level)}
      onClick={ownClick(toggle)}
      onFocus={() => actions.onRowFocus(rowKey)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || openCloseKeys(event, open, toggle)) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggle();
        } else if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
          event.preventDefault();
          menu.onOpenChange(true);
        }
      }}
    >
      <Indent level={level} />
      <GroupCell open={open}>{workspace ? <UserRound className={cn(ROW_ICON, TONE.t3)} aria-hidden="true" /> : <ProjectTile icon={teamProjectIcon(project)} size={14} />}</GroupCell>
      <RowName className={GROUP_NAME} title={workspace ? `${project.label}, shared` : project.repositoryKey}>
        <MarkedName label={project.label} repository={workspace ? undefined : teamRepositoryNames(project.repositoryKey)[1]} marked={marked} />
      </RowName>
      {entries.length ? (
        // While the row's buttons show, the chip steps aside for them, so it stays where it can be clicked.
        <span className={workspace ? CHIP_ASIDE.one : CHIP_ASIDE.two} style={{ right: "calc(6px + var(--row-menu, 0px) + var(--chip-step, 0px))" }}>
          <TeamChip projectId={null} projectSlug={null} repositoryKey={project.repositoryKey} label={project.label} entries={entries} onOpenChange={setChipOpen} />
        </span>
      ) : null}
      {newChat ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`New chat in ${project.label}`}
          title="New chat"
          onClick={(event) => {
            event.stopPropagation();
            newChat();
          }}
          className={cn(HOVER_BUTTON, "right-[24px] touch:right-[32px]")}
        >
          <Plus />
        </button>
      ) : null}
      {menu.mounted ? (
        <TeamProjectMenu project={project} group={group} teams={teams} reorder={reorder} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} onNewChat={newChat} />
      ) : (
        <MenuButton label={`Actions for ${project.label}`} title={workspace ? "Actions" : "Project actions"} onOpen={() => menu.onOpenChange(true)} />
      )}
    </div>
  );
});

function TeamProjectMenu({
  project,
  group,
  teams,
  reorder,
  open,
  onOpenChange,
  onActiveChange,
  onNewChat,
}: {
  project: ListTeamProject;
  group: SessionListGroup;
  teams: ListTeams;
  reorder?: SidebarReorderControls;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onActiveChange: (active: boolean) => void;
  /** New chat…: null for a member's workspace, where the reader starts nothing. */
  onNewChat: (() => void) | null;
}) {
  useEffect(() => {
    onActiveChange(open);
  }, [open, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  const listed = group.teams.flatMap((slug) => {
    const team = teams.get(slug);
    return team ? [{ slug, name: team.name }] : [];
  });
  const workspace = isTeamWorkspaceKey(project.repositoryKey);
  const webUrl = workspace ? null : teamRepositoryWebUrl(project.repositoryKey);
  // Hidden for every team that lists its sessions, so that none of them brings it back; Undo shows it for each again.
  const hide = () => void changeTeamProjects(listed, [{ key: project.repositoryKey, shown: false }], project.label);
  return (
    <RowMenu
      open={open}
      onOpenChange={onOpenChange}
      label={`Actions for ${project.label}`}
      trigger={
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Actions for ${project.label}`}
          title={workspace ? "Actions" : "Project actions"}
          data-row-menu-button=""
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          className={HOVER_BUTTON}
        >
          <MoreHorizontal />
        </button>
      }
    >
      {/* A repository by its key; a member's workspace, which has none, by what it holds. */}
      <MenuCaption>{workspace ? project.label : project.repositoryKey}</MenuCaption>
      {onNewChat ? (
        <>
          <MenuItem icon={<Plus />} onSelect={onNewChat}>
            New chat…
          </MenuItem>
          <MenuSeparator />
        </>
      ) : null}
      {listed.map((team) => (
        <MenuItem key={team.slug} icon={<Users />} href={teamPath(team.slug)}>
          Open in {team.name}
        </MenuItem>
      ))}
      {webUrl ? (
        <MenuItem icon={<ExternalLink />} href={webUrl} external>
          Open on {new URL(webUrl).host}
        </MenuItem>
      ) : null}
      <MenuSeparator />
      <MenuItem
        icon={<EyeOff />}
        hint={`Its chats stay on ${listed.length === 1 ? `${listed[0]!.name}'s page` : "the team pages"}.`}
        disabled={!listed.length}
        onSelect={hide}
      >
        Hide from my sidebar
      </MenuItem>
      <ProjectFolderMenu project={{ id: project.id, label: project.label }} />
      {reorder ? (
        <MenuSub icon={<ArrowUpDown />} label="Move up or down">
          <MenuItem icon={<ArrowUp />} disabled={!reorder.canMoveUp} onSelect={reorder.onMoveUp}>
            Move up
          </MenuItem>
          <MenuItem icon={<ArrowDown />} disabled={!reorder.canMoveDown} onSelect={reorder.onMoveDown}>
            Move down
          </MenuItem>
          {reorder.manual ? (
            <MenuItem icon={<RotateCcw />} disabled={reorder.disabled} onSelect={reorder.onReset}>
              Sort by activity
            </MenuItem>
          ) : null}
        </MenuSub>
      ) : null}
    </RowMenu>
  );
}

/**
 * An archived project (All projects' archived projects' group, and its matches while a name is looked for):
 * dimmed, with its menu (Unarchive project…, Delete project…). It opens its Branches page at what was put away, and
 * is marked while a page of it shows. `name` is what the line shows of its label (the part a search found set apart).
 */
export function ArchivedProjectRow({
  project,
  label,
  name,
  selected = false,
  rowKey,
  parentKey,
  tabStop,
  onFocusRow,
}: {
  project: ListProject;
  label: string;
  name?: ReactNode;
  selected?: boolean;
  rowKey: string;
  parentKey?: string;
  tabStop: boolean;
  onFocusRow: (key: string) => void;
}) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  // Unarchive project… and Delete project… of an archived project (project-actions.tsx).
  const projectMenu = useProjectMenu({ project, label });
  const go = () => {
    navigate({ to: APP_ROUTE_PATHS.projectBranches, params: { projectId: project.id }, hash: "put-away" });
  };
  return (
    <div
      role="treeitem"
      aria-level={parentKey ? 2 : 1}
      aria-selected={selected}
      aria-label={`${label}, archived`}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-parent-key={parentKey}
      data-selected={selected || undefined}
      data-menu={menuOpen ? "open" : undefined}
      className={cn(ROW_FRAME, ROW_HEIGHT.session, "cursor-pointer", selected && SELECTED_ROW)}
      style={roomStyle(6, 32)}
      onClick={ownClick(go)}
      onFocus={() => onFocusRow(rowKey)}
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuOpen(true);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter") {
          event.preventDefault();
          go();
        } else if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
          event.preventDefault();
          setMenuOpen(true);
        }
      }}
    >
      {parentKey ? <Indent level={1} /> : null}
      <RowIcon>
        <Archive className={cn(ROW_ICON, TONE.dim)} aria-hidden="true" />
      </RowIcon>
      <RowName className={selected ? TONE.t1 : "text-slate-600 group-hover/row:text-foreground dark:text-slate-300"}>{name ?? label}</RowName>
      <RowMenu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        label={`Actions for the archived project ${label}`}
        trigger={
          <button type="button" tabIndex={-1} aria-label={`Archived project actions for ${label}`} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} className={HOVER_BUTTON}>
            <MoreHorizontal />
          </button>
        }
      >
        {projectMenu.archiveDelete}
      </RowMenu>
      {projectMenu.dialogs}
    </div>
  );
}
