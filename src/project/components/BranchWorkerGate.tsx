import { api } from "@/api/client";
import { rewriteAddress } from "@/app/navigation/app-history";
import { WorkerSelector } from "@/app/chat/worker-selector";
import { notTakingWorkWorkerNotice, promptWorkers, staleWorkerNotice, updateRequiredWorkerNotice, workerSelectable, workerStatusText, type PromptWorker } from "@/app/chat/worker-selection";
import { initialShellWorker, linkedShellWorker, withoutLinkedShellWorker } from "@/project/components/shell-worker-choice";
import { FEED_BACKUP_MS } from "@/lib/feed-backup";
import { cn } from "@/lib/utils";
import { Loader2, Monitor } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/** The worker this browser tab's Shell page last used for a branch. A reload,
 * including the one a new release of r5d triggers, and leaving the
 * Shell page and coming back return to it, so the page reattaches to the shell
 * it runs there: a shell no page is attached to is hung up after 10 minutes.
 * Without it, a person with several workers would be asked again. */
const savedWorkerKey = (projectId: string, branchName: string) => `r5d:shell-worker:${projectId}:${branchName}`;
function readSavedWorker(key: string): string | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function saveWorker(key: string, label: string) {
  try {
    sessionStorage.setItem(key, label);
  } catch {
    /* A tab without storage only forgets its choice. */
  }
}

/** The worker the page's address names. */
function readLinkedWorker(): string | null {
  return typeof window === "undefined" ? null : linkedShellWorker(window.location.search);
}

/** Once the tab holds the choice, the address stops naming a worker: a reload
 * then returns to the tab's latest choice, not to the link's. */
function forgetLinkedWorker() {
  if (typeof window === "undefined") return;
  const href = withoutLinkedShellWorker(window.location.href);
  if (href !== null) rewriteAddress(href);
}

/**
 * The worker a branch's Shell page uses. It opens a shell by itself only when
 * the choice is clear (`initialShellWorker`): the worker a link names, the
 * tab's earlier choice for the branch, or the only worker. Otherwise it waits
 * for the person to choose. Render one per branch (key it by the
 * branch): a choice never carries over to another branch.
 */
