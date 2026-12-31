/**
 * The Archived page's session rows (ArchivedSessions.tsx): one of the user's
 * own archived conversations, with Open, Unarchive and Delete, or a teammate's archived for the user, with Open (its
 * team page) and Unarchive for me.
 */
import type { ReactNode } from "react";
import { Link } from "@richie-router/react";
import { ArchiveRestore, Bot, GitMerge, Loader2, MessageSquare, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { InlineMarkdown } from "@/components/ui/inline-markdown";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import { OwnerInitial } from "@/app/sidebar/row-parts";
import { AppLink, teamStatusPresentation } from "@/app/teams/team-ui";
import { markdownPlainText } from "../../../shared/markdown-text";
import { sessionExecutionOf, sessionStatusIndicator } from "../../../shared/session-execution";
import type { BranchReview } from "../../../shared/branch-state";
import type { ArchivedSession, ArchivedTeammateSession } from "../../../contract";
import { formatDay } from "./archive-model";
import { archivedWhen, plural } from "./session-archive-model";

/** The name a row shows, as the list's rows say it ("New Chat" for a chat without a name). */
export const sessionName = (session: { name: string | null }) => session.name?.trim() || "New Chat";
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

export function chatLink(session: { sessionId: string; target: ArchivedSession["target"] }) {
  return session.target.type === "project"
    ? { to: APP_ROUTE_PATHS.branchChat, params: { projectId: session.target.projectId, branchName: session.target.branchName, sessionId: session.sessionId } }
    : { to: APP_ROUTE_PATHS.workspaceChat, params: { sessionId: session.sessionId } };
}

/** A teammate's first name after their initial, which says whose session a row is; on a phone the initial
 * alone, as the sidebar's rows show it, so that the session's name keeps the room. */
export function OwnerName({ name }: { name: string }) {
  return (
    <span className="flex min-w-0 shrink-0 items-center gap-1 text-xs font-normal text-muted-foreground" title={`${name}'s chat`}>
      <OwnerInitial name={name} />
      <span className="max-w-24 truncate max-sm:sr-only">{firstName(name)}</span>
    </span>
  );
}

/** What a row says after its project and branch: its merged pull request, its sub-agents, and what it still asks. */
export function RowExtra({ review, subagents, asks }: { review: BranchReview | null; subagents: number; asks?: ArchivedSession["asks"] }) {
  const parts: ReactNode[] = [];
  if (review?.state === "merged")
    parts.push(
      <span key="review" className="inline-flex items-center gap-0.5 font-medium text-violet-700 dark:text-violet-400">
        <GitMerge aria-hidden className="size-3" />
        {review.label} merged
      </span>,
    );
  if (subagents > 0)
    parts.push(
      <span key="subagents" className="inline-flex items-center gap-1">
        <Bot aria-hidden className="size-3" />
        {plural(subagents, "sub-agent")}
      </span>,
    );
  if (asks)
    parts.push(
      <span key="asks" className="truncate text-violet-700 dark:text-violet-400" title={markdownPlainText(asks.text)}>
        {asks.kind === "question" ? (
          <>
            Asks you: <InlineMarkdown text={asks.text} />
          </>
        ) : (
          asks.text
        )}
      </span>,
    );
  if (!parts.length) return null;
  return <p className="mt-0.5 flex min-w-0 items-center gap-2 truncate">{parts}</p>;
}

/** The row's columns: a checkbox, the session, where it is (on a phone, under the session), and its actions. */
const ROW_GRID = "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:grid-cols-[auto_minmax(0,2.1fr)_minmax(0,1.5fr)_auto]";

export function ArchivedSessionRow({
  session,
  userId,
  checked,
  busy,
  onCheck,
  onUnarchive,
  onDelete,
}: {
  session: ArchivedSession;
  userId: string;
  checked: boolean;
  busy: boolean;
  onCheck: (checked: boolean) => void;
  onUnarchive: () => void;
  onDelete: () => void;
}) {
  const name = sessionName(session);
  // What it still asks shows as the question icon (open and silent while archived), answered once it is unarchived.
  const execution = sessionExecutionOf({ execution: session.execution });
  const status = sessionStatusIndicator(session.asks ? { ...execution, requests: Math.max(1, execution.requests ?? 0) } : execution, { finished: true });
  const indicator = session.asks ? { ...status, description: "It asks you something: unarchive it to answer." } : status;
  const where = session.target.type === "project" ? (
    <>
      {session.target.projectSlug} / <span className="font-mono text-[11.5px] text-foreground/80">{session.target.branchName}</span>
    </>
  ) : (
    "No project"
  );
  const extra = <RowExtra review={session.review} subagents={session.subagents} asks={session.asks} />;
  return (
    <li className={cn(ROW_GRID, checked && "bg-cyan-600/[0.035]")}>
      <Checkbox checked={checked} onCheckedChange={(value) => onCheck(value === true)} aria-label={`Select ${name}`} />
      <div className="min-w-0">
        <p className="flex min-w-0 items-center gap-1.5 text-sm">
          <span className="flex w-4 shrink-0 justify-center">
            <SessionStatusIcon indicator={indicator} palette="list" fallback={<MessageSquare className="size-3.5 text-muted-foreground" aria-label="Idle" />} />
          </span>
          <span className="truncate font-medium">{name}</span>
        </p>
        <p className="mt-0.5 pl-[22px] text-xs text-muted-foreground">
          {archivedWhen(session, userId)} · last active {formatDay(session.lastActiveAt)}
          {session.branchArchived ? " · its branch is archived too" : ""}
        </p>
        {/* On a phone the project column is hidden: where it is goes here. */}
        <div className="mt-0.5 pl-[22px] text-xs text-muted-foreground sm:hidden">
          <p className="truncate">{where}</p>
          {extra}
        </div>
      </div>
      <div className="hidden min-w-0 text-xs text-muted-foreground sm:block">
        <p className="truncate">{where}</p>
        {extra}
      </div>
      <div className="flex items-center justify-end gap-1">
        <Button asChild variant="ghost" size="xs">
          <Link {...chatLink(session)}>Open</Link>
        </Button>
        <Button variant="outline" size="xs" disabled={busy} onClick={onUnarchive}>
          {busy ? <Loader2 className="animate-spin" /> : <ArchiveRestore />}
          <span className="max-sm:sr-only">Unarchive</span>
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Delete ${name}`}
          title={`Delete ${name}`}
          disabled={busy}
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={onDelete}
        >
          <Trash2 />
        </Button>
      </div>
    </li>
  );
}

/**
 * A teammate's session archived for the user: its status as its reader sees it, its owner's initial and
 * first name, why and when it is archived for the user, whether its owner archived it too (frozen), where it is in the
 * user's project for its repository, its merged pull request or its sub-agents; Open (its team page) and Unarchive for
 * me, which brings it back to the user's list only.
 */
export function TeammateArchivedRow({
  entry,
  why,
  userId,
  projectSlug,
  checked,
  busy,
  onCheck,
  onUnarchive,
}: {
  entry: ArchivedTeammateSession;
  why: string;
  userId: string;
  projectSlug: string;
  checked: boolean;
  busy: boolean;
  onCheck: (checked: boolean) => void;
  onUnarchive: () => void;
}) {
  const session = entry.session;
  const name = sessionName(session);
  const { indicator } = teamStatusPresentation(session, userId);
  const owner = firstName(session.owner.name);
  const where = (
    <>
      {projectSlug} / <span className="font-mono text-[11.5px] text-foreground/80">{session.branchName}</span>
    </>
  );
  const extra = <RowExtra review={entry.review} subagents={entry.subagents} />;
  return (
    <li className={cn(ROW_GRID, checked && "bg-cyan-600/[0.035]")}>
      <Checkbox checked={checked} onCheckedChange={(value) => onCheck(value === true)} aria-label={`Select ${name}`} />
      <div className="min-w-0">
        <p className="flex min-w-0 items-center gap-1.5 text-sm">
          <span className="flex w-4 shrink-0 justify-center">
            <SessionStatusIcon indicator={indicator} palette="list" fallback={<MessageSquare className="size-3.5 text-muted-foreground" aria-label="Idle" />} />
          </span>
          <span className="truncate font-medium">{name}</span>
          <OwnerName name={session.owner.name} />
        </p>
        <p className="mt-0.5 pl-[22px] text-xs text-muted-foreground">
          {why} · last active {formatDay(entry.lastActiveAt)}
          {/* Its owner archived it (or its branch): read-only for everyone until they unarchive it. */}
          {session.archived ? <span title={`${session.owner.name} archived it: it's read-only until they unarchive it.`}> · frozen by {owner}</span> : null}
        </p>
        {/* On a phone the project column is hidden: where it is goes here. */}
        <div className="mt-0.5 pl-[22px] text-xs text-muted-foreground sm:hidden">
          <p className="truncate">{where}</p>
          {extra}
        </div>
      </div>
      <div className="hidden min-w-0 text-xs text-muted-foreground sm:block">
        <p className="truncate">{where}</p>
        {extra}
      </div>
      <div className="flex items-center justify-end gap-1">
        <Button asChild variant="ghost" size="xs">
          <AppLink href={session.path}>Open</AppLink>
        </Button>
        <Button variant="outline" size="xs" disabled={busy} title="Back in your list only; nobody else's list changes" onClick={onUnarchive}>
          {busy ? <Loader2 className="animate-spin" /> : <ArchiveRestore />}
          <span className="max-sm:sr-only">Unarchive for me</span>
        </Button>
      </div>
    </li>
  );
}
