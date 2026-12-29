/**
 * Commands: the commands of the chat and its sub-agents in one list, the running ones first (the newest first), each
 * with Stop (and Stop all in the head from two of them), then the last ones that finished (the last to end first), with
 * their exit codes, durations and ages: a command that ends takes its place below the ones still running. Each command
 * opens and folds on its own, so several show their output at once: an open command is its terminal (its prompt, its
 * command and what it wrote) the full width of the tab, under a title bar with its name, its time, Copy, Expand (which
 * opens it in the Command tab) and Stop; a folded one is that bar alone, one line. Running commands show open and
 * finished ones folded until the reader opens or folds them, and that choice is kept in this browser. The arrow keys
 * move between the commands. The head says what runs. A command whose worker isn't reporting keeps its place, with when
 * it was last reported instead of a spinner and a running time, and isn't counted among what runs (stale-run.tsx). A
 * running shell its person opened has the Shell view's icon instead of a spinner and no output here: choosing it opens it
 * in the Shell view (open-shell.ts). A teammate (`team`) reads the same, through the team, without the shells and without
 * Stop, which are the owner's.
 */
import { BRANCH_VIEW_ICONS } from "@/app/branch/branch-views";
import { TONE } from "@/app/sidebar/tones";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Bot, CircleCheck, CircleStop, CircleX, LoaderCircle, Maximize2, Square, TriangleAlert, Unplug } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref, type RefObject } from "react";
import { openableShell, useOpenShell } from "../open-shell";
import { processAgentName } from "../process-scope";
import { ProcessTerminal, TerminalCopyMenu } from "../process-terminal";
import { ProcessElapsed, ProcessStopButton, ProcessStopConfirmation, formatProcessDuration, useProcessStopRequest } from "../running-processes-dialog";
import { isStaleRun, LastReported, staleRunsText, staleStopHint } from "../stale-run";
import { useProcessRunOutput, type ProcessReader } from "../use-process-run-output";
import { ChatSidebarBody, ChatSidebarHead, Dotted } from "./chat-sidebar-head";
import { chooseCommandOpen, useCommandOpenChoices } from "./commands/open-commands";
import { effectiveRun, isRunActive, runEndedAt, runEnding, runTitle, useChatProcessReading, useChatProcessRuns, useProcessStops, useRecentProcessRuns, type ProcessRun } from "./commands/process-runs";
import { formatAge, useNow } from "./commands/time";
import type { CommandsBadge } from "./types";

export type CommandsTabProps = {
  /** The chat open here: a command of one of its sub-agents names the sub-agent. */
  sessionId: string;
  /** A teammate reads the shared session's commands through `team`: read-only, without Stop. Null or absent for the
   * owner. */
  team?: string | null;
  /** Opens a command's whole output in the sidebar's Command tab (Expand). */
  onOpenCommand: (runId: string) => void;
};

