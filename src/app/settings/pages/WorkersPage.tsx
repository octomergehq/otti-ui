/**
 * `/settings/workers`: the default worker, one compact row per worker
 * with its actions in a ⋯ menu, its settings behind a cog (the worker menu's
 * machine settings dialog) and its details in a sheet, and the commands
 * agents run on them. Only this page polls workers (2 s), processes (3 s) and
 * worker operations. **Add worker or remote** opens the worker menu's dialog
 * (AddWorker.tsx), the one place that walks someone through connecting a
 * machine, with its sign-in paired with the dialog. Enrollment tokens
 * connect a server or container with no sign-in there: one-time, for
 * one worker label, shown once; the dialog's "Use an enrollment token" leads
 * down to them.
 *
 * The menu's last action, **Shut down or remove…** (**Remove…** once it is
 * offline), opens the form the danger zone of its settings opens
 * (worker-remove-dialog.tsx): shut the worker or remote down, so it stays
 * listed, or remove it from your account, with what happens to its files and
 * its sign-in. A removal or shutdown that goes on shows under its row with its
 * message, and a removal that paused (the worker has changes it couldn't
 * publish) or one that failed lately says so; each opens the dialog again.
 */
import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { Copy, Download, Info, Loader2, Monitor, Plus, Power, RefreshCw, Settings, Trash2 } from "lucide-react";
import { queryClient } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { RemediationChatLink, remediationCauseText, useWorkspaceRemediations, type ActiveWorkspaceRemediation } from "@/app/workspace-remediation";
import { remediationNeedsYouText } from "../../../../shared/workspace-remediation";
import { DefaultWorkerSetting } from "@/app/components/DefaultWorkerSetting";
import { WorkerRefusals } from "@/app/components/WorkerRefusals";
import {
  describeCliUpdate,
  isActiveWorkerOperation,
  useStartWorkerCliUpdate,
  useStartWorkerSync,
  useWorkerOperations,
  WORKER_OPERATIONS_QUERY_KEY,
  workerOperationTitle,
} from "@/app/components/worker-operations";
import { machineReadNow, observedLiveness } from "../../../../shared/external-freshness";
import {
  CompactList,
  ErrorState,
  ListRow,
  LoadingState,
  RowMenu,
  SettingsPage,
  SettingsSection,
  StatusBadge,
  TOUCH_BUTTON,
  useConfirm,
  type RowMenuItem,
} from "../settings-ui";
import { ConnectionText, copyWithToast, formatHostInfo, installCommandNames, RefreshButton, workerReconnectCommand } from "../machines/client-info";
import { WorkerBadges, WorkerDetailsSheet, workerLiveStatus, WorkerScreenButton, workerStatus, workerVersionSummary, type UserWorker } from "../machines/worker-parts";
import { WorkerProcesses } from "../machines/WorkerProcesses";
import { CapacitySegments } from "@/app/chat/worker-selector";
import { agentsSegment, runningAgentsOn, workerUsageSegments } from "@/app/chat/worker-capacity-text";
import { MachineSettingsDialog } from "@/app/chat/machine-settings-dialog";
import { WorkerRemovalLine, WorkerRemoveDialog } from "@/app/chat/worker-remove-dialog";
import { AddWorkerDialog } from "@/app/components/AddWorker";
import { WorkerEnrollment } from "../machines/WorkerEnrollment";

type WorkerOperations = ReturnType<typeof useWorkerOperations>;
type SyncStarter = ReturnType<typeof useStartWorkerSync>;
type CliUpdateStarter = ReturnType<typeof useStartWorkerCliUpdate>;

/** Start errors already toasted, so a row that mounts again (Show all, search) does not repeat them. */
const toastedErrors = new Map<string, string>();

/** A failed start, in a toast as well as under its row. */
function useErrorToast(error: string | null, title: string) {
  useEffect(() => {
    if (!error) {
      toastedErrors.delete(title);
      return;
    }
    if (toastedErrors.get(title) === error) return;
    toastedErrors.set(title, error);
    toast.error(title, error);
  }, [error, title]);
}

