/**
 * The row's card: pointing at a row for a moment, or focusing it, shows what one line
 * leaves out: the whole name and the status in words with how long; the branch's whole name, its project, and who
 * it is shared with; its review (label, state and title), what isn't pushed and what the remote has that the branch
 * doesn't, a remote that couldn't be read, and the merge (the branch's stored state);
 * sub-agents; links, the first three with their titles; tags; processes; and on a teammate's session whose it is,
 * worded for the reader. It takes the place of the row's tooltip. A phone has no card: a row opens its session,
 * whose header has the same.
 *
 * Where a team archive covers a session, its card is where the reader learns it, as nothing notifies them: who archived
 * it for which team and when, and where it is for them: a teammate's kept in their list by their choice (or archived
 * for them, on a page that lists it anyway), their own still in their list, as it's their work; with Archive for me, or
 * their own Archive.
 *
 * The list shows one card at a time (`CardHost`), anchored to its row, opened after a pause and kept while the
 * pointer moves into it, so its links can be followed.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { AlertCircle, Archive, ArchiveRestore, ArrowDown, ArrowUp, Bot, CloudDownload, CloudOff, GitBranch, GitMerge, List, Shield, SquareTerminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDay } from "@/app/archive/archive-model";
import { useSessionArchive } from "@/app/archive/session-archive";
import { useChatTags, ChatTagDot } from "@/app/components/chat-tags";
import { useRelabelledWorkItems, WorkItemIcon } from "@/app/components/WorkItemLinks";
import { archiveForMe, unarchiveForMe } from "@/app/teams/reader-choices";
import { readingWords, relativeTime, useViewerId } from "@/app/teams/team-ui";
import { teamStatusPresentation } from "@/app/teams/team-ui";
import { useSessionMembers, useSessionShares } from "@/app/teams/share-indicators";
import { sessionExecutionOf, sessionStatusIndicator, sessionStatusWords } from "../../../shared/session-execution";
import type { BranchReview } from "../../../shared/branch-state";
import { workItemShortLabel, type WorkItem } from "../../../shared/work-items";
import type { TeamArchiveRef } from "../../../contract";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import { branchGitLines, branchGitMark, branchReviewOf, listedBranchRow, useBranchRowState, type GitLine } from "./branch-state";
import { namesInWords, sessionActiveAt, sessionDisplayName, sessionPlace, type ListSession, type OwnListSession, type TeammateListSession } from "./list-data";
import { useProcessCounts } from "./processes";
import { GitMarkView, REVIEW_MARK_ICON, REVIEW_MARK_TONE } from "./row-parts";
import { useRows } from "./rows-context";
import { subagentsSummary } from "./subagent-tree";
import { CardTimeline } from "./CardTimeline";
import type { SessionFamilies } from "@/app/components/session-family";
import { TONE } from "./tones";
import { PRODUCT_NAME } from "@/app/product-name";

/** How long a pointer or the keyboard rests on a row before its card shows; moving to the next row of an open
 * card switches sooner. */
const OPEN_DELAY = 600;
const SWITCH_DELAY = 150;
const CLOSE_DELAY = 150;

type CardTarget = { key: string; element: HTMLElement };

/** Where the card opens from its anchor: beside it (`right`, the sidebar's: its rows anchor it, so it opens beside the
 * list), or under it (`bottom`, the team page's wide rows, whose card would otherwise cover the row it describes;
 * above it where there is no room below). */
export type CardPlacement = { side: "right" | "bottom" };

/** The list's one card: `show` and `hide` for its rows, and the card itself, whose content `render` gives by row (with
 * `close`, for a link in it that leaves). A row's `hide` cancels only what is its own: its card about to show, or its
 * card shown, which closes after a pause. */
