/**
 * Queued jobs: the account's work queues. Each queue holds jobs in order; the job in progress holds the queue until
 * someone marks it done, which hands the queue at once to the next waiting job whose session can take work. A job
 * wakes a session with an optional message, or starts a session from a prompt. Queues and jobs are created with
 * `otti queue` and `otti session start --queue`; here a person marks the job in progress done, moves waiting jobs
 * and removes them. The page reads the list every 5 seconds while it is open, as Scheduled jobs does.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsUp,
  ChevronUp,
  CircleAlert,
  Clock,
  ListOrdered,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { api, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Onboarding } from "@/app/chat/onboarding";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { PRODUCT_NAME } from "@/app/product-name";
import { useDocumentTitle } from "@/app/document-title";
import { AutomationsNav } from "@/app/components/AutomationsNav";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { R5dctlQueue, R5dctlQueueActor, R5dctlQueueJob, R5dctlQueuePlacement, R5dctlQueueSession } from "@ricsam/r5d-api";

/** How many of each queue's latest finished jobs the page reads. */
const FINISHED_SHOWN = 10;
const LIST_KEY = "r5dctlQueuesList";

type Sessions = ReadonlyMap<string, R5dctlQueueSession>;

/** The current time, ticking every 30 seconds, for leases that run out while the page is open. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
function timeText(value: string) {
  const date = new Date(value);
  try {
    return new Intl.DateTimeFormat(undefined, sameDay(date, new Date()) ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" }).format(date);
  } catch {
    return value;
  }
}
function relativeText(value: string, now: number) {
  const difference = new Date(value).getTime() - now;
  const minutes = Math.round(Math.abs(difference) / 60_000);
  const span = minutes < 1 ? "less than a minute" : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
  return difference >= 0 ? `in ${span}` : `${span} ago`;
}
function Time({ value }: { value: string | null }) {
  return value ? <time dateTime={value} title={new Date(value).toLocaleString()}>{timeText(value)}</time> : <>—</>;
}
const leaseText = (seconds: number) => (seconds % 3600 === 0 ? `${seconds / 3600} h` : `${Math.round(seconds / 60)} min`);
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** A session as a link to its chat, by its name; a deleted or unknown one as text. */
function SessionLink({ id, sessions }: { id: string; sessions: Sessions }) {
  const session = sessions.get(id);
  const label = session?.name?.trim() || `session ${id.slice(0, 8)}`;
  if (!session || session.deleted) return <span className="text-muted-foreground" title={id}>{label}{session?.deleted ? " (deleted)" : ""}</span>;
  const className = "font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm";
  return session.projectId && session.branchName
    ? <Link to={APP_ROUTE_PATHS.branchChat} params={{ projectId: session.projectId, branchName: session.branchName, sessionId: id }} className={className} title={id}>{label}</Link>
    : <Link to={APP_ROUTE_PATHS.workspaceChat} params={{ sessionId: id }} className={className} title={id}>{label}</Link>;
}
function Actor({ actor, sessions }: { actor: R5dctlQueueActor | null | undefined; sessions: Sessions }) {
  if (!actor) return <>someone</>;
  if (actor.kind === "user") return <>you</>;
  if (actor.kind === "platform") return <>{PRODUCT_NAME}</>;
  return <SessionLink id={actor.sessionId} sessions={sessions} />;
}
/** What a job does at its turn. */
function Target({ job, sessions }: { job: R5dctlQueueJob; sessions: Sessions }) {
  if (job.kind === "start" && job.start)
    return <>Starts a session in <span className="font-medium text-foreground">{job.start.projectPath}</span> on <code className="text-xs">{job.start.worktree}</code> · {job.start.worker}</>;
  return <>Wakes <SessionLink id={job.sessionId} sessions={sessions} />{job.message ? " with a message" : ""}</>;
}
function RefLabel({ job }: { job: R5dctlQueueJob }) {
  return <code className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">{job.ref}</code>;
}

type Actions = {
  busy: boolean;
  details: (job: R5dctlQueueJob) => void;
  done: (job: R5dctlQueueJob) => void;
  move: (job: R5dctlQueueJob, placement: R5dctlQueuePlacement) => void;
  remove: (job: R5dctlQueueJob) => void;
};

