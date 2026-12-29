/**
 * Details in a session's row's menu: what the row's one line leaves out, in a submenu beside the menu (on a phone, a
 * section of its sheet): the whole name and the status in words with how long; whose it is and how the reader reads it,
 * on a teammate's; the branch's whole name, its project, and who it is shared with; its review (label, state and
 * title), what isn't pushed and what the remote has that the branch doesn't, a remote that couldn't be read, and the
 * merge (the branch's stored state); how many sub-agents it has, unless its menu lists them; processes; links, the
 * first three with their titles; and the timeline of a session with sub-agents (DetailsTimeline.tsx).
 *
 * Where a team archive covers a session, its details are where the reader learns it, as nothing notifies them: who
 * archived it for which team and when, and where it is for them: a teammate's kept in their list by their choice (or
 * archived for them, on a page that lists it anyway), their own still in their list, as it's their work. Archive chat and
 * Archive for me are in the menu beside.
 *
 * Until 2026-12-28 this was a card that opened as the pointer rested on a row, over what the reader was reading. Now
 * nothing opens unasked: a row says in a tooltip only the name it cuts (`showWholeName`, row-parts.tsx).
 *
 * The rows of the sidebar's list, the branch page and the team page have it (`details` of `ChatActionsMenu` and
 * `TeammateSessionMenu`). It reads what it needs as it opens, since a submenu's content mounts only while it shows.
 */
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Archive, ArrowDown, ArrowUp, Bot, ChartGantt, CloudDownload, CloudOff, EyeOff, GitBranch, GitMerge, Info, List, MessagesSquare, Shield, SquareTerminal, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDay } from "@/app/archive/archive-model";
import { useRelabelledWorkItems, WorkItemIcon } from "@/app/components/WorkItemLinks";
import { readingWords, relativeTime, teamStatusPresentation, useViewerId } from "@/app/teams/team-ui";
import { useSessionMembers, useSessionShares } from "@/app/teams/share-indicators";
import { sessionExecutionOf, sessionStatusIndicator, sessionStatusWords } from "../../../shared/session-execution";
import type { BranchReview } from "../../../shared/branch-state";
import { teamProjectName } from "../../../shared/teams";
import { workItemShortLabel, type WorkItem } from "../../../shared/work-items";
import type { TeamArchiveRef } from "../../../contract";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import { sessionFamilyHref } from "@/app/sessions/table-link";
import { branchGitLines, branchGitMark, branchReviewOf, listedBranchRow, useBranchRowState, type GitLine } from "./branch-state";
import { namesInWords, sessionActiveAt, sessionDisplayName, sessionPlace, statusReader, worksForOther, type ListSession, type OwnListSession, type TeammateListSession } from "./list-data";
import { useProcessCounts } from "./processes";
import { GitMarkView, REVIEW_MARK_ICON, REVIEW_MARK_TONE } from "./row-parts";
import { useRows } from "./rows-context";
import { subagentsSummary } from "./subagent-tree";
import { DetailsTimeline } from "./DetailsTimeline";
import { MenuItem, MenuSeparator, MenuSub } from "./menu";
import type { SessionFamilies } from "@/app/components/session-family";
import { TONE } from "./tones";
import { PRODUCT_NAME } from "@/app/product-name";

/** A row of the details: an icon in a 12 px column, then what it says; as tall as the items between them. */
const ROW = "flex gap-2 px-2 py-1";
const ICON = "mt-0.5 flex w-3 shrink-0 justify-center touch:mt-1";

/** A line that says something. */
function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className={ROW}>
      <span className={ICON}>{icon}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** A line that leads somewhere, as an item of the menu, which its keyboard reaches. It keeps the details' own colours
 * under the pointer: the menu's highlight would drown a review's. */
function DetailsItem({ icon, children, href, external, stay, onSelect }: { icon: ReactNode; children: ReactNode; href?: string; external?: boolean; stay?: boolean; onSelect?: () => void }) {
  return (
    <MenuItem
      icon={<span className={ICON}>{icon}</span>}
      href={href}
      external={external}
      stay={stay}
      onSelect={onSelect}
      className={cn(ROW, "cursor-pointer items-start text-xs leading-4 focus:bg-muted focus:text-foreground touch:py-3 touch:text-[13px] touch:leading-5 [&_svg]:size-3")}
    >
      {children}
    </MenuItem>
  );
}

