/**
 * Commands agents run on the account's workers and the shells its person
 * opened there, grouped by worker, each with a Stop button. A running shell
 * leads to it on the Shell page. Polls every 3 s while the Workers page is
 * open.
 */
import { useMemo } from "react";
import { Link } from "@richie-router/react";
import { Loader2, Square } from "lucide-react";
import { api, queryClient, type client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { BRANCH_VIEW_ICONS, branchViewHref } from "@/app/branch/branch-views";
import { countTogether } from "@/app/chat-counts";
import { formatAge, useNow } from "@/app/chat/chat-sidebar/commands/time";
import { openableShell } from "@/app/chat/open-shell";
import { LastReported } from "@/app/chat/stale-run";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { AppLink } from "@/app/teams/team-ui";
import { CompactList, ErrorState, formatDateTime, ListRow, LoadingState, SettingsSection, StatusBadge, TOUCH_BUTTON } from "../settings-ui";
import { RefreshButton } from "./client-info";

type ActiveProcessRun = Awaited<ReturnType<typeof client.getActiveProcessRuns>>["payload"]["processes"][number];

export const ACTIVE_PROCESSES_QUERY_KEY = ["getActiveProcessRuns", "settings"] as const;

function formatElapsed(startedAt: string): string {
  const startedMs = Date.parse(startedAt);
  if (!Number.isFinite(startedMs)) return "running";
  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
  if (elapsedSeconds < 60) return `${elapsedSeconds}s`;
  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  if (elapsedMinutes < 60) return `${elapsedMinutes}m`;
  return `${Math.floor(elapsedMinutes / 60)}h`;
}

const ShellIcon = BRANCH_VIEW_ICONS.shell;

/** A shell among the processes: the Shell view's name and icon, and while the Shell page can show it, a link to it there. */
function ShellName({ process }: { process: ActiveProcessRun }) {
  const terminal = openableShell(process);
  const { target } = process;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <ShellIcon aria-hidden className="size-4 shrink-0" />
      {terminal && target.type === "project" ? (
        <AppLink
          href={branchViewHref("shell", { projectId: target.projectId, branchName: target.branchName, worker: process.workerLabel, terminal })}
          title="Open shell"
          className="underline-offset-2 hover:underline"
        >
          {process.description}
        </AppLink>
      ) : (
        process.description
      )}
    </span>
  );
}

const UNAVAILABLE_REASON: Record<string, string> = {
  disconnected: "disconnected",
  inspection_pending: "connected again",
  service_unavailable: "not responding",
};

