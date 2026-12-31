/**
 * The list's other rows: the quiet rows in the list's muted tone, with nothing on hover ("10 more", "Start a new chat",
 * "Search messages for …", and in All projects the archived projects' group, "All archived work…" and "New project"), and the heading of a
 * branch in the grouping by branch, the one place in the list where a branch's name is, which opens the branch's page, with
 * its git mark, New chat and the branch's menu.
 */
import { memo, useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { ChevronDown, ChevronRight, GitBranch, MoreHorizontal, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { chooseNewChatSelection } from "@/app/chat/new-chat-selection";
import { AppLink } from "@/app/teams/team-ui";
import { BranchName } from "./BranchName";
import { useBranchMenu } from "./BranchMenu";
import { branchGitMark, type BranchRowState } from "./branch-state";
import { MenuButton, RowMenu, useRowMenu } from "./menu";
import { branchProcessKey, useProcessCounts } from "./processes";
import { TreeLines } from "@/app/sessions/table-row-parts";
import { COLUMN, GitMarkView, gitMarkWidth, HOVER_BUTTON, Indent, lineReach, Mark, PLACE, ROW_FRAME, ROW_HEIGHT, ROW_ICON, RowIcon, RowName, nameRoom, ownClick, roomStyle } from "./row-parts";
import { useRowActions, type BranchFacts } from "./rows-context";
import { QUIET_TEXT, SELECTED_ROW, TONE } from "./tones";
import { openCloseKeys } from "./tree-keyboard";

type RowFocus = { rowKey: string; parentKey?: string; tabStop: boolean; onFocusRow: (key: string) => void };

/** Enter and Space activate a row the keyboard is on. */
function activateKeys(onActivate: () => void) {
  return (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onActivate();
    }
  };
}

/**
 * A quiet row: an icon in its cell or none, its words where the names above it start, and a
 * count in the last place. `expanded` makes it a group's row that opens and closes; `lines` draws it on a tree's
 * lines (a sub-agents' group's "n more").
 */
export function QuietRow({
  rowKey,
  parentKey,
  tabStop,
  onFocusRow,
  level,
  ariaLevel,
  icon,
  children,
  count,
  label,
  onActivate,
  expanded,
  height = "quiet",
  lines,
  className,
}: RowFocus & {
  level: number;
  /** Its `aria-level` where that isn't one more than `level`. */
  ariaLevel?: number;
  icon?: ReactNode;
  children: ReactNode;
  count?: number;
  /** The accessible name, where the words alone don't say what the row does. */
  label?: string;
  onActivate: () => void;
  expanded?: boolean;
  height?: "quiet" | "more";
  lines?: ReactNode;
  className?: string;
}) {
  const counted = count !== undefined;
  return (
    <div
      role="treeitem"
      aria-level={ariaLevel ?? level + 1}
      aria-expanded={expanded}
      aria-label={label}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-parent-key={parentKey}
      data-expandable={expanded !== undefined ? "" : undefined}
      className={cn(ROW_FRAME, ROW_HEIGHT[height], "cursor-pointer", className)}
      style={roomStyle(counted ? 28 : 6, counted ? 28 : 6)}
      onClick={ownClick(onActivate)}
      onFocus={() => onFocusRow(rowKey)}
      onKeyDown={(event) => {
        if (expanded !== undefined && openCloseKeys(event, expanded, onActivate)) return;
        activateKeys(onActivate)(event);
      }}
    >
      <Indent level={level} />
      {lines}
      <RowIcon>{icon}</RowIcon>
      <RowName className={cn(height === "more" ? "text-[11px] max-md:text-xs" : "text-[12px] max-md:text-sm", QUIET_TEXT)}>{children}</RowName>
      {counted ? (
        <Mark place={PLACE.status} align="center">
          <span className={cn("list-caps text-[10.5px] tabular-nums", QUIET_TEXT)}>{count}</span>
        </Mark>
      ) : null}
    </div>
  );
}

/** In an open folder or project that has nothing left: where its chats are, in sections or in Done. */
export function ElsewhereRow({ level, text }: { level: number; text: string }) {
  return (
    <div role="presentation" className={cn("flex min-w-0 items-center", ROW_HEIGHT.quiet)} style={roomStyle(6, 6)}>
      <Indent level={level} />
      <RowIcon />
      <RowName className={cn("text-[12px] max-md:text-sm", QUIET_TEXT)}>{text}</RowName>
    </div>
  );
}

/**
 * A sub-agents' group's "n more" (subagent-tree.ts): the quiet "n more" of a project, on the tree's line at the
 * sub-agents' level; it shows ten more of them.
 */
export const SubagentsMoreRow = memo(function SubagentsMoreRow({
  rowKey,
  parentKey,
  tabStop,
  onFocusRow,
  sessionId,
  level,
  ariaLevel,
  depth,
  last,
  count,
  remaining,
  onMore,
}: {
  rowKey: string;
  parentKey: string;
  tabStop: boolean;
  onFocusRow: (key: string) => void;
  sessionId: string;
  level: number;
  /** Its level in the list's tree where that isn't one more than `level` (the branch page's, `SessionRow`'s). */
  ariaLevel?: number;
  /** Its place on the tree's lines (subagent-tree.ts, `TreePlace`). */
  depth: number;
  last: string;
  count: number;
  remaining: number;
  onMore: (sessionId: string) => void;
}) {
  return (
    <QuietRow
      rowKey={rowKey}
      parentKey={parentKey}
      tabStop={tabStop}
      onFocusRow={onFocusRow}
      level={level}
      ariaLevel={ariaLevel}
      height="more"
      lines={<TreeLines depth={depth} last={last} stem={false} step={COLUMN} offset={(level - depth - 1) * COLUMN} reach={lineReach(false)} />}
      label={`Show ${count} more of the ${remaining} sub-agents not shown`}
      onActivate={() => onMore(sessionId)}
    >
      {count} more
    </QuietRow>
  );
});

/** The archived projects' group (All projects' last group): closed by default. */
export function ArchivedGroupRow({ open, count, onToggle, className, ...focus }: RowFocus & { open: boolean; count: number; onToggle: () => void; className?: string }) {
  return (
    <QuietRow
      {...focus}
      level={0}
      expanded={open}
      icon={open ? <ChevronDown className={cn("size-3", TONE.dim)} aria-hidden="true" /> : <ChevronRight className={cn("size-3", TONE.dim)} aria-hidden="true" />}
      count={count}
      label={`Archived projects, ${count}`}
      onActivate={onToggle}
      className={className}
    >
      Archived projects
    </QuietRow>
  );
}

/** New project: the list's last row, or a full-width button where it is all the list shows (nothing listed yet). */
export function NewProjectRow({ button, className, ...focus }: RowFocus & { button: boolean; className?: string }) {
  const navigate = useNavigate();
  const go = () => navigate({ to: APP_ROUTE_PATHS.newProject });
  if (button)
    return (
      <div className={cn("px-0.5 pt-2", className)}>
        <Button
          variant="outline"
          className="h-9 w-full justify-start gap-2"
          data-list-row=""
          data-row-key={focus.rowKey}
          tabIndex={focus.tabStop ? 0 : -1}
          onFocus={() => focus.onFocusRow(focus.rowKey)}
          onClick={go}
        >
          <Plus className="size-4" aria-hidden="true" />
          New project
        </Button>
      </div>
    );
  return (
    <QuietRow {...focus} level={0} className={className} icon={<Plus className={cn(ROW_ICON, TONE.dim)} aria-hidden="true" />} onActivate={go}>
      New project
    </QuietRow>
  );
}

/** What a search by name ends with, also where it finds nothing: the search page, which looks through messages, with what was
 * typed (`looked`). */
export function SearchMessagesRow({ looked, className, ...focus }: RowFocus & { looked: string; className?: string }) {
  const navigate = useNavigate();
  return (
    <QuietRow {...focus} level={0} className={className} icon={<Search className={cn(ROW_ICON, TONE.dim)} aria-hidden="true" />} onActivate={() => navigate({ to: APP_ROUTE_PATHS.search, search: { q: looked } })}>
      Search messages for “{looked}”
    </QuietRow>
  );
}

/** A branch heading's room while its two buttons show, `+` and `⋯` (2 to 44 px from the row's right edge). */
const HEADING_HOVER_ROOM = 52;

/**
 * A branch's heading in the grouping by branch: its name in the monospace face, shortened namespace-first
 * where it doesn't fit, and its git mark in the last place, from what the list knows of the branch (`branch`,
 * `facts`). A click opens the branch's page (`href`), and the heading shows as the open one while that page does
 * (`current`). On hover New chat, which opens the New chat page on the branch, and the branch's menu, mounted while it shows,
 * take the row's end, and the git mark gives way to them. A branch only teammates have here is a heading without
 * either.
 */
export const BranchHeadingRow = memo(function BranchHeadingRow({
  rowKey,
  parentKey,
  level = 1,
  tabStop,
  projectId,
  branchName,
  href,
  current,
  own,
  facts,
  branch,
}: {
  rowKey: string;
  parentKey: string;
  /** Whole columns of indent. */
  level?: number;
  tabStop: boolean;
  projectId: string;
  branchName: string;
  /** The branch's page: the user's own, or a team's in a repository they have no project for. */
  href: string;
  current: boolean;
  own: boolean;
  facts: BranchFacts;
  branch: BranchRowState;
}) {
  const actions = useRowActions();
  const navigate = useNavigate();
  const element = useRef<HTMLDivElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const menu = useRowMenu(element);
  const git = own ? branchGitMark(branch, { working: facts.busy > 0 }) : null;
  const gitPlace = git ? { right: PLACE.git.right, width: gitMarkWidth(git) } : null;
  const room = nameRoom([gitPlace]);
  const newSession = () => {
    chooseNewChatSelection({ projectId, branchName });
    navigate({ to: APP_ROUTE_PATHS.newChat });
  };
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={level + 1}
      aria-selected={current}
      aria-label={[`Branch ${branchName}`, git?.label].filter(Boolean).join(", ")}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-parent-key={parentKey}
      data-selected={current || undefined}
      data-menu={menu.open ? "open" : undefined}
      className={cn(ROW_FRAME, ROW_HEIGHT.heading, "mt-1 first:mt-0", own && "touch:[--row-menu:62px]", current && SELECTED_ROW)}
      style={roomStyle(room, own ? Math.max(room, HEADING_HOVER_ROOM) : room)}
      onFocus={() => actions.onRowFocus(rowKey)}
      // A tap on the row's own surface, outside its link: on a phone the list's padding is a transparent border of the
      // row (list.css).
      onClick={(event) => {
        if (event.target === event.currentTarget) link.current?.click();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter") {
          event.preventDefault();
          link.current?.click();
        } else if (own && (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey))) {
          event.preventDefault();
          menu.onOpenChange(true);
        }
      }}
    >
      <AppLink ref={link} href={href} tabIndex={-1} aria-hidden="true" draggable={false} title={branchName} aria-current={current ? "page" : undefined} className="absolute inset-0 rounded-md">
        {null}
      </AppLink>
      <Indent level={level} />
      <RowIcon>
        <GitBranch className={cn(ROW_ICON, TONE.dim)} aria-hidden="true" />
      </RowIcon>
      <span className="pointer-events-none min-w-0 flex-1 pl-0.5 pr-[calc(var(--room,6px)_+_var(--row-menu,0px))] mouse:group-hover/row:pr-(--room-hover) mouse:group-focus-visible/row:pr-(--room-hover) mouse:group-data-[menu=open]/row:pr-(--room-hover)">
        <BranchName name={branchName} className={cn("text-[11.5px] leading-4 max-md:text-xs", current ? TONE.t1 : TONE.t2)} />
      </span>
      {git && gitPlace ? (
        <Mark place={gitPlace} align="end" last>
          <span title={git.label} className="flex shrink-0">
            <GitMarkView mark={git} />
          </span>
        </Mark>
      ) : null}
      {own ? (
        <>
          <button type="button" tabIndex={-1} aria-label={`New chat on ${branchName}`} title="New chat on this branch" onClick={newSession} className={cn(HOVER_BUTTON, "right-[24px] touch:right-[32px]")}>
            <Plus />
          </button>
          {menu.mounted ? (
            <BranchHeadingMenu projectId={projectId} branchName={branchName} facts={facts} branch={branch} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} />
          ) : (
            <MenuButton label={`Branch actions for ${branchName}`} title="Branch actions" onOpen={() => menu.onOpenChange(true)} />
          )}
        </>
      ) : null}
    </div>
  );
});