const WORKING = new Set(["running", "starting", "recovering", "stopping", "pausing", "maintenancePausing", "questionRunning", "draftRunning"]);

/** How long a status has lasted: "12 min" while it works, "2 h ago" otherwise. */
function since(kind: string, at: string): string {
  const relative = relativeTime(at);
  if (!WORKING.has(kind) || relative === "just now") return relative;
  return relative.replace(/ ago$/, "");
}

/** Links: the first three with their titles, then "n more", which shows the rest in place. */
function Links({ items: given }: { items: readonly WorkItem[] }) {
  // Labelled by the account's host rules (`!12` on a GitLab).
  const items = useRelabelledWorkItems(given);
  const [all, setAll] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const shown = all ? items : items.slice(0, 3);
  // "n more" goes as it is chosen, and the focus with it, which would close the submenu: the first link it showed takes it.
  useLayoutEffect(() => {
    if (all) list.current?.querySelectorAll<HTMLElement>("[role=menuitem]")[3]?.focus({ preventScroll: true });
  }, [all]);
  return (
    <div ref={list}>
      {shown.map((item) => (
        <DetailsItem key={item.url} href={item.url} external icon={<WorkItemIcon item={item} className={cn("size-3", TONE.dim)} />}>
          <b className="font-semibold text-foreground">{workItemShortLabel(item)}</b> {item.title ?? item.label}
        </DetailsItem>
      ))}
      {items.length > 3 && !all ? (
        <DetailsItem icon={null} stay onSelect={() => setAll(true)}>
          {items.length - 3} more
        </DetailsItem>
      ) : null}
    </div>
  );
}

const REVIEW_STATE_WORDS: Record<NonNullable<BranchReview["state"]>, string> = { draft: "Draft", open: "Open", merged: "Merged", closed: "Closed" };
const capitalized = (words: string) => (words ? `${words.charAt(0).toUpperCase()}${words.slice(1)}` : words);

