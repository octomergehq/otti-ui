import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { BRANCH_VIEW_ICONS } from "@/app/branch/branch-views";
import { MenuItem } from "@/app/sidebar/menu";
import { ArrowLeft, ChevronRight, Loader2, Square, Terminal } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { effectiveRun, isRunActive, runEndedAt, runEnding, useChatProcessRuns, useProcessStops, useRecentProcessRuns, type ProcessRun } from "./chat-sidebar/commands/process-runs";
import { formatAge, useNow } from "./chat-sidebar/commands/time";
import type { ActiveProcessRun, ProcessRunStatus } from "./running-processes-banner";
import { openableShell, useOpenShell } from "./open-shell";
import { processAgentLabel, processScopeText } from "./process-scope";
import { isStaleRun, LastReported, staleRunsText, staleStopHint } from "./stale-run";
import { ProcessTerminal, TerminalCopyMenu, TerminalWrapToggle, useTerminalWrap } from "./process-terminal";
import { isActiveProcessStatus, useProcessRunOutput, type ProcessReader } from "./use-process-run-output";

/**
 * A chat's commands where the chat's sidebar isn't: the
 * composer's banner opens this dialog while commands run, and so does Commands… in the chat's menu at any time. It
 * lists the running commands of the chat and its sub-agents, with Stop for its owner, then the last 10 that finished,
 * as the sidebar's Commands does on a large desktop; a command's details are its terminal (process-terminal.tsx), with
 * its whole output, and choosing a running shell opens it in the Shell view (open-shell.ts). Its parts are exported for
 * the large desktop's sidebar, whose Commands and Command tabs show the same commands (src/app/chat/chat-sidebar/): the
 * stop button and its confirmation, the elapsed time and the state in words.
 */

export function ProcessStopButton({
  stopping,
  unavailable = null,
  onClick,
  compact = false,
  className,
  tabIndex,
}: {
  stopping: boolean;
  /** Why it can't be stopped now (its worker isn't reporting, `staleStopHint`): the button's tooltip while it is off. */
  unavailable?: string | null;
  onClick: () => void;
  compact?: boolean;
  className?: string;
  /** For a list that keeps one row's actions in the Tab order. */
  tabIndex?: number;
}) {
  // A stop sent before its worker stopped reporting isn't known to go on either.
  const underway = stopping && unavailable === null;
  const button = (
    <Button
      type="button"
      variant="ghost"
      size={compact ? "icon-xs" : "sm"}
      disabled={stopping || unavailable !== null}
      onClick={onClick}
      tabIndex={tabIndex}
      aria-label={underway ? "Stopping process" : "Stop process"}
      title={underway ? "Stopping: the process has 10 seconds to shut down before it is killed" : "Stop process"}
      className={cn("shrink-0 enabled:cursor-pointer text-destructive hover:bg-destructive/10 hover:text-destructive", className)}
    >
      {underway ? <Loader2 className="animate-spin" /> : <Square />}
      {!compact && (underway ? "Stopping…" : "Stop")}
    </Button>
  );
  // A disabled button takes no pointer: what holds it says why.
  return unavailable === null ? button : <span className="inline-flex shrink-0" title={unavailable}>{button}</span>;
}

/** What a stop confirmation asks about (`useProcessStopRequest`). */
export type ProcessStopRequest = {
  /** The processes a Stop or Stop all named; null while nothing is asked. */
  pending: ActiveProcessRun[] | null;
  /** What it names, kept while it closes, so its closing animation never reads "Stop 0 processes?". */
  shown: ActiveProcessRun[];
  /** What had the focus when the stop was asked for: it gets it back. */
  trigger: RefObject<HTMLElement | null>;
  /** Where the focus goes instead when the trigger can no longer take it: a Stop button is disabled once its
   * process is stopping. */
  fallback: RefObject<HTMLElement | null>;
  close: () => void;
};

/** Asks before processes are stopped, as the composer's banner, Commands and the Command tab do: `request` names the
 * processes (and where the focus goes if what asked is disabled by then), and `ProcessStopConfirmation` asks. */