function WorkerRow({
  worker,
  now,
  operations,
  syncStart,
  cliUpdateStart,
  onSync,
  onOpen,
  open,
  onOpenChange,
  onSettings,
  onRemove,
  runningAgents,
  readOnly,
}: {
  worker: UserWorker;
  /** A team's, for a member who isn't an admin of it: its details, and nothing to change. */
  readOnly: boolean;
  /** The account's agents running on it; null while unknown. */
  runningAgents: number | null;
  now: number;
  operations: WorkerOperations;
  syncStart: SyncStarter;
  cliUpdateStart: CliUpdateStarter;
  onSync: (worker: UserWorker) => void;
  onOpen: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opens its settings: what it is for, command slots, access, and shutting it down or removing it. */
  onSettings: () => void;
  /** Opens its Shut down or remove form, or the removal or shutdown that goes on or paused. */
  onRemove: () => void;
}) {
  // The remediation that repairs its copy of the workspace, which synchronizes nothing until that is done.
  const repair = useWorkspaceRemediations().ofWorker(worker.label);
  // Liveness is evaluated at read time and aged at the estimated server clock.
  const liveness = observedLiveness(worker, now);
  const status = workerStatus(worker, liveness, now);
  const { workspace: workspaceOperation, cliUpdate: cliUpdateOperation } = operations.forWorker(worker.label);
  const workspaceOperationActive = workspaceOperation ? isActiveWorkerOperation(workspaceOperation) : false;
  const syncStarting = syncStart.isStarting(worker.label);
  const syncStartError = syncStart.startError(worker.label);
  const cliUpdate = describeCliUpdate(cliUpdateOperation, { targetVersion: worker.targetWorkerVersion, updateAvailable: worker.cliUpdateAvailable });
  const cliUpdateStarting = cliUpdateStart.isStarting(worker.label);
  const cliUpdateStartError = cliUpdateStart.startError(worker.label);
  useErrorToast(syncStartError, `Could not start the workspace sync on ${worker.label}`);
  useErrorToast(cliUpdateStartError, `Could not start the CLI update on ${worker.label}`);

  // The installed CLI's start, for a worker npx started too (its details say to install first), as its settings show it.
  const reconnectCommand = workerReconnectCommand(worker);
  const canUpdateClis = worker.cliUpdateAvailable && worker.cliUpdateSupported && !worker.autoUpdate?.enabled;
  const notConnected = () => toast.error(`${worker.label} is not connected`, "Start the worker with its reconnect command, then try again.");

  const sync = () => {
    if (!worker.live) return notConnected();
    if (repair) return toast.error("Workspace sync is paused", `${worker.label} is being repaired: it synchronizes again once that is done.`);
    onSync(worker);
  };
  const updateClis = async () => {
    if (!worker.live) return notConnected();
    if (await cliUpdateStart.start(worker.label)) toast(`Updating the CLIs on ${worker.label}`);
  };

  const details: RowMenuItem = { label: "Details", icon: Info, onSelect: onOpen, separated: true };
  const menu: RowMenuItem[] = readOnly ? [details] : [
    { label: "Settings", icon: Settings, onSelect: onSettings },
    ...(worker.remote || readOnly
      ? []
      : [
          {
            label: workspaceOperation && workspaceOperationActive ? `${workerOperationTitle(workspaceOperation.kind)} in progress…` : syncStarting ? "Starting sync…" : "Sync workspace",
            icon: RefreshCw,
            disabled: workspaceOperationActive || syncStarting,
            onSelect: sync,
          },
        ]),
    ...(canUpdateClis
      ? [
          {
            label: cliUpdateStarting && !cliUpdate.blocksStart ? "Installing..." : cliUpdate.buttonLabel,
            icon: Download,
            disabled: cliUpdate.blocksStart || cliUpdateStarting,
            onSelect: () => void updateClis(),
          },
        ]
      : []),
    { label: "Copy reconnect command", icon: Copy, onSelect: () => void copyWithToast(reconnectCommand, "reconnect command") },
    details,
    { label: worker.live ? "Shut down or remove…" : "Remove…", icon: worker.live ? Power : Trash2, destructive: true, separated: true, onSelect: onRemove },
  ];

  // Errors and progress stay in view under the row the action started from.
  const liveStatus = workerLiveStatus({ worker, statusLabel: status.label, workspaceOperation, cliUpdate, syncStartError, cliUpdateStartError, now });
  // Its slots in use and the load of its host, while it is connected.
  const usage = [
    ...(runningAgents !== null && (runningAgents > 0 || liveness !== "disconnected") ? [agentsSegment(runningAgents)] : []),
    ...(liveness === "disconnected" ? [] : workerUsageSegments(worker.capacity, worker.load)),
  ];
  const startupFailed = worker.startup?.state === "failed" && worker.startupMessage ? (
    <p role="alert" className="-mt-1 line-clamp-2 text-xs text-destructive">{worker.startupMessage}</p>
  ) : null;
  // Its removal, going on, paused or failed lately.
  const removal = worker.removal && worker.removal.status !== "succeeded" ? <WorkerRemovalLine removal={worker.removal} onOpen={onRemove} /> : null;

  const sheetActions: ReactNode = readOnly ? null : (
    <>
      <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={() => void copyWithToast(reconnectCommand, "reconnect command")}>
        <Copy aria-hidden className="size-4" />
        Copy reconnect command
      </Button>
      {canUpdateClis ? (
        <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={cliUpdate.blocksStart || cliUpdateStarting} onClick={() => void updateClis()}>
          {cliUpdate.busy || cliUpdateStarting ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Download aria-hidden className="size-4" />}
          {cliUpdateStarting && !cliUpdate.blocksStart ? "Installing..." : cliUpdate.buttonLabel}
        </Button>
      ) : null}
      {worker.remote ? null : (
        <Button
          type="button"
          variant="outline"
          className={TOUCH_BUTTON}
          disabled={workspaceOperationActive || syncStarting}
          title={repair ? `${worker.label} is being repaired: it synchronizes again once that is done` : "Publish this worker's changes and take in the other workers' now"}
          onClick={sync}
        >
          {workspaceOperationActive || syncStarting ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <RefreshCw aria-hidden className="size-4" />}
          Sync workspace
        </Button>
      )}
    </>
  );

  return (
    <>
      <ListRow
        title={worker.label}
        openLabel={`Details of ${worker.label}`}
        onOpen={onOpen}
        badges={
          <>
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
            <WorkerBadges worker={worker} />
          </>
        }
        subtitle={
          <>
            <span className="block truncate">{formatHostInfo(worker.hostInfo)}</span>
            <span className="block truncate">
              {/* Connection first: on a phone the line truncates, and the badges repeat the version's tail. */}
              <ConnectionText liveness={liveness} lastSeenAt={worker.lastSeenAt} now={now} /> · {workerVersionSummary(worker)}
            </span>
            {usage.length ? (
              <span className="block truncate">
                <CapacitySegments segments={usage} />
              </span>
            ) : null}
          </>
        }
        menu={<RowMenu label={`Actions for ${worker.label}`} items={menu} />}
        trailing={
          <>
            {readOnly ? null : <WorkerScreenButton worker={worker} />}
            {readOnly ? null : <Button type="button" variant="ghost" size="icon" className="size-9 text-muted-foreground hover:text-foreground" aria-label={`Settings of ${worker.label}`} title={`Settings of ${worker.label}`} onClick={onSettings}>
              <Settings aria-hidden className="size-4" />
            </Button>}
          </>
        }
      >
        {liveStatus || startupFailed || removal || repair || (worker.live && worker.refusals?.length) ? (
          <div className="space-y-2">
            {removal}
            {repair ? <WorkerRepairLine worker={worker} repair={repair} /> : null}
            <WorkerRefusals worker={worker} limit={3} onMore={onOpen} />
            {startupFailed}
            {liveStatus}
          </div>
        ) : null}
      </ListRow>
      <WorkerDetailsSheet
        worker={worker}
        open={open}
        onOpenChange={onOpenChange}
        onSettings={readOnly ? undefined : () => {
          onOpenChange(false);
          onSettings();
        }}
        liveness={liveness}
        now={now}
        workspaceOperation={workspaceOperation}
        cliUpdate={cliUpdate}
        syncStartError={syncStartError}
        cliUpdateStartError={cliUpdateStartError}
        actions={sheetActions}
      />
    </>
  );
}

