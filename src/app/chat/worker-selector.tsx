/**
 * The worker menu: every place that chooses where a prompt or a shell runs
 * (the composer, a message's editor, the answer to an agent's request, Resume,
 * the Shell page) shows the account's workers in it, and its remotes below
 * them. The menu's state, its rows and its dialogs are `useWorkerMenu`'s:
 * `WorkerSelector` shows them in a menu of its own, and the composer's
 * worker-and-browser chip, which in a narrow composer opens one menu for both,
 * as a section of that menu (worker-browser-selector.tsx).
 *
 * Inside the desktop app, this computer comes first, in a section of its own: its worker has a row there whether it runs
 * or not, with Start or Stop, and so has its remote (src/app/desktop/menus/this-computers-worker.tsx).
 *
 * Rows you can pick come first, then being repaired, not responding, not
 * taking work, starting, update required and disconnected (worker-row.tsx says
 * how each shows). Where a choice moves a chat (`movesFrom`), a worker being
 * repaired can't be picked: the server moves no chat there until that is done.
 * Above them, only near a limit, an amber notice says that a new agent would wait (there
 * is no header otherwise). Remotes get a section of their own
 * under the workers: where a chat picks its worker they are only shown, since
 * agents reach them by naming them but a chat can't run on one, and the
 * section starts folded into one line, which the menu remembers per device;
 * on the Shell page (`remotes`), which opens shells on them, they are picked
 * like workers and the section starts open. An info button beside the first
 * "Remote" of the menu says what a worker is and what a remote is. Every row has a cog that opens
 * the machine's settings (machine-settings-dialog.tsx), and in a branch's chat
 * (`shellBranch`) a row that can run a shell links to the branch's Shell page
 * on it, remotes included. Below them, "Add
 * worker or remote" opens the dialog with the commands to run on a machine
 * (AddWorker.tsx, which Settings → Workers opens too), and the cog opens
 * Settings → Workers; with no machine at all, the menu says so and offers
 * the dialog. Like the model
 * picker, the menu stays in view wherever its chip is (popover-room.ts): its
 * rows give way first when the room on its side is short.
 */
import { Fragment, useCallback, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Loader2, Monitor, Server, TriangleAlert, type LucideIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TooltipProvider } from "@/components/ui/tooltip";
import { api } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { MachineMenuEmpty, MachineMenuFooter, TeamWorkersMenuLink, type MachineMenuLayout } from "@/app/components/connect-machine/MachineMenu";
import type { PromptWorker } from "./worker-selection";
import { promptWorkers, refusedText, workerMoveRefusal, workerSelectable, workerStatusText } from "./worker-selection";
import { agentCapacitySummary, freeSlots, freeSlotsText, runningAgentsOn, type AgentCapacitySummary, type CapacitySegment, type SlotKind } from "./worker-capacity-text";
import { compareWorkerRows, MachineScreenLink, MachineSettingsButton, MachineShellLink, WorkerOrRemoteInfo, WorkerRow, workerRowState, type OwnRow, type ShellBranch, type WorkerRowState } from "./worker-row";
import { AddWorkerDialog } from "@/app/components/AddWorker";
import { MachineSettingsDialog } from "./machine-settings-dialog";
import { usePopoverRoom } from "./popover-room";
import { inDesktop } from "@/app/desktop/bridge";
import { stopClient } from "@/app/desktop/clients";
import { MACOS_VM_NOTE, MacosVmMenuLine, offersVmStart, rowVm, rowVmStatus, StartVmButton, useMenuMacosVms } from "@/app/desktop/menus/macos-vm";
import { THIS_COMPUTER_NOTE, useThisComputer, WindowsWorkerLink } from "@/app/desktop/menus/this-computer";
import { othersThan, outsideNote, ownRowOf, ownWorkerRow, shownOwn, ThisComputerSection, useOwnStop, useOwnWorkers, type OwnKind } from "@/app/desktop/menus/this-computers-worker";

/** The parts of a capacity line joined by " · ", as Settings → Workers
 * shows them. A part never breaks, so a line too narrow for all of them wraps
 * between parts. */
export function CapacitySegments({ segments }: { segments: CapacitySegment[] }) {
  return (
    <>
      {segments.map((segment, index) => (
        <Fragment key={segment.key}>
          {index > 0 ? " · " : null}
          <span className={cn("whitespace-nowrap", segment.warn && "text-amber-700 dark:text-amber-400")}>{segment.text}</span>
        </Fragment>
      ))}
    </>
  );
}

