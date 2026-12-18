/**
 * A row of the session table's Table view (SessionTable.tsx): one session, in the table's columns, at its place in the
 * tree. Its sub-agents' rows come under it, indented 20 px a level, with a guide line under each open chevron.
 *
 * | Column | What it shows |
 * | --- | --- |
 * | Select | its checkbox: the user's own sessions that match; a teammate's can't be marked or tagged by the reader, and a context row (the way to matches) has none |
 * | Name | its chevron (its group open or closed; an empty column for a row without one, so that icons align), its status icon (the unseen dot before it, or on its corner beside a chevron), its name and its sub-agents' count, which opens and closes its group too; under it, only for a top-level sub-agent, "↳" and the session that started it, and where the table is narrow its branch (and project) |
 * | Status | its status in words; a teammate's with whose it is |
 * | Project | All sessions only: the project it works in, or Workspace |
 * | Branch | its branch, which opens the branch's page (a teammate's in their team) |
 * | Review | its branch's git mark: the review, what isn't pushed, the merge (a teammate's: the review alone) |
 * | Tags | the user's tags on it: as many as fit whole, a long one shortened so that the next fit, then "+n"; pointing at them, or keyboard focus resting on the row, shows them all where some don't show whole (chat-tag-badges.tsx) |
 * | Created, Active | when it was created, and when it or a session under it was last active (its own in the title where that is another) |
 * | Menu | its menu, mounted while it shows: the user's own session's (`ChatActionsMenu`), a teammate's (`TeammateSessionMenu`) |
 *
 * A sub-agent's project, branch and review that are its parent's are quiet; where they differ, they show as any other.
 * Columns give way as the table narrows (container queries on the table): Created, Tags, the branch (under the name),
 * the project (under the name), Status, Review. The row opens its session; it is focusable for the keyboard (Up and
 * Down move, Right opens its group or moves into it, Left closes it or moves to the row above, Enter opens, Space
 * checks it, the menu key opens its menu).
 */
import { memo, type KeyboardEvent } from "react";
import { DATA_TABLE_ROW_CLASS, DataTableCheckbox } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { useChatTags } from "@/app/components/chat-tags";
import { ChatTagBadges, taggedWords } from "@/app/components/chat-tag-badges";
import { useChatAttention } from "@/app/components/chat-attention";
import { GitMarkView, OwnerInitial } from "@/app/sidebar/row-parts";
import { sessionDisplayName, sessionPlace } from "@/app/sidebar/list-data";
import { openCloseKeys } from "@/app/sidebar/tree-keyboard";
import { QUIET_TEXT, TONE } from "@/app/sidebar/tones";
import { shortRelativeTime } from "@/app/teams/team-ui";
import { ActiveTime, BranchCell, Chevron, familyWords, Highlighted, ParentLink, RowLink, RowMenu, RowStatusIcon, SessionLink, SubagentsCount, TO_ROW_LINK, useRowElement, useRowFacts, useRowStatus } from "./table-row-parts";

const NO_WORDS: readonly string[] = [];
import type { TableRow } from "./table-tree";

/** The columns' cells, the header's and the rows' alike: widths, and from which table width each shows. */
export const COLUMN = {
  select: "flex w-6 shrink-0 items-center justify-center",
  name: "flex min-w-0 flex-1 items-center gap-2",
  status: "hidden w-[150px] shrink-0 items-center gap-1.5 @min-[40rem]/table:flex",
  project: "hidden w-[130px] shrink-0 items-center @min-[50rem]/table:flex",
  branch: "hidden w-[190px] shrink-0 items-center @min-[56rem]/table:flex",
  review: "hidden w-[56px] shrink-0 items-center @min-[36rem]/table:flex",
  tags: "hidden w-[124px] shrink-0 items-center @min-[68rem]/table:flex",
  created: "hidden w-[72px] shrink-0 items-center justify-end @min-[76rem]/table:flex",
  active: "flex w-[64px] shrink-0 items-center justify-end",
  menu: "relative flex w-6 shrink-0 items-center self-stretch",
} as const;

/** A level of the tree in the Table: 20 px. */
export const TABLE_INDENT = 20;

/** A row's frame: one line (two for a top-level sub-agent or a narrow table), the list's hover and the keyboard's ring. */
export const TABLE_ROW = DATA_TABLE_ROW_CLASS;