export function CommandsTab({ sessionId, team = null, onOpenCommand }: CommandsTabProps) {
  const runs = useChatProcessRuns(sessionId, { team });
  const running = runs.processes;
  const runningListed = runs.listed;
  const listedRuns = runningListed ? running : null;
  const finished = useRecentProcessRuns(sessionId, { team, running: listedRuns }).processes;
  const stops = useProcessStops(listedRuns);
  const reader = useMemo(() => (team === null ? null : { team, sessionId }), [team, sessionId]);
  const choices = useCommandOpenChoices();
  const { request, confirmation } = useProcessStopRequest();
  const openShell = useOpenShell();
  const now = useNow(30_000);
  // The command the keyboard was last on.
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());

  const runningIds = useMemo(() => new Set(running.map((run) => run.runId)), [running]);
  // One list: what runs, then what finished. A command that ends keeps its row (and whether it is open) as it moves.
  const rows = useMemo(() => [...running, ...finished.filter((run) => !runningIds.has(run.runId))], [running, finished, runningIds]);
  const order = useMemo(() => rows.map((run) => run.runId), [rows]);
  // A running command shows open and a finished one folded, until the reader opens or folds it. A running shell opens in
  // the Shell view instead.
  const isOpen = (run: ProcessRun) => !openableShell(run) && (choices.get(run.runId) ?? runningIds.has(run.runId));

  const onRowKeyDown = (event: KeyboardEvent<HTMLButtonElement>, runId: string) => {
    const index = order.indexOf(runId);
    let next: string | undefined;
    switch (event.key) {
      case "ArrowDown": next = order[index + 1]; break;
      case "ArrowUp": next = order[index - 1]; break;
      case "Home": next = order[0]; break;
      case "End": next = order.at(-1); break;
      default: return;
    }
    event.preventDefault();
    if (next) buttons.current.get(next)?.focus();
  };
  // One command of the list takes the Tab key: the one the keyboard was last on, else the first.
  const tabbable = focusedId !== null && order.includes(focusedId) ? focusedId : (order[0] ?? null);
  // What runs, apart from the commands whose worker isn't reporting: those may have ended since, and can't be stopped.
  const current = running.filter((run) => !isStaleRun(run));
  const stale = staleRunsText(running);
  const stoppable = current.filter((run) => !stops.isStopping(run));
  const unresolved = current.filter((run) => run.status === "unresolved").length;

  const items = rows.map((run, index) => {
    const open = isOpen(run);
    return (
      <CommandRow
        key={run.runId}
        run={run}
        agentName={processAgentName(run, sessionId)}
        open={open}
        ruled={index > 0 && !isOpen(rows[index - 1]!)}
        tabbable={run.runId === tabbable}
        stopping={stops.isStopping(run)}
        now={now}
        reader={reader}
        buttonRef={(element) => {
          if (element) buttons.current.set(run.runId, element);
          else buttons.current.delete(run.runId);
        }}
        onChoose={() => (openableShell(run) ? openShell(run) : chooseCommandOpen(run.runId, !open))}
        onFocus={() => setFocusedId(run.runId)}
        onKeyDown={(event) => onRowKeyDown(event, run.runId)}
        onStop={!reader && runningIds.has(run.runId) ? () => request([run], buttons.current.get(run.runId)) : null}
        onExpand={() => onOpenCommand(run.runId)}
      />
    );
  });

  // What runs, at a glance; with nothing running the head says nothing more, and the list holds what finished.
  const meta = !runningListed ? (
    <span className="flex items-center gap-[5px]">
      <LoaderCircle aria-hidden="true" className="size-3 animate-spin" />
      Loading…
    </span>
  ) : running.length ? (
    <span className={cn("flex min-w-0 items-center gap-[5px] font-medium whitespace-nowrap", TONE.liveText)}>
      {current.length ? (
        <>
          <LoaderCircle aria-hidden="true" className="size-3 shrink-0 animate-spin" />
          {current.length} running
        </>
      ) : null}
      {unresolved ? (
        <span className="min-w-0 truncate font-normal text-amber-700 dark:text-amber-400" title={`${unresolved} stop${unresolved === 1 ? "" : "s"} unconfirmed`}>
          · {unresolved} unconfirmed
        </span>
      ) : null}
      {stale ? (
        <span className={cn("min-w-0 truncate font-normal", TONE.warn)} title={stale}>
          {current.length ? "· " : ""}
          {running.length - current.length} not reporting
        </span>
      ) : null}
    </span>
  ) : null;

  return (
    <>
      <ChatSidebarHead
        title="Commands"
        meta={meta}
        actions={
          !reader && current.length >= 2 ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={stoppable.length === 0}
              onClick={() => request(stoppable, tabbable ? buttons.current.get(tabbable) : null)}
              className="cursor-pointer text-red-700 hover:bg-destructive/10 hover:text-red-700 dark:text-red-400 dark:hover:text-red-400"
            >
              <Square className="size-2.5 fill-current" />
              {stoppable.length === 0 ? "Stopping…" : "Stop all"}
            </Button>
          ) : null
        }
      />
      <ChatSidebarBody className="pb-2">
        {/* With nothing running the list holds only what finished: no empty state. */}
        {rows.length ? (
          <ul aria-label="Commands" className="flex flex-col">
            {items}
          </ul>
        ) : null}
      </ChatSidebarBody>
      <ProcessStopConfirmation confirmation={confirmation} processes={running} stopping={stops.isStopping} onStop={stops.stop} />
    </>
  );
}

function commandsBadge(processes: ProcessRun[]): CommandsBadge {
  const current = processes.filter((run) => !isStaleRun(run));
  return {
    running: current.sort(startedFirst).map((run) => runTitle(run)),
    unresolved: current.filter((run) => run.status === "unresolved").length,
    stale: processes.length - current.length,
    staleText: staleRunsText(processes),
  };
}
const NO_COMMANDS: CommandsBadge = { running: [], unresolved: 0, stale: 0, staleText: null };

/** What Commands' place in the strip says while another tab is open, or the sidebar is folded: what runs, the newest
 * first, the stops the worker couldn't confirm, and the commands whose worker isn't reporting. It reads the tab's query:
 * nothing more is fetched for it. */