function InProgress({ job, sessions, actions, now }: { job: R5dctlQueueJob; sessions: Sessions; actions: Actions; now: number }) {
  const overdue = !!job.expiresAt && new Date(job.expiresAt).getTime() <= now;
  return (
    <div className={cn("border-l-4 px-4 py-3 sm:px-5", overdue ? "border-amber-500 bg-amber-500/10" : "border-primary bg-primary/5")}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <button type="button" onClick={() => actions.details(job)} className="min-w-0 flex-1 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Details of ${job.ref}`}>
          <div className="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <span className={cn("h-2 w-2 rounded-full", overdue ? "bg-amber-500" : "animate-pulse bg-primary")} aria-hidden />
            {overdue ? "In progress · overdue" : "In progress"}
          </div>
          <p className="flex min-w-0 items-baseline gap-2 text-sm font-medium"><RefLabel job={job} /><span className="break-words">{job.note}</span></p>
        </button>
        <Button size="sm" className="self-start" onClick={() => actions.done(job)} disabled={actions.busy}><CheckCircle2 className="h-4 w-4" />Mark done</Button>
      </div>
      <div className="mt-2 space-y-1 text-xs text-muted-foreground">
        <p>{job.kind === "start" ? <>Started <SessionLink id={job.sessionId} sessions={sessions} /></> : <>Held by <SessionLink id={job.sessionId} sessions={sessions} /></>} since <Time value={job.startedAt} /></p>
        <p className={cn("flex items-center gap-1", overdue && "font-medium text-amber-700 dark:text-amber-400")}>
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {job.expiresAt
            ? overdue
              ? <>Lease ran out at <Time value={job.expiresAt} /> ({relativeText(job.expiresAt, now)}): it still holds the queue until it is marked done</>
              : <>Lease until <Time value={job.expiresAt} /> ({relativeText(job.expiresAt, now)})</>
            : "No lease"}
        </p>
        {job.turn && !job.turn.deliveredAt && <p className="flex items-center gap-1"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />Its turn is being delivered{job.lastError ? `: ${job.lastError}` : "…"}</p>}
        {job.turn?.result === "skipped_restore" && job.lastError && <p className="text-amber-700 dark:text-amber-400">{job.lastError}</p>}
      </div>
    </div>
  );
}

function WaitingRow({ job, index, previous, next, sessions, actions }: {
  job: R5dctlQueueJob; index: number; previous: R5dctlQueueJob | undefined; next: R5dctlQueueJob | undefined; sessions: Sessions; actions: Actions;
}) {
  const up = previous ? () => actions.move(job, { at: "ahead", job: previous.number }) : undefined;
  const down = next ? () => actions.move(job, { at: "behind", job: next.number }) : undefined;
  const front = index > 0 ? () => actions.move(job, { at: "front" }) : undefined;
  const iconButton = "h-8 w-8 text-muted-foreground hover:text-foreground";
  return (
    <li className="flex items-start gap-3 px-4 py-3 sm:px-5">
      <span className="mt-0.5 w-6 shrink-0 text-right font-mono text-sm tabular-nums text-muted-foreground" aria-label={`${ordinal(index + 1)} in line`}>{index + 1}</span>
      <button type="button" onClick={() => actions.details(job)} className="min-w-0 flex-1 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Details of ${job.ref}`}>
        <p className="flex min-w-0 items-baseline gap-2 text-sm font-medium"><RefLabel job={job} /><span className="break-words">{job.note}</span></p>
        <p className="mt-1 text-xs text-muted-foreground"><Target job={job} sessions={sessions} /></p>
        <p className="mt-0.5 text-xs text-muted-foreground">Added by <Actor actor={job.addedBy} sessions={sessions} /> · <Time value={job.addedAt} /></p>
        {job.blocker && (
          <p className="mt-2 inline-flex max-w-full items-start gap-1.5 rounded-md bg-amber-500/10 px-2 py-1 text-xs text-amber-800 dark:text-amber-300">
            <CircleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="break-words">Can't start now: {job.blocker.detail}. The jobs behind it go first meanwhile.</span>
          </p>
        )}
      </button>
      {/* Wide screens: the line's controls; a phone: the same in a menu. */}
      <div className="hidden shrink-0 items-center gap-0.5 sm:flex">
        <Button variant="ghost" size="icon" className={iconButton} disabled={actions.busy || !front} onClick={front} aria-label={`Move ${job.ref} to the front`} title="Move to the front"><ChevronsUp className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className={iconButton} disabled={actions.busy || !up} onClick={up} aria-label={`Move ${job.ref} up`} title="Move up"><ChevronUp className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className={iconButton} disabled={actions.busy || !down} onClick={down} aria-label={`Move ${job.ref} down`} title="Move down"><ChevronDown className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className={cn(iconButton, "hover:text-destructive")} disabled={actions.busy} onClick={() => actions.remove(job)} aria-label={`Remove ${job.ref}`} title="Remove from the queue"><Trash2 className="h-4 w-4" /></Button>
      </div>
      <div className="shrink-0 sm:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className={iconButton} aria-label={`Actions for ${job.ref}`} disabled={actions.busy}><MoreHorizontal className="h-4 w-4" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={!front} onSelect={front}><ChevronsUp className="h-4 w-4" />Move to the front</DropdownMenuItem>
            <DropdownMenuItem disabled={!up} onSelect={up}><ChevronUp className="h-4 w-4" />Move up</DropdownMenuItem>
            <DropdownMenuItem disabled={!down} onSelect={down}><ChevronDown className="h-4 w-4" />Move down</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => actions.details(job)}>Details</DropdownMenuItem>
            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => actions.remove(job)}><Trash2 className="h-4 w-4" />Remove from the queue</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

