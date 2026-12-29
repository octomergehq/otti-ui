import { useAccount } from "@/app/account-scope";
import { rewriteAddress } from "@/app/navigation/app-history";
import { WorkerSelector } from "@/app/chat/worker-selector";
import { promptWorkers, repairStatusText, workerSelectable, type PromptWorker } from "@/app/chat/worker-selection";
import { initialShellWorker, linkedShellWorker, withoutLinkedShellWorker } from "@/project/components/shell-worker-choice";
import { FEED_BACKUP_MS } from "@/lib/feed-backup";
import { cn } from "@/lib/utils";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ShellLoading, ShellNotice } from "./ShellNotice";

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

/** The Shell page: a head that says what is out of the ordinary about its worker (`note`), beside the menu that chooses
 * it, over the terminal or what stands in its place. */
export function ShellPageFrame({ note, menu, children }: { note?: WorkerNote | null; menu?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
      <div className="flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-3 py-1">
        <div className="min-w-0">
          <p className="text-sm font-medium">Shell</p>
          {note ? (
            <p className={cn("truncate text-xs", note.warning ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")} title={note.text}>
              {note.text}
            </p>
          ) : null}
        </div>
        {menu}
      </div>
      {children}
    </div>
  );
}

/**
 * The worker a branch's Shell page uses, one of the account's that has the project: the user's own or, for a team's own
 * project, the team's. It opens a shell by itself only when
 * the choice is clear (`initialShellWorker`): the worker a link names, the
 * tab's earlier choice for the branch, or the only worker. Otherwise it waits
 * for the person to choose. Render one per branch (key it by the
 * branch): a choice never carries over to another branch.
 */
export function BranchWorkerGate({
  projectId,
  branchName,
  linkedWorker,
  onSelected,
  children,
}: {
  projectId: string;
  branchName: string;
  /** The worker the page opens on, in place of the one its address names (`?worker=`): the chat's, for the Shell
   * page that shows a chat's shell. Read once, as the page opens. */
  linkedWorker?: string;
  /** The worker chosen, first by the gate and then by the person. */
  onSelected?: (label: string) => void;
  /** The shell on the worker chosen, also while that one is away: the shell says so, and opens once it is back. */
  children: (workerLabel: string) => ReactNode;
}) {
  const storageKey = savedWorkerKey(projectId, branchName);
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  // Read once, as the page opens: a link's worker chooses for this visit.
  const [linkedLabel] = useState(() => linkedWorker ?? readLinkedWorker());
  const { api, key, team } = useAccount();
  const whose = team ? `${team.name}'s` : "your";
  const workersQuery = api.getUserWorkers.useQuery({
    queryKey: key(["getUserWorkers"]),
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

  return (
    <ShellPageFrame
      note={selectedWorker ? workerNote(selectedWorker) : null}
      menu={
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
      }
    >
      {selectedLabel ? (
        <div key={selectedLabel} className="flex min-h-0 flex-1 flex-col">
          {children(selectedLabel)}
        </div>
      ) : workersQuery.isPending || initialLabel !== null ? (
        <ShellLoading />
      ) : (
        <div className="relative min-h-0 flex-1">
          <ShellNotice
            status={
              !loaded
                ? { tone: "problem", title: `Couldn't load ${whose} workers`, action: "retry" }
                : choiceNeeded
                  ? { tone: "choose", title: "Choose a worker in the menu above" }
                  : { tone: "away", title: workers.length ? `None of ${whose} workers is connected` : team ? `${team.name} has no workers yet` : "You have no workers yet", action: "settings" }
            }
            onAction={() => void workersQuery.refetch()}
          />
        </div>
      )}
    </ShellPageFrame>
  );
}

type WorkerNote = { text: string; warning?: boolean };

/** What the page's head says of the worker, whose name the menu beside it shows: only what makes it not simply ready. What
 * keeps a shell from it (it doesn't respond, it is away, it needs an update) the Shell says itself. */
function workerNote(worker: PromptWorker): WorkerNote | null {
  // One being repaired opens shells as usual, but synchronizes no file meanwhile.
  if (worker.live && worker.remediation) return { text: `${repairStatusText(worker.remediation)}: files changed there synchronize once that is done`, warning: true };
  // A restricted remote's shells get none of your credentials: said first, so a narrow line keeps it.
  if (worker.restricted) return { text: "None of your credentials and no checkout of this branch: the shell starts in the remote's working directory" };
  if (worker.remote) return { text: "No checkout of this branch: the shell starts in the remote's working directory" };
  return null;
}