/** The guide lines under the open chevrons above a row: one a level, under each chevron's centre (VS Code's). */
export function TableGuides({ depth }: { depth: number }) {
  if (!depth) return null;
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0">
      {Array.from({ length: depth }, (_, level) => (
        <span key={level} className="absolute inset-y-0 border-l border-slate-200 dark:border-slate-700" style={{ left: level * TABLE_INDENT + 8 }} />
      ))}
    </span>
  );
}

export type SessionTableRowProps = {
  row: TableRow;
  /** The row it is under: what it shares with it is quiet. */
  parentRow: TableRow | null;
  /** The tree's columns: the chevron, the indent (the flat Sub-agents list has neither). */
  tree: boolean;
  depth: number;
  expandable: boolean;
  open: boolean;
  position: number;
  setSize: number;
  /** All sessions: the Project column shows. */
  showProject: boolean;
  /** The search's words, marked in a matching row's name. */
  words: readonly string[];
  selected: boolean;
  /** The row takes the table's one tab stop. */
  tabStop: boolean;
  now: number;
  onFocusRow: (key: string) => void;
  /** Checks or clears the row; `range` (Shift) does so from the row toggled last. */
  onToggle: (key: string, range: boolean) => void;
  /** Opens or closes the row's group; `deep` (Alt-click) every level under it too. */
  onToggleGroup: (key: string, open: boolean, deep: boolean) => void;
};

