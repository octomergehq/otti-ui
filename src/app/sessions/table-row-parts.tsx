/**
 * What the session table's rows are made of, in every view (SessionTableRow.tsx, TreeView.tsx, TimelineView.tsx):
 * the tree's lines and chevron, the sub-agents' count, the row's link, its status and cells, its menu, and what a
 * row says of where it works against the row it is under.
 *
 * The tree's lines (`TreeLines`): each level is a column of `step` px; a row's
 * elbow comes down its column from the row above and turns to its chevron, which sits on the line on the row's own
 * background; the ancestors' columns pass through while they have rows to come; an open row's stem goes down from its
 * icon to its first row. A sub-agent so hangs from the status icon of the session that started it. From `cap` levels
 * on the columns stop moving in, and the lines go on in the last one.
 */
import { useRef, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from "react";
import { Link, type useNavigate } from "@richie-router/react";
import { Bot, ChevronRight, CornerDownRight, LoaderCircle, MessageCircleQuestion, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { branchPageHref } from "@/app/branch/branch-views";
import { getChatSessionAppearance } from "@/app/chat/session-appearance";
import { ChatActionsMenu } from "@/app/components/ChatActionsMenu";
import { SessionStatusIcon, WorkingBadge } from "@/app/components/SessionExecutionIndicator";
import { BranchName } from "@/app/sidebar/BranchName";
import { branchGitMark, listedBranchRow, teammateGitMark, UNKNOWN_BRANCH_ROW, type BranchGitMark, type BranchRowState } from "@/app/sidebar/branch-state";
import { ownStatusIndicator, sessionDisplayName, sessionPlace, worksForOther, type ListSession, type OwnListSession, type TeammateListSession } from "@/app/sidebar/list-data";
import { useChatTodos } from "@/app/todos/todos";
import { MenuButton, useRowMenu } from "@/app/sidebar/menu";
import { branchProcessKey, useProcessCounts } from "@/app/sidebar/processes";
import type { Icon } from "@/app/sidebar/project-icons";
import { NoProjectTile, ProjectTile } from "@/app/sidebar/ProjectTile";
import { useRows, type BranchFacts } from "@/app/sidebar/rows-context";
import { TeammateSessionMenu } from "@/app/sidebar/TeammateSessionMenu";
import { QUIET_TEXT, TONE } from "@/app/sidebar/tones";
import { AppLink, shortRelativeTime, teamStatusPresentation, useViewerId } from "@/app/teams/team-ui";
import { sessionExecutionOf, sessionStatusWords, type SessionIndicatorKind } from "../../../shared/session-execution";
import { teamBranchPath } from "../../../shared/teams";
import { transcriptLinkSearch, type TranscriptLink } from "../../../shared/transcript-link";
import type { TableFamily, TableParent, TableRow } from "./table-tree";

/** A session's status as the row says it: its icon and words; a teammate's for the reader, naming its owner, and a
 * team's own naming the member it works for. */
export function useRowStatus(session: ListSession) {
  const viewerId = useViewerId();
  // What the user has to do in it: a main chat's alone.
  const todos = useChatTodos(session.kind === "own" ? session.id : undefined);
  if (session.kind === "teammate") {
    const presentation = teamStatusPresentation(session, viewerId);
    return { indicator: presentation.indicator, words: presentation.words };
  }
  const execution = sessionExecutionOf(session);
  const indicator = ownStatusIndicator(session, todos?.status);
  return { indicator, words: sessionStatusWords(indicator.kind, { neverRan: execution.status === "idle", stopped: execution.status === "stopped", ownerName: worksForOther(session)?.name }) };
}

/** What the timeline colours: work going on, a wait it ends by itself, a question to the user; else nothing live. */
export type LiveState = "running" | "waiting" | "asking" | null;
export function liveStateOf(kind: SessionIndicatorKind): LiveState {
  switch (kind) {
    case "question":
    case "questionRunning":
      return "asking";
    case "running":
    case "starting":
    case "recovering":
    case "stopping":
    case "pausing":
    case "maintenancePausing":
    case "draftRunning":
      return "running";
    case "waiting":
    case "provider":
    case "offline":
    case "computerAway":
    case "held":
    case "heldForUser":
    case "updating":
    case "maintenance":
      return "waiting";
    default:
      return null;
  }
}

/** The facts a row of any view reads of its session: its name, where it works, its branch's state and git mark, whose
 * it is, and whether it is unseen. `person`: who is named beside it, a teammate or the member one of a team's own chats
 * works for; null where that is the user. `whose` says it in words, for assistive technology. */
export function useRowFacts(row: TableRow, isUnseen: (id: string) => boolean) {
  const rows = useRows();
  const { session } = row;
  const own = session.kind === "own";
  const place = sessionPlace(session);
  const facts = own && place.projectId && place.branchName ? rows.branchFacts(place.projectId, place.branchName) : null;
  const branch: BranchRowState = (facts && place.branchName ? listedBranchRow(place.branchName, facts) : null) ?? UNKNOWN_BRANCH_ROW;
  const git: BranchGitMark | null = own ? branchGitMark(branch, { working: (facts?.busy ?? 0) > 0 }) : teammateGitMark((session as TeammateListSession).review);
  const sub = !!session.parentSessionId;
  const person = session.kind === "teammate" ? session.owner.name : (worksForOther(session)?.name ?? null);
  const whose = session.kind === "teammate" ? `${person}'s ${sub ? "sub-agent" : "chat"}` : [sub ? "sub-agent" : null, person ? `works for ${person}` : null].filter(Boolean).join(", ") || null;
  return {
    own,
    sub,
    name: sessionDisplayName(session),
    place,
    facts,
    branch,
    git,
    person,
    whose,
    projectName: rows.projectLabel(place.projectId),
    projectIcon: place.projectId ? rows.projectIcon?.(place.projectId) : null,
    // Unseen is a main session's, and its owner's, or in a team's own the member's it works for.
    unseen: own && !sub && isUnseen(session.id),
  };
}

/** The project a row works in: its icon, the dashed circle of a chat without one, and its name. `quiet`: it is that of the
 * row above, whose icon says it already. */
export function ProjectName({ icon, name, quiet = false, title }: { icon: Icon | null | undefined; name: string; quiet?: boolean; title?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5" title={title}>
      {icon === undefined ? null : <span className={cn("flex shrink-0", quiet && "opacity-55")}>{icon ? <ProjectTile icon={icon} size={14} /> : <NoProjectTile />}</span>}
      <span className="min-w-0 truncate">{name}</span>
    </span>
  );
}

/** Where a session's branch opens: the user's own branch's page, or a teammate's branch in their team. */
export function branchHref(session: ListSession): string | null {
  const { projectId, branchName } = sessionPlace(session);
  if (!branchName) return null;
  if (session.kind === "teammate") return teamBranchPath(session.team.slug, session.repositoryKey, branchName);
  return projectId ? branchPageHref(projectId, branchName) : null;
}

/** The branch's name, a link to its page; "No project" for a chat without one. `tone` is its text's. */
export function BranchCell({ session, tone = "text-slate-600 dark:text-slate-300" }: { session: ListSession; tone?: string }) {
  const { branchName } = sessionPlace(session);
  if (!branchName) return <span className={cn("text-[11px]", QUIET_TEXT)}>No project</span>;
  const href = branchHref(session);
  const classes = cn("relative z-[1] flex min-w-0 max-w-full items-center text-[11px]", tone);
  const name = <BranchName name={branchName} className="min-w-0 flex-1 leading-4" title={branchName} />;
  if (!href) return <span className={classes}>{name}</span>;
  return (
    <AppLink href={href} tabIndex={-1} title={`${branchName}. Open the branch's page`} onClick={(event) => event.stopPropagation()} className={cn(classes, "hover:underline")}>
      {name}
    </AppLink>
  );
}

/** The session that started a top-level sub-agent, a link to it (its "↳ parent" line). */
export function ParentLink({ parent }: { parent: TableParent }) {
  const name = sessionDisplayName({ id: parent.id, name: parent.name, fixedMode: parent.fixedMode, updatedAt: parent.updatedAt });
  const classes = cn("relative z-[1] flex min-w-0 items-center gap-1 text-[11px] hover:underline", QUIET_TEXT);
  const content = (
    <>
      <CornerDownRight className="size-3 shrink-0" aria-hidden="true" />
      <span className="min-w-0 truncate">{name}</span>
    </>
  );
  const common = { tabIndex: -1, title: `Started by ${name}. Open it`, onClick: (event: { stopPropagation: () => void }) => event.stopPropagation(), className: classes };
  if (parent.team) return <Link {...common} to={APP_ROUTE_PATHS.teamSession} params={{ team: parent.team, sessionId: parent.id }}>{content}</Link>;
  if (parent.target?.type === "project")
    return <Link {...common} to={APP_ROUTE_PATHS.branchChat} params={{ projectId: parent.target.projectId, branchName: parent.target.branchName, sessionId: parent.id }}>{content}</Link>;
  if (parent.target?.type === "workspace") return <Link {...common} to={APP_ROUTE_PATHS.workspaceChat} params={{ sessionId: parent.id }}>{content}</Link>;
  return <span className={classes}>{content}</span>;
}

/** A session's sub-agents in words: "7 sub-agents, 2 at work, 1 running, one asks for your answer". */
export function familyWords(family: TableFamily, answer = "your answer"): string {
  return [
    `${family.total} ${family.total === 1 ? "sub-agent" : "sub-agents"}`,
    family.atWork ? `${family.atWork} at work` : null,
    family.running ? `${family.running} running` : null,
    family.asking ? `one asks for ${answer}` : null,
  ]
    .filter((part) => part !== null)
    .join(", ");
}

/**
 * A row's sub-agents at any depth: their count, the violet question while one asks (with the pulsing dot while one
 * runs too), the cyan spinner while one runs, the cyan bot while one waits, else the grey bot (the sidebar's mark,
 * row-parts.tsx). It opens and closes the row's group, as its chevron does (`onToggle`; null where the row's group
 * holds nothing to show, none of them matching the search, or where the chevron's target does it, on a phone). `quiet`
 * greys it on a context row and a teammate's.
 */
export function SubagentsCount({
  family,
  label,
  expanded,
  onToggle,
  quiet = false,
  inertNote = "none of them matches",
  className,
}: {
  family: TableFamily;
  label: string;
  expanded: boolean;
  onToggle: ((deep: boolean) => void) | null;
  quiet?: boolean;
  /** Why the count opens nothing (`onToggle` null), for its label; null where something else opens the group (the
   * phone's chevron). */
  inertNote?: string | null;
  className?: string;
}) {
  const spinning = !family.asking && family.running > 0;
  const Icon = family.asking ? MessageCircleQuestion : spinning ? LoaderCircle : Bot;
  const tone = quiet ? QUIET_TEXT : family.asking ? TONE.ask : family.atWork ? TONE.liveText : QUIET_TEXT;
  const content = (
    <>
      <span className="relative flex shrink-0">
        <Icon className={cn("size-3 shrink-0", (quiet || (!family.asking && !family.atWork)) && TONE.dim, spinning && "animate-spin")} aria-hidden="true" />
        {family.asking && family.running > 0 ? <WorkingBadge palette="list" grey={quiet} /> : null}
      </span>
      <span className="list-caps">{family.total}</span>
    </>
  );
  const classes = cn("relative z-[1] flex h-5 shrink-0 items-center gap-0.5 rounded-[5px] px-1 text-[10.5px] font-[550] tabular-nums leading-none", tone, className);
  if (!onToggle)
    return (
      <span role="img" aria-label={inertNote ? `${label}; ${inertNote}` : label} title={inertNote ? `${label}; ${inertNote}` : label} className={classes}>
        {content}
      </span>
    );
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-expanded={expanded}
      aria-label={`${label}. ${expanded ? "Hide" : "Show"} them`}
      title={`${label}. ${expanded ? "Hide" : "Show"} them (Alt-click: every level)`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onToggle(event.altKey);
      }}
      className={cn(classes, "cursor-pointer hover:bg-foreground/[0.06] focus-visible:outline-none")}
    >
      {content}
    </button>
  );
}