export function useProcessStopRequest(): { request: (targets: ActiveProcessRun[], fallback?: HTMLElement | null) => void; confirmation: ProcessStopRequest } {
  const [pending, setPending] = useState<ActiveProcessRun[] | null>(null);
  const [shown, setShown] = useState<ActiveProcessRun[]>([]);
  const trigger = useRef<HTMLElement | null>(null);
  const fallback = useRef<HTMLElement | null>(null);
  const request = useCallback((targets: ActiveProcessRun[], returnTo?: HTMLElement | null) => {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    fallback.current = returnTo ?? null;
    setShown(targets);
    setPending(targets);
  }, []);
  const close = useCallback(() => setPending(null), []);
  return { request, confirmation: { pending, shown: pending ?? shown, trigger, fallback, close } };
}

/** The confirmation of a stop: each process gets 10 seconds to shut down before it is killed. */
export function ProcessStopConfirmation({
  confirmation,
  processes,
  stopping,
  onStop,
}: {
  confirmation: ProcessStopRequest;
  /** The processes listed now. */
  processes: ActiveProcessRun[];
  stopping: (process: ActiveProcessRun) => boolean;
  onStop: (runIds: string[]) => void;
}) {
  const { pending, shown, trigger, fallback, close } = confirmation;
  // Confirm only the captured targets, not commands that started while the prompt was open, nor one whose worker
  // stopped reporting meanwhile.
  const confirmedTargets = processes.filter(
    (process) => pending?.some((target) => target.runId === process.runId) && !stopping(process) && !isStaleRun(process),
  );
  return (
    <AlertDialog open={pending !== null} onOpenChange={(open) => !open && close()}>
      <AlertDialogContent
        className="[&_button:enabled]:cursor-pointer"
        onCloseAutoFocus={(event) => {
          const target = [trigger.current, fallback.current].find((element) => element?.isConnected && !element.matches(":disabled"));
          if (target) {
            event.preventDefault();
            target.focus();
          }
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {shown.length === 1 ? "Stop this process?" : `Stop ${shown.length} processes?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {shown.length === 1 && (
              <span className="mb-2 block break-words font-medium text-foreground">{shown[0]?.description ?? "Shell command"}</span>
            )}
            Each process gets 10 seconds to shut down before it is killed. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep running</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: "destructive" })}
            disabled={confirmedTargets.length === 0}
            onClick={() => onStop(confirmedTargets.map((process) => process.runId))}
          >
            {confirmedTargets.length === 0 && pending ? "No processes to stop" : shown.length === 1 ? "Stop process" : "Stop all"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A length of time as the processes' lists say it: 41s, 2m 18s, 3h 5m, 2d 4h. */
export function formatProcessDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}m ${total % 60}s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

export function formatProcessElapsed(startedAt: string, now: number): string {
  const startedMs = Date.parse(startedAt);
  if (!Number.isFinite(startedMs)) return "—";
  return formatProcessDuration((now - startedMs) / 1000);
}

/** How long a process has run, ticking while it runs; with `endedAt`, how long an ended one ran. */
export function ProcessElapsed({ startedAt, active, endedAt }: { startedAt: string; active: boolean; endedAt?: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [active]);
  const ended = !active && endedAt ? Date.parse(endedAt) : Number.NaN;
  return <span className="tabular-nums">{formatProcessElapsed(startedAt, Number.isFinite(ended) ? ended : now)}</span>;
}

export function formatProcessStatus(status: ProcessRunStatus): string {
  return { starting: "Starting", running: "Running", unresolved: "Stop unconfirmed", exited: "Exited", cancelled: "Stopped", failed: "Failed" }[status];
}

/** A process's state in words: live work in cyan, a stop its worker could not confirm in amber, a failure in red. */
export function ProcessStatusLabel({ status, stopping }: { status: ProcessRunStatus; stopping: boolean }) {
  const active = isActiveProcessStatus(status);
  return (
    <span className={cn(active && "text-cyan-700 dark:text-cyan-300", status === "unresolved" && "text-amber-700 dark:text-amber-300", status === "failed" && "text-destructive")}>
      {active && stopping ? "Stopping…" : formatProcessStatus(status)}
    </span>
  );
}

function BackButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [children]);
  return (
    <Button ref={ref} type="button" variant="ghost" size="sm" className="-ml-2 w-fit text-muted-foreground" onClick={onClick}>
      <ArrowLeft />
      {children}
    </Button>
  );
}

/** A process's details: its name and state over its terminal, which fills the dialog; Wrap, Copy and Stop beside its name
 * (no Stop for a teammate, `onRequestStop` absent, who reads it through the team, `reader`). */
function ProcessDetails({
  process,
  paused,
  stopping,
  onRequestStop,
  onBack,
  agentLabel,
  reader,
}: {
  process: ProcessRun;
  /** The running list says that its worker isn't reporting: there is nothing to read until it is. */
  paused: boolean;
  stopping: boolean;
  onRequestStop?: (processes: ActiveProcessRun[]) => void;
  onBack: () => void;
  /** The subagent that started it, when it is not this chat. */
  agentLabel: string | null;
  reader: ProcessReader | null;
}) {
  const output = useProcessRunOutput(process.runId, process.status, { reader, paused });
  const [wrap, setWrap] = useTerminalWrap();
  // The lists may say that it ended before the read of its output does, or after it.
  const run = effectiveRun(process, output);
  const active = isRunActive(run);
  const stale = isStaleRun(run);
  const title = run.description ?? "Shell command";
  return (
    <>
      <DialogHeader className="shrink-0 border-b px-4 pb-4 pt-2 text-left">
        <BackButton onClick={onBack}>Back to commands</BackButton>
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-base leading-normal" title={title}>
              {title}
            </DialogTitle>
            <DialogDescription className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
              {agentLabel && (
                <>
                  <span className="truncate">{agentLabel}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              {run.workerLabel ? (
                <>
                  <span className="break-all">{run.workerLabel}</span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              {stale ? (
                <LastReported run={run} />
              ) : (
                <>
                  {run.outOfMemory ? <span className="text-destructive">Out of memory</span> : <ProcessStatusLabel status={run.status} stopping={stopping} />}
                  <span aria-hidden="true">·</span>
                  <ProcessElapsed startedAt={run.startedAt} active={active} endedAt={runEndedAt(run, output)} />
                </>
              )}
              {run.exitCode !== undefined && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>exit {run.exitCode}{run.signal ? ` (${run.signal})` : ""}</span>
                </>
              )}
            </DialogDescription>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <TerminalWrapToggle wrap={wrap} onChange={setWrap} className="size-8" />
            <TerminalCopyMenu run={run} output={output} className="size-8" />
            {active && onRequestStop && <ProcessStopButton stopping={stopping} unavailable={staleStopHint(run)} onClick={() => onRequestStop([run])} />}
          </div>
        </div>
      </DialogHeader>
      <ProcessTerminal run={run} output={output} variant="full" label={title} wrap={wrap} />
    </>
  );
}

export function RunningProcessesDialog({
  processes,
  initialProcess,
  stopping,
  onRequestStop,
  onClose,
  onCloseAutoFocus,
  sessionId,
  reader = null,
}: {
  processes: ActiveProcessRun[];
  initialProcess: ActiveProcessRun | null;
  stopping: (process: ActiveProcessRun) => boolean;
  /** Absent: a teammate's read-only list, without Stop. */
  onRequestStop?: (processes: ActiveProcessRun[]) => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
  /** The chat open here; its subagents' processes are listed too, and the last that finished. */
  sessionId?: string;
  /** A teammate reads the shared session's commands through the team. */
  reader?: ProcessReader | null;
}) {
  // Retain the selected command after it exits so its final output remains readable.
  const [selected, setSelected] = useState<ProcessRun | null>(initialProcess);
  // The last commands that finished, as the sidebar's Commands lists them (the last 10 of the chat and its sub-agents).
  const recent = useRecentProcessRuns(sessionId ?? "", { team: reader?.team ?? null, enabled: !!sessionId, running: processes });
  const finished = useMemo(() => {
    const running = new Set(processes.map((item) => item.runId));
    return recent.processes.filter((run) => !running.has(run.runId));
  }, [processes, recent.processes]);
  const running = selected ? processes.find((item) => item.runId === selected.runId) : undefined;
  const listed = running ?? (selected ? finished.find((run) => run.runId === selected.runId) : undefined);
  // While neither list holds it (it has just ended, or others ended after it), it is as they last said, not as it was
  // when it was selected: with its worker back, a command that ended meanwhile never reads as still running.
  useEffect(() => {
    if (listed) setSelected((current) => (current?.runId === listed.runId ? listed : current));
  }, [listed]);
  const process = listed ?? selected;
  // What runs, apart from the commands whose worker isn't reporting: those may have ended since, and can't be stopped.
  const current = processes.filter((item) => !isStaleRun(item));
  const stale = staleRunsText(processes);
  const stoppable = current.filter((item) => !stopping(item));
  const now = useNow(30_000);
  const openShell = useOpenShell();
  // The shell chosen has the focus then, not what opened the dialog.
  const toShell = useRef(false);
  const choose = (item: ActiveProcessRun) => {
    if (!openableShell(item)) return setSelected(item);
    toShell.current = true;
    openShell(item);
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        onCloseAutoFocus={(event) => (toShell.current ? event.preventDefault() : onCloseAutoFocus(event))}
        className="[&_button:enabled]:cursor-pointer top-0 left-0 flex h-dvh max-h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:top-1/2 sm:left-1/2 sm:h-[min(85dvh,48rem)] sm:w-full sm:max-w-3xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:border"
      >
        {process ? (
          <ProcessDetails
            key={process.runId}
            process={process}
            paused={running !== undefined && isStaleRun(running)}
            stopping={stopping(process)}
            onRequestStop={onRequestStop}
            onBack={() => setSelected(null)}
            agentLabel={processAgentLabel(process, sessionId)}
            reader={reader}
          />
        ) : (
          <>
            <DialogHeader className="shrink-0 border-b px-4 pb-4 pt-2 text-left">
              <BackButton onClick={onClose}>Back to chat</BackButton>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <DialogTitle className="flex items-center gap-2 text-base">
                    <Terminal className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                    Commands
                  </DialogTitle>
                  <DialogDescription className="mt-1 text-xs">
                    {current.length ? `${current.length} running ${processScopeText(processes, sessionId)}` : stale ? "None known to run" : "None running"}
                    {stale ? <span className="text-amber-700 dark:text-amber-300"> · {stale}</span> : null}
                  </DialogDescription>
                </div>
                {current.length > 0 && onRequestStop && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={stoppable.length === 0}
                    onClick={() => onRequestStop(stoppable)}
                  >
                    <Square />
                    {stoppable.length === 0 ? "Stopping…" : "Stop all"}
                  </Button>
                )}
              </div>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {processes.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted-foreground">No commands running in this chat or its sub-agents.</p>
              ) : (
                <ul aria-label="Running commands" className="divide-y">
                  {processes.map((item) => (
                    <li key={item.runId} className="flex min-w-0 items-center gap-2 pr-3">
                      <button
                        type="button"
                        onClick={() => choose(item)}
                        className="flex min-w-0 flex-1 items-center gap-3 p-4 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-500"
                      >
                        <span className="min-w-0 flex-1 space-y-1">
                          <ProcessName run={item} />
                          <span className="flex flex-wrap gap-x-1.5 text-[11px] text-muted-foreground">
                            {processAgentLabel(item, sessionId) && (
                              <>
                                <span className="truncate">{processAgentLabel(item, sessionId)}</span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            {item.workerLabel ? (
                              <>
                                <span className="break-all">{item.workerLabel}</span>
                                <span aria-hidden="true">·</span>
                              </>
                            ) : null}
                            {isStaleRun(item) ? (
                              <LastReported run={item} />
                            ) : (
                              <>
                                <span>{stopping(item) ? "Stopping…" : formatProcessStatus(item.status)}</span>
                                <span aria-hidden="true">·</span>
                                <ProcessElapsed startedAt={item.startedAt} active />
                              </>
                            )}
                          </span>
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                      </button>
                      {onRequestStop ? <ProcessStopButton stopping={stopping(item)} unavailable={staleStopHint(item)} onClick={() => onRequestStop([item])} /> : null}
                    </li>
                  ))}
                </ul>
              )}
              {finished.length ? (
                <section aria-labelledby="finished-commands-heading" className="border-t">
                  <h3 id="finished-commands-heading" className="flex items-center gap-1.5 px-4 pt-4 pb-1 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                    Finished
                    <span className="font-normal tracking-normal tabular-nums">{finished.length}</span>
                  </h3>
                  <ul aria-label="Finished commands" className="divide-y">
                    {finished.map((run) => (
                      <li key={run.runId}>
                        <FinishedCommandButton run={run} agentLabel={processAgentLabel(run, sessionId)} now={now} onSelect={() => setSelected(run)} />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const ShellIcon = BRANCH_VIEW_ICONS.shell;

/** What a process of the dialog's lists is: its name over its command line; a shell, its name with the Shell view's icon. */
function ProcessName({ run }: { run: Pick<ActiveProcessRun, "description" | "command" | "shell"> }) {
  const name = run.description ?? "Shell command";
  if (run.shell)
    return (
      <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
        <ShellIcon aria-hidden="true" className="size-4 shrink-0" />
        <span className="truncate">{name}</span>
      </span>
    );
  return (
    <>
      <span className="block truncate text-sm font-medium">{name}</span>
      <span className="block truncate font-mono text-xs text-muted-foreground">{run.command}</span>
    </>
  );
}

/** A finished command in the dialog's list: what it was, where it ran and how it ended, how long it took and when;
 * its output is a selection away. */
function FinishedCommandButton({ run, agentLabel, now, onSelect }: { run: ProcessRun; agentLabel: string | null; now: number; onSelect: () => void }) {
  const ending = runEnding(run);
  const endedAt = runEndedAt(run);
  const took = endedAt ? (Date.parse(endedAt) - Date.parse(run.startedAt)) / 1000 : Number.NaN;
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex w-full min-w-0 items-center gap-3 p-4 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-500"
    >
      <span className="min-w-0 flex-1 space-y-1">
        <ProcessName run={run} />
        <span className="flex flex-wrap gap-x-1.5 text-[11px] text-muted-foreground">
          {agentLabel && (
            <>
              <span className="truncate">{agentLabel}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          {run.workerLabel ? (
            <>
              <span className="break-all">{run.workerLabel}</span>
              <span aria-hidden="true">·</span>
            </>
          ) : null}
          <span className={cn(ending.failed && "font-medium text-destructive")}>{ending.text}</span>
          {Number.isFinite(took) ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatProcessDuration(took)}</span>
            </>
          ) : null}
          {endedAt ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{formatAge(endedAt, now)}</span>
            </>
          ) : null}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

/**
 * Commands… in a chat's menu where the chat's sidebar isn't, for its owner and a teammate (`team`): says how many run
 * while the menu is open (by the banner's key, which the composer's banner reads too).
 */
export function CommandsMenuItem({ sessionId, team = null, open, onSelect }: { sessionId: string; team?: string | null; open: boolean; onSelect: () => void }) {
  const runs = useChatProcessRuns(sessionId, { team, enabled: open });
  const running = runs.processes.filter((run) => !isStaleRun(run)).length;
  const stale = runs.processes.length - running;
  const hint = [running ? `${running} running` : null, stale ? `${stale} not reporting` : null].filter(Boolean).join(", ");
  return (
    <MenuItem icon={<Terminal />} hint={hint || undefined} onSelect={onSelect}>
      Commands…
    </MenuItem>
  );
}

/**
 * What Commands… opens: the chat's commands dialog at any time, with what it reads itself, the running commands (with
 * Stop and its confirmation for the owner; a teammate, `team`, reads them through the team without Stop) and the last
 * that finished. It gives the focus back (`returnFocus`) to the menu it was opened from.
 */
export function ChatCommandsDialog({ sessionId, team = null, onClose, returnFocus }: { sessionId: string; team?: string | null; onClose: () => void; returnFocus?: () => void }) {
  const runs = useChatProcessRuns(sessionId, { team });
  const stops = useProcessStops(runs.listed ? runs.processes : null);
  const { request, confirmation } = useProcessStopRequest();
  const reader = useMemo(() => (team === null ? null : { team, sessionId }), [team, sessionId]);
  return (
    <>
      <RunningProcessesDialog
        processes={runs.processes}
        initialProcess={null}
        sessionId={sessionId}
        stopping={stops.isStopping}
        onRequestStop={team === null ? request : undefined}
        reader={reader}
        onClose={onClose}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus?.();
        }}
      />
      {team === null ? <ProcessStopConfirmation confirmation={confirmation} processes={runs.processes} stopping={stops.isStopping} onStop={stops.stop} /> : null}
    </>
  );
}