export function useCardHost(render: (key: string, close: () => void) => ReactNode, enabled: boolean, placement: CardPlacement = { side: "right" }) {
  const [target, setTarget] = useState<CardTarget | null>(null);
  const timer = useRef<number | null>(null);
  /** The row whose card the timer shows; null while it closes the card, or nothing waits. */
  const pending = useRef<string | null>(null);
  const shown = useRef<CardTarget | null>(null);
  shown.current = target;
  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
  };
  const show = useCallback(
    (key: string, element: HTMLElement) => {
      if (!enabled) return;
      clear();
      if (shown.current?.key === key) return;
      pending.current = key;
      timer.current = window.setTimeout(() => {
        timer.current = null;
        pending.current = null;
        setTarget({ key, element });
      }, shown.current ? SWITCH_DELAY : OPEN_DELAY);
    },
    [enabled],
  );
  const hide = useCallback((key: string) => {
    if (pending.current === key) return clear();
    // Another row's card about to show replaces this one; a close already under way goes on.
    if (shown.current?.key !== key || timer.current !== null) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setTarget(null);
    }, CLOSE_DELAY);
  }, []);
  useEffect(() => () => clear(), []);
  useEffect(() => {
    if (!enabled) setTarget(null);
  }, [enabled]);
  // A row that leaves the list takes its card with it.
  useEffect(() => {
    if (target && !target.element.isConnected) setTarget(null);
  });
  const virtual = useMemo(() => (target ? { current: { getBoundingClientRect: () => target.element.getBoundingClientRect() } } : null), [target]);
  const card = target && virtual ? (
    <PopoverPrimitive.Root open onOpenChange={(open) => !open && setTarget(null)}>
      <PopoverPrimitive.Anchor virtualRef={virtual} />
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side={placement.side}
          align="start"
          sideOffset={placement.side === "bottom" ? 2 : 10}
          collisionPadding={8}
          // The card informs; it never takes the focus from the row.
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onPointerEnter={clear}
          onPointerLeave={() => hide(target.key)}
          className="z-50 w-80 max-w-[calc(100vw-1rem)] rounded-[10px] border bg-popover px-3 py-2.5 text-xs text-slate-600 shadow-md outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 dark:text-slate-300"
        >
          {render(target.key, () => {
            clear();
            setTarget(null);
          })}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  ) : null;
  return { show, hide, card };
}

/** A line of the card: an icon in a 12 px column, then what it says. */
function Line({ icon, children, top = false }: { icon: ReactNode; children: ReactNode; top?: boolean }) {
  return (
    <div className={cn("flex gap-2", top ? "items-start" : "items-center")}>
      <span className={cn("flex w-3 shrink-0 justify-center", top && "mt-0.5")}>{icon}</span>
      <div className="min-w-0 flex-1 leading-4">{children}</div>
    </div>
  );
}

const WORKING = new Set(["running", "starting", "recovering", "stopping", "pausing", "maintenancePausing", "questionRunning", "draftRunning"]);

/** How long a status has lasted, as the card words it: "12 min" while it works, "2 h ago" otherwise. */
function since(kind: string, at: string): string {
  const relative = relativeTime(at);
  if (!WORKING.has(kind) || relative === "just now") return relative;
  return relative.replace(/ ago$/, "");
}

/** Links: the first three with their titles, then "n more", which opens the rest in place. */
function Links({ items: given }: { items: readonly WorkItem[] }) {
  // Labelled by the account's host rules (`!12` on a GitLab).
  const items = useRelabelledWorkItems(given);
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 3);
  return (
    <div className="space-y-1">
      {shown.map((item) => (
        <Line key={item.url} top icon={<WorkItemIcon item={item} className={cn("size-3", TONE.dim)} />}>
          <a href={item.url} target="_blank" rel="noreferrer noopener" className="hover:underline">
            <b className="font-semibold text-foreground">{workItemShortLabel(item)}</b> {item.title ?? item.label}
          </a>
        </Line>
      ))}
      {items.length > 3 && !all ? (
        <Line icon={null}>
          <button type="button" onClick={() => setAll(true)} className="cursor-pointer text-muted-foreground hover:text-foreground hover:underline">
            {items.length - 3} more
          </button>
        </Line>
      ) : null}
    </div>
  );
}

const REVIEW_STATE_WORDS: Record<NonNullable<BranchReview["state"]>, string> = { draft: "Draft", open: "Open", merged: "Merged", closed: "Closed" };
const capitalized = (noun: string) => (noun ? `${noun.charAt(0).toUpperCase()}${noun.slice(1)}` : noun);