/** A tree's line, 1 px wide, stands on a half pixel, under the middle of the chevrons on it. A screen with one pixel to a
 * CSS pixel draws the line on a whole one, half a pixel further right, and there the chevrons go with it. */
const ON_LINE = "[@media(max-resolution:1dppx)]:translate-x-[0.5px]";

/**
 * A row's chevron: open or close its group (Alt-click, Option-click on a Mac: every level under it too). A row without
 * rows under it keeps the chevron's room, empty, so that icons align. `size` is its box in px; `masked` gives it the
 * row's background, over the tree's line it sits on.
 */
export function Chevron({ expandable, open, onToggle, label, size = 16, masked = false, className }: { expandable: boolean; open: boolean; onToggle: (deep: boolean) => void; label: string; size?: number; masked?: boolean; className?: string }) {
  const style = { width: size } as CSSProperties;
  if (!expandable) return <span aria-hidden="true" className={cn("flex h-4 shrink-0", className)} style={style} />;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={`${open ? "Hide" : "Show"} ${label}`}
      title={`${open ? "Hide" : "Show"} ${label} (Alt-click: every level)`}
      aria-expanded={open}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onToggle(event.altKey);
      }}
      className={cn(
        "relative z-[1] flex h-4 shrink-0 cursor-pointer items-center justify-start rounded-[4px] pl-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none",
        masked && "bg-(--row-bg)",
        className,
      )}
      style={style}
    >
      <ChevronRight className={cn("size-3 shrink-0 transition-transform duration-150 motion-reduce:transition-none", ON_LINE, open && "rotate-90")} aria-hidden="true" />
    </button>
  );
}