export function useCommandsBadge({ sessionId, team = null }: { sessionId: string; team?: string | null }): CommandsBadge {
  return useChatProcessReading(sessionId, team, commandsBadge) ?? NO_COMMANDS;
}

const startedFirst = (a: ProcessRun, b: ProcessRun) => b.startedAt.localeCompare(a.startedAt) || a.runId.localeCompare(b.runId);

/** How a command stands, in a few words, for assistive technology. */
function statusWords(run: ProcessRun, stopping: boolean): string {
  if (isStaleRun(run)) return `last reported ${run.status === "unresolved" ? "with its stop unconfirmed" : run.status}, its worker isn't reporting`;
  if (run.status === "unresolved") return stopping ? "stopping" : "stop unconfirmed";
  if (isRunActive(run)) return stopping ? "stopping" : run.status === "starting" ? "starting" : "running";
  return runEnding(run).text;
}

const ShellIcon = BRANCH_VIEW_ICONS.shell;

function StatusIcon({ run, stopping }: { run: ProcessRun; stopping: boolean }) {
  const className = "size-4 shrink-0";
  if (isStaleRun(run)) return <Unplug aria-hidden="true" className={cn(className, TONE.warn)} />;
  if (run.status === "unresolved" && !stopping) return <TriangleAlert aria-hidden="true" className={cn(className, "text-amber-500")} />;
  // A shell waits for its person: nothing spins.
  if (isRunActive(run) && run.shell && !stopping) return <ShellIcon aria-hidden="true" className={cn(className, TONE.live)} />;
  if (isRunActive(run)) return <LoaderCircle aria-hidden="true" className={cn(className, "animate-spin", stopping ? TONE.bad : TONE.live)} />;
  if (run.status === "cancelled" && !run.outOfMemory) return <CircleStop aria-hidden="true" className={cn(className, "text-muted-foreground")} />;
  return runEnding(run).failed ? <CircleX aria-hidden="true" className={cn(className, TONE.bad)} /> : <CircleCheck aria-hidden="true" className={cn(className, "text-green-500")} />;
}

/** A folded command's tooltip: its command line, cut where a tooltip would grow past reading. */
function commandHint(command: string): string | undefined {
  if (!command) return undefined;
  return command.length > 600 ? `${command.slice(0, 600)}…` : command;
}

/** Whether an element shows, also in its scrolling tab, while `watching` it: true until an observer says otherwise. */
function useOnScreen(element: RefObject<Element | null>, watching: boolean): boolean {
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const target = element.current;
    if (!watching || !target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      if (entry) setOnScreen(entry.isIntersecting);
    });
    observer.observe(target);
    return () => {
      observer.disconnect();
      setOnScreen(true);
    };
  }, [element, watching]);
  return onScreen;
}