/** A worker being repaired, under its row: why, what waits for it, and the chat that repairs it; or, while no agent
 * works on that, that it needs you. One that is away keeps its repair waiting, which removing it ends. */
function WorkerRepairLine({ worker, repair }: { worker: UserWorker; repair: ActiveWorkspaceRemediation }) {
  return (
    <p role="status" className="-mt-1 text-xs text-amber-700 [overflow-wrap:anywhere] dark:text-amber-400">
      {!worker.live
        ? "Its repair waits until it reconnects, and so do the chats on it. If it won't come back, remove it, which ends the repair."
        : repair.needsUser
          ? `${remediationNeedsYouText(worker.label, repair.needsUser)} The chats on ${worker.label} wait until it is done.`
          : `Being repaired: ${remediationCauseText(repair)}. The chats on it wait and continue by themselves once that is done.`}{" "}
      <RemediationChatLink remediation={repair} />
    </p>
  );
}

/** No worker yet: what one is for, and the dialog that connects one (as the worker menu's empty state offers it). */
function NoWorkers({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-lg border border-dashed px-4 py-6 text-center">
      <div aria-hidden className="mb-1.5 grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground">
        <Monitor className="size-[22px]" />
      </div>
      <p className="text-sm font-semibold">No workers yet</p>
      <p className="max-w-md text-sm text-muted-foreground">Agents run commands and keep your workspace on machines you connect: your laptop, a server or a VM.</p>
      <Button type="button" className={cn(TOUCH_BUTTON, "mt-2")} onClick={onAdd}>
        <Plus aria-hidden className="size-4" />
        Add worker or remote
      </Button>
    </div>
  );
}