/** The tree's line colour. */
const LINE = "border-slate-300 dark:border-slate-600";

/** A search's word in a name: yellow under the text's own colour. */
const MARK = "-mx-px rounded-[2px] bg-yellow-300/55 px-px text-inherit dark:bg-yellow-400/30";
const escapeRegExp = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A name with the search's words marked (`words`, as `sessionTableSearchWords` gives them: a matching row's, none for
 * a context row, which is there for the rows under it).
 */
export function Highlighted({ text, words }: { text: string; words: readonly string[] }) {
  if (!words.length) return <>{text}</>;
  // The longest word first, where one word holds another.
  const pattern = new RegExp([...words].sort((left, right) => right.length - left.length).map(escapeRegExp).join("|"), "giu");
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (!match[0]) continue;
    if (start > at) parts.push(text.slice(at, start));
    parts.push(
      <mark key={start} className={MARK}>
        {match[0]}
      </mark>,
    );
    at = start + match[0].length;
  }
  if (!parts.length) return <>{text}</>;
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

/**
 * The tree's lines left of a row's content (see the file's comment): `depth` its level, `last` a character a level
 * from 1 to `depth`, "1" where that level's row is its group's last line (a string, so that a row's props compare
 * equal while its place doesn't change), `stem` whether its group is open with rows under it, `step` px a level, `cap`
 * levels at most, `elbow` the height of the row's icon's centre (CSS, "50%" for one line), `reach` how far the line turns
 * in, up to the next column by default. `gap`: the row's chevron sits on its own line (the sidebar's and the team page's
 * rows, whose backgrounds no variable names): the line stops this far (CSS) above and below the centre instead of turning
 * to the icon, and the chevron stands in the gap. The lines start at the row's `--tree-inset` (the sidebar's rows, whose
 * columns start after a margin; 0 elsewhere).
 */