export function BranchWorkerGate({
  feature,
  projectId,
  branchName,
  linkedWorker,
  onSelected,
  children,
}: {
  feature: "Shell";
  projectId: string;
  branchName: string;
  /** The worker the page opens on, in place of the one its address names (`?worker=`): the chat's, for the Shell
   * page that shows a chat's shell. Read once, as the page opens. */
  linkedWorker?: string;
  /** The worker chosen, first by the gate and then by the person. */
  onSelected?: (label: string) => void;
  /** `remote`: the selected machine is a remote, with no checkout of the branch.
   * `restricted`: a remote that signed in without Full access, whose shells get none of your credentials.
   * `awaySince`: when it last checked in, while it is away; null while it is connected. */
  children: (workerLabel: string, remote: boolean, restricted: boolean, awaySince: number | null) => ReactNode;
}) {
  const storageKey = savedWorkerKey(projectId, branchName);
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  // Read once, as the page opens: a link's worker chooses for this visit.
  const [linkedLabel] = useState(() => linkedWorker ?? readLinkedWorker());
  const workersQuery = api.getUserWorkers.useQuery({
    queryKey: ["getUserWorkers"],
    queryData: {},
    refetchInterval: FEED_BACKUP_MS,
  });
  const loaded = workersQuery.data?.status === 200;
  const workers: PromptWorker[] =
    workersQuery.data?.status === 200 ? promptWorkers(workersQuery.data.payload, workersQuery, { remotes: true }) : [];
  const savedLabel = useMemo(() => readSavedWorker(storageKey), [storageKey]);
  const onSelectedRef = useRef(onSelected);
  onSelectedRef.current = onSelected;
  const initialLabel = loaded ? initialShellWorker(workers, { linked: linkedLabel, saved: savedLabel }) : null;
  // Several workers and no clear choice: the person picks one before any shell opens.
  const choiceNeeded = loaded && selectedLabel === null && initialLabel === null && workers.some(workerSelectable);

  useEffect(() => {
    // Only establish an initial choice; never move an existing shell to another host.
    if (initialLabel !== null) setSelectedLabel((current) => current ?? initialLabel);
  }, [initialLabel]);
  useEffect(() => {
    if (selectedLabel === null) return;
    saveWorker(storageKey, selectedLabel);
    forgetLinkedWorker();
    onSelectedRef.current?.(selectedLabel);
  }, [storageKey, selectedLabel]);

  const selectedWorker = workers.find((worker) => worker.label === selectedLabel);
  const ready = selectedWorker?.live === true;
  // What was shown stays while its worker is away, for an update or a lost connection: a shell waits for its worker by
  // itself, with its screen, what is typed meanwhile and the focus. Only a worker that was removed takes it along.
  const shownRef = useRef<{ label: string; remote: boolean; restricted: boolean } | null>(null);
  if (ready) shownRef.current = { label: selectedWorker.label, remote: selectedWorker.remote === true, restricted: selectedWorker.restricted === true };
  const shown = shownRef.current?.label === selectedLabel && (selectedWorker || !loaded) ? shownRef.current : null;
  const awayNotice = shown && selectedWorker && !ready ? `${shown.label} is disconnected${selectedWorker.lastSeen ? `, ${selectedWorker.lastSeen}` : ""}` : null;
  const awaySinceRef = useRef<number | null>(null);
  awaySinceRef.current = awayNotice ? awaySinceRef.current ?? Date.now() - (selectedWorker?.silentMs ?? 0) : null;
  // A stale worker stays usable; the gate says when it was last seen. One
  // below the server's declared minimum keeps its running shells, but opens
  // no new one until it updates.
  const updateNotice = ready ? updateRequiredWorkerNotice(selectedWorker) : null;
  // One that is connected but takes no work (its keeper doesn't answer) refuses new shells meanwhile.
  const stalledNotice = ready && !updateNotice ? notTakingWorkWorkerNotice(selectedWorker) : null;
  const staleNotice = ready ? updateNotice ?? stalledNotice ?? staleWorkerNotice(selectedWorker) : null;
  // One being repaired opens shells as usual, but synchronizes no file meanwhile.
  const repairNotice = ready && !staleNotice && selectedWorker.remediation ? `Using ${selectedWorker.label} · ${workerStatusText(selectedWorker).toLowerCase()}: files changed there synchronize once that is done` : null;
  // A restricted remote's shells get none of your credentials: said first, so a narrow line keeps it.
  const remoteNotice = ready && selectedWorker.remote
    ? selectedWorker.restricted
      ? `Using restricted remote ${selectedWorker.label} · none of your credentials and no checkout of this branch; the shell starts in its working directory`
      : `Using remote ${selectedWorker.label} · no checkout of this branch; the shell starts in its working directory`
    : null;

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-3 py-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">{feature}</p>
          <p className={updateNotice || stalledNotice ? "truncate text-xs text-destructive" : staleNotice || repairNotice || awayNotice ? "truncate text-xs text-amber-700 dark:text-amber-400" : "truncate text-xs text-muted-foreground"} title={staleNotice ?? repairNotice ?? remoteNotice ?? awayNotice ?? undefined}>
            {ready
              ? updateNotice
                ? `Using ${selectedWorker.label} · update required: new shells are refused until it updates`
                : stalledNotice && selectedWorker.notTakingWork
                ? `Using ${selectedWorker.label} · not taking work (${selectedWorker.notTakingWork.reasonText}): new shells are refused until it takes work again`
                : staleNotice
                ? `Using ${selectedWorker.label} · not responding, ${selectedWorker.lastSeen ?? "last seen unknown"}`
                : repairNotice ?? remoteNotice ?? `Using ${selectedWorker.label}`
              : shown
                ? awayNotice ?? `Using ${shown.label}`
                : `Select a connected worker to use ${feature.toLowerCase()}.`}
          </p>
        </div>
        <WorkerSelector
          workers={workers}
          selectedLabel={selectedLabel}
          disabled={workersQuery.isPending}
          loading={workersQuery.isPending}
          onSelect={setSelectedLabel}
          side="bottom"
          className={cn("max-w-56 border border-border bg-muted/30", choiceNeeded && "border-primary text-foreground")}
          // A shell takes one of the worker's terminal slots, not a command slot.
          slots="terminals"
          // The Shell page opens shells on remotes too.
          remotes
          useLabel="Use for the shell"
        />
      </div>

      {shown ? (
        <div key={shown.label} className="flex min-h-0 flex-1 flex-col">
          {children(shown.label, shown.remote, shown.restricted, awaySinceRef.current)}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-muted/5 px-6 text-center">
          <div className="max-w-md space-y-2 text-sm text-muted-foreground">
            {workersQuery.isPending ? (
              <Loader2 className="mx-auto size-5 animate-spin" aria-label="Loading workers" />
            ) : (
              <Monitor className="mx-auto size-6" aria-hidden="true" />
            )}
            <p role={workersQuery.isError ? "alert" : "status"}>
              {workersQuery.isPending
                ? "Loading workers..."
                : workersQuery.isError
                  ? "Workers could not be loaded. Retry when worker status is available."
                  : selectedLabel
                    ? `Worker '${selectedLabel}' is disconnected${selectedWorker?.lastSeen ? ` (${selectedWorker.lastSeen})` : ""}. Select a connected worker to continue.`
                    : workers.length === 0
                      ? "No workers are connected. Open Settings to connect one."
                      : choiceNeeded
                        ? `Choose the worker for this ${feature.toLowerCase()} in the menu above.`
                        : initialLabel !== null
                          ? "Connecting to a worker..."
                          : "No workers are ready. Connect one or wait for a worker to become ready."}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