/** The dialog's "Use an enrollment token", once it has closed: the section below, with its label field to type in. */
function showEnrollmentTokens() {
  const section = document.getElementById("enrollment");
  if (!section) return;
  section.scrollIntoView({ block: "start" });
  section.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus({ preventScroll: true });
}

/** The workers and remotes of the account around this: its own payload, its workers with those connected first, and the
 * server's clock. Everything that reads them on a page shares the one query. */
export function useWorkersList() {
  const { api, key } = useAccount();
  const query = api.getUserWorkers.useQuery({ queryKey: key(["getUserWorkers"]), queryData: {}, refetchInterval: 2000 });
  const payload = query.data?.status === 200 ? query.data.payload : null;
  const workers = useMemo(
    () => [...(payload?.workers ?? [])].sort((first, second) => Number(second.live) - Number(first.live) || first.label.localeCompare(second.label)),
    [payload],
  );
  return {
    query,
    payload,
    workers,
    error: query.error ? apiErrorMessage(query.error, "Failed to load workers") : null,
    // Ages use the estimated server clock, as of the last read; the page re-renders with every poll.
    now: machineReadNow(payload?.serverTime, query),
  };
}

/**
 * The account's workers and remotes, one row each, with their settings, details, synchronization, updates and removal.
 * A team's are the same (`useAccount`), which only its admins change. `add` connects one: the button over the list, and in
 * its place while there is none (`empty`).
 */
export function WorkersSection({ title, description, docs, add, empty, note }: Pick<ComponentProps<typeof SettingsSection>, "title" | "description" | "docs"> & { add: ReactNode; empty: ReactNode; note?: ReactNode }) {
  const { api, team } = useAccount();
  const readOnly = !!team && team.role !== "admin";
  const { query: workersQuery, workers, error: workersError, now } = useWorkersList();
  // The account's agents per worker. A team's chats run as their members' agents.
  const agentCapacityQuery = api.getAgentCapacity.useQuery({ queryKey: ["getAgentCapacity"], queryData: {}, refetchInterval: 5000, enabled: !team });
  const agentCapacity = !team && agentCapacityQuery.data?.status === 200 ? agentCapacityQuery.data.payload : null;
  // Worker sync and CLI updates are durable server operations; only the
  // start request's own errors are local.
  const operations = useWorkerOperations(true);
  const syncStart = useStartWorkerSync();
  const cliUpdateStart = useStartWorkerCliUpdate();
  const { confirm, dialog } = useConfirm();
  const [openLabel, setOpenLabel] = useState<string | null>(null);
  const [settingsLabel, setSettingsLabel] = useState<string | null>(null);
  const [removeLabel, setRemoveLabel] = useState<string | null>(null);
  // No worker yet: the list's place says so and offers to connect one, which the section's actions then don't repeat.
  const noWorkers = !workersError && !workersQuery.isLoading && workers.length === 0;

  const handleSync = async (worker: UserWorker) => {
    // A second request while the start is in flight or the sync runs joins nothing new.
    if (syncStart.isBlocked(worker.label)) return;
    const others = team ? "the other workers" : "your other workers";
    const confirmed = await confirm({
      title: `Sync the workspace on ${worker.label}?`,
      description: (
        <p>
          This publishes the changes {worker.label} holds now, and takes in those of {others}. If another worker changed the same lines, the
          chats on {worker.label} pause while an agent there reconciles both versions; {others} go on as usual.
        </p>
      ),
      confirmLabel: "Sync workspace",
    });
    if (!confirmed) return;
    // Right after its start a worker synchronizes nothing yet: the sync waits for that.
    const waits = worker.notSyncingYet && !worker.notSyncingYet.branches;
    if (await syncStart.start(worker.label)) toast(waits ? `The sync starts once ${worker.label} is ready for it` : `Syncing the workspace on ${worker.label}`);
  };

  return (
    <>
      {dialog}
      <MachineSettingsDialog
        label={settingsLabel}
        from="settings"
        onOpenChange={(next) => {
          if (!next) setSettingsLabel(null);
        }}
      />
      <WorkerRemoveDialog
        label={removeLabel}
        onOpenChange={(next) => {
          if (!next) setRemoveLabel(null);
        }}
        // A removed machine's details and settings have nothing left to show.
        onRemoved={(removed) => {
          setOpenLabel((current) => (current === removed ? null : current));
          setSettingsLabel((current) => (current === removed ? null : current));
        }}
      />
      <SettingsSection
        id="workers"
        title={title}
        description={description}
        docs={docs}
        actions={
          <>
            {team ? null : (
              <RefreshButton
                label="Refresh workers"
                onRefresh={() => Promise.all([workersQuery.refetch(), queryClient.invalidateQueries({ queryKey: [...WORKER_OPERATIONS_QUERY_KEY] })])}
              />
            )}
            {noWorkers ? null : add}
          </>
        }
      >
        {workersError ? (
          <ErrorState message={workersError} onRetry={() => void workersQuery.refetch()} />
        ) : workersQuery.isLoading ? (
          <LoadingState label="Loading workers…" />
        ) : noWorkers ? (
          empty
        ) : (
          <CompactList
            items={workers}
            label="Workers"
            getKey={(worker) => worker.id}
            search={{ placeholder: "Search workers", text: (worker) => `${worker.label} ${worker.description ?? ""} ${formatHostInfo(worker.hostInfo)}` }}
            renderItem={(worker) => (
              <WorkerRow
                worker={worker}
                now={now}
                operations={operations}
                syncStart={syncStart}
                cliUpdateStart={cliUpdateStart}
                onSync={(target) => void handleSync(target)}
                onOpen={() => setOpenLabel(worker.label)}
                open={openLabel === worker.label}
                onOpenChange={(open) => setOpenLabel(open ? worker.label : null)}
                onSettings={() => setSettingsLabel(worker.label)}
                onRemove={() => setRemoveLabel(worker.label)}
                runningAgents={agentCapacity ? runningAgentsOn(agentCapacity, worker.label) : null}
                readOnly={readOnly}
              />
            )}
          />
        )}
        {operations.error ? <p className="text-xs text-destructive">{operations.error}</p> : null}
        {note}
      </SettingsSection>
    </>
  );
}