function FinishedRow({ job, sessions, actions }: { job: R5dctlQueueJob; sessions: Sessions; actions: Actions }) {
  const done = job.state === "done";
  return (
    <li>
      <button type="button" onClick={() => actions.details(job)} className="flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5" aria-label={`Details of ${job.ref}`}>
        <span className={cn("mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium", done ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>{done ? "Done" : "Removed"}</span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-baseline gap-2 text-sm"><RefLabel job={job} /><span className="break-words">{job.note}</span></span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {done ? "Marked done" : "Removed"} by <Actor actor={done ? job.doneBy : job.removedBy} sessions={sessions} /> · <Time value={done ? job.doneAt : job.removedAt} />
            {(done ? job.doneNote : job.removedReason) && <span className="mt-0.5 block break-words text-foreground/80">{done ? job.doneNote : job.removedReason}</span>}
          </span>
        </span>
      </button>
    </li>
  );
}

function QueueCard({ queue, sessions, actions, now }: { queue: R5dctlQueue; sessions: Sessions; actions: Actions; now: number }) {
  const [showFinished, setShowFinished] = useState(false);
  const overdue = !!queue.inProgress?.expiresAt && new Date(queue.inProgress.expiresAt).getTime() <= now;
  const state = !queue.inProgress
    ? { label: "Free", style: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" }
    : overdue ? { label: "Overdue", style: "bg-amber-500/10 text-amber-700 dark:text-amber-400" } : { label: "Held", style: "bg-primary/10 text-primary" };
  return (
    <section aria-labelledby={`queue-${queue.id}`} className="overflow-hidden rounded-lg border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 id={`queue-${queue.id}`} className="font-mono text-base font-semibold">{queue.name}</h2>
          {queue.note && <p className="mt-0.5 break-words text-sm text-muted-foreground">{queue.note}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{queue.waiting.length} waiting</span>
          <span aria-hidden>·</span>
          <span title="The lease of a new job in this queue, unless the job names its own">default lease {leaseText(queue.ttlSeconds)}</span>
          <span className={cn("rounded-md px-2 py-0.5 font-medium", state.style)}>{state.label}</span>
        </div>
      </header>
      {queue.inProgress
        ? <InProgress job={queue.inProgress} sessions={sessions} actions={actions} now={now} />
        : <p className="px-4 py-3 text-sm text-muted-foreground sm:px-5">{queue.waiting.length ? "No job holds the queue: none of the waiting jobs can start now." : "No job holds the queue, and nothing waits."}</p>}
      {queue.waiting.length > 0 && (
        <div className="border-t">
          <h3 className="px-4 pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:px-5">Waiting, in order</h3>
          <ol className="divide-y">
            {queue.waiting.map((job, index) => (
              <WaitingRow key={job.id} job={job} index={index} previous={queue.waiting[index - 1]} next={queue.waiting[index + 1]} sessions={sessions} actions={actions} />
            ))}
          </ol>
        </div>
      )}
      {queue.finishedCount > 0 && (
        <div className="border-t">
          <button type="button" onClick={() => setShowFinished((open) => !open)} aria-expanded={showFinished} className="flex w-full items-center gap-1.5 px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5">
            <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", showFinished && "rotate-90")} aria-hidden />
            Finished · latest {queue.finished.length} of {queue.finishedCount}
          </button>
          {showFinished && <ul className="divide-y border-t">{queue.finished.map((job) => <FinishedRow key={job.id} job={job} sessions={sessions} actions={actions} />)}</ul>}
        </div>
      )}
    </section>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="mb-1 text-xs text-muted-foreground">{label}</dt><dd className="break-words text-sm">{children}</dd></div>;
}
const STATE_LABELS: Record<R5dctlQueueJob["state"], string> = { waiting: "Waiting", in_progress: "In progress", done: "Done", removed: "Removed" };
const HISTORY_LABELS: Record<string, string> = {
  added: "Added", moved: "Moved", started: "In progress", renewed: "Lease renewed", lease_passed: "Lease ran out", done: "Marked done", removed: "Removed", returned: "Back in line",
};

function JobDetails({ job, sessions, now }: { job: R5dctlQueueJob; sessions: Sessions; now: number }) {
  const text = job.kind === "start" ? job.start?.prompt : job.message;
  return <>
    <DialogHeader className="pr-6 text-left">
      <DialogTitle className="flex items-center gap-2"><span className="font-mono">{job.ref}</span></DialogTitle>
      <DialogDescription className="break-words">{job.note}</DialogDescription>
    </DialogHeader>
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Detail label="State">{STATE_LABELS[job.state]}{job.state === "waiting" && job.position ? `, ${ordinal(job.position)} in line` : ""}{job.overdue ? " · overdue" : ""}</Detail>
      <Detail label="At its turn"><Target job={job} sessions={sessions} /></Detail>
      <Detail label="Added">by <Actor actor={job.addedBy} sessions={sessions} />, <Time value={job.addedAt} /></Detail>
      <Detail label="Lease">{leaseText(job.ttlSeconds)}{job.state === "in_progress" && job.expiresAt ? <>, until <Time value={job.expiresAt} /> ({relativeText(job.expiresAt, now)})</> : ""}</Detail>
      {job.startedAt && <Detail label="In progress since"><Time value={job.startedAt} /></Detail>}
      {job.turn && <Detail label="Turn">{job.turn.deliveredAt ? <>Delivered <Time value={job.turn.deliveredAt} />{job.turn.result === "answered" ? " (in its own command's answer)" : job.turn.result === "started" ? " (its session started)" : job.turn.result === "skipped_restore" ? " (not delivered again after a restore)" : ""}</> : "Being delivered"}</Detail>}
      {job.kind === "start" && job.start && <Detail label="Session it starts"><SessionLink id={job.sessionId} sessions={sessions} />{job.start.model ? <span className="mt-1 block text-xs text-muted-foreground">{[job.start.model, job.start.effort, job.start.provider].filter(Boolean).join(" · ")}</span> : null}</Detail>}
      {job.kind === "wake" && job.messageKind && <Detail label="Message kind">{job.messageKind}</Detail>}
      {job.doneAt && <Detail label="Marked done">by <Actor actor={job.doneBy} sessions={sessions} />, <Time value={job.doneAt} />{job.doneNote && <span className="mt-1 block">{job.doneNote}</span>}</Detail>}
      {job.removedAt && <Detail label="Removed">by <Actor actor={job.removedBy} sessions={sessions} />, <Time value={job.removedAt} />{job.removedReason && <span className="mt-1 block">{job.removedReason}</span>}</Detail>}
      {job.blocker && <Detail label="Can't start now">{job.blocker.detail}</Detail>}
    </dl>
    {text && (
      <section className="min-w-0 border-t pt-4">
        <h3 className="mb-2 text-sm font-medium">{job.kind === "start" ? "Prompt" : "Message"}</h3>
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 font-mono text-xs leading-relaxed">{text}</pre>
      </section>
    )}
    {job.history.length > 0 && (
      <section className="min-w-0 border-t pt-4">
        <h3 className="mb-2 text-sm font-medium">History</h3>
        <ol className="space-y-1.5 text-xs">
          {job.history.map((entry, index) => (
            <li key={index} className="flex flex-wrap gap-x-2 text-muted-foreground">
              <span className="font-mono tabular-nums"><Time value={entry.at} /></span>
              <span className="font-medium text-foreground">{HISTORY_LABELS[entry.action] ?? entry.action}</span>
              {entry.by && <span>by <Actor actor={entry.by} sessions={sessions} /></span>}
              {entry.note && <span className="min-w-0 break-words">· {entry.note}</span>}
            </li>
          ))}
        </ol>
      </section>
    )}
  </>;
}

/** Asks for the confirmation and the optional words of marking a job done or removing one. */
function ConfirmDialog({ job, kind, pending, onCancel, onConfirm }: {
  job: R5dctlQueueJob; kind: "done" | "remove"; pending: boolean; onCancel: () => void; onConfirm: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const done = kind === "done";
  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onCancel()}>
      <DialogContent>
        <DialogHeader className="text-left">
          <DialogTitle>{done ? `Mark ${job.ref} done?` : `Remove ${job.ref} from the queue?`}</DialogTitle>
          <DialogDescription>
            {done
              ? "The queue goes at once to the next waiting job whose session can take work: that job's session is woken, or started if the job starts one. The session holding the queue and whoever added this job are told that you marked it done."
              : "It won't get its turn. Whoever added it is told, with your reason."}
          </DialogDescription>
        </DialogHeader>
        <label className="grid gap-1.5 text-sm font-medium">
          {done ? "Note (optional): how it went" : "Reason (optional)"}
          <Textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={2000} rows={3} placeholder={done ? "Promoted and checked" : "No longer needed"} />
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={pending}>Cancel</Button>
          <Button variant={done ? "default" : "destructive"} onClick={() => onConfirm(text.trim())} disabled={pending}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}{done ? "Mark done" : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function QueuedJobsPage() {
  useDocumentTitle("Queued jobs");
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  if (userQuery.isLoading) return <div role="status" className="p-8 text-sm text-muted-foreground">Loading queued jobs…</div>;
  if (userQuery.data?.status !== 200) return <Onboarding prompt="" onSuccess={() => { void userQuery.refetch(); }} />;
  return <QueuedJobs key={userQuery.data.payload.id} userId={userQuery.data.payload.id} />;
}

function QueuedJobs({ userId }: { userId: string }) {
  const now = useNow();
  const queuesQuery = api.r5dctlQueuesList.useQuery({
    queryKey: [LIST_KEY, userId], queryData: { query: { finished: String(FINISHED_SHOWN) } },
    refetchInterval: 5_000, staleTime: 0, refetchOnWindowFocus: true,
  });
  const doneMutation = api.r5dctlQueueJobDone.useMutation();
  const moveMutation = api.r5dctlQueueJobMove.useMutation();
  const removeMutation = api.r5dctlQueueJobRemove.useMutation();
  const [selected, setSelected] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ job: R5dctlQueueJob; kind: "done" | "remove" } | null>(null);

  const payload = queuesQuery.data?.status === 200 ? queuesQuery.data.payload : null;
  const queues = payload?.queues ?? [];
  const sessions = useMemo(() => new Map((payload?.sessions ?? []).map((session) => [session.id, session])), [payload]);
  const jobs = queues.flatMap((queue) => [queue.inProgress, ...queue.waiting, ...queue.finished]).filter((job): job is R5dctlQueueJob => !!job);
  const selectedJob = jobs.find((job) => job.id === selected);
  const failed = queuesQuery.isError || (queuesQuery.data && queuesQuery.data.status !== 200);
  const busy = doneMutation.isPending || moveMutation.isPending || removeMutation.isPending;
  const refresh = () => queryClient.invalidateQueries({ queryKey: [LIST_KEY, userId] });
  const params = (job: R5dctlQueueJob) => ({ queue: job.queue, number: String(job.number) });

  const actions: Actions = {
    busy,
    details: (job) => setSelected(job.id),
    done: (job) => setConfirm({ job, kind: "done" }),
    remove: (job) => setConfirm({ job, kind: "remove" }),
    move: (job, placement) => {
      void moveMutation.mutateAsync({ params: params(job), body: { placement } })
        .catch((error) => toast(`${job.ref} wasn't moved`, { description: apiErrorMessage(error, "Refresh and try again."), tone: "error" }))
        .finally(() => { void refresh(); });
    },
  };
  const confirmAction = async (text: string) => {
    if (!confirm) return;
    const { job, kind } = confirm;
    try {
      if (kind === "done") {
        const response = await doneMutation.mutateAsync({ params: params(job), body: text ? { note: text } : {} });
        const next = response.payload.next;
        toast(response.payload.alreadyDone ? `${job.ref} was done already` : `${job.ref} is done`, {
          description: response.payload.alreadyDone ? "Nothing changed."
            : next ? `${next.ref} is in progress now.`
              : response.payload.waiting ? `${job.queue} is free: none of its waiting jobs can start now.` : `${job.queue} is free: nothing waits.`,
          tone: "success",
        });
      } else {
        await removeMutation.mutateAsync({ params: params(job), body: text ? { reason: text } : {} });
        toast(`${job.ref} was removed from ${job.queue}`, { tone: "success" });
      }
      setConfirm(null);
    } catch (error) {
      toast(kind === "done" ? `${job.ref} wasn't marked done` : `${job.ref} wasn't removed`, { description: apiErrorMessage(error, "Refresh and try again."), tone: "error" });
    } finally {
      void refresh();
    }
  };

  return (
    <main className="h-full min-h-0 overflow-y-auto" aria-labelledby="queued-jobs-heading">
      <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
        <header className="space-y-4">
          <AutomationsNav current="queues" />
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 id="queued-jobs-heading" className="text-2xl font-semibold tracking-tight">Queued jobs</h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                Work queues across your account. One job at a time holds a queue; marking it done hands the queue to the next job, whose session is woken or started. Create queues and add jobs with <code>otti queue</code>.
              </p>
            </div>
            <Button variant="outline" size="sm" disabled={queuesQuery.isFetching} onClick={() => { void queuesQuery.refetch(); }}>
              <RefreshCw className={cn("h-4 w-4", queuesQuery.isFetching && "animate-spin")} />Refresh
            </Button>
          </div>
        </header>

        {failed && (
          <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <div><p className="font-medium">Could not refresh queued jobs.</p><p className="mt-1 text-muted-foreground">{queues.length ? "Showing the last loaded data; it may be out of date. " : ""}Check your connection and access, then use Refresh to retry.</p></div>
          </div>
        )}

        {queuesQuery.isLoading
          ? <div role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading queued jobs…</div>
          : !failed && queues.length === 0
            ? <div className="rounded-lg border border-dashed px-6 py-16 text-center">
                <ListOrdered className="mx-auto mb-4 h-8 w-8 text-muted-foreground" />
                <h2 className="font-medium">No queues yet</h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                  A queue lets sessions take turns at something they share, such as a deployment or a machine. Create one with <code>otti queue create &lt;name&gt;</code>; agents add jobs with <code>otti queue add</code> and <code>otti session start --queue</code>.
                </p>
              </div>
            : <div className="space-y-5">{queues.map((queue) => <QueueCard key={queue.id} queue={queue} sessions={sessions} actions={actions} now={now} />)}</div>}

        {queues.length > 0 && <p className="text-xs leading-relaxed text-muted-foreground">
          Done means someone marked the job done, not that its work succeeded: open its session to check. A lease that runs out only tells the session holding the queue and whoever added the job. Refreshes every 5 seconds while visible.
        </p>}
      </div>

      <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          {selectedJob
            ? <>
                {failed && <p role="alert" className="text-sm text-destructive">Refresh failed. These details may be out of date.</p>}
                <JobDetails job={selectedJob} sessions={sessions} now={now} />
                <SessionButton job={selectedJob} sessions={sessions} />
              </>
            : <DialogHeader><DialogTitle>Job unavailable</DialogTitle><DialogDescription>This job is no longer listed: its queue was deleted, or it is no longer among the latest finished jobs. Close this dialog and refresh the list.</DialogDescription></DialogHeader>}
        </DialogContent>
      </Dialog>
      {confirm && <ConfirmDialog key={`${confirm.kind}:${confirm.job.id}`} job={confirm.job} kind={confirm.kind} pending={doneMutation.isPending || removeMutation.isPending} onCancel={() => setConfirm(null)} onConfirm={(text) => { void confirmAction(text); }} />}
    </main>
  );
}

/** Opens the chat of the session a job wakes or started, when there is one to open. */
function SessionButton({ job, sessions }: { job: R5dctlQueueJob; sessions: Sessions }) {
  const session = sessions.get(job.sessionId);
  if (!session || session.deleted) return null;
  const label = job.kind === "start" ? "Open the session it started" : "Open its session";
  return (
    <div className="border-t pt-4">
      <Button asChild variant="outline" size="sm">
        {session.projectId && session.branchName
          ? <Link to={APP_ROUTE_PATHS.branchChat} params={{ projectId: session.projectId, branchName: session.branchName, sessionId: job.sessionId }}>{label} <ArrowUpRight className="h-4 w-4" /></Link>
          : <Link to={APP_ROUTE_PATHS.workspaceChat} params={{ sessionId: job.sessionId }}>{label} <ArrowUpRight className="h-4 w-4" /></Link>}
      </Button>
    </div>
  );
}