/** At or near a limit of agents running at once: the account's own or
 * this server's. A new agent would wait, or soon will. */
function AgentLimitNotice({ summary }: { summary: AgentCapacitySummary }) {
  return (
    <div role="status" title={summary.details} className="mb-1 flex items-start gap-2 rounded-md bg-amber-500/10 px-2.5 py-[7px] text-[11px] leading-[15px] text-amber-700 dark:text-amber-400">
      <TriangleAlert aria-hidden className="mt-px size-[13px] shrink-0" />
      <p className="min-w-0">
        <b className="font-semibold">{summary.text}.</b> {summary.state}
        <span className="sr-only"> {summary.details}</span>
      </p>
    </div>
  );
}

/** Whether the remotes section is open, remembered on this device: where a
 * chat picks its worker (closed until opened) apart from the Shell page (open
 * until closed). */
function useRemotesOpen(shell: boolean): [boolean, (open: boolean) => void] {
  const key = shell ? "r5d:shell-menu-remotes" : "r5d:worker-menu-remotes";
  const [open, setOpenState] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored === "open" ? true : stored === "closed" ? false : shell;
    } catch {
      return shell;
    }
  });
  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next);
      try {
        localStorage.setItem(key, next ? "open" : "closed");
      } catch {
        /* Storage may be unavailable. */
      }
    },
    [key],
  );
  return [open, setOpen];
}

const SUMMARY_DOT: Record<WorkerRowState, string> = {
  ready: "bg-emerald-500",
  attention: "bg-amber-500",
  repair: "bg-amber-500",
  stale: "bg-amber-500",
  stalled: "bg-destructive",
  update: "bg-destructive",
  starting: "bg-muted-foreground/45",
  offline: "bg-muted-foreground/45",
};

/** Covers its line, which opens or folds the remotes wherever it is clicked but on the info button, which stands above it. */
const REMOTES_TOGGLE = "absolute inset-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50";

/** The folded remotes: one line with a dot per remote and how many are connected. `info`: it says what a remote is. */
function RemotesFolded({ remotes, info, onOpen }: { remotes: PromptWorker[]; info: boolean; onOpen: () => void }) {
  const connected = remotes.filter((remote) => remote.live).length;
  const offline = remotes.length - connected;
  const summary = [connected ? `${connected} connected` : null, offline ? `${offline} offline` : null].filter(Boolean).join(" · ");
  return (
    <div className="relative flex w-full min-w-0 items-center gap-2 rounded-md px-2.5 py-2 transition-colors hover:bg-muted/50">
      <button type="button" aria-expanded={false} aria-label={`Remotes: ${summary}`} onClick={onOpen} className={REMOTES_TOGGLE} />
      <Server aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="flex items-center gap-0.5 text-[12.5px] font-medium">
        Remotes
        {info ? <WorkerOrRemoteInfo className="relative" /> : null}
      </span>
      <span aria-hidden className="flex shrink-0 items-center gap-[3px]">
        {remotes.slice(0, 6).map((remote) => (
          <span key={remote.id} className={cn("size-1.5 rounded-full", SUMMARY_DOT[workerRowState(remote)])} />
        ))}
      </span>
      <span className="min-w-0 truncate text-[11px] text-muted-foreground">{summary}</span>
      <ChevronRight aria-hidden className="ml-auto size-3.5 shrink-0 text-muted-foreground" />
    </div>
  );
}

/** The open remotes' heading: what a remote is (`info`), what else there is to know of them here, and the fold (none while
 * it must stay open). */
function RemotesHeading({ info, hint, onFold }: { info: boolean; hint?: string; onFold: (() => void) | null }) {
  return (
    <h3 className={cn("relative flex w-full min-w-0 items-center gap-1 rounded-md px-2.5 pb-1 pt-2", onFold && "transition-colors hover:bg-muted/50")}>
      {onFold ? <button type="button" aria-expanded aria-label="Remotes" onClick={onFold} className={REMOTES_TOGGLE} /> : null}
      <Server aria-hidden className="size-3 shrink-0 text-muted-foreground" />
      <span aria-hidden={!!onFold} className="text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
        Remotes
      </span>
      {info ? <WorkerOrRemoteInfo className="relative" /> : null}
      {hint ? <span className="min-w-0 truncate text-[10.5px] text-muted-foreground">· {hint}</span> : null}
      {onFold ? <ChevronDown aria-hidden className="ml-auto size-3.5 shrink-0 text-muted-foreground" /> : null}
    </h3>
  );
}