/** The branch's review: its noun and label with its state, and its title. It opens on its host. */
function ReviewItem({ review }: { review: BranchReview }) {
  const state = review.state ?? "linked";
  const Icon = REVIEW_MARK_ICON[state];
  return (
    <DetailsItem href={review.url} external icon={<Icon className={cn("size-3", REVIEW_MARK_TONE[state])} aria-hidden="true" />}>
      <b className="font-semibold text-foreground [overflow-wrap:anywhere]">
        {capitalized(review.noun)} {review.label}
      </b>{" "}
      <span className={cn("ml-1", REVIEW_MARK_TONE[state])}>{review.state ? REVIEW_STATE_WORDS[review.state] : "Linked"}</span>
      {review.title ? <span className="block">{review.title}</span> : null}
      {review.state === null ? <span className="block">Linked by a chat: {PRODUCT_NAME} doesn't know its state on this host.</span> : null}
    </DetailsItem>
  );
}

/** A git line's icon: what isn't pushed, what the remote has, a remote that couldn't be read, the merge. */
function GitLineIcon({ line }: { line: GitLine }) {
  const tone = line.tone === "warn" ? TONE.warn : TONE.dim;
  switch (line.kind) {
    case "missing":
      return <CloudOff className={cn("size-3", tone)} aria-hidden="true" />;
    case "unpushed":
      return <ArrowUp className={cn("size-3", tone)} aria-hidden="true" />;
    case "behind":
      return <ArrowDown className={cn("size-3", tone)} aria-hidden="true" />;
    case "new-commits":
      return <CloudDownload className={cn("size-3", tone)} aria-hidden="true" />;
    case "unavailable":
      return <AlertCircle className={cn("size-3", tone)} aria-hidden="true" />;
    case "not-in-primary":
      return <span aria-hidden="true" className="size-[7px] rounded-full bg-amber-700 dark:bg-amber-400" />;
    case "merged":
      return <GitMerge className={cn("size-3", TONE.ask)} aria-hidden="true" />;
  }
}

/** A team's archive in words: "Archived for Acme by Sam Lee, Nov 24" ("by you" for the reader's
 * own), or its branch's. */
function teamArchiveWords(archive: TeamArchiveRef, viewerId: string | null): string {
  const by = archive.archivedBy ? ` by ${archive.archivedBy.id === viewerId ? "you" : archive.archivedBy.name}` : "";
  const day = formatDay(archive.archivedAt);
  return archive.scope === "branch" ? `Its branch was archived for ${archive.team.name}${by}, ${day}` : `Archived for ${archive.team.name}${by}, ${day}`;
}

/**
 * Where a teammate's conversation is for the reader, on its main row: each archive of a team they read it through; then
 * their part: kept in their list by their choice against those archives, archived for them by their choice, or still in
 * their list through the teams that didn't archive it, or as shared with them. Nothing while no team archived it and
 * they chose nothing.
 */
function TeammatePlace({ session, viewerId }: { session: TeammateListSession; viewerId: string | null }) {
  const { place } = session;
  const yours = place.archived && place.reason === "you" ? place.choice : null;
  if (!place.teamArchives.length && !yours) return null;
  const archivedTeams = new Set(place.teamArchives.map((archive) => archive.team.slug));
  const others = (session.teams.length ? session.teams : [session.team]).filter((team) => !archivedTeams.has(team.slug));
  const listing = others.filter((team) => team.wholeTeam).map((team) => team.name);
  const sharedIn = others.find((team) => !team.wholeTeam);
  return (
    <>
      <MenuSeparator />
      {place.teamArchives.map((archive) => (
        <Line key={`${archive.team.slug}/${archive.scope}`} icon={<Archive className={cn("size-3", TONE.dim)} aria-hidden="true" />}>
          {teamArchiveWords(archive, viewerId)}
        </Line>
      ))}
      {yours ? (
        <Line icon={<Archive className={cn("size-3", TONE.dim)} aria-hidden="true" />}>
          {yours.scope === "branch" ? "Its branch was archived for you" : "Archived for you"}, {formatDay(yours.at)}
        </Line>
      ) : place.kept ? (
        <Line icon={<List className={cn("size-3", TONE.dim)} aria-hidden="true" />}>
          {place.choice?.scope === "branch" ? "In your list: you unarchived its branch for you" : "In your list: you unarchived it for you"}
        </Line>
      ) : !place.archived && sharedIn ? (
        <Line icon={<List className={cn("size-3", TONE.dim)} aria-hidden="true" />}>Still in your list: it's shared with you in {sharedIn.name}</Line>
      ) : !place.archived && listing.length ? (
        <Line icon={<List className={cn("size-3", TONE.dim)} aria-hidden="true" />}>
          Still in your list: {namesInWords(listing)} {listing.length === 1 ? "lists" : "list"} it
        </Line>
      ) : null}
    </>
  );
}

/**
 * The user's own session where a team that reads it archived it: who archived it for which team and when, and that it is
 * still in their list, as a team archive never takes their own work out of it. `readers` are the teams (slugs) that
 * read it.
 */
function OwnTeamArchives({ session, readers, viewerId }: { session: OwnListSession; readers: ReadonlySet<string>; viewerId: string | null }) {
  const archives = (session.teamArchives ?? []).filter((archive) => readers.has(archive.team.slug));
  if (!archives.length) return null;
  return (
    <>
      <MenuSeparator />
      {archives.map((archive) => (
        <Line key={`${archive.team.slug}/${archive.scope}`} icon={<Archive className={cn("size-3", TONE.dim)} aria-hidden="true" />}>
          {teamArchiveWords(archive, viewerId)}
        </Line>
      ))}
      {session.archive ? null : <Line icon={<Shield className={cn("size-3", TONE.dim)} aria-hidden="true" />}>Still in your list: it's your work</Line>}
    </>
  );
}

/** Sub-agents of a team page's session that the team can't read, which the page doesn't list. */
export type UnsharedSubagents = { count: number; team: string };

/** Details in a row's menu (see the file's head). `subagentsListed`: the menu has Sub-agents (n), which counts them. */
export function DetailsMenuSub({ session, subagentsListed = false, unshared }: { session: ListSession; subagentsListed?: boolean; unshared?: UnsharedSubagents }) {
  const id = useId();
  return (
    <MenuSub
      icon={<Info />}
      label="Details"
      describedBy={`${id}-head ${id}-state`}
      contentClassName="w-80 max-w-(--radix-dropdown-menu-content-available-width) max-h-(--radix-dropdown-menu-content-available-height)"
    >
      <SessionDetails id={id} session={session} subagentsListed={subagentsListed} unshared={unshared} />
    </MenuSub>
  );
}

/** A session's details. Its branch is what the list knows of it, else the project's branch list (another page's rows).
 * `id` starts the IDs of its text, which the menu gives assistive technology. */
function SessionDetails({ id, session, subagentsListed, unshared }: { id: string; session: ListSession; subagentsListed: boolean; unshared?: UnsharedSubagents }) {
  const rows = useRows();
  const viewerId = useViewerId();
  const { projectId, branchName } = sessionPlace(session);
  const own = session.kind === "own";
  const facts = projectId && branchName ? rows.branchFacts(projectId, branchName) : null;
  const listed = own && facts && branchName ? listedBranchRow(branchName, facts) : null;
  const queried = useBranchRowState(own ? projectId : null, own ? branchName : null, { archiving: facts?.archiving, enabled: !listed, listed: facts?.state });
  const branch = listed ?? queried;
  const processCounts = useProcessCounts(projectId, own);
  const families = own ? rows.ownFamilies : rows.teammateFamilies;
  const descendants = families.descendantsOf(session.id);
  const reader = session.kind === "teammate" ? teamStatusPresentation(session, viewerId) : null;
  const execution = sessionExecutionOf(session);
  // One of a team's own chats: whom it works for, who is named where it waits for them.
  const teamChat = session.kind === "own" ? session.teamChat : undefined;
  const other = session.kind === "own" ? worksForOther(session) : null;
  const indicator = reader ? reader.indicator : sessionStatusIndicator(execution, { done: true, ...(session.kind === "own" ? statusReader(session) : {}) });
  const words = reader ? reader.words : sessionStatusWords(indicator.kind, { neverRan: execution.status === "idle", stopped: execution.status === "stopped", ownerName: other?.name });
  const at = sessionActiveAt(session);
  // Who reads the user's own session: teams, through a share of it, of a session above it, of its branch or of its
  // project, and the members it, or a session above it, is shared with.
  const shareChain = own ? [session, ...rows.ownFamilies.ancestorsOf(session.id)].map((link) => ({ id: link.id, name: link.name, target: link.target })) : [];
  const shares = useSessionShares(shareChain);
  const members = useSessionMembers(shareChain);
  const sharedWith = [...new Map(shares.map((share) => [share.team.id, share.team.name])).values(), ...members.map((member) => member.name)];
  const readers = new Set(shares.map((share) => share.team.slug));
  const mark = own ? branchGitMark(branch, { working: (facts?.busy ?? 0) > 0 }) : null;
  // The branch's git state in words: its review, then what the remote has and hasn't (the row shows one mark of it).
  // A teammate's: their branch's review alone, as their row shows it.
  const review = own ? branchReviewOf(branch.git) : session.kind === "teammate" ? (session.review ?? null) : null;
  const gitLines = own ? branchGitLines(branch, relativeTime) : [];
  // The link that is the branch's review is its review line, not a link a second time (as in the header).
  const links = (session.workItems ?? []).filter((item) => item.url !== review?.url);
  const changing = mark && (mark.kind === "deletion-failed" || mark.kind === "changing") ? mark : null;
  // All of them at any depth, and of those how many are at work, as the row's mark counts them (subagent-tree.ts).
  // Sub-agents (n) in the menu says the same.
  const subagents = !subagentsListed && descendants.length ? subagentsSummary(descendants, session.kind === "teammate" ? `${session.owner.name}'s answer` : undefined) : null;
  // What runs, apart from what is on a worker that isn't reporting: that may have ended since.
  const staleProcesses = own ? (processCounts.staleBySession[session.id] ?? 0) : 0;
  const processes = own ? (processCounts.bySession[session.id] ?? 0) - staleProcesses : 0;
  // A teammate's on a repository the user has no project for: its team project in the sidebar's list, else (the team
  // page) its repository.
  const project = projectId ? rows.projectLabel(projectId) : session.kind === "teammate" ? (session.group ? rows.projectLabel(session.group) : teamProjectName(session.repositoryKey)) : null;
  return (
    <div className="text-xs leading-4 text-slate-600 dark:text-slate-300 touch:text-[13px] touch:leading-5">
      <div id={`${id}-head`}>
        <div className="px-2 pt-1.5 pb-1 text-[12.5px] font-semibold leading-[17px] text-foreground [overflow-wrap:anywhere] touch:text-sm">{sessionDisplayName(session)}</div>
        <Line icon={<SessionStatusIcon indicator={indicator} palette="list" grey={!own} fallback={<span className={cn("size-1.5 rounded-full bg-current", TONE.dim)} />} />}>
          <span className="text-foreground">{capitalized(words)}</span> {at ? <span className="ml-1 text-muted-foreground">{since(indicator.kind, at)}</span> : null}
        </Line>
        {/* The team archives that cover it: a teammate's on its conversation's main row (a sub-agent goes with it). */}
        {session.kind === "own" ? (
          <OwnTeamArchives session={session} readers={readers} viewerId={viewerId} />
        ) : families.parentOf(session.id) ? null : (
          <TeammatePlace session={session} viewerId={viewerId} />
        )}
        <MenuSeparator />
        {session.kind === "teammate" ? (
          <Line icon={<Users className={cn("size-3", TONE.dim)} aria-hidden="true" />}>
            {session.owner.name}'s {session.parentSessionId ? "sub-agent" : "chat"}, {readingWords(session.teams.length ? session.teams : [session.team])}
          </Line>
        ) : teamChat ? (
          <Line icon={<Users className={cn("size-3", TONE.dim)} aria-hidden="true" />}>
            {teamChat.team.name}'s {session.parentSessionId ? "sub-agent" : "chat"}
            {other ? `, works for ${other.name}` : teamChat.yours ? ", works for you" : ""}
          </Line>
        ) : null}
        {branchName ? (
          <Line icon={<GitBranch className={cn("size-3", TONE.dim)} aria-hidden="true" />}>
            <span className="block font-mono text-[11px] text-foreground [overflow-wrap:anywhere] touch:text-xs touch:leading-5">{branchName}</span>
            {project ? <span className="block">in {project}</span> : null}
          </Line>
        ) : (
          // No branch: a workspace chat, the user's own or a teammate's.
          <Line icon={<MessagesSquare className={cn("size-3", TONE.dim)} aria-hidden="true" />}>No project</Line>
        )}
        {sharedWith.length && !teamChat ? <Line icon={<Users className={cn("size-3", TONE.dim)} aria-hidden="true" />}>Shared with {namesInWords(sharedWith)}</Line> : null}
      </div>
      {review ? <ReviewItem review={review} /> : null}
      <div id={`${id}-state`}>
        {changing ? <Line icon={<GitMarkView mark={changing} />}>{changing.label}</Line> : null}
        {gitLines.map((line) => (
          <Line key={line.kind} icon={<GitLineIcon line={line} />}>
            {line.text}
          </Line>
        ))}
        {subagents ? <Line icon={<Bot className={cn("size-3", TONE.dim)} aria-hidden="true" />}>{subagents}</Line> : null}
        {unshared?.count ? (
          <Line icon={<EyeOff className={cn("size-3", TONE.dim)} aria-hidden="true" />}>
            {unshared.count === 1 ? "1 sub-agent isn't" : `${unshared.count} sub-agents aren't`} shared with {unshared.team}
          </Line>
        ) : null}
        {processes > 0 ? <Line icon={<SquareTerminal className={cn("size-3", TONE.dim)} aria-hidden="true" />}>{processes === 1 ? "1 process running" : `${processes} processes running`}</Line> : null}
        {staleProcesses > 0 ? (
          <Line icon={<SquareTerminal className={cn("size-3", TONE.dim)} aria-hidden="true" />}>
            <span className={TONE.warn}>{staleProcesses === 1 ? "1 process" : `${staleProcesses} processes`} on a worker that isn't reporting</span>
          </Line>
        ) : null}
      </div>
      {links.length ? <Links items={links} /> : null}
      {families.childrenOf(session.id).length ? (
        <>
          {/* A teammate's runs are read through the team that reads the session. */}
          <DetailsTimeline session={session} families={families as SessionFamilies<ListSession>} team={session.kind === "teammate" ? session.team.slug : undefined} />
          {/* All chats in the Timeline view with the session's "Chat and sub-agents" chip, which shows a teammate's
              only on a repository the user has a project for. */}
          {session.kind === "own" || session.readerProjectId ? (
            <DetailsItem href={sessionFamilyHref(session.id, "timeline")} icon={<ChartGantt className={cn("size-3", TONE.dim)} aria-hidden="true" />}>
              <span className="font-medium text-foreground">Open in Timeline</span>
            </DetailsItem>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