export const SessionTableRow = memo(function SessionTableRow({
  row,
  parentRow,
  tree,
  depth,
  expandable,
  open,
  position,
  setSize,
  showProject,
  words,
  selected,
  tabStop,
  now,
  onFocusRow,
  onToggle,
  onToggleGroup,
}: SessionTableRowProps) {
  const attention = useChatAttention();
  const tags = useChatTags();
  const { session, subagents, parent, key } = row;
  const { element, link, menu } = useRowElement();
  const facts = useRowFacts(row, attention.isUnseen);
  const { own, name, place, git, owner, projectName, unseen } = facts;
  const status = useRowStatus(session);
  const context = !row.match;
  const selectable = own && !context;
  const sessionTags = own ? tags.tagsOf(session.id) : [];
  const familyLabel = subagents && subagents.total > 0 ? familyWords(subagents, owner ? `${owner}'s answer` : undefined) : null;
  // What a sub-agent shares with the row it is under is quiet.
  const above = parentRow ? sessionPlace(parentRow.session) : null;
  const sameProject = !!above && above.projectId === place.projectId;
  const sameBranch = sameProject && above?.branchName === place.branchName;
  const toggleGroup = (deep: boolean) => onToggleGroup(key, !open, deep);
  const label = [
    name,
    session.parentSessionId ? "sub-agent" : null,
    context ? "shown as the way to matches under it" : null,
    owner ? `${owner}'s session` : null,
    status.words,
    unseen ? "unseen" : null,
    showProject ? projectName : null,
    place.branchName,
    git?.label ?? null,
    familyLabel,
    taggedWords(sessionTags),
  ]
    .filter(Boolean)
    .join(", ");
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
  const quietCell = context && "opacity-60 group-hover/row:opacity-100";
  return (
    <div
      ref={element}
      role="row"
      aria-label={label}
      aria-selected={selectable ? selected : undefined}
      aria-level={tree ? depth + 1 : undefined}
      aria-expanded={tree && expandable ? open : undefined}
      aria-posinset={tree ? position : undefined}
      aria-setsize={tree ? setSize : undefined}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={key}
      data-parent-key={row.parentKey ?? undefined}
      data-selected={selected || undefined}
      data-menu={menu.open ? "open" : undefined}
      className={cn(TABLE_ROW, depth > 0 && "border-border/50", parent || (!tree && place.branchName) ? "min-h-9 max-md:min-h-11" : "min-h-8 max-md:min-h-11")}
      onFocus={() => onFocusRow(key)}
      onKeyDown={onKeyDown}
    >
      <RowLink session={session} linkRef={link} />
      <div role="gridcell" className={cn(COLUMN.select, "relative z-[1]")}>
        {context ? null : (
          <DataTableCheckbox
            tabIndex={-1}
            checked={selected}
            disabled={!own}
            ariaLabel={own ? `Select ${name}` : `${name} is ${owner}'s: only its owner can mark or tag it`}
            title={own ? undefined : "A teammate's session: only its owner can mark or tag it"}
            onToggle={(range) => onToggle(key, range)}
          />
        )}
      </div>
      <div role="gridcell" className={cn(COLUMN.name, "relative gap-0 self-stretch py-1", TO_ROW_LINK)}>
        {tree ? (
          <>
            <TableGuides depth={depth} />
            {depth ? <span aria-hidden="true" className="shrink-0" style={{ width: depth * TABLE_INDENT }} /> : null}
            <Chevron expandable={expandable} open={open} onToggle={toggleGroup} label={`the sub-agents of ${name}`} className="mr-1" />
          </>
        ) : null}
        <RowStatusIcon row={row} unseen={unseen} className="mr-2" />
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
          <span className="flex min-w-0 items-center gap-1">
            <span
              className={cn("min-w-0 truncate text-[12.5px] leading-[17px]", context ? QUIET_TEXT : unseen ? "font-semibold text-foreground" : own ? (session.parentSessionId ? TONE.t2 : TONE.t1) : TONE.t2)}
              title={name}
            >
              <Highlighted text={name} words={context ? NO_WORDS : words} />
            </span>
            {subagents && subagents.total > 0 && familyLabel ? (
              // The flat Sub-agents list has no groups: there the count only says how many there are.
              <SubagentsCount family={subagents} label={familyLabel} expanded={open} onToggle={tree && expandable ? toggleGroup : null} inertNote={tree ? undefined : null} quiet={context || !own} />
            ) : null}
          </span>
          {parent || place.branchName || showProject ? (
            <span className="flex min-w-0 items-center gap-2 empty:hidden">
              {parent ? <ParentLink parent={parent} /> : null}
              {showProject ? <span className={cn("shrink-0 truncate text-[11px] @min-[50rem]/table:hidden", QUIET_TEXT)}>{projectName}</span> : null}
              {place.branchName ? (
                <span className="flex min-w-0 max-w-[60%] @min-[56rem]/table:hidden">
                  <BranchCell session={session} tone={sameBranch ? QUIET_TEXT : undefined} />
                </span>
              ) : null}
              {owner ? (
                <span className="flex shrink-0 items-center gap-1 @min-[40rem]/table:hidden">
                  <OwnerInitial name={owner} />
                </span>
              ) : null}
            </span>
          ) : null}
        </span>
      </div>
      <div role="gridcell" className={cn(COLUMN.status, "text-[11px] text-slate-600 dark:text-slate-300", quietCell)}>
        {owner ? <OwnerInitial name={owner} /> : null}
        <span className="list-caps min-w-0 truncate">{owner ? `${owner} · ${status.words}` : status.words}</span>
      </div>
      {showProject ? (
        <div role="gridcell" className={cn(COLUMN.project, "text-[11px]", sameProject ? QUIET_TEXT : "text-slate-600 dark:text-slate-300", quietCell)}>
          <span className="min-w-0 truncate" title={sameProject ? `${projectName}, as the session above it` : projectName}>
            {projectName}
          </span>
        </div>
      ) : null}
      <div role="gridcell" className={cn(COLUMN.branch, quietCell)}>
        <BranchCell session={session} tone={sameBranch ? QUIET_TEXT : undefined} />
      </div>
      <div role="gridcell" className={cn(COLUMN.review, quietCell, sameBranch && git && "opacity-55 group-hover/row:opacity-100")} title={git?.label}>
        {git ? <GitMarkView mark={git} /> : null}
      </div>
      <div role="gridcell" className={cn(COLUMN.tags, quietCell)}>
        {/* The session's link too, over the row's: pointing at the tags can show them all, and a click opens the session. */}
        {sessionTags.length ? (
          <ChatTagBadges tags={sessionTags} reveal className="relative z-[1]" box={(box) => <SessionLink session={session} tabIndex={-1} draggable={false} {...box} />} />
        ) : null}
      </div>
      <div role="gridcell" className={cn(COLUMN.created, "text-[10.5px] tabular-nums", QUIET_TEXT)}>
        {session.createdAt ? (
          <time dateTime={session.createdAt} title={`Created ${new Date(session.createdAt).toLocaleString()}`}>
            {shortRelativeTime(session.createdAt, now)}
          </time>
        ) : null}
      </div>
      <div role="gridcell" className={cn(COLUMN.active, "text-[10.5px] tabular-nums", QUIET_TEXT)}>
        <ActiveTime row={row} now={now} />
      </div>
      <div role="gridcell" className={COLUMN.menu}>
        <RowMenu menu={menu} row={row} name={name} parentName={parent ? sessionDisplayName({ ...parent }) : parentRow ? sessionDisplayName(parentRow.session) : null} branch={facts.branch} facts={facts.facts} />
      </div>
    </div>
  );
});
