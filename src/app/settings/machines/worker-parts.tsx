/**
 * The parts of a worker on the Workers page: its status badge, the
 * one-line operation status under its row, and its details sheet. Its
 * settings (what it is for, command slots, access, disconnect and remove) are
 * the machine settings dialog's, which the row's cog and the sheet open
 * (src/app/chat/machine-settings-dialog.tsx).
 */
import type { ReactNode } from "react";
import { Loader2, MousePointerClick, Settings } from "lucide-react";
import type { client } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { Button, buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { remoteAccessLevelOf } from "@/app/components/machine-settings/remote-access";
import { cpuLoadText, diskText, formatBytes, freeSlots, loadSegments, pendingCommandSlotsText, reportTime, usedPercent, usedSpaceText, type SlotUsage } from "@/app/chat/worker-capacity-text";
import {
  describeWorkspaceOutcome,
  isActiveWorkerOperation,
  WorkerCliUpdateStatus,
  workerOperationErrorMessage,
  workerOperationTitle,
  WorkerWorkspaceOperationStatus,
  workspaceProgressPercent,
  type CliUpdateStatusView,
  type WorkerOperation,
} from "@/app/components/worker-operations";
import { formatAge, type ResourceLiveness } from "../../../../shared/external-freshness";
import { BUN_TOO_OLD_STARTUP_CODE } from "../../../../shared/worker-startup";
import { CopyCommand, formatDateTime, MoreDetails, ResponsiveSheet, StatusBadge, type StatusTone } from "../settings-ui";
import { ComputerScreenMark } from "@/app/computers/computer-screen-link";
import { KeptAwakeMark } from "@/app/components/KeepAwakeField";
import { WorkerRefusals } from "@/app/components/WorkerRefusals";
import { notSyncingYetText, notTakingWorkExplanation, repairStatusText, workerIsStarting } from "@/app/chat/worker-selection";
import {
  automaticUpdateMessage,
  ClientNamesDetail,
  ClientUpdateRequired,
  CliVersion,
  ConnectionText,
  DetailRow,
  formatHostInfo,
  hostInfoString,
  KeeperVersion,
  LastUpdateLine,
  LifeVestStatus,
  RenameHint,
  runsFromNpx,
  shortVersion,
  versionSummary,
  workerRoot,
  workerCommandNames,
  WorkerShellLine,
  WorkerRuntimeDetail,
  WorkerToolsList,
} from "./client-info";

export type UserWorker = Awaited<ReturnType<typeof client.getUserWorkers>>["payload"]["workers"][number];

/** A finished workspace operation stays under its row this long. */
const RECENT_OPERATION_MS = 10 * 60_000;

const capitalize = (value: string) => `${value.charAt(0).toUpperCase()}${value.slice(1)}`;

/** Ready, Copying…, Being repaired, Repair needs you, Not responding, Not taking work, Starting…, Attention needed or Disconnected. */
export function workerStatus(worker: UserWorker, liveness: ResourceLiveness, now: number): { label: string; tone: StatusTone } {
  const activity = worker.activity;
  // Connected but its keeper doesn't answer: nothing sent to it starts.
  if (liveness !== "disconnected" && worker.notTakingWork) return { label: "Not taking work", tone: "error" };
  if (liveness === "connected")
    return worker.remediation
      ? { label: repairStatusText(worker.remediation), tone: "warn" }
      : // It takes work, but what is done there doesn't get off it (`WorkerRefusals`).
        worker.refusals?.length
        ? { label: "Attention needed", tone: "warn" }
        : // It runs nothing before its first copy of the workspace is complete.
          worker.notSyncingYet?.firstCopy
          ? { label: "Copying…", tone: "info" }
          : { label: "Ready", tone: "ok" };
  if (liveness === "stale") return { label: "Not responding", tone: "warn" };
  if (worker.socketConnected && activity) {
    if (activity.phase === "failed") return { label: "Attention needed", tone: "error" };
    return { label: activity.phase === "ready" ? "Ready" : `${capitalize(activity.phase)}…`, tone: "warn" };
  }
  if (workerIsStarting(worker, now)) return { label: "Starting…", tone: "info" };
  return { label: worker.status === "connected" ? "No live connection" : "Disconnected", tone: "muted" };
}

/** One version line: "v0.0.195 · up to date", or what an update would install. */
export function workerVersionSummary(worker: UserWorker): string {
  if (worker.runningWorkerVersion && !worker.workerUpdateAvailable && worker.r5dctlUpdateAvailable) {
    return `${shortVersion(worker.runningWorkerVersion)} · command-line tool ${worker.installedR5dctlVersion ? "update available" : "missing"}`;
  }
  return versionSummary({ version: worker.runningWorkerVersion, target: worker.targetWorkerVersion, updateAvailable: worker.workerUpdateAvailable });
}

/** The way to the screen a worker reaches, that of the macOS VM it runs in, for its row: it also says that agents can use
 * the screen. */
export function WorkerScreenButton({ worker }: { worker: UserWorker }) {
  const computer = worker.live ? worker.computers?.[0] : undefined;
  if (!computer) return null;
  return (
    <ComputerScreenMark computer={computer.name} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 text-muted-foreground hover:text-foreground max-sm:size-9 max-sm:border-transparent max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none")}>
      <MousePointerClick aria-hidden className="size-4" />
      <span className="max-sm:sr-only">Screen</span>
    </ComputerScreenMark>
  );
}

/** The badges after a worker's status: updates, maintenance, remote and its access level (remote-access.ts), and whether
 * its computer is kept awake now. */
export function WorkerBadges({ worker }: { worker: UserWorker }) {
  const level = worker.remote ? remoteAccessLevelOf(worker.remote.access) : null;
  return (
    <>
      {worker.compatibility?.state === "update_required" ? (
        <StatusBadge tone="error">Update required</StatusBadge>
      ) : worker.cliUpdateAvailable ? (
        <StatusBadge tone="warn">Update available</StatusBadge>
      ) : null}
      {worker.maintenance ? <StatusBadge tone="info">Paused for maintenance</StatusBadge> : null}
      {worker.remote ? (
        <StatusBadge title="Runs commands and file tools for agents and the Shell page, but holds no workspace">Remote</StatusBadge>
      ) : null}
      {level?.badge ? (
        <StatusBadge tone={level.badgeTone} title={level.description}>
          {level.badge}
        </StatusBadge>
      ) : null}
      {worker.keepAwake?.awakeSince ? <KeptAwakeMark /> : null}
    </>
  );
}

function activityPercent(activity: NonNullable<UserWorker["activity"]>): number | null {
  if (activity.totalBytes && activity.completedBytes !== undefined) return Math.min(100, (activity.completedBytes / activity.totalBytes) * 100);
  if (activity.totalItems && activity.completedItems !== undefined) return Math.min(100, (activity.completedItems / activity.totalItems) * 100);
  return null;
}

/** Startup, recovery or sync progress the worker reports while it connects. */
function WorkerActivity({ worker, statusLabel, compact = false }: { worker: UserWorker; statusLabel: string; compact?: boolean }) {
  const activity = worker.activity;
  if (!worker.socketConnected || !activity || activity.phase === "ready") return null;
  const percent = activityPercent(activity);
  return (
    <div className={cn("min-w-0 space-y-1.5 text-xs text-muted-foreground", !compact && "rounded-md border bg-muted/40 p-2")}>
      <div className="flex min-w-0 items-center gap-2">
        {activity.phase !== "failed" ? <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin" /> : null}
        <p className={cn("min-w-0 truncate", activity.phase === "failed" && "text-destructive")}>{activity.detail ?? statusLabel}</p>
      </div>
      {percent !== null ? <Progress className="h-1.5" value={percent} /> : null}
      {compact ? null : activity.completedBytes !== undefined && activity.totalBytes !== undefined ? (
        <p>
          {formatBytes(activity.completedBytes)} / {formatBytes(activity.totalBytes)}
          {activity.completedItems !== undefined && activity.totalItems !== undefined ? ` · ${activity.completedItems}/${activity.totalItems}` : ""}
        </p>
      ) : activity.completedItems !== undefined && activity.totalItems !== undefined ? (
        <p>
          {activity.completedItems} / {activity.totalItems}
        </p>
      ) : null}
    </div>
  );
}

function isRecent(operation: WorkerOperation, now: number) {
  const finished = Date.parse(operation.completedAt ?? operation.updatedAt);
  return Number.isFinite(finished) && now - finished < RECENT_OPERATION_MS;
}

/** A sync in progress (or just finished), in a line or two under the row it was started from. */
function WorkspaceOperationLine({ operation, now }: { operation: WorkerOperation; now: number }) {
  const title = workerOperationTitle(operation.kind);
  if (isActiveWorkerOperation(operation)) {
    const percent = workspaceProgressPercent(operation);
    const progress = operation.progress;
    return (
      <div role="status" aria-label={`${title} status`} className="min-w-0 space-y-1.5 text-xs text-muted-foreground">
        <div className="flex min-w-0 items-center gap-2">
          <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin" />
          <p className="min-w-0 truncate" title={operation.message || undefined}>
            <span className="font-medium text-foreground">{title}</span>
            {progress && progress.total > 0 ? ` · ${progress.completed}/${progress.total} worktrees` : ""}
            {progress?.failed ? <span className="text-destructive"> · {progress.failed} failed</span> : null}
            {operation.message ? ` · ${operation.message}` : ""}
          </p>
        </div>
        {percent !== null ? <Progress aria-label={`${title} progress`} aria-valuenow={percent} className="h-1.5" value={percent} /> : null}
        {operation.stalled ? <p className="text-amber-700 dark:text-amber-300">{operation.stalled.message}</p> : null}
      </div>
    );
  }
  if (!isRecent(operation, now)) return null;
  const error = workerOperationErrorMessage(operation);
  return (
    <div role="status" aria-label={`${title} status`} className="min-w-0 text-xs text-muted-foreground">
      <p className="truncate">{describeWorkspaceOutcome(operation)}</p>
      {error ? <p className="line-clamp-2 text-destructive">{error}</p> : null}
    </div>
  );
}

/** What a worker does after its start until it synchronizes everything. `explained`: with what that means, else on hover. */
function NotSyncingYet({ worker, now, explained = false }: { worker: UserWorker; now: number; explained?: boolean }) {
  const { team } = useAccount();
  if (!worker.live || !worker.notSyncingYet) return null;
  const { text, meaning } = notSyncingYetText(worker.notSyncingYet, now, team ? `${team.name}'s` : undefined);
  return (
    <div role="status" title={explained ? undefined : meaning} className={cn("flex min-w-0 items-start gap-2 text-muted-foreground", explained ? "text-sm" : "text-xs")}>
      <Loader2 aria-hidden className={cn("size-3.5 shrink-0 animate-spin", explained ? "mt-[3px]" : "mt-px")} />
      <p className="min-w-0">{explained ? `${text} ${meaning}` : text}</p>
    </div>
  );
}

/**
 * What is happening on a worker now, for under its row: what it does after its
 * start, a start that failed, a sync or CLI update in progress, a recent
 * outcome, or startup progress. Null when there is nothing to show.
 */
export function workerLiveStatus({
  worker,
  statusLabel,
  workspaceOperation,
  cliUpdate,
  syncStartError,
  cliUpdateStartError,
  now,
}: {
  worker: UserWorker;
  statusLabel: string;
  workspaceOperation: WorkerOperation | null;
  cliUpdate: CliUpdateStatusView;
  syncStartError: string | null;
  cliUpdateStartError: string | null;
  now: number;
}): ReactNode {
  const lines: ReactNode[] = [];
  // Connected but taking no work: since when and why, and what it means for its work.
  if (worker.live && worker.notTakingWork) {
    const explanation = notTakingWorkExplanation(worker.label, worker.notTakingWork, now);
    lines.push(<p key="not-taking-work" role="status" title={explanation} className="line-clamp-2 text-xs text-destructive">{explanation}</p>);
  }
  if (worker.live && worker.notSyncingYet) lines.push(<NotSyncingYet key="not-syncing-yet" worker={worker} now={now} />);
  if (syncStartError) lines.push(<p key="sync-error" role="alert" className="text-xs text-destructive">{syncStartError}</p>);
  if (cliUpdateStartError) lines.push(<p key="cli-error" role="alert" className="text-xs text-destructive">{cliUpdateStartError}</p>);
  if (workspaceOperation && (isActiveWorkerOperation(workspaceOperation) || isRecent(workspaceOperation, now))) {
    lines.push(<WorkspaceOperationLine key="workspace" operation={workspaceOperation} now={now} />);
  }
  if (cliUpdate.message || cliUpdate.stalledMessage) {
    lines.push(
      <div key="cli" role="status" aria-label="CLI update status" className="flex min-w-0 items-start gap-2 text-xs text-muted-foreground">
        {cliUpdate.busy ? <Loader2 aria-hidden className="mt-0.5 size-3.5 shrink-0 animate-spin" /> : null}
        <div className="min-w-0">
          {cliUpdate.message ? (
            <p
              title={cliUpdate.message}
              className={cn("line-clamp-2", cliUpdate.tone === "destructive" && "text-destructive", cliUpdate.tone === "warning" && "text-amber-700 dark:text-amber-300")}
            >
              {cliUpdate.message}
            </p>
          ) : null}
          {cliUpdate.stalledMessage ? <p className="line-clamp-2 text-amber-700 dark:text-amber-300">{cliUpdate.stalledMessage}</p> : null}
        </div>
      </div>,
    );
  }
  if (worker.socketConnected && worker.activity && worker.activity.phase !== "ready") {
    lines.push(<WorkerActivity key="activity" worker={worker} statusLabel={statusLabel} compact />);
  }
  return lines.length ? <div className="-mt-1 min-w-0 space-y-2 pl-0.5">{lines}</div> : null;
}

/** The messages a worker's state calls for: what it can't publish, a keeper that doesn't answer, what it does after its start, startup, a release switch, maintenance, a remote. */
function WorkerMessages({ worker, now }: { worker: UserWorker; now: number }) {
  const messages: ReactNode[] = [];
  if (worker.live && worker.refusals?.length) messages.push(<WorkerRefusals key="refusals" worker={worker} />);
  if (worker.live && worker.notTakingWork) {
    messages.push(
      <p key="not-taking-work" role="status" className="text-destructive">
        {notTakingWorkExplanation(worker.label, worker.notTakingWork, now)}
        {worker.notTakingWork.keeperPid ? ` Its keeper runs as process ${worker.notTakingWork.keeperPid}.` : ""}
      </p>,
    );
  }
  if (worker.live && worker.notSyncingYet) messages.push(<NotSyncingYet key="not-syncing-yet" worker={worker} now={now} explained />);
  if (worker.startupMessage) {
    messages.push(
      <p key="startup" role="status" className={worker.startup?.state === "failed" ? "text-destructive" : undefined}>
        {worker.startupMessage}
      </p>,
    );
  }
  if (worker.drain) {
    messages.push(
      <p key="drain" role="status">
        {worker.drain.kind === "handoff"
          ? "Moving to the newly deployed release"
          : worker.drain.kind === "cutover"
            ? "Switching to a new release together with the environment"
            : `Switching to ${worker.drain.targetVersion ?? "the updated release"}`}
        : new shells and agent steps wait for it; running processes keep running.
      </p>,
    );
  }
  if (worker.maintenance) {
    messages.push(
      <p key="maintenance" role="status">
        Maintenance since {new Date(worker.maintenance.since).toLocaleString()}
        {worker.maintenance.until ? `, expected until ${new Date(worker.maintenance.until).toLocaleString()}` : ""}: {worker.maintenance.reason}. Agents pause
        after their current step and new shells wait; running processes keep running and work resumes automatically.
      </p>,
    );
  }
  if (worker.remote) {
    messages.push(
      <p key="remote">
        Remote without a workspace: agents run commands and file tools here with their worker parameter, and the Shell page opens a shell here
        {worker.remote.cwd ? (
          <>
            {" "}
            starting in <span className="font-mono">{worker.remote.cwd}</span>
          </>
        ) : null}
        . Chats stay on a worker with a workspace.
      </p>
    );
    // What it receives follows its sign-in, at its access level (remote-access.ts); an older server says nothing.
    const level = remoteAccessLevelOf(worker.remote.access);
    if (level) {
      messages.push(
        <p key="remote-access" className={cn(level.badge && "rounded-md border border-sky-500/30 bg-sky-500/5 px-3 py-2")}>
          <span className="font-medium text-foreground">{level.title}.</span> {level.description} Its settings change it.
        </p>,
      );
    }
  }
  return messages.length ? <div className="space-y-2 text-sm text-muted-foreground">{messages}</div> : null;
}

const WARN_TEXT = "text-amber-700 dark:text-amber-300";

function SlotsInUse({ usage }: { usage: SlotUsage }) {
  const full = freeSlots(usage) === 0;
  return (
    <span className={cn(full && WARN_TEXT)}>
      {usage.used} of {usage.total} in use{full ? " · none free" : ""}
    </span>
  );
}

/**
 * What a worker runs at once and the load of its host: its owner's
 * choice of command slots (its settings change it), then the slots in use and
 * the load as the worker last reported them. A disconnected worker's last
 * report no longer says what it runs, so only the choice shows for it.
 */
function WorkerCapacity({ worker, liveness, now }: { worker: UserWorker; liveness: ResourceLiveness; now: number }) {
  const capacity = worker.capacity ?? null;
  const reporting = liveness !== "disconnected";
  const commands = reporting ? capacity?.commands : null;
  const terminals = reporting ? capacity?.terminals : null;
  const load = reporting ? (worker.load ?? null) : null;
  const reported = reporting ? reportTime(capacity, load) : null;
  const loadParts = loadSegments(load);
  const warn = new Set(loadParts.filter((segment) => segment.warn).map((segment) => segment.key));
  const rows: ReactNode[] = [];
  if (capacity) {
    rows.push(
      <DetailRow key="command-slots" term="Command slots">
        {capacity.configuredCommandSlots ?? capacity.defaultCommandSlots}
        {capacity.configuredCommandSlots === null ? <span className="text-muted-foreground"> (the default)</span> : null}
        {capacity.pendingCommandSlots ? <span className={cn("block text-xs", WARN_TEXT)}>{pendingCommandSlotsText(capacity.pendingCommandSlots)}</span> : null}
      </DetailRow>,
    );
  }
  if (commands) rows.push(<DetailRow key="commands" term="Commands"><SlotsInUse usage={commands} /></DetailRow>);
  if (terminals) rows.push(<DetailRow key="terminals" term="Terminals"><SlotsInUse usage={terminals} /></DetailRow>);
  if (load?.cpu) {
    rows.push(
      <DetailRow key="cpu" term="CPU load">
        <span className={cn(warn.has("cpu") && WARN_TEXT)}>{cpuLoadText(load.cpu)}</span>
      </DetailRow>,
    );
  }
  if (load?.memory && usedPercent(load.memory) !== null) {
    rows.push(
      <DetailRow key="memory" term="Memory">
        <span className={cn(warn.has("memory") && WARN_TEXT)}>{usedSpaceText(load.memory)}</span>
      </DetailRow>,
    );
  }
  if (load?.disk && usedPercent(load.disk) !== null) {
    rows.push(
      <DetailRow key="disk" term="Disk">
        <span className={cn(warn.has("disk") && WARN_TEXT)}>{diskText(load.disk)}</span>
        <span className="block text-xs text-muted-foreground">The file system of the worker's root</span>
      </DetailRow>,
    );
  }
  if (reported !== null) {
    rows.push(
      <DetailRow key="reported" term="Reported">
        <span title={formatDateTime(reported)}>{formatAge(now - reported)}</span>
      </DetailRow>,
    );
  }
  return rows.length ? <dl className="min-w-0 divide-y">{rows}</dl> : null;
}

/** Everything about one worker: its description, host, versions, messages and operations. `onSettings` opens its settings. */
export function WorkerDetailsSheet({
  worker,
  open,
  onOpenChange,
  onSettings,
  liveness,
  now,
  workspaceOperation,
  cliUpdate,
  syncStartError,
  cliUpdateStartError,
  actions,
}: {
  worker: UserWorker;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Absent for a reader who changes nothing. */
  onSettings?: () => void;
  liveness: ResourceLiveness;
  now: number;
  workspaceOperation: WorkerOperation | null;
  cliUpdate: CliUpdateStatusView;
  syncStartError: string | null;
  cliUpdateStartError: string | null;
  /** Sync workspace, Update CLIs and the reconnect command. */
  actions: ReactNode;
}) {
  const status = workerStatus(worker, liveness, now);
  // Its root: as an earlier client reported it, else from where it keeps its data (`<root>/personal/<key>`).
  const root = hostInfoString(worker.hostInfo, "root") ?? workerRoot(worker.dataDirectory);
  const updateRequired = worker.compatibility?.state === "update_required" ? worker.compatibility : null;
  // A worker npx started gets no Update CLIs: unless it is connected
  // and updates itself, it updates by the install and a start of the
  // installed r5d-worker, its reconnect command.
  const npx = runsFromNpx(worker);
  const manualUpdateShown = worker.cliUpdateAvailable && !worker.cliUpdateSupported && !(npx && worker.live && worker.autoUpdate?.enabled);
  // The commands its install knows: its manual update installs those, and its reconnect command starts that worker.
  const names = workerCommandNames(worker);
  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title={worker.label} wide footer={actions}>
      <div className="min-w-0 space-y-5">
        <div className="flex min-w-0 items-start gap-3">
          <p className={cn("min-w-0 flex-1 text-sm [overflow-wrap:anywhere]", !worker.description && "text-muted-foreground")}>
            {worker.description ?? "No description yet: its settings say what it is for, which agents read when they choose where to run something."}
          </p>
          {onSettings ? (
            <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={onSettings}>
              <Settings aria-hidden className="size-4" />
              Settings
            </Button>
          ) : null}
        </div>
        {worker.capacity || worker.load ? <WorkerCapacity worker={worker} liveness={liveness} now={now} /> : null}
        <dl className="divide-y">
          <DetailRow term="Status">
            <span className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
              <WorkerBadges worker={worker} />
              <span className="text-muted-foreground">
                <ConnectionText liveness={liveness} lastSeenAt={worker.lastSeenAt} now={now} />
              </span>
            </span>
          </DetailRow>
          <DetailRow term="Host">{formatHostInfo(worker.hostInfo)}</DetailRow>
          {worker.computers?.[0] ? (
            <DetailRow term="Screen">
              {worker.computers[0].screen.width} × {worker.computers[0].screen.height}, which agents can see and use.{" "}
              <ComputerScreenMark computer={worker.computers[0].name} className="text-foreground underline underline-offset-2">
                Watch it, or take it over
              </ComputerScreenMark>
            </DetailRow>
          ) : null}
          {root ? (
            <DetailRow term="Root">
              <span className="font-mono text-xs">{root}</span>
            </DetailRow>
          ) : null}
          <DetailRow term="Tools">
            <WorkerToolsList tools={worker.identity?.tools} now={now} platform={hostInfoString(worker.hostInfo, "platform")} remote={!!worker.remote} />
          </DetailRow>
          <DetailRow term="Version">
            {workerVersionSummary(worker)}
            <RenameHint hint={worker.renameHint} />
          </DetailRow>
          {worker.identity?.runtime ? (
            <DetailRow term="Runtime">
              <WorkerRuntimeDetail runtime={worker.identity.runtime} refused={worker.startup?.code === BUN_TOO_OLD_STARTUP_CODE} />
            </DetailRow>
          ) : null}
          {worker.identity?.lifeVest ? (
            <DetailRow term="Life vest">
              <LifeVestStatus lifeVest={worker.identity.lifeVest} now={now} />
            </DetailRow>
          ) : null}
          {worker.identity?.names ? (
            <DetailRow term="Paths">
              <ClientNamesDetail names={worker.identity.names} kind="worker" platform={hostInfoString(worker.hostInfo, "platform")} />
            </DetailRow>
          ) : null}
          {worker.lastSeenAt && liveness !== "connected" ? <DetailRow term="Last seen">{formatDateTime(worker.lastSeenAt)}</DetailRow> : null}
        </dl>
        <WorkerMessages worker={worker} now={now} />
        <WorkerActivity worker={worker} statusLabel={status.label} />
        {updateRequired ? (
          <ClientUpdateRequired
            kind="worker"
            compatibility={updateRequired}
            installCommand={manualUpdateShown ? null : worker.manualCliUpdateCommand}
            npx={npx}
          />
        ) : null}
        {manualUpdateShown ? (
          <div className="space-y-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-3">
            <p className="text-xs text-muted-foreground">
              {npx
                ? `This worker runs from npx. To update it, install the CLIs on its machine with this command, then stop it and start it with its reconnect command.`
                : "Update once manually, then reconnect this worker to enable one-click updates."}
            </p>
            <CopyCommand command={worker.manualCliUpdateCommand} label={npx ? "install command" : "manual CLI update command"} className="bg-background/70" />
          </div>
        ) : npx && !updateRequired ? (
          // Its reconnect command starts the installed CLI, which it may not have yet.
          <div className="space-y-2 rounded-md border p-3">
            <p className="text-xs text-muted-foreground">
              This worker runs from npx. Its reconnect command starts the installed one: install the CLIs on its machine first with this command.
            </p>
            <CopyCommand command={worker.manualCliUpdateCommand} label="install command" className="bg-background/70" />
          </div>
        ) : null}
        {cliUpdateStartError || cliUpdate.message || cliUpdate.stalledMessage ? (
          <div className="space-y-1 text-xs text-muted-foreground">
            {cliUpdateStartError ? <p role="alert" className="text-destructive">{cliUpdateStartError}</p> : null}
            <WorkerCliUpdateStatus view={cliUpdate} />
          </div>
        ) : null}
        {workspaceOperation || syncStartError ? (
          <div className="space-y-1">
            {syncStartError ? <p role="alert" className="text-xs text-destructive">{syncStartError}</p> : null}
            <WorkerWorkspaceOperationStatus operation={workspaceOperation} />
          </div>
        ) : null}
        <MoreDetails summary="Version details">
          <div className="min-w-0 space-y-1 text-xs">
            <p className="flex min-w-0">
              <CliVersion name={names.worker} version={worker.runningWorkerVersion ?? "unknown"} target={worker.workerUpdateAvailable ? worker.targetWorkerVersion : null} />
            </p>
            <p className="flex min-w-0">
              <CliVersion name={names.cli} version={worker.installedR5dctlVersion ?? "missing"} target={worker.r5dctlUpdateAvailable ? worker.targetR5dctlVersion : null} />
            </p>
            <KeeperVersion keeper={worker.identity?.keeper} />
            <WorkerShellLine shell={worker.identity?.shell} />
            {npx ? <p>Started with npx{worker.identity?.launch?.registry ? ` from ${worker.identity.launch.registry}` : ""}</p> : null}
            <LastUpdateLine update={worker.lastUpdate} now={now} />
            {worker.autoUpdate?.enabled ? (
              worker.drain ? null : <p>{automaticUpdateMessage(worker.autoUpdate.state, "worker")}</p>
            ) : worker.autoUpdate ? (
              <p>Automatic updates off</p>
            ) : null}
          </div>
        </MoreDetails>
      </div>
    </ResponsiveSheet>
  );
}