export function WorkerProcesses() {
  const processesQuery = api.getActiveProcessRuns.useQuery({
    queryKey: [...ACTIVE_PROCESSES_QUERY_KEY],
    queryData: { query: {} },
    refetchInterval: 3000,
  });
  // Cached for the sidebar already: names the project a process runs in.
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projectSlugs = useMemo(
    () => new Map((projectsQuery.data?.status === 200 ? projectsQuery.data.payload : []).map((project) => [project.id, project.slug])),
    [projectsQuery.data],
  );
  const now = useNow(10_000);
  const cancel = api.cancelActiveProcessRun.useMutation();
  const cancellingRunId = cancel.isPending ? (cancel.variables?.params?.runId ?? null) : null;

  const payload = processesQuery.data?.status === 200 ? processesQuery.data.payload : null;
  const unavailable = payload?.unavailableWorkers ?? [];
  const groups = useMemo(() => {
    const byWorker = new Map<string, ActiveProcessRun[]>();
    for (const process of payload?.processes ?? []) {
      byWorker.set(process.workerLabel, [...(byWorker.get(process.workerLabel) ?? []), process]);
    }
    return [...byWorker.entries()]
      .map(([workerLabel, processes]) => ({ workerLabel, processes: processes.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)) }))
      .sort((a, b) => a.workerLabel.localeCompare(b.workerLabel));
  }, [payload]);

  const stop = async (process: ActiveProcessRun) => {
    const name = process.shell ? process.description : process.command;
    const command = name && name.length > 80 ? `${name.slice(0, 79)}…` : name;
    try {
      const result = await cancel.mutateAsync({ params: { runId: process.runId }, body: {} });
      // A stop answers once the process ended, or how it stands when its
      // grace period is over: one whose worker still cannot confirm that it
      // stopped says why.
      const after = result.status === 200 ? result.payload : null;
      if (after?.status === "unresolved") toast.error("Could not confirm that the process stopped", after.error ?? command);
      else if (after && ["cancelled", "exited", "failed"].includes(after.status)) toast("Process stopped", { description: command });
      else toast("Stop requested", { description: command });
    } catch (error) {
      toast.error("Could not stop the process", apiErrorMessage(error, "Failed to stop worker process."));
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["getActiveProcessRuns"] });
    }
  };

  const renderProcess = (process: ActiveProcessRun) => {
    const target = process.target;
    const chatLink =
      target.type === "project" ? (
        <Link
          to={APP_ROUTE_PATHS.branchChat}
          params={{ projectId: target.projectId, branchName: target.branchName, sessionId: process.sessionId }}
          className="underline-offset-2 hover:text-foreground hover:underline"
        >
          {projectSlugs.get(target.projectId) ?? target.projectId} · {target.branchName}
        </Link>
      ) : (
        <Link to={APP_ROUTE_PATHS.workspaceChat} params={{ sessionId: process.sessionId }} className="underline-offset-2 hover:text-foreground hover:underline">
          Workspace ({target.rootProfile})
        </Link>
      );
    const stopping = cancellingRunId === process.runId;
    return (
      <ListRow
        title={
          process.shell ? (
            <ShellName process={process} />
          ) : (
            <span className="font-mono text-xs" title={process.command}>
              {process.command}
            </span>
          )
        }
        badges={
          process.stale ? (
            <StatusBadge tone="warn">
              <LastReported run={process} />
            </StatusBadge>
          ) : process.status === "unresolved" ? (
            // Its worker could not confirm that it stopped: it keeps
            // its slot; Stop tries again, r5dctl ps release releases it.
            <StatusBadge tone="warn" title={process.error}>
              Stop unconfirmed
            </StatusBadge>
          ) : process.cancelRequested ? (
            <StatusBadge tone="warn">Stop requested</StatusBadge>
          ) : null
        }
        subtitle={
          <>
            {chatLink}
            <span title={`Started ${formatDateTime(process.startedAt)}`}>
              {" "}
              · {process.stale ? "" : `${process.status} · `}
              {formatElapsed(process.startedAt)}
            </span>
          </>
        }
        trailing={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={`${TOUCH_BUTTON} text-destructive hover:text-destructive`}
            onClick={() => void stop(process)}
            disabled={process.stale || stopping}
            aria-label={`Stop ${process.shell ? "shell" : process.command}`}
            title={process.stale ? "The worker is not reporting; reconnect it to stop this command" : undefined}
          >
            {stopping ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Square aria-hidden className="size-4" />}
            Stop
          </Button>
        }
      />
    );
  };

  return (
    <SettingsSection
      id="worker-processes"
      title="Worker processes"
      description="Commands agents started and shells open on your workers. Stop a shell you no longer need here."
      actions={<RefreshButton label="Refresh processes" onRefresh={() => queryClient.invalidateQueries({ queryKey: ["getActiveProcessRuns"] })} />}
    >
      {unavailable.length ? (
        <p role="status" className="rounded-md border p-3 text-sm text-muted-foreground">
          Process status is unavailable for{" "}
          {unavailable
            .map((worker) => {
              const chats = countTogether(worker.sessionIds.length);
              const reported = worker.observedAt ? `, last reported ${formatAge(worker.observedAt, now)}` : ", no report yet";
              return `${worker.workerLabel ?? "an unassigned worker"} (${chats}, ${UNAVAILABLE_REASON[worker.reason] ?? worker.reason}${reported})`;
            })
            .join(", ")}
          . These workers may still have active processes. Reconnect them to inspect or stop their commands.
        </p>
      ) : null}
      {processesQuery.error ? (
        <ErrorState message={apiErrorMessage(processesQuery.error, "Failed to load worker processes")} onRetry={() => void processesQuery.refetch()} />
      ) : processesQuery.isLoading ? (
        <LoadingState label="Loading processes…" />
      ) : groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">{unavailable.length ? "No running processes on the available workers." : "No running processes."}</p>
      ) : (
        <div className="space-y-4">
          {groups.map(({ workerLabel, processes }) => (
            <div key={workerLabel} className="min-w-0 space-y-2">
              <h3 className="flex flex-wrap items-center gap-2 text-sm font-medium">
                <span className="font-mono">{workerLabel}</span>
                <StatusBadge>
                  {processes.length} {processes.some((process) => process.stale) ? "last known" : "running"}
                </StatusBadge>
              </h3>
              <CompactList
                items={processes}
                label={`Processes on ${workerLabel}`}
                getKey={(process) => process.runId}
                renderItem={renderProcess}
                search={{ placeholder: "Search commands", text: (process) => `${process.shell ? process.description : ""} ${process.command} ${process.target.type === "project" ? `${projectSlugs.get(process.target.projectId) ?? ""} ${process.target.branchName}` : ""}` }}
              />
            </div>
          ))}
        </div>
      )}
    </SettingsSection>
  );
}