function CommandRow({
  run: listed,
  agentName,
  open,
  ruled,
  tabbable,
  stopping,
  now,
  reader,
  buttonRef,
  onChoose,
  onFocus,
  onKeyDown,
  onStop,
  onExpand,
}: {
  run: ProcessRun;
  /** The sub-agent that started it, when it is not this chat. */
  agentName: string | null;
  /** Its terminal shows under its title bar. */
  open: boolean;
  /** Open after a folded command: a rule above its title bar (an open one before it ends in its terminal's edge). */
  ruled: boolean;
  tabbable: boolean;
  stopping: boolean;
  now: number;
  reader: ProcessReader | null;
  buttonRef: Ref<HTMLButtonElement>;
  /** Opens or folds it; opens a running shell in the Shell view. */
  onChoose: () => void;
  /** Focus came into the row (its title or an action): it becomes the row the keyboard is on. */
  onFocus: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  /** Asks to stop it; null for a command that no longer runs, and for a teammate. */
  onStop: (() => void) | null;
  onExpand: () => void;
}) {
  const item = useRef<HTMLLIElement>(null);
  const onScreen = useOnScreen(item, open);
  // An open command reads its output's end while it shows: every 2 s while it writes, up to every 10 s while it
  // writes nothing, and nothing while it is scrolled out of view or its worker isn't reporting.
  const output = useProcessRunOutput(listed.runId, listed.status, { start: "end", enabled: open, paused: !onScreen || isStaleRun(listed), pollMs: 2_000, quietPollMs: 10_000, reader });
  const shown = open ? output : null;
  const run = effectiveRun(listed, shown);
  const active = isRunActive(run);
  const stale = isStaleRun(run);
  const title = runTitle(run);
  const opensShell = openableShell(run) !== null;
  const ending = active ? null : runEnding(run);
  const stop = onStop && active ? onStop : null;
  const outputId = `command-output-${run.runId}`;
  const label = `${opensShell ? "Open shell" : title.text}: ${statusWords(run, stopping)}${agentName ? `, sub-agent ${agentName}` : ""}`;
  const endedAt = active ? undefined : runEndedAt(run, shown);
  const took = endedAt ? (Date.parse(endedAt) - Date.parse(run.startedAt)) / 1000 : Number.NaN;
  const facts: ReactNode[] = [
    stale ? (
      <LastReported key="status" run={run} short />
    ) : run.status === "unresolved" && !stopping ? (
      <span key="status" className="text-amber-700 dark:text-amber-400" title={run.error}>
        Stop unconfirmed
      </span>
    ) : active && stopping ? (
      <span key="status" className={TONE.badText}>
        Stopping…
      </span>
    ) : ending ? (
      // A stopped command's signal is its tooltip: the row keeps its room for the name.
      <span key="status" className={cn(ending.failed && "font-medium text-red-700 dark:text-red-400")} title={run.status === "cancelled" ? run.signal : undefined}>
        {run.status === "cancelled" && !run.outOfMemory ? "stopped" : ending.text}
      </span>
    ) : null,
    stale ? null : active ? <ProcessElapsed key="elapsed" startedAt={run.startedAt} active /> : Number.isFinite(took) ? <span key="took">{formatProcessDuration(took)}</span> : null,
    endedAt ? <span key="age">{formatAge(endedAt, now)}</span> : null,
  ];
  // Only the row the keyboard is on keeps its actions and its output in the Tab order, as it keeps its title: the arrow
  // keys reach the others.
  const actionTabIndex = tabbable ? 0 : -1;
  const actions =
    open || stop ? (
      <span className="flex shrink-0 items-center gap-0.5 pr-1.5">
        {open ? <TerminalCopyMenu run={run} output={output} tabIndex={actionTabIndex} /> : null}
        {open ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            tabIndex={actionTabIndex}
            onClick={onExpand}
            aria-label={`Open ${title.text} in its own tab`}
            title="Open in its own tab"
            className="cursor-pointer text-muted-foreground"
          >
            <Maximize2 />
          </Button>
        ) : null}
        {stop ? (
          <ProcessStopButton
            compact
            stopping={stopping}
            unavailable={staleStopHint(run)}
            onClick={stop}
            tabIndex={actionTabIndex}
            className={cn("[&_svg:not(.animate-spin)]:fill-current", run.status === "unresolved" && !stopping && !stale && "ring-1 ring-destructive/35 ring-inset")}
          />
        ) : null}
      </span>
    ) : null;
  return (
    <li ref={item} onFocus={onFocus} className={cn(open && "border-b border-border/60")}>
      {/* The title bar: open, the terminal's; folded, the whole command, one line. */}
      <div className={cn("flex h-[30px] items-center", open ? "bg-muted" : "hover:bg-muted/50", open && ruled && "border-t border-border/60")}>
        <button
          ref={buttonRef}
          type="button"
          tabIndex={tabbable ? 0 : -1}
          aria-expanded={opensShell ? undefined : open}
          aria-controls={open ? outputId : undefined}
          aria-label={label}
          title={opensShell ? "Open shell" : open || run.shell ? undefined : commandHint(run.command)}
          onClick={onChoose}
          onKeyDown={onKeyDown}
          className={cn(
            "flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 pl-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            actions ? "pr-2" : "pr-3",
          )}
        >
          <StatusIcon run={run} stopping={stopping} />
          <span
            className={cn(
              "min-w-0 truncate",
              active || open ? "font-medium text-foreground" : TONE.t2,
              title.isCommand ? "font-mono text-[11.5px]" : active ? "text-[12.5px]" : "text-xs",
            )}
          >
            {title.text}
          </span>
          {/* The sub-agent that runs it, beside its name: in a narrow tab it gives way before the name does. */}
          {agentName ? (
            <span className={cn("flex max-w-40 min-w-6 shrink-[4] items-center gap-[3px] text-[11px]", TONE.ask)} title={agentName}>
              <Bot aria-hidden="true" className="size-3 shrink-0" />
              <span className="truncate">{agentName}</span>
            </span>
          ) : null}
          <span className="ml-auto flex shrink-0 items-center gap-[5px] pl-1 text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
            <Dotted>{facts}</Dotted>
          </span>
        </button>
        {actions}
      </div>
      {open ? (
        <div id={outputId}>
          <ProcessTerminal run={run} output={output} variant="tail" label={title.text} tabIndex={actionTabIndex} />
        </div>
      ) : null}
    </li>
  );
}
