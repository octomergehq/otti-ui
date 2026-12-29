import { useState, type ReactNode } from "react";
import { useQueries } from "@tanstack/react-query";
import { Link } from "@richie-router/react";
import { AlertCircle, ArrowUpRight, CalendarClock, ChevronRight, Loader2, RefreshCw, Users } from "lucide-react";
import { api } from "@/api/client";
import { accountOf } from "@/app/account-scope";
import { Onboarding } from "@/app/chat/onboarding";
import { inDesktop } from "@/app/desktop/bridge";
import { BrowserOnlyNote } from "@/app/desktop/browser-only-pages";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { TEAMS_QUERY_KEY } from "@/app/teams/team-ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { R5dctlSchedule } from "@ricsam/r5d-api";
import { runOptionLabels } from "@ricsam/r5d-api/model-options";
import { useDocumentTitle } from "@/app/document-title";
import { AutomationsNav } from "@/app/components/AutomationsNav";

const PAGE_SIZE = 25;

/** A schedule of the user's own or, with `team` its name, one of a team's own project, which runs on the models of the
 * member it `worksFor`. */
type Job = R5dctlSchedule & { team: string | null; worksFor?: { name: string } | null };

function formatTime(value: string, timezone: string) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium", timeStyle: "medium", timeZone: timezone,
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function ScheduleTime({ value, timezone }: { value: string | null; timezone: string }) {
  return value ? <time dateTime={value} title={value}>{formatTime(value, timezone)}</time> : <>—</>;
}

/** An occurrence skipped because the session of the previous launch was
 * unfinished names that session and what it was doing:
 * `skipped_overlap: previous session <id> is waiting for your answer`.
 * Older results say only "previous session is unfinished". */
const SKIPPED_OVERLAP = /^skipped_overlap: previous session \S+ (is .+)$/;
const skippedOverlap = (result: string | null) => !!result?.startsWith("skipped_overlap:");