/** How agents use a remote from a chat, where the menu only shows it. */
function remoteNote(label: string): ReactNode {
  return (
    <>
      Agents in this chat run commands and file tools here by naming it (<code className="font-mono">worker: {label}</code>). It holds no workspace, so a chat can't run on it.
    </>
  );
}

/** What a worker menu lists and what choosing a row does. */
export interface WorkerMenuOptions {
  workers: PromptWorker[];
  selectedLabel: string | null;
  loading: boolean;
  onSelect: (label: string) => void;
  /** The slots each worker shows: agent commands where a conversation
   * picks its worker, terminals on the Shell page. Only a menu of command
   * slots says when a new agent would wait. */
  slots?: SlotKind;
  /** Whether this menu can choose remotes, which `workers` then holds:
   * the Shell page's. Elsewhere the menu reads the remotes itself and only
   * shows them. The Add dialog offers to use a remote it connected only here. */
  remotes?: boolean;
  /** The Add dialog's button that chooses the machine it connected, such as
   * "Use for this reply"; "Use in this chat" by default. */
  useLabel?: string;
  /** The branch whose Shell page the rows open on their machine. None in a
   * workspace chat, which has no branch, and on the Shell page itself. */
  shellBranch?: ShellBranch | null;
  /** Where a choice moves a chat that exists: the worker the chat is on (null
   * while it has none). Absent where a choice moves nothing: New Chat, prompt
   * access and the Shell page. */
  movesFrom?: string | null;
}

/** Whether the chip can be used, and why not. */
export interface WorkerMenuLock {
  disabled: boolean;
  /** Why the worker can't change; `WORKER_LOCKED_TITLE` without one. */
  lockedReason?: string | null;
}

/**
 * The chosen worker as its chip shows it: its name (or what stands in for one), its machine's icon (null while the
 * workers load: a spinner), a dot after its name for what makes it not simply ready, and what the chip's accessible
 * name and title say of it (why it can't be changed instead, while it can't: `WorkerMenuLock`). */
export interface SelectedWorkerChip {
  worker: PromptWorker | undefined;
  label: string;
  icon: LucideIcon | null;
  dot: { className: string; label: string } | null;
  ariaLabel: string;
  title: string;
}

/** The worker menu: what its chip shows, its content (`layout`; `readOnly` lists the machines without choosing one,
 * for a menu that is open for something else while the worker can't change), its dialogs (render them once, beside
 * the menu), and `refresh`, which reads the agents per worker again as the menu opens. */
export interface WorkerMenu {
  chip: SelectedWorkerChip;
  content: (layout: MachineMenuLayout, options?: { readOnly?: boolean }) => ReactNode;
  dialogs: ReactNode;
  refresh: () => void;
}

/** What the chip says while its worker can't be changed for a moment (a message is being sent, the workers load). */
export const WORKER_LOCKED_TITLE = "The worker can't be changed right now";

/**
 * The worker menu's state and parts, for the chip that opens it: `open` is whether its menu shows (it then reads
 * the agents per worker every 5 s), `close` hides it (a row chosen, a dialog or Settings opened).
 */
