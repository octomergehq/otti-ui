/**
 * The dialogs of archiving a session, opened through `ArchiveDialogsProvider`:
 * Stop and archive, for conversations at work, and Unarchive branch and chat, for a session whose branch is
 * archived too.
 */
import { useMemo, useState, type ReactNode } from "react";
import { Archive, ArchiveRestore, Bot, CalendarClock, Loader2, MessageCircleQuestion, Terminal, Watch } from "lucide-react";
import { client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { countChats } from "@/app/chat-counts";
import { AlsoArchiveForTeams, type TeamArchiveChoice } from "./archive-dialog-parts";
import { archiveErrorMessage, archiveRetryText, refreshAfterArchiveChange, sendArchiveRequest } from "./archive-model";
import {
  archivedToast,
  byConversation,
  plural,
  quoted,
  refreshAfterSessionArchive,
  refreshAfterTeamArchive,
  sendSessionArchive,
  sendSessionUnarchive,
  sendTeamSessionArchives,
  type ArchivedResult,
  type SessionArchiveDeps,
  type SessionArchivePreview,
  type TeamArchivesMade,
  type TeamName,
} from "./session-archive-model";

const STATUS_WORDS: Record<string, string> = { running: "running", recovering: "continuing after an interruption", paused: "paused", stopping: "stopping", queued: "queued", waiting: "waiting" };
const statusWords = (status: string) => STATUS_WORDS[status] ?? status;

/** "2 running, 2 waiting": how many sub-agents are at work in each status. */
function statusCounts(sessions: readonly { status: string }[]): string {
  const counts = new Map<string, number>();
  for (const session of sessions) counts.set(statusWords(session.status), (counts.get(statusWords(session.status)) ?? 0) + 1);
  return [...counts].map(([words, count]) => `${count} ${words}`).join(", ");
}

/** When a schedule runs next, in words: "Nov 27, 02:00". */
function nextRun(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function Line({ icon: Icon, tone, children, detail }: { icon: typeof Archive; tone: string; children: ReactNode; detail?: ReactNode }) {
  return (
    <li className="flex min-w-0 gap-2.5">
      <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", tone)} />
      <div className="min-w-0 flex-1">
        <p className="[overflow-wrap:anywhere]">{children}</p>
        {detail ? <div className="mt-1 min-w-0 text-muted-foreground">{detail}</div> : null}
      </div>
    </li>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    // A grid item keeps its content's width unless told otherwise: long names and commands are cut, not scrolled.
    <div className="min-w-0">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">{label}</p>
      <ul className="min-w-0 space-y-2.5">{children}</ul>
    </div>
  );
}

/** What archiving one conversation at work stops, pauses and keeps: the dialog's lines. */
function PreviewFacts({ preview }: { preview: SessionArchivePreview }) {
  const subagents = preview.subagents;
  const shown = subagents.slice(0, 3);
  const offline = [...new Set(preview.processes.filter((process) => process.stale).map((process) => process.workerLabel))];
  const turn = preview.turn ? `Its own turn, ${preview.turn.status === "waiting" && subagents.length ? "waiting for its sub-agents" : statusWords(preview.turn.status)}` : null;
  const schedule = preview.schedules.length === 1 ? preview.schedules[0]! : null;
  return (
    <>
      <Group label="Stops now">
        {turn ? (
          <Line icon={Watch} tone="text-amber-700 dark:text-amber-400">
            {turn}
          </Line>
        ) : null}
        {subagents.length ? (
          <Line
            icon={Bot}
            tone="text-cyan-600 dark:text-cyan-400"
            detail={
              <ul className="space-y-0.5 text-[13px]">
                {shown.map((session, index) => (
                  <li key={session.id} className="truncate">
                    {session.name?.trim() || "Sub-agent"}
                    {index === shown.length - 1 && subagents.length > shown.length ? <span className="text-muted-foreground/70"> · {subagents.length - shown.length} more</span> : null}
                  </li>
                ))}
              </ul>
            }
          >
            {plural(subagents.length, "sub-agent")} at work: {statusCounts(subagents)}
          </Line>
        ) : null}
        {preview.processes.length ? (
          <Line
            icon={Terminal}
            tone="text-muted-foreground"
            detail={
              <>
                <div className="flex min-w-0 flex-wrap gap-1.5 font-mono text-[12px]">
                  {preview.processes.slice(0, 6).map((process) => (
                    <span key={process.runId} title={`${process.command} · ${process.workerLabel}`} className="block min-w-0 max-w-full truncate rounded bg-muted px-1.5 py-0.5 text-foreground">
                      {process.description ?? process.command}
                    </span>
                  ))}
                  {preview.processes.length > 6 ? <span className="py-0.5">· {preview.processes.length - 6} more</span> : null}
                </div>
                {offline.length ? (
                  <p className="mt-1 text-amber-700 dark:text-amber-300">
                    {offline.join(", ")} {offline.length === 1 ? "is not connected: its processes stop when it reconnects." : "are not connected: their processes stop when they reconnect."}
                  </p>
                ) : null}
              </>
            }
          >
            {plural(preview.processes.length, "running process", "running processes")}, {preview.processes.length === 1 ? "given" : "each given"} 10 seconds to shut down
          </Line>
        ) : null}
      </Group>
      {preview.schedules.length ? (
        <Group label="Pauses until you unarchive">
          <Line icon={CalendarClock} tone="text-muted-foreground" detail={preview.schedules.length === 1 ? "It resumes from its next occurrence." : "They resume from their next occurrence."}>
            {plural(preview.schedules.length, "schedule")}
            {schedule ? (
              <>
                : <span className="font-medium">{schedule.prompt.trim().slice(0, 80) || "its prompt"}</span>
                {nextRun(schedule.nextRunAt) ? `, next ${nextRun(schedule.nextRunAt)}` : ""}
              </>
            ) : null}
          </Line>
        </Group>
      ) : null}
      {preview.requests ? (
        <Group label="Stays">
          <Line icon={MessageCircleQuestion} tone="text-violet-600 dark:text-violet-400">
            {preview.requests === 1 ? "Its question to you, open and silent: no email, no badge." : `Its ${preview.requests} questions and requests to you, open and silent: no email, no badge.`}
          </Line>
        </Group>
      ) : null}
    </>
  );
}

/** A team the dialog offers "Also archive it for <team>" for: one of the user's teams that reads conversations the
 * dialog archives and hasn't archived them for the team, with those conversations. */
type OfferedTeam = TeamName & { conversations: Array<{ id: string; name: string | null }> };

function teamsToOffer(previews: readonly SessionArchivePreview[]): OfferedTeam[] {
  const teams = new Map<string, OfferedTeam>();
  for (const preview of previews)
    for (const team of preview.teams) {
      if (team.archived) continue;
      const entry = teams.get(team.slug) ?? { slug: team.slug, name: team.name, conversations: [] };
      if (!entry.conversations.some((conversation) => conversation.id === preview.conversationId)) entry.conversations.push({ id: preview.conversationId, name: preview.name });
      teams.set(team.slug, entry);
    }
  return [...teams.values()].sort((left, right) => left.name.localeCompare(right.name));
}

/** The checkbox's words for a team (as the branch dialog says it): which of the conversations it reads, and
 * what staying unticked means. */
function teamChoice(team: OfferedTeam, total: number): TeamArchiveChoice {
  const count = team.conversations.length;
  const reads = total === 1 ? "it" : count === total ? (count === 2 ? "both" : `all ${count}`) : count === 1 ? quoted(team.conversations[0]!.name) : `${count} of them`;
  return {
    slug: team.slug,
    label: `Also archive ${count === 1 ? "it" : "them"} for ${team.name}`,
    detail: `${team.name} reads ${reads}. Unticked, ${count === 1 ? "it stays" : "they stay"} on ${team.name}'s page and in teammates' sidebars, read-only, until ${team.name} archives ${count === 1 ? "it" : "them"}.`,
  };
}

/**
 * Archives for the ticked teams the conversations just archived that each reads and hasn't archived ("Also archive it
 * for <team>", after the owner's archive succeeded): the results as the toast tells them (the teams' archives
 * included), and the team archives made, which its Undo takes back.
 */
async function archiveForTickedTeams(archived: readonly ArchivedResult[], teams: readonly OfferedTeam[]): Promise<{ results: ArchivedResult[]; made: TeamArchivesMade }> {
  const made: Array<TeamArchivesMade[number]> = [];
  const archivedFor = new Map<string, ReadonlySet<string>>();
  for (const team of teams) {
    const conversations = archived.filter((result) => result.teams.some((reading) => reading.slug === team.slug && !reading.archived)).map((result) => result.conversationId);
    if (!conversations.length) continue;
    const outcome = await sendTeamSessionArchives(team.slug, conversations);
    archivedFor.set(team.slug, new Set(outcome.archived));
    if (outcome.created.length) made.push({ team: { slug: team.slug, name: team.name }, created: outcome.created });
    if (outcome.failed)
      toast.error(
        outcome.failed === conversations.length ? `Not archived for ${team.name}` : `${countChats(outcome.failed)} not archived for ${team.name}`,
        apiErrorMessage(outcome.error, "Archive it for the team from the team page."),
      );
  }
  if (archivedFor.size) void refreshAfterTeamArchive();
  const results = archived.map((result) => ({
    ...result,
    teams: result.teams.map((reading) => (archivedFor.get(reading.slug)?.has(result.conversationId) ? { ...reading, archived: true } : reading)),
  }));
  return { results, made };
}

/**
 * Archiving sessions at work: what stops (their turns, their sub-agents at work at any depth, their
 * processes, each given 10 seconds), what pauses (their schedules) and what stays (their questions, open and
 * silent). Stop and archive stops them and archives them in one step, with `others`, the sessions at rest of the same
 * selection (the dialog once, for all of them); Cancel changes nothing, for any of them.
 *
 * The owner's archive is theirs alone: for each of the user's teams that reads one of them
 * and hasn't archived it for the team, a checkbox "Also archive it for <team>", unticked; the ticked teams archive them
 * once the owner's archive succeeded.
 */
export function StopAndArchiveDialog({
  previews,
  others = [],
  open,
  onOpenChange,
  deps,
}: {
  previews: readonly SessionArchivePreview[];
  /** Sessions at rest selected with them: archived with them, or not at all. */
  others?: readonly SessionArchivePreview[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deps: SessionArchiveDeps;
}) {
  const [running, setRunning] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const several = previews.length > 1;
  const first = previews[0];
  const total = previews.length + others.length;
  // A team's own chats leave every member's list.
  const forEveryone = first?.ofTeam && [...previews, ...others].every((preview) => preview.ofTeam?.slug === first.ofTeam!.slug) ? ` for everyone in ${first.ofTeam.name}` : "";
  const teams = useMemo(() => teamsToOffer([...previews, ...others]), [previews, others]);

  const stopAndArchive = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      const results = byConversation(await sendSessionArchive([...previews, ...others].map((preview) => preview.sessionId), true, setRetrying));
      void refreshAfterSessionArchive();
      const archived = results.filter((result): result is ArchivedResult => result.status === "archived");
      const refused = results.filter((result) => result.status === "refused");
      const unreachable = archived.reduce((sum, result) => sum + result.stopped.unreachable, 0);
      if (archived.length) {
        const forTeams = await archiveForTickedTeams(
          archived,
          teams.filter((team) => ticked.has(team.slug)),
        );
        archivedToast(forTeams.results, {
          ...deps,
          made: forTeams.made,
          stopped: unreachable ? `${plural(unreachable, "process", "processes")} on a worker that isn't connected ${unreachable === 1 ? "stops" : "stop"} when it reconnects.` : undefined,
        });
      }
      if (refused.length) {
        setError(refused.map((result) => ("error" in result ? result.error : "")).join(" "));
        return;
      }
      onOpenChange(false);
    } catch (cause) {
      setError(archiveErrorMessage(cause, "Nothing was archived. Try again."));
    } finally {
      setRunning(false);
      setRetrying(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !running && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[536px]">
        <DialogHeader>
          {/* Room for the close button, as the other dialogs give it; a long name wraps. */}
          <DialogTitle className="pr-6 leading-snug [overflow-wrap:anywhere]">
            {total > 1 ? `Archive ${countChats(total)}?` : `Archive ${quoted(first?.name)}?`}
          </DialogTitle>
          <DialogDescription>
            {total === 1
              ? `Archiving stops its work and makes it read-only${forEveryone}. Nothing is deleted: unarchive it to continue.`
              : `${others.length ? `${several ? `${previews.length} of them are` : `${quoted(first?.name)} is`} still at work. ` : ""}Archiving stops ${
                  others.length ? "that" : "their"
                } work and makes ${total === 2 ? "both" : `all ${total}`} read-only${forEveryone}. Nothing is deleted: unarchive them to continue.`}
          </DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-4 text-sm">
          {several
            ? previews.map((preview) => (
                <section key={preview.conversationId} aria-label={preview.name ?? "Chat"} className="grid min-w-0 gap-3 rounded-md border border-border p-3">
                  <p className="truncate font-medium">{preview.name?.trim() || "New Chat"}</p>
                  <PreviewFacts preview={preview} />
                </section>
              ))
            : first ? <PreviewFacts preview={first} /> : null}
          {others.length ? (
            <p className="text-muted-foreground">
              {others.length === 1 ? "1 other chat isn't at work: it's archived" : `${others.length} other chats aren't at work: they're archived`} with{" "}
              {several ? "them" : "it"}.
            </p>
          ) : null}
          <AlsoArchiveForTeams
            choices={teams.map((team) => teamChoice(team, total))}
            ticked={ticked}
            disabled={running}
            onToggle={(slug, on) =>
              setTicked((previous) => {
                const next = new Set(previous);
                if (on) next.add(slug);
                else next.delete(slug);
                return next;
              })
            }
          />
        </div>
        {running && retrying ? <p className="text-sm text-muted-foreground">{archiveRetryText(retrying, "archive")}</p> : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" disabled={running} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={running} onClick={() => void stopAndArchive()}>
            {running ? <Loader2 className="animate-spin" /> : <Archive />}
            Stop and archive
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The archived branch of a session unarchived alone, which would stay read-only and out of the list. */
export type UnarchiveSessionBranch = { projectId: string; projectSlug: string; branchName: string; archivedBranchId: string };

/**
 * Unarchiving a session whose branch is archived too: unarchived alone it would stay read-only and out of
 * the list, so the dialog offers both. The branch comes back first (its checkout on every worker, with the sessions
 * archived with it), then the session.
 */
export function UnarchiveBranchAndSessionDialog({
  session,
  branch,
  open,
  onOpenChange,
}: {
  session: { id: string; name: string | null };
  branch: UnarchiveSessionBranch;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [running, setRunning] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const unarchiveBoth = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      const { payload } = await sendArchiveRequest(
        () => client.unarchiveProjectBranches({ params: { projectId: branch.projectId }, body: { branches: [{ branchName: branch.branchName, branchId: branch.archivedBranchId }] } }),
        setRetrying,
      );
      const restored = payload.results.find((result) => result.branchId === branch.archivedBranchId);
      // What any branch unarchive changes, even when the session's unarchive then fails: the branch lists, the
      // sessions archived with the branch back in the lists, the Archived page's "its branch is archived too".
      void refreshAfterArchiveChange([branch.projectId]);
      if (restored?.status !== "restored") {
        setError(restored && "error" in restored && restored.error ? String(restored.error) : "The branch was not unarchived. Try again.");
        return;
      }
      const outcome = (await sendSessionUnarchive([session.id], setRetrying))[0];
      void refreshAfterSessionArchive();
      if (outcome?.status === "refused") {
        setError(outcome.error);
        return;
      }
      toast("Branch and chat unarchived", { description: `${branch.branchName} is back on your workers, and ${quoted(outcome?.name ?? session.name)} is back in your list.` });
      onOpenChange(false);
    } catch (cause) {
      setError(archiveErrorMessage(cause, "Could not unarchive them. Try again."));
    } finally {
      setRunning(false);
      setRetrying(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !running && onOpenChange(next)}>
      <DialogContent className="sm:max-w-[536px]">
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug [overflow-wrap:anywhere]">Unarchive {quoted(session.name)}?</DialogTitle>
          <DialogDescription>
            Its branch <span className="font-mono text-[12.5px] text-foreground">{branch.branchName}</span> is archived too, so the chat would stay read-only and out of your list.
            Unarchive both: the branch's checkout comes back on your workers, with the chats archived with it.
          </DialogDescription>
        </DialogHeader>
        {running && retrying ? <p className="text-sm text-muted-foreground">{archiveRetryText(retrying, "unarchive")}</p> : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={running} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={running} onClick={() => void unarchiveBoth()}>
            {running ? <Loader2 className="animate-spin" /> : <ArchiveRestore />}
            Unarchive branch and chat
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