export function WorkersPage() {
  const { query: workersQuery, payload, workers, error: workersError } = useWorkersList();
  const [adding, setAdding] = useState(false);
  // The commands this environment's install gives a machine: Octomerge's front doors when its release has them.
  const installNames = installCommandNames(payload);
  // The worker menu's Add dialog links to #enrollment (in a new tab): scroll there once the list above it has loaded.
  const listLoaded = !workersQuery.isLoading;
  useEffect(() => {
    if (!listLoaded || typeof window === "undefined" || window.location.hash !== "#enrollment") return;
    const frame = window.requestAnimationFrame(() => document.getElementById("enrollment")?.scrollIntoView({ block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [listLoaded]);

  return (
    <SettingsPage
      title="Workers"
      description="Machines you control, where agents run commands and keep your workspace."
      docs={{ page: "get-started/add-worker" }}
    >
      <AddWorkerDialog open={adding} onOpenChange={setAdding} onEnrollment={showEnrollmentTokens} />
      <DefaultWorkerSetting workers={workers.filter((worker) => !worker.remote)} workersLoading={workersQuery.isLoading} workersError={!!workersError} />

      <WorkersSection
        title="Your workers"
        description="A worker's cog opens its settings: what it is for (agents read it when they choose one), its command slots and its access."
        docs={{ page: "get-started/add-worker", anchor: "describe-a-worker" }}
        add={
          <Button type="button" size="sm" className={TOUCH_BUTTON} onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" />
            Add worker or remote
          </Button>
        }
        empty={<NoWorkers onAdd={() => setAdding(true)} />}
        note={
          <p className="text-xs text-muted-foreground">
            Chats keep their worker. A new chat starts on your default worker, or on the only one connected; choose another in the chat's worker menu.
          </p>
        }
      />

      <SettingsSection
        id="enrollment"
        title="Enrollment tokens"
        description="Connect a server or container without signing in on it: a one-time token for one worker label, valid for an hour."
        docs={{ page: "get-started/add-worker", anchor: "enroll-a-machine-with-a-token" }}
      >
        <WorkerEnrollment
          installCommand={payload?.installCommand ?? null}
          names={installNames}
          existingWorkers={workers.map((worker) => ({ label: worker.label, remote: !!worker.remote }))}
        />
      </SettingsSection>

      <WorkerProcesses />
    </SettingsPage>
  );
}