function scheduleState(job: R5dctlSchedule) {
  if (job.status === "completed") return { label: "Completed", style: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" };
  if (job.status === "failed") return { label: "Failed", style: "bg-destructive/10 text-destructive" };
  if (job.status === "removed") return { label: "Removed", style: "bg-muted text-muted-foreground" };
  // Its branch is archived; unarchiving the branch resumes it.
  if (job.status === "paused") return { label: "Paused", style: "bg-muted text-muted-foreground" };
  if (job.lastResult?.startsWith("retrying:")) return { label: "Retrying", style: "bg-amber-500/10 text-amber-700 dark:text-amber-400" };
  if (job.lastResult === "dispatching") return { label: "Dispatching", style: "bg-blue-500/10 text-blue-700 dark:text-blue-400" };
  // Its latest occurrence did not launch; the next one is due as shown.
  if (skippedOverlap(job.lastResult) || job.lastResult?.startsWith("skipped:")) return { label: "Skipped", style: "bg-amber-500/10 text-amber-700 dark:text-amber-400" };
  return { label: "Active", style: "bg-primary/10 text-primary" };
}

function StatusBadge({ job }: { job: R5dctlSchedule }) {
  const state = scheduleState(job);
  return <span className={cn("inline-flex rounded-md px-2 py-1 text-xs font-medium", state.style)}>{state.label}</span>;
}

function Timing({ job }: { job: R5dctlSchedule }) {
  return <>
    {job.timing.kind === "cron" ? <><span className="text-muted-foreground">Recurring · </span><code>{job.timing.expression}</code></>
      : job.timing.kind === "once" ? <>Once · <ScheduleTime value={job.timing.at} timezone={job.timezone} /></>
      : <>Once · after {job.timing.delay}</>}
    <span className="mt-1 block text-xs text-muted-foreground">{job.timezone}</span>
  </>;
}

function resultLabel(result: string | null) {
  if (!result) return "No launch attempt recorded";
  if (result === "launched") return "Chat launched";
  if (result === "dispatching") return "Dispatch in progress";
  if (skippedOverlap(result)) return `Skipped: the previous chat ${SKIPPED_OVERLAP.exec(result)?.[1] ?? "is unfinished"}`;
  return result;
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="mb-1 text-xs text-muted-foreground">{label}</dt><dd className="break-words text-sm">{children}</dd></div>;
}

/** A schedule's model: the model ID and effort it was created with and the provider
 * that offers it; without a model, each run uses its branch's default model. An older
 * schedule names a tier, shown as it is. */
function modelSummary(job: R5dctlSchedule): string {
  return [job.model ?? "Default model", job.effort, ...runOptionLabels(job), job.provider].filter(Boolean).join(" · ");
}

function ScheduleModel({ job }: { job: R5dctlSchedule }) {
  return <>
    {job.model ? <code className="break-all">{job.model}</code> : "Default model"}
    {job.effort ? <> · {job.effort}</> : null}
    {runOptionLabels(job).map((option) => ` · ${option}`)}
    {job.provider || !job.model ? (
      <span className="mt-1 block text-xs text-muted-foreground">{job.provider ? `On ${job.provider}` : "Each run uses its branch's default model"}</span>
    ) : null}
  </>;
}

function JobDetails({ job }: { job: Job }) {
  return <>
    <DialogHeader className="pr-6 text-left">
      <DialogTitle>Scheduled job</DialogTitle>
      <DialogDescription className="break-all">{job.projectPath} / {job.worktree}</DialogDescription>
    </DialogHeader>
    <div className="flex flex-wrap items-center gap-3">
      <StatusBadge job={job} />
      <p className="text-xs text-muted-foreground">Schedule status, not task outcome</p>
    </div>
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Detail label="Schedule"><Timing job={job} /></Detail>
      <Detail label={job.status === "active" && job.lastResult?.startsWith("retrying:") ? "Next retry" : "Next run"}>
        {job.nextRunAt ? <><ScheduleTime value={job.nextRunAt} timezone={job.timezone} /><span className="mt-1 block text-xs text-muted-foreground">{job.timezone}</span></> : "No future run"}
      </Detail>
      <Detail label="Project">{job.projectPath}</Detail>
      {job.team ? <Detail label="Team">{job.team}</Detail> : null}
      {job.team ? <Detail label="Runs for">{job.worksFor?.name ?? `Nobody: whoever set it up left ${job.team} or removed the model`}</Detail> : null}
      <Detail label="Worker">{job.worker}</Detail>
      <Detail label="Worktree"><code>{job.worktree}</code></Detail>
      <Detail label="Model"><ScheduleModel job={job} /></Detail>
      <Detail label="Schedule ID"><code className="text-xs">{job.id}</code></Detail>
      <Detail label={`Created · ${job.timezone}`}><ScheduleTime value={job.createdAt} timezone={job.timezone} /></Detail>
    </dl>
    <section className="min-w-0 border-t pt-4">
      <h3 className="mb-2 text-sm font-medium">Saved prompt</h3>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 font-mono text-xs leading-relaxed">{job.prompt}</pre>
    </section>
    <section className="min-w-0 space-y-3 border-t pt-4">
      <h3 className="text-sm font-medium">Latest dispatch result</h3>
      <p className="whitespace-pre-wrap break-words text-sm">{resultLabel(job.lastResult)}</p>
      {job.lastRunAt && <p className="text-xs text-muted-foreground">Last attempt: <ScheduleTime value={job.lastRunAt} timezone={job.timezone} /> · {job.timezone}</p>}
      <p className="text-xs leading-relaxed text-muted-foreground">
        “Completed” and “Chat launched” mean the prompt was accepted, not that the task succeeded. Open the chat to check its progress and outcome.
        {job.status === "active" && job.lastResult?.startsWith("retrying:") && " Unavailable workers retry every minute for up to 24 hours after the occurrence was due."}
        {job.status === "failed" && " This schedule will not run again. Create a new schedule with a valid target to try again."}
        {job.status === "removed" && " No future runs are scheduled. Removal does not stop a chat; an already claimed launch may still finish."}
      </p>
      {job.lastSessionId && <div className="space-y-2">
        <Button asChild variant="outline" size="sm">
          <Link to={APP_ROUTE_PATHS.branchChat} params={{ projectId: job.projectId, branchName: job.worktree, sessionId: job.lastSessionId }}>
            Open its chat <ArrowUpRight className="h-4 w-4" />
          </Link>
        </Button>
        <p className="text-xs text-muted-foreground">{skippedOverlap(job.lastResult)
          ? "The chat of the previous launch, which held this occurrence back. The next occurrence launches once it has finished or been stopped."
          : "The last launched chat, or a reserved one during dispatch/retry. A reserved chat may not be available yet. After a skipped or failed occurrence, this can still be an earlier launch."}</p>
        <code className="block break-all text-xs text-muted-foreground">{job.lastSessionId}</code>
      </div>}
      {job.parentSessionId && <p className="break-all text-xs text-muted-foreground">Started from chat: {job.parentSessionId}</p>}
    </section>
  </>;
}

export function ScheduledJobsPage() {
  useDocumentTitle("Scheduled jobs");
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  if (userQuery.isLoading) return <div role="status" className="p-8 text-sm text-muted-foreground">Loading scheduled jobs…</div>;
  if (userQuery.data?.status !== 200) return <Onboarding prompt="" onSuccess={() => { void userQuery.refetch(); }} />;
  return <ScheduledJobs key={userQuery.data.payload.id} userId={userQuery.data.payload.id} />;
}

function ScheduledJobs({ userId }: { userId: string }) {
  const [project, setProject] = useState("");
  const [worker, setWorker] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  // The user's own, and those of their teams that have projects of their own, which the desktop app's window leaves to the browser.
  const teamsQuery = api.listTeams.useQuery({ queryKey: [...TEAMS_QUERY_KEY], queryData: {} });
  const teams = teamsQuery.data?.status === 200 ? teamsQuery.data.payload.teams.filter(team => team.accountId) : [];
  const accounts = [accountOf(null), ...(inDesktop ? [] : teams.map(accountOf))];
  const lists = useQueries({ queries: accounts.map(({ client, key }) => ({
    queryKey: key(["r5dctlSchedulesList", userId]), queryFn: () => client.r5dctlSchedulesList({ query: {} }),
    refetchInterval: 5_000, staleTime: 0, refetchOnWindowFocus: true,
  })) });
  const refresh = () => { for (const list of lists) void list.refetch(); };
  // Filters come from persisted jobs, never from live workers: offline and removed targets remain inspectable.
  const jobs = lists.flatMap(({ data }, index): Job[] => data?.status === 200 ? data.payload.schedules.map(job => ({ ...job, team: accounts[index]?.team?.name ?? null })) : []);
  const projects = [...new Map(jobs.map(job => [job.projectId, job.projectPath])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const workers = [...new Set(jobs.map(job => job.worker))].sort();
  const filtered = jobs.filter(job => (!project || job.projectId === project) && (!worker || job.worker === worker))
    .sort((a, b) => Number(b.status === "active") - Number(a.status === "active")
      || (a.status === "active" ? (a.nextRunAt ?? "").localeCompare(b.nextRunAt ?? "") : b.createdAt.localeCompare(a.createdAt))
      || a.id.localeCompare(b.id));
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const selected = jobs.find(job => job.id === selectedId);
  const failed = lists.some(({ isError, data }) => isError || (data && data.status !== 200));
  const fetching = lists.some(({ isFetching }) => isFetching);
  const clearFilters = () => { setProject(""); setWorker(""); setPage(0); };
  const selectClass = "h-9 min-w-0 w-full rounded-md border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return <main className="h-full min-h-0 overflow-y-auto" aria-labelledby="scheduled-jobs-heading">
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
      <header className="space-y-4">
        <AutomationsNav current="schedules" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 id="scheduled-jobs-heading" className="text-2xl font-semibold tracking-tight">Scheduled jobs</h1>
            <p className="mt-2 text-sm text-muted-foreground">Saved launches across your projects. Inspect here; create and remove with <code>otti</code>.</p>
          </div>
          <Button variant="outline" size="sm" disabled={fetching} onClick={refresh}>
            <RefreshCw className={cn("h-4 w-4", fetching && "animate-spin")} />Refresh
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 flex-1 gap-1.5 text-xs font-medium sm:max-w-72">Project
          <select className={selectClass} value={project} onChange={event => { setProject(event.target.value); setPage(0); }}>
            <option value="">All projects</option>
            {project && !projects.some(([id]) => id === project) && <option value={project}>Project no longer available</option>}
            {projects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 flex-1 gap-1.5 text-xs font-medium sm:max-w-64">Worker
          <select className={selectClass} value={worker} onChange={event => { setWorker(event.target.value); setPage(0); }}>
            <option value="">All workers</option>
            {worker && !workers.includes(worker) && <option value={worker}>{worker}</option>}
            {workers.map(label => <option key={label} value={label}>{label}</option>)}
          </select>
        </label>
        {(project || worker) && <Button variant="ghost" size="sm" onClick={clearFilters}>Clear filters</Button>}
      </div>

      {failed && <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        <div><p className="font-medium">Could not refresh scheduled jobs.</p><p className="mt-1 text-muted-foreground">{jobs.length ? "Showing the last loaded data; it may be out of date. " : ""}Check your connection and access, then use Refresh to retry.</p></div>
      </div>}

      {inDesktop && teams.length > 0 && <BrowserOnlyNote>The scheduled jobs of {teams.length === 1 ? teams[0]!.name : "your teams"} open in your browser.</BrowserOnlyNote>}

      {teamsQuery.isLoading || lists.some(({ isLoading }) => isLoading) ? <div role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading scheduled jobs…</div>
        : !failed && jobs.length === 0 ? <div className="rounded-lg border border-dashed px-6 py-16 text-center">
          <CalendarClock className="mx-auto mb-4 h-8 w-8 text-muted-foreground" />
          <h2 className="font-medium">No scheduled jobs yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Jobs created with <code>otti session start --delay</code>, <code>--schedule</code> or <code>--cron</code> appear here automatically, even when their worker is offline.</p>
        </div>
        : jobs.length > 0 && <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <p>{filtered.length} {filtered.length === 1 ? "job" : "jobs"}{project || worker ? ` of ${jobs.length}` : ""} · Active jobs first</p>
            <p>Refreshes every 5 seconds while visible · Times use each job’s timezone</p>
          </div>
          {filtered.length === 0 ? <div className="rounded-lg border p-10 text-center"><h2 className="font-medium">No jobs match these filters</h2><Button className="mt-3" variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button></div>
            : <div className="overflow-hidden rounded-lg border">
              <div aria-hidden="true" className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1.2fr)_6.5rem_1rem] gap-4 border-b bg-muted/40 px-4 py-3 text-xs font-medium text-muted-foreground lg:grid"><span>Job / execution target</span><span>Schedule</span><span>Next run / retry</span><span>Status</span><span /></div>
              <ul className="divide-y">
                {filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map(job => <li key={job.id}>
                  <button type="button" onClick={() => setSelectedId(job.id)} aria-label={`Inspect job: ${job.prompt.slice(0, 100)}`}
                    className="grid w-full grid-cols-1 items-center gap-3 p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1.2fr)_6.5rem_1rem] lg:gap-4">
                    <div className="min-w-0"><p className="line-clamp-2 break-words text-sm font-medium">{job.prompt}</p><p className="mt-2 break-all text-xs text-muted-foreground">{job.projectPath} / {job.worktree}</p>{job.team ? <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Users aria-hidden className="h-3 w-3 shrink-0" />{job.worksFor ? `${job.team}, for ${job.worksFor.name}` : job.team}</p> : null}<p className="mt-1 break-words text-xs text-muted-foreground">{job.worker} · {modelSummary(job)}</p></div>
                    <div className="min-w-0 break-words text-sm"><Timing job={job} /></div>
                    <div className="text-sm"><span className="mr-1 text-xs text-muted-foreground lg:hidden">Next run / retry: </span>{job.nextRunAt ? <ScheduleTime value={job.nextRunAt} timezone={job.timezone} /> : <span className="text-muted-foreground">No future run</span>}</div>
                    <div><StatusBadge job={job} /></div><ChevronRight className="hidden h-4 w-4 text-muted-foreground lg:block" />
                  </button>
                </li>)}
              </ul>
            </div>}
          {pageCount > 1 && <nav aria-label="Scheduled jobs pages" className="flex items-center justify-end gap-3 text-sm">
            <Button variant="outline" size="sm" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button>
            <span>{currentPage + 1} / {pageCount}</span>
            <Button variant="outline" size="sm" disabled={currentPage + 1 === pageCount} onClick={() => setPage(currentPage + 1)}>Next</Button>
          </nav>}
          <p className="text-xs leading-relaxed text-muted-foreground">Completed means the chat was launched, not that its task succeeded. Failed and removed jobs stay visible; offline workers do not hide their jobs.</p>
        </>}
    </div>
    <Dialog open={selectedId !== null} onOpenChange={open => { if (!open) setSelectedId(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        {selected ? <>{failed && <p role="alert" className="text-sm text-destructive">Refresh failed. These details may be out of date.</p>}<JobDetails job={selected} /></> : <DialogHeader><DialogTitle>Job unavailable</DialogTitle><DialogDescription>This job is no longer available to your account. Close this dialog and refresh the list.</DialogDescription></DialogHeader>}
      </DialogContent>
    </Dialog>
  </main>;
}