/** The branch's review: its noun and label with its state, which open it on its host, and its title. */
function ReviewLine({ review }: { review: BranchReview }) {
  const state = review.state ?? "linked";
  const Icon = REVIEW_MARK_ICON[state];
  return (
    <Line top icon={<Icon className={cn("size-3", REVIEW_MARK_TONE[state])} aria-hidden="true" />}>
      <a href={review.url} target="_blank" rel="noreferrer noopener" className="hover:underline">
        <b className="font-semibold text-foreground [overflow-wrap:anywhere]">
          {capitalized(review.noun)} {review.label}
        </b>
        <span className={REVIEW_MARK_TONE[state]}> · {review.state ? REVIEW_STATE_WORDS[review.state] : "Linked"}</span>
      </a>
      {review.title ? <span className="block">{review.title}</span> : null}
      {review.state === null ? <span className="block">Linked by a session: {PRODUCT_NAME} doesn't know its state on this host.</span> : null}
    </Line>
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

/** A card's one action, under the lines that explain it. */
function CardAction({ icon, children, onClick }: { icon: ReactNode; children: ReactNode; onClick: () => void }) {
  return (
    <div className="pl-5">
      <Button variant="outline" size="xs" onClick={onClick}>
        {icon}
        {children}
      </Button>
    </div>
  );
}

/**
 * Where a teammate's conversation is for the reader, on its main row's card: each archive of a team they
 * read it through; then their part: kept in their list by their choice against those archives, archived for them by
 * their choice, or still in their list through the teams that didn't archive it, or as shared with them. Archive for me
 * puts it away (again), Unarchive for me brings back one archived for them. Nothing while no team archived it and they
 * chose nothing.
 */
function TeammatePlace({ session, viewerId, onClose }: { session: TeammateListSession; viewerId: string | null; onClose?: () => void }) {
  const { place } = session;
  const yours = place.archived && place.reason === "you" ? place.choice : null;
  if (!place.teamArchives.length && !yours) return null;
  const archivedTeams = new Set(place.teamArchives.map((archive) => archive.team.slug));
  const others = (session.teams.length ? session.teams : [session.team]).filter((team) => !archivedTeams.has(team.slug));
  const listing = others.filter((team) => team.wholeTeam).map((team) => team.name);
  const sharedIn = others.find((team) => !team.wholeTeam);
  const subject = { target: { kind: "session" as const, sessionId: session.id }, name: sessionDisplayName(session) };
  const act = () => {
    onClose?.();
    void (place.archived ? unarchiveForMe([subject]) : archiveForMe([subject]));
  };
  return (
    <>
      <div className="h-px bg-border" />
      {place.teamArchives.map((archive) => (
        <Line key={`${archive.team.slug}/${archive.scope}`} top icon={<Archive className={cn("size-3", TONE.dim)} />}>
          {teamArchiveWords(archive, viewerId)}
        </Line>
      ))}
      {yours ? (
        <Line top icon={<Archive className={cn("size-3", TONE.dim)} />}>
          {yours.scope === "branch" ? "Its branch was archived for you" : "Archived for you"}, {formatDay(yours.at)}
        </Line>
      ) : place.kept ? (
        <Line top icon={<List className={cn("size-3", TONE.dim)} />}>
          {place.choice?.scope === "branch" ? "In your list: you unarchived its branch for you" : "In your list: you unarchived it for you"}
        </Line>
      ) : !place.archived && sharedIn ? (
        <Line top icon={<List className={cn("size-3", TONE.dim)} />}>
          Still in your list: it's shared with you in {sharedIn.name}
        </Line>
      ) : !place.archived && listing.length ? (
        <Line top icon={<List className={cn("size-3", TONE.dim)} />}>
          Still in your list: {namesInWords(listing)} {listing.length === 1 ? "lists" : "list"} it
        </Line>
      ) : null}
      <CardAction icon={place.archived ? <ArchiveRestore /> : <Archive />} onClick={act}>
        {place.archived ? "Unarchive for me" : "Archive for me"}
      </CardAction>
    </>
  );
}

/**
 * The user's own session where a team that reads it archived it: who archived it for which team and
 * when, and that it is still in their list, as a team archive never takes their own work out of it; with Archive,
 * their own (a conversation's main session's). `readers` are the teams (slugs) that read it.
 */
function OwnTeamArchives({ session, readers, viewerId, onClose }: { session: OwnListSession; readers: ReadonlySet<string>; viewerId: string | null; onClose?: () => void }) {
  const sessionArchive = useSessionArchive();
  const archives = (session.teamArchives ?? []).filter((archive) => readers.has(archive.team.slug));
  if (!archives.length) return null;
  const live = !session.archive;
  return (
    <>
      <div className="h-px bg-border" />
      {archives.map((archive) => (
        <Line key={`${archive.team.slug}/${archive.scope}`} top icon={<Archive className={cn("size-3", TONE.dim)} />}>
          {teamArchiveWords(archive, viewerId)}
        </Line>
      ))}
      {live ? <Line icon={<Shield className={cn("size-3", TONE.dim)} />}>Still in your list: it's your work</Line> : null}
      {live && !session.parentSessionId ? (
        <CardAction
          icon={<Archive />}
          onClick={() => {
            onClose?.();
            void sessionArchive.archive([session.id]);
          }}
        >
          Archive
        </CardAction>
      ) : null}
    </>
  );
}

/** A session's card. Its branch is what the list knows of it, else the project's branch list (another page's rows);
 * its processes are read while it shows. A session with sub-agents ends with their timeline (CardTimeline.tsx), whose
 * Open in Timeline closes the card (`onClose`), as its actions do. */
export function SessionCard({ session, onClose }: { session: ListSession; onClose?: () => void }) {
  const rows = useRows();
  const viewerId = useViewerId();
  const tags = useChatTags();
  const { projectId, branchName } = sessionPlace(session);
  const own = session.kind === "own";
  const facts = projectId && branchName ? rows.branchFacts(projectId, branchName) : null;
  const listed = own && facts && branchName ? listedBranchRow(branchName, facts) : null;
  const queried = useBranchRowState(own ? projectId : null, own ? branchName : null, { archiving: facts?.archiving, enabled: !listed, listed: facts?.state });
  const branch = listed ?? queried;
  const processCounts = useProcessCounts(own);
  const families = own ? rows.ownFamilies : rows.teammateFamilies;
  const descendants = families.descendantsOf(session.id);
  const reader = session.kind === "teammate" ? teamStatusPresentation(session, viewerId) : null;
  const execution = sessionExecutionOf(session);
  const indicator = reader ? reader.indicator : sessionStatusIndicator(execution, { done: true });
  const words = reader ? reader.words : sessionStatusWords(indicator.kind, { neverRan: execution.status === "idle", stopped: execution.status === "stopped" });
  const at = sessionActiveAt(session);
  // Who reads the user's own session: teams, through a share of it, of a session above it, of its branch or of its
  // project, and the members it, or a session above it, is shared with.
  const shareChain = own ? [session, ...rows.ownFamilies.ancestorsOf(session.id)].map((link) => ({ id: link.id, name: link.name, target: link.target })) : [];
  const shares = useSessionShares(shareChain);
  const members = useSessionMembers(shareChain);
  const sharedWith = [...new Map(shares.map((share) => [share.team.id, share.team.name])).values(), ...members.map((member) => member.name)];
  // How a teammate's is read, and who reads the user's own.
  const sharing =
    session.kind === "teammate" ? readingWords(session.teams.length ? session.teams : [session.team]) : sharedWith.length ? `shared with ${sharedWith.join(", ")}` : null;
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
  const subagents = descendants.length ? subagentsSummary(descendants, session.kind === "teammate" ? `${session.owner.name}'s answer` : undefined) : null;
  // What runs, apart from what is on a worker that isn't reporting: that may have ended since.
  const staleProcesses = own ? (processCounts.staleBySession[session.id] ?? 0) : 0;
  const processes = own ? (processCounts.bySession[session.id] ?? 0) - staleProcesses : 0;
  const sessionTags = own && !session.parentSessionId ? tags.tagsOf(session.id) : [];
  // A teammate's session in a team project names the team project.
  const project = projectId
    ? rows.projectLabel(projectId)
    : session.kind === "teammate" && session.group
      ? rows.projectLabel(session.group)
      : session.kind === "own" && session.target.type === "workspace"
        ? "Chats"
        : null;
  return (
    <div className="flex flex-col gap-2">
      <div className="text-[12.5px] font-semibold leading-[17px] text-foreground">{sessionDisplayName(session)}</div>
      <Line icon={<SessionStatusIcon indicator={indicator} palette="list" grey={!own} fallback={<span className={cn("size-1.5 rounded-full bg-current", TONE.dim)} />} />}>
        {reader ? (
          <span>
            <b className="font-semibold text-foreground">{session.kind === "teammate" ? session.owner.name : ""}</b> · {words}
            {at ? ` · ${since(indicator.kind, at)}` : ""}
          </span>
        ) : (
          // "Working · 12 min": the status's words start the line, with a capital.
          <span>
            {words.charAt(0).toUpperCase() + words.slice(1)}
            {at ? ` · ${since(indicator.kind, at)}` : ""}
          </span>
        )}
      </Line>
      {/* The team archives that cover it: a teammate's on its conversation's main row (a sub-agent goes with it). */}
      {session.kind === "teammate" ? (
        families.parentOf(session.id) ? null : (
          <TeammatePlace session={session} viewerId={viewerId} onClose={onClose} />
        )
      ) : (
        <OwnTeamArchives session={session} readers={readers} viewerId={viewerId} onClose={onClose} />
      )}
      {branchName ? (
        <>
          <div className="h-px bg-border" />
          <Line top icon={<GitBranch className={cn("size-3", TONE.dim)} />}>
            <span className="block font-mono text-[11px] text-foreground [overflow-wrap:anywhere]">{branchName}</span>
            <span className="block">
              {project ? `in ${project}` : null}
              {session.kind === "teammate" ? ` · ${session.owner.name}'s, ${sharing}` : sharing ? ` · ${sharing}` : ""}
            </span>
          </Line>
        </>
      ) : project ? (
        // No branch: the user's own workspace chat, or a teammate's account workspace chat (in their workspace's team
        // project), with who reads it, or how the user does, as a branch's line says it.
        <Line icon={null}>
          in {project}
          {sharing ? ` · ${sharing}` : ""}
        </Line>
      ) : null}
      {changing ? (
        <Line top icon={<GitMarkView mark={changing} />}>
          {changing.label}
        </Line>
      ) : null}
      {review ? <ReviewLine review={review} /> : null}
      {gitLines.map((line) => (
        <Line key={line.kind} top icon={<GitLineIcon line={line} />}>
          {line.text}
        </Line>
      ))}
      {subagents ? <Line icon={<Bot className={cn("size-3", TONE.dim)} />}>{subagents}</Line> : null}
      {processes > 0 ? (
        <Line icon={<SquareTerminal className={cn("size-3", TONE.dim)} />}>
          {processes === 1 ? "1 process running" : `${processes} processes running`}
        </Line>
      ) : null}
      {staleProcesses > 0 ? (
        <Line icon={<SquareTerminal className={cn("size-3", TONE.dim)} />}>
          <span className={TONE.warn}>{staleProcesses === 1 ? "1 process" : `${staleProcesses} processes`} on a worker that isn't reporting</span>
        </Line>
      ) : null}
      {links.length ? <Links items={links} /> : null}
      {sessionTags.length ? (
        <Line icon={<span className="flex gap-0.5">{sessionTags.slice(0, 2).map((tag) => <ChatTagDot key={tag.id} color={tag.color} />)}</span>}>
          {sessionTags.map((tag) => tag.name).join(", ")}
        </Line>
      ) : null}
      {families.childrenOf(session.id).length ? (
        <CardTimeline
          session={session}
          families={families as SessionFamilies<ListSession>}
          onOpen={onClose}
          // A teammate's runs are read through the team that reads the session; All sessions shows a teammate's only
          // on a repository the user has a project for.
          team={session.kind === "teammate" ? session.team.slug : undefined}
          openInTable={session.kind !== "teammate" || !!session.readerProjectId}
        />
      ) : null}
    </div>
  );
}