export function TreeLines({
  depth,
  last,
  stem,
  step,
  cap = Number.POSITIVE_INFINITY,
  elbow = "50%",
  offset = 0,
  gap,
  reach = step - 8.5,
}: {
  depth: number;
  last: string;
  stem: boolean;
  step: number;
  cap?: number;
  elbow?: string;
  offset?: number;
  gap?: string;
  reach?: number;
}) {
  const at = (level: number) => offset + Math.min(level, cap) * step;
  const parts: ReactNode[] = [];
  for (let level = 1; level < depth && level <= cap; level++)
    if (last[level - 1] !== "1") parts.push(<span key={`pass-${level}`} className={cn("absolute inset-y-0 border-l", LINE)} style={{ left: at(level) + 7.5 }} />);
  if (depth >= 1) {
    const end = last[depth - 1] === "1";
    if (gap) {
      parts.push(<span key="in" className={cn("absolute top-0 border-l", LINE)} style={{ left: at(depth) + 7.5, height: `calc(${elbow} - ${gap})` }} />);
      if (!end) parts.push(<span key="on" className={cn("absolute bottom-0 border-l", LINE)} style={{ left: at(depth) + 7.5, top: `calc(${elbow} + ${gap})` }} />);
    } else {
      if (!end) parts.push(<span key="tee" className={cn("absolute inset-y-0 border-l", LINE)} style={{ left: at(depth) + 7.5 }} />);
      parts.push(
        <span
          key="elbow"
          className={cn("absolute top-0 rounded-bl-[6px] border-b border-l", LINE)}
          style={{ left: at(depth) + 7.5, height: `calc(${elbow} + 0.5px)`, width: reach }}
        />,
      );
    }
  }
  if (stem) parts.push(<span key="stem" className={cn("absolute bottom-0 border-l", LINE)} style={{ left: at(depth + 1) + 7.5, top: `calc(${elbow} + 8px)` }} />);
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 left-[var(--tree-inset,0px)]">
      {parts}
    </span>
  );
}