export function useWorkerMenu(
  { workers, selectedLabel, loading, onSelect, slots = "commands", remotes = false, useLabel, shellBranch = null, movesFrom }: WorkerMenuOptions,
  open: boolean,
  close: () => void,
): WorkerMenu {
  // A team's own chats run on the team's workers, which its admins connect and set up on the team's page.
  const { api: accountApi, key, team } = useAccount();
  const [adding, setAdding] = useState(false);
  const [settingsLabel, setSettingsLabel] = useState<string | null>(null);
  const [remotesOpen, setRemotesOpen] = useRemotesOpen(remotes);
  // Inside the desktop app: the app's own worker and remote, which have rows of their own above the list, with Start or
  // Stop, and the account's other workers on this computer, marked in the list (src/app/desktop/menus). Neither is a team's.
  const onThisComputer = useOwnWorkers(open && !team);
  const own = team ? [] : onThisComputer;
  const ownStop = useOwnStop<OwnKind>((kind) => void stopClient(kind), open);
  const thisComputer = useThisComputer("worker");
  // And this Mac's macOS VMs: the rows of their workers start one that doesn't run.
  const macosVms = useMenuMacosVms(open && !team);
  // The account's agents per worker and near a limit the notice: read
  // when the menu mounts, so they are there as it opens, then again on
  // opening and every 5 s while it is open. A server without it shows
  // neither, and after a failure the menu asks again only when it opens again.
  const agentCapacityQuery = api.getAgentCapacity.useQuery({
    queryKey: ["getAgentCapacity"],
    queryData: {},
    refetchInterval: (query) => (open && query.state.status !== "error" ? 5_000 : false),
    refetchOnWindowFocus: false,
    staleTime: 0,
    retry: false,
  });
  // What the rows say of a machine changes all the time (its host's load, its slots in use): the menu reads it while it
  // is open, from the list its caller polls, whose workers may come without it (use-prompt-workers.ts). So it reads the
  // remotes where it only shows them.
  const workersQuery = accountApi.getUserWorkers.useQuery({ queryKey: key(["getUserWorkers"]), queryData: {}, subscribed: open });
  const agentCapacity = agentCapacityQuery.data?.status === 200 ? agentCapacityQuery.data.payload : null;
  const summary = slots === "commands" && agentCapacity ? agentCapacitySummary(agentCapacity) : null;
  const notice = summary && summary.tone !== "normal" ? summary : null;
  const selectedWorker = workers.find((worker) => worker.label === selectedLabel);
  const selectedStale = selectedWorker?.live === true && selectedWorker.liveness === "stale";
  const selectedUpdateRequired = selectedWorker?.live === true && !!selectedWorker.updateRequired;
  // Connected but taking no work: its conversation waits for it.
  const selectedNotTakingWork = selectedWorker?.live === true && !selectedUpdateRequired && !!selectedWorker.notTakingWork;
  // Being repaired: the chats on it wait until that is done.
  const selectedRepaired = !!selectedWorker && workerRowState(selectedWorker) === "repair";
  // This branch's commits, or all of its changes, don't get off the worker: other branches' say nothing about this chat.
  const selectedRefusal =
    selectedWorker && workerRowState(selectedWorker) === "attention"
      ? (selectedWorker.refusals?.find((refusal) => refusal.branchName === null || (refusal.projectId === shellBranch?.projectId && refusal.branchName === shellBranch.branchName)) ?? null)
      : null;
  // Every slot of this kind in use: a command (or terminal) started now is refused until one ends.
  const selectedSlots = selectedWorker?.live && !selectedUpdateRequired ? (selectedWorker.capacity?.[slots] ?? null) : null;
  const selectedFullText = selectedSlots && freeSlots(selectedSlots) === 0 ? freeSlotsText(slots, selectedSlots).toLowerCase() : null;
  const chip: SelectedWorkerChip = {
    worker: selectedWorker,
    label: selectedLabel ?? (loading ? "Workers" : "Choose worker"),
    icon: loading ? null : selectedWorker?.remote ? Server : Monitor,
    dot: selectedUpdateRequired
      ? { className: "bg-destructive", label: "Selected worker needs an update" }
      : selectedNotTakingWork
        ? { className: "bg-destructive", label: "Selected worker is not taking work" }
        : selectedStale
          ? { className: "bg-amber-500", label: "Selected worker is not responding" }
          : selectedRepaired
            ? { className: "bg-amber-500", label: selectedWorker.remediation?.needsUser ? "The selected worker's repair needs you" : "Selected worker is being repaired" }
            : selectedRefusal
              ? { className: "bg-amber-500", label: `Selected worker: ${refusedText(selectedRefusal)}` }
            : selectedFullText
              ? { className: "bg-amber-500", label: `Selected worker: ${selectedFullText}` }
              : null,
    ariaLabel: `${selectedLabel ?? (loading ? "loading" : "none selected")}${selectedUpdateRequired ? ", update required" : selectedNotTakingWork ? ", not taking work" : selectedStale ? ", not responding" : selectedRepaired ? `, ${workerStatusText(selectedWorker).toLowerCase()}` : selectedRefusal ? `, ${refusedText(selectedRefusal)}` : ""}${selectedFullText ? `, ${selectedFullText}` : ""}`,
    title: selectedUpdateRequired
      ? `Select worker (${selectedWorker.label} needs an update: ${selectedWorker.updateRequired})`
      : selectedNotTakingWork || selectedStale || selectedRepaired
        ? `Select worker (${selectedWorker.label}: ${workerStatusText(selectedWorker)})`
        : selectedRefusal
          ? `Select worker (${selectedLabel}: ${refusedText(selectedRefusal)}. ${selectedRefusal.message})`
        : selectedFullText
          ? `Select worker (${selectedLabel}: ${selectedFullText})`
          : selectedWorker?.description
            ? `Select worker (${selectedWorker.label}: ${selectedWorker.description})`
            : "Select worker",
  };
  const machines = workersQuery.data?.status === 200 ? promptWorkers(workersQuery.data.payload, workersQuery, { remotes: true }) : [];
  const reported = new Map(machines.map((machine) => [machine.id, machine]));
  const listed: PromptWorker[] = workers.map((worker) => reported.get(worker.id) ?? worker);
  const known = listed.concat(machines);
  const ownRows = shownOwn(own, known, thisComputer.marked).map((one) => ({ own: one, ...ownWorkerRow(one, known) }));
  const rows = othersThan(own, listed);
  if (selectedLabel && !selectedWorker && !ownRows.some((one) => one.own.label === selectedLabel)) rows.push({ id: `missing:${selectedLabel}`, label: selectedLabel, live: false, socketConnected: false, activity: null, aheadOfOriginBranches: [] });
  rows.sort(compareWorkerRows);
  const workerRows = rows.filter((worker) => !worker.remote);
  const remoteRows = remotes ? rows.filter((worker) => worker.remote) : othersThan(own, machines).filter((machine) => machine.remote).sort(compareWorkerRows);
  // On the Shell page a selected remote keeps its section open.
  const remotesForcedOpen = remotes && !!selectedWorker?.remote;
  const remotesShown = remotesForcedOpen || remotesOpen;
  // This computer has both, one above the other: each row says which it is, and the remote's explains them. On the Shell
  // page the whole row picks the remote, so its section below does.
  const ownKinds = !remotes && ownRows.some((one) => one.own.remote) && ownRows.length > 1;
  const openAdd = () => {
    close();
    setAdding(true);
  };
  const openSettings = (label: string) => {
    close();
    setSettingsLabel(label);
  };
  // `ownRow`: of this computer's own, what the desktop app adds to it, its note after the label, and whether the account
  // lists it.
  const row = (readOnly: boolean, ownRow?: OwnRow, ownNote?: ReactNode, ownListed = true) => (worker: PromptWorker) => {
    const pickable = (!worker.remote || remotes) && !readOnly;
    // The chat's own worker moves nothing.
    const refusal = pickable && movesFrom !== undefined && worker.label !== movesFrom ? workerMoveRefusal(worker) : null;
    const vm = rowVm(macosVms, worker);
    // The screen it reaches while it answers: that of the macOS VM it runs in.
    const screen = worker.live ? worker.computers?.[0]?.name : undefined;
    return (
      <WorkerRow
        key={worker.id}
        worker={worker}
        slots={slots}
        // Your agents run on a worker, never on a remote, and a shell starts none: only where a conversation picks its worker.
        agents={slots === "terminals" || worker.remote || !agentCapacity || team ? null : runningAgentsOn(agentCapacity, worker.label)}
        selected={worker.label === selectedLabel}
        onSelect={
          pickable
            ? () => {
                onSelect(worker.label);
                close();
              }
            : undefined
        }
        note={!worker.remote || remotes ? undefined : remoteNote(worker.label)}
        labelNote={ownRow ? ownNote : vm ? MACOS_VM_NOTE : !team && thisComputer.marked(worker.label) ? THIS_COMPUTER_NOTE : undefined}
        own={ownRow}
        screenLinked={!!screen}
        statusText={rowVmStatus(vm, worker)}
        refusal={refusal}
        // A machine that the account doesn't list, or not any more, has no settings to open.
        actions={
          worker.id.startsWith("missing:") || !ownListed
            ? undefined
            : [
                ...(offersVmStart(vm, worker) ? [<StartVmButton key="start-vm" vm={vm} />] : []),
                ...(screen ? [<MachineScreenLink key="screen" computer={screen} onNavigate={close} />] : []),
                // Only where a shell would open: not while it is disconnected, takes no work or needs an update.
                ...(shellBranch && workerSelectable(worker) ? [<MachineShellLink key="shell" label={worker.label} branch={shellBranch} onNavigate={close} />] : []),
                ...(team && team.role !== "admin" ? [] : [<MachineSettingsButton key="settings" label={worker.label} onClick={() => openSettings(worker.label)} />]),
              ]
        }
      />
    );
  };

  const content = (layout: MachineMenuLayout, { readOnly = false }: { readOnly?: boolean } = {}) => {
    const section = layout === "section";
    const footer = team ? (
      <TeamWorkersMenuLink team={team} onNavigate={close} inSection={section} />
    ) : (
      <MachineMenuFooter
        actionLabel="Add worker or remote"
        onAction={openAdd}
        settingsLabel="Manage workers"
        settingsTo={APP_ROUTE_PATHS.settingsWorkers}
        onNavigate={close}
        inSection={section}
      />
    );
    const nothingBelow = rows.length === 0 && remoteRows.length === 0;
    // Where a chat picks its worker and there is none for it: this computer's own is one, running or not, unless it is a
    // remote (`workerIsRemote`), where the way to one is the worker's own command.
    const noWorkersNote =
      remotes || workerRows.length || ownRows.some((one) => !one.own.remote) ? null : (
        <div className="px-2.5 py-2 text-xs text-muted-foreground">
          No workers yet: add one for chats to run on.
          {ownRows.length ? <WindowsWorkerLink /> : null}
        </div>
      );
    return (
      <TooltipProvider delayDuration={150}>
        {notice ? <AgentLimitNotice summary={notice} /> : null}
        {ownRows.length ? (
          <ThisComputerSection last={nothingBelow && !loading && !noWorkersNote}>
            {ownRows.map(({ own: one, ...machine }) =>
              row(readOnly, ownRowOf(one, machine, ownStop, agentCapacity ? runningAgentsOn(agentCapacity, one.label) : null, ownKinds, close), outsideNote(one), machine.listed)(machine.worker),
            )}
          </ThisComputerSection>
        ) : null}
        {nothingBelow ? (
          loading ? (
            <p className="flex items-center gap-2 px-2.5 py-2 text-xs text-muted-foreground">
              <Loader2 aria-hidden className="size-3.5 animate-spin" />
              Loading workers…
            </p>
          ) : team ? (
            <>
              <MachineMenuEmpty icon={Monitor} title={`${team.name} has no worker yet`} description={team.role === "admin" ? "Connect one on the team's page." : `An admin of ${team.name} connects one on the team's page.`} compact={section} />
              {footer}
            </>
          ) : ownRows.length ? (
            <>
              {noWorkersNote}
              {remotes ? null : <MacosVmMenuLine macosVms={macosVms} onNavigate={close} />}
              {footer}
            </>
          ) : (
            <>
              <MachineMenuEmpty
                icon={Monitor}
                title="No workers yet"
                description="Agents run commands and keep your workspace on machines you connect: your laptop, a server or a VM."
                actionLabel="Add worker or remote"
                onAction={openAdd}
                compact={section}
              />
              {/* A compact empty state leaves the action to the footer. */}
              {section ? footer : null}
            </>
          )
        ) : (
          <>
            <div className={section ? undefined : "max-h-[28rem] min-h-8 overflow-y-auto"}>
              <section aria-label={remoteRows.length ? "Workers" : undefined} className="flex min-w-0 flex-col gap-px">
                {workerRows.map(row(readOnly))}
                {noWorkersNote}
              </section>
              {remoteRows.length ? (
                <section aria-label="Remotes" className="mt-1 flex min-w-0 flex-col gap-px border-t pt-1">
                  {remotesShown ? (
                    <>
                      <RemotesHeading info={!ownKinds} hint={remotes ? "no checkout of this branch" : undefined} onFold={remotesForcedOpen ? null : () => setRemotesOpen(false)} />
                      {remoteRows.map(row(readOnly))}
                    </>
                  ) : (
                    <RemotesFolded remotes={remoteRows} info={!ownKinds} onOpen={() => setRemotesOpen(true)} />
                  )}
                </section>
              ) : null}
            </div>
            {/* A chat's own menu: a shell starts no machine. */}
            {remotes ? null : <MacosVmMenuLine macosVms={macosVms} onNavigate={close} />}
            {footer}
          </>
        )}
      </TooltipProvider>
    );
  };

  const dialogs = (
    <>
      <AddWorkerDialog open={adding} onOpenChange={setAdding} onUse={onSelect} useLabel={useLabel} remotesSelectable={remotes} slots={slots} />
      <MachineSettingsDialog
        label={settingsLabel}
        onOpenChange={(next) => {
          if (!next) setSettingsLabel(null);
        }}
      />
    </>
  );

  return { chip, content, dialogs, refresh: () => void agentCapacityQuery.refetch() };
}