/** A branch heading's menu, mounted while it shows: the branch's group (`useBranchMenu`), with its processes. */
function BranchHeadingMenu({
  projectId,
  branchName,
  facts,
  branch,
  open,
  onOpenChange,
  onActiveChange,
}: {
  projectId: string;
  branchName: string;
  facts: BranchFacts;
  branch: BranchRowState;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onActiveChange: (active: boolean) => void;
}) {
  const actions = useRowActions();
  const processes = useProcessCounts(projectId);
  const menu = useBranchMenu({
    target: { projectId, projectSlug: actions.projectSlug(projectId) ?? "", branchName },
    state: branch,
    facts: { sessions: facts.sessions, busy: facts.busy, processes: processes.byBranch[branchProcessKey(projectId, branchName)] ?? 0 },
  });
  const active = open || menu.active;
  useEffect(() => {
    onActiveChange(active);
  }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  return (
    <>
      <RowMenu
        open={open}
        onOpenChange={onOpenChange}
        label={`Actions for the branch ${branchName}`}
        trigger={
          <button type="button" tabIndex={-1} aria-label={`Branch actions for ${branchName}`} title="Branch actions" data-row-menu-button="" onKeyDown={(event) => event.stopPropagation()} className={HOVER_BUTTON}>
            <MoreHorizontal />
          </button>
        }
      >
        {menu.items}
      </RowMenu>
      {menu.dialogs}
    </>
  );
}