/** The row's link, under everything else on it: the user's own chat, or a teammate's session in its team; at `link` in
 * its transcript where it names one (a timeline's event). `onOpen` runs as it is followed (a stuck phone row keeps it
 * from following). */
export function RowLink({ session, linkRef, link, onOpen }: { session: ListSession; linkRef: RefObject<HTMLAnchorElement | null>; link?: TranscriptLink | null; onOpen?: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  const common = { ref: linkRef, tabIndex: -1, "aria-hidden": true as const, draggable: false, onClick: onOpen, className: "absolute inset-0", ...(link ? { search: transcriptLinkSearch(link) } : {}) };
  if (session.kind === "teammate") return <Link {...common} to={APP_ROUTE_PATHS.teamSession} params={{ team: session.team.slug, sessionId: session.id }} />;
  if (session.target.type === "project")
    return <Link {...common} to={APP_ROUTE_PATHS.branchChat} params={{ projectId: session.target.projectId, branchName: session.target.branchName, sessionId: session.id }} />;
  return <Link {...common} to={APP_ROUTE_PATHS.workspaceChat} params={{ sessionId: session.id }} />;
}

/** Opens a session's chat as its row's link does, at `link` in its transcript where it names one. */
export function openSession(navigate: ReturnType<typeof useNavigate>, session: ListSession, link: TranscriptLink | null) {
  const search = link ? transcriptLinkSearch(link) : undefined;
  if (session.kind === "teammate") void navigate({ to: APP_ROUTE_PATHS.teamSession, params: { team: session.team.slug, sessionId: session.id }, search });
  else if (session.target.type === "project")
    void navigate({ to: APP_ROUTE_PATHS.branchChat, params: { projectId: session.target.projectId, branchName: session.target.branchName, sessionId: session.id }, search });
  else void navigate({ to: APP_ROUTE_PATHS.workspaceChat, params: { sessionId: session.id }, search });
}

/** A positioned part of a row over its link (`RowLink`, the row's first child): one the tree's lines are drawn in, or
 * that holds the time's title. A positioned box after the link paints over it and would take its clicks, so a click
 * on the row's name and text only focused the row. Clicks go through it to the link, which opens the session (and
 * Cmd/Ctrl-click a new tab), except on its links and buttons: the chevron, the sub-agents' count, "↳ parent", the
 * branch, a checkbox, the menu's button. */
export const TO_ROW_LINK = "pointer-events-none [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_[role=button]]:pointer-events-auto";

/** The status icon a row starts with (the unseen dot before it, or on its corner where the row's chevron holds the
 * column before it): the session's own status, in its colour on a context row too, as without the search or the
 * filter (only a context row's name and cells are dimmed: greyed, a parent's Done check read as the Stopped icon of
 * the sub-agent that matched under it); grey on a teammate's. */
export function RowStatusIcon({ row, unseen, className }: { row: TableRow; unseen: boolean; className?: string }) {
  const { session } = row;
  const status = useRowStatus(session);
  const own = session.kind === "own";
  const appearance = own ? getChatSessionAppearance(session) : null;
  const AppearanceIcon = appearance?.icon;
  return (
    <span className={cn("relative flex size-4 shrink-0 items-center justify-center", className)}>
      {unseen ? <UnseenDot onIcon={row.children > 0} /> : null}
      <SessionStatusIcon
        indicator={status.indicator}
        palette="list"
        grey={!own}
        fallback={
          session.parentSessionId ? (
            <Bot className={cn("size-3", TONE.dim)} aria-label="Sub-agent" />
          ) : AppearanceIcon ? (
            <AppearanceIcon className={cn("size-3", appearance?.kind === "chat" ? TONE.dim : appearance?.colorClass)} aria-label="Idle" />
          ) : (
            <MessageSquare className={cn("size-3", TONE.dim)} aria-label="Idle" />
          )
        }
      />
    </span>
  );
}

/** The unseen dot before a row's icon. On a row with sub-agents its chevron holds the column before the icon, so the dot
 * sits on the icon's top-left corner, ringed in the background, as the sidebar's `UnseenMark` does (`onIcon`). */
function UnseenDot({ onIcon }: { onIcon: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute size-[5px] rounded-full bg-cyan-600 dark:bg-cyan-400",
        onIcon ? "top-[1px] left-[1px] z-[1] ring-[1.5px] ring-background" : "top-1/2 -left-[7px] -translate-y-1/2",
      )}
    />
  );
}