/** The dot after the chosen worker's name, for a state its chip calls out (`SelectedWorkerChip.dot`). */
export function WorkerChipDot({ dot }: { dot: SelectedWorkerChip["dot"] }) {
  return dot ? <span aria-label={dot.label} className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dot.className)} /> : null;
}

/** Where the keyboard's focus goes as the menu opens: to the chosen worker, else to the first one to pick, else to the
 * menu itself. Never to this computer's Start or Stop, which come first inside the desktop app: a second Enter, or one held
 * a little too long, would start a program here, or stop it. */
export function focusWorker(event: Event) {
  const menu = event.currentTarget as HTMLElement;
  event.preventDefault();
  (menu.querySelector<HTMLElement>('button[aria-pressed="true"]:enabled') ?? menu.querySelector<HTMLElement>("button[aria-pressed]:enabled") ?? menu).focus({ preventScroll: true });
}

/**
 * The worker's chip and its menu: `open` and `onOpenChange` are the menu's, `menu` is `useWorkerMenu`'s for it. The
 * caller renders `menu.dialogs` once, beside it.
 */
export function WorkerMenuPopover({
  menu,
  open,
  onOpenChange,
  disabled,
  lockedReason,
  className,
  side = "top",
}: WorkerMenuLock & {
  menu: WorkerMenu;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
  side?: "top" | "bottom";
}) {
  const room = usePopoverRoom(open);
  const { chip } = menu;
  const Icon = chip.icon;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (next) menu.refresh();
      }}
    >
      <PopoverTrigger asChild ref={room.anchorRef}>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Select worker: ${chip.ariaLabel}`}
          className={cn(
            "inline-flex max-w-40 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors",
            "hover:bg-muted/50 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50",
            className,
          )}
          title={disabled ? (lockedReason ?? WORKER_LOCKED_TITLE) : chip.title}
        >
          {/* In a narrow composer (a phone's) the chip is the worker's name alone: no machine icon or chevron. */}
          {Icon ? <Icon className="h-3.5 w-3.5 shrink-0 @max-[400px]/composer:hidden" /> : <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
          <span className="truncate">{chip.label}</span>
          <WorkerChipDot dot={chip.dot} />
          <ChevronDown className="h-3 w-3 shrink-0 opacity-50 @max-[400px]/composer:hidden" />
        </button>
      </PopoverTrigger>
      {/* Never taller than the room on its side (popover-room.ts): the rows give way, and below one row the whole menu scrolls. */}
      <PopoverContent
        align="start"
        side={side}
        collisionPadding={room.collisionPadding}
        aria-label="Select worker"
        onOpenAutoFocus={focusWorker}
        // Inside the desktop app this computer's row holds a button beside its stats.
        className={cn("flex max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-1rem)] flex-col overflow-y-auto p-1", inDesktop ? "w-80" : "w-75")}
      >
        {menu.content("menu")}
      </PopoverContent>
    </Popover>
  );
}

export function WorkerSelector({
  workers,
  selectedLabel,
  disabled,
  lockedReason,
  loading,
  onSelect,
  className,
  side = "top",
  slots = "commands",
  remotes = false,
  useLabel,
  shellBranch,
  movesFrom,
}: WorkerMenuOptions & WorkerMenuLock & {
  className?: string;
  side?: "top" | "bottom";
}) {
  const [open, setOpen] = useState(false);
  const menu = useWorkerMenu({ workers, selectedLabel, loading, onSelect, slots, remotes, useLabel, shellBranch, movesFrom }, open, () => setOpen(false));
  return (
    <>
      <WorkerMenuPopover menu={menu} open={open} onOpenChange={setOpen} disabled={disabled} lockedReason={lockedReason} className={className} side={side} />
      {menu.dialogs}
    </>
  );
}