/** When the row was last active, with the time it shows (its subtree's) and its own where that is another. */
export function ActiveTime({ row, now, className }: { row: TableRow; now: number; className?: string }) {
  const at = row.session.activeAt ?? row.session.updatedAt;
  const own = row.ownActiveAt;
  const later = Math.abs(new Date(at).getTime() - new Date(own).getTime()) >= 60_000;
  const title = later
    ? `Last active ${new Date(at).toLocaleString()}, through a sub-agent; itself ${new Date(own).toLocaleString()}`
    : `Last active ${new Date(at).toLocaleString()}`;
  return (
    <time dateTime={at} title={title} className={className}>
      {shortRelativeTime(at, now)}
    </time>
  );
}

/** Where a session works as far as it is new against the row it is under (`parent`): its project and branch where
 * they differ (for a top-level row its project where the page shows several, and a branch other than its project's
 * primary one), and its branch's git mark where it isn't its parent's. */
export function whatIsNew(row: TableRow, parent: TableRow | null, options: { showProject: boolean; primaryBranch: (projectId: string | null) => string | null }) {
  const place = sessionPlace(row.session);
  if (!parent) {
    const primary = options.primaryBranch(place.projectId);
    return {
      project: options.showProject,
      branch: !!place.branchName && place.branchName !== primary,
      review: true,
    };
  }
  const above = sessionPlace(parent.session);
  const project = place.projectId !== above.projectId;
  const branch = project || place.branchName !== above.branchName;
  return { project, branch: branch && !!place.branchName, review: branch };
}

/** The user's own session's menu (`ChatActionsMenu`) with its branch's group; the branch's processes are counted while
 * it shows (processes.ts). Its sub-agents are rows of the table, so the menu doesn't list them. */
function OwnSessionMenu({
  session,
  name,
  parentName,
  open,
  onOpenChange,
  onActiveChange,
  branch,
  facts,
}: {
  session: OwnListSession;
  name: string;
  parentName: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onActiveChange: (active: boolean) => void;
  branch: BranchRowState;
  facts: BranchFacts | null;
}) {
  const rows = useRows();
  const target = session.target.type === "project" ? session.target : null;
  const processes = useProcessCounts(target?.projectId ?? null, open);
  return (
    <ChatActionsMenu
      chat={parentName ? { ...session, parentName } : session}
      displayName={name}
      open={open}
      onOpenChange={onOpenChange}
      onActiveChange={onActiveChange}
      branch={
        target
          ? {
              target: { projectId: target.projectId, projectSlug: rows.projectSlug(target.projectId) ?? "", branchName: target.branchName },
              state: branch,
              facts: { sessions: facts?.sessions ?? null, busy: facts?.busy ?? 0, ownBusy: sessionExecutionOf(session).busy, processes: processes.byBranch[branchProcessKey(target.projectId, target.branchName)] ?? 0 },
            }
          : undefined
      }
    />
  );
}

/** A row's menu: its plain button until it opens, then the user's own session's or a teammate's menu. A teammate's
 * sub-agent (under its parent's row, or a top-level row whose parent the reader reads) has none of its conversation's
 * items: they are its main session's (Archive for me, the team's Archive and Remove). */
export function RowMenu({ menu, row, name, parentName, branch, facts, className }: { menu: ReturnType<typeof useRowMenu>; row: TableRow; name: string; parentName: string | null; branch: BranchRowState; facts: BranchFacts | null; className?: string }) {
  const { session } = row;
  if (menu.mounted)
    return session.kind === "own" ? (
      <OwnSessionMenu session={session} name={name} parentName={parentName} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} branch={branch} facts={facts} />
    ) : (
      <TeammateSessionMenu session={session as TeammateListSession} displayName={name} nested={!!row.parentKey || !!row.parent} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} />
    );
  const owner = session.kind === "teammate" ? session.owner.name : null;
  return (
    <MenuButton
      label={owner ? `Actions for ${owner}'s ${session.parentSessionId ? "sub-agent" : "chat"} ${name}` : `Chat actions for ${name}`}
      title={owner ? "Actions" : "Chat actions"}
      onOpen={() => menu.onOpenChange(true)}
      className={className}
    />
  );
}

/** A row's element and menu, and its keys: Enter opens it, Space checks it, Right and Left open and close its group,
 * the menu key opens its menu. */
export function useRowElement() {
  const element = useRef<HTMLDivElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const menu = useRowMenu(element);
  return { element, link, menu };
}
