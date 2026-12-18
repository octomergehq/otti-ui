/**
 * Commands: the running commands of the chat and its sub-agents, each with Stop, and Stop all in the head from two of
 * them; the selected one shows its live output under it as a terminal (its prompt, its command and what it wrote),
 * with Copy, and Expand opens it in the Command tab. The last finished ones follow, with their exit codes, durations
 * and ages, and their output a selection away. One selection runs through both lists; the arrow keys move it. The head
 * says what runs. A teammate (`team`) reads the same, through the team, without Stop, which is the owner's.
 */
import { TONE } from "@/app/sidebar/tones";
import { setStoredSize, useStoredSize } from "@/app/components/stored-size";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Bot, ChevronDown, CircleCheck, CircleStop, CircleX, LoaderCircle, Maximize2, Square, Terminal, TriangleAlert } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { processAgentName } from "../process-scope";
import { ProcessTerminal, TerminalCopyMenu } from "../process-terminal";
import { ProcessElapsed, ProcessStopButton, ProcessStopConfirmation, formatProcessDuration, useProcessStopRequest } from "../running-processes-dialog";
import { useProcessRunOutput, type ProcessOutputState } from "../use-process-run-output";
import { ChatSidebarBody, ChatSidebarHead, Dotted } from "./chat-sidebar-head";
import { effectiveRun, isRunActive, runEndedAt, runEnding, runTitle, useChatProcessRuns, useProcessStops, useRecentProcessRuns, type ProcessRun } from "./commands/process-runs";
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

/** Whether the reader folded the finished commands, kept in this browser (every tab follows at once). */
const FINISHED_FOLDED_KEY = "r5d:chat-sidebar-finished-folded";

export function CommandsTab({ sessionId, team = null, onOpenCommand }: CommandsTabProps) {
  const id = useId();
  const finishedId = `${id}-finished`;
  const runs = useChatProcessRuns(sessionId, { team });
  const running = runs.processes;
  const runningListed = runs.listed;
  const listedRuns = runningListed ? running : null;
  const finished = useRecentProcessRuns(sessionId, { team, running: listedRuns }).processes;
  const stops = useProcessStops(listedRuns);
  const reader = useMemo(() => (team === null ? null : { team, sessionId }), [team, sessionId]);
  const finishedFolded = useStoredSize(FINISHED_FOLDED_KEY) === 1;
  const { request, confirmation } = useProcessStopRequest();
  const now = useNow(30_000);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Until the reader picks a command, the newest running one shows its output.
  const chosen = useRef(false);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const items = useRef(new Map<string, HTMLLIElement>());

  const runningIds = useMemo(() => new Set(running.map((run) => run.runId)), [running]);
  const selectedRunning = selectedId ? (running.find((run) => run.runId === selectedId) ?? null) : null;
  // The selected command as it last ran: when it ends it stays where it ran, with its output, until the selection moves on.
  const [kept, setKept] = useState<ProcessRun | null>(null);
  useEffect(() => {
    if (selectedRunning) setKept(selectedRunning);
  }, [selectedRunning]);
  // Once the selection moved on, it lists with the finished ones, also when it is selected again.
  useEffect(() => {
    setKept((current) => (current && current.runId !== selectedId ? null : current));
  }, [selectedId]);
  const keptRun = kept && kept.runId === selectedId && !selectedRunning ? (finished.find((run) => run.runId === kept.runId) ?? kept) : null;
  const rows = useMemo(() => (keptRun ? [...running, keptRun].sort(startedFirst) : running), [running, keptRun]);
  const finishedRows = useMemo(() => finished.filter((run) => !runningIds.has(run.runId) && run.runId !== keptRun?.runId), [finished, runningIds, keptRun]);
  const order = useMemo(() => [...rows, ...(finishedFolded ? [] : finishedRows)].map((run) => run.runId), [rows, finishedRows, finishedFolded]);
  const selectedRun = rows.find((run) => run.runId === selectedId) ?? finishedRows.find((run) => run.runId === selectedId) ?? null;

  useEffect(() => {
    if (!chosen.current && selectedId === null && running[0]) setSelectedId(running[0].runId);
  }, [running, selectedId]);
  // A selection that left both lists (an older finished command dropped out of the last 10) is gone.
  useEffect(() => {
    if (selectedId !== null && !selectedRun && runningListed) setSelectedId(null);
  }, [selectedId, selectedRun, runningListed]);
  // The selected command's output, read from its end while the tab shows it: every 2 s, since the sidebar may show it
  // for as long as the chat is open (the Command tab, opened to read, keeps the dialog's 750 ms).
  const output = useProcessRunOutput(selectedRun?.runId ?? "", selectedRun?.status ?? "running", { start: "end", enabled: selectedRun !== null, pollMs: 2_000, reader });
  useEffect(() => {
    if (selectedId) items.current.get(selectedId)?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  const select = (runId: string | null) => {
    chosen.current = true;
    setSelectedId(runId);
  };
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
    if (!next) return;
    select(next);
    buttons.current.get(next)?.focus();
  };
  // One row of the lists takes the Tab key: the selected one, else the first.
  const tabbable = selectedId !== null && order.includes(selectedId) ? selectedId : (order[0] ?? null);
  const stoppable = running.filter((run) => !stops.isStopping(run));
  const unresolved = running.filter((run) => run.status === "unresolved").length;

  const row = (run: ProcessRun, compact: boolean) => (
    <CommandRow
      key={run.runId}
      run={run}
      agentName={processAgentName(run, sessionId)}
      selected={run.runId === selectedId}
      tabbable={run.runId === tabbable}
      compact={compact}
      output={run.runId === selectedId ? output : null}
      stopping={stops.isStopping(run)}
      now={now}
      itemRef={(element) => {
        if (element) items.current.set(run.runId, element);
        else items.current.delete(run.runId);
      }}
      buttonRef={(element) => {
        if (element) buttons.current.set(run.runId, element);
        else buttons.current.delete(run.runId);
      }}
      onSelect={() => select(run.runId === selectedId ? null : run.runId)}
      onKeyDown={(event) => onRowKeyDown(event, run.runId)}
      onStop={!reader && runningIds.has(run.runId) ? () => request([run], buttons.current.get(run.runId)) : null}
      onExpand={() => onOpenCommand(run.runId)}
    />
  );

  // What runs, at a glance; with nothing running the body says so.
  const meta = !runningListed ? (
    <span className="flex items-center gap-[5px]">
      <LoaderCircle aria-hidden="true" className="size-3 animate-spin" />
      Loading…
    </span>
  ) : running.length ? (
    <span className={cn("flex min-w-0 items-center gap-[5px] font-medium whitespace-nowrap", TONE.liveText)}>
      <LoaderCircle aria-hidden="true" className="size-3 shrink-0 animate-spin" />
      {running.length} running
      {unresolved ? (
        <span className="min-w-0 truncate font-normal text-amber-700 dark:text-amber-400" title={`${unresolved} stop${unresolved === 1 ? "" : "s"} unconfirmed`}>
          · {unresolved} unconfirmed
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
          !reader && running.length >= 2 ? (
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
      <ChatSidebarBody className="pt-1.5 pb-2">
        {rows.length ? (
          <ul aria-label="Running commands" className="flex flex-col gap-0.5 px-1.5">
            {rows.map((run) => row(run, false))}
          </ul>
        ) : runningListed ? (
          <div className="flex flex-col items-center gap-1.5 px-6 pt-4 pb-3 text-center text-xs leading-[17px] text-muted-foreground">
            <span aria-hidden="true" className="mb-1 grid size-9 place-items-center rounded-full bg-muted">
              <Terminal className="size-4" />
            </span>
            <span className="text-[13px] font-medium text-foreground">No commands running</span>
            <span>Commands the agent and its sub-agents start show here while they run, with their output.</span>
          </div>
        ) : null}
        {finishedRows.length ? (
          <>
            <button
              type="button"
              aria-expanded={!finishedFolded}
              aria-controls={finishedId}
              onClick={() => setStoredSize(FINISHED_FOLDED_KEY, finishedFolded ? 0 : 1)}
              className="mt-1 flex h-[30px] w-full shrink-0 cursor-pointer items-center gap-1.5 rounded-md pr-2.5 pl-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <ChevronDown aria-hidden="true" className={cn("size-3 text-muted-foreground/70 transition-transform", finishedFolded && "-rotate-90")} />
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Finished</span>
              <span className="text-[11.5px] text-muted-foreground tabular-nums">{finishedRows.length}</span>
            </button>
            {!finishedFolded ? (
              <ul id={finishedId} aria-label="Finished commands" className="flex flex-col gap-0.5 px-1.5">
                {finishedRows.map((run) => row(run, true))}
              </ul>
            ) : null}
          </>
        ) : null}
      </ChatSidebarBody>
      <ProcessStopConfirmation confirmation={confirmation} processes={running} stopping={stops.isStopping} onStop={stops.stop} />
    </>
  );
}

/** What Commands' place in the strip says while another tab is open, or the sidebar is folded: what runs, the newest
 * first, and the stops the worker couldn't confirm. It reads the tab's query: nothing more is fetched for it. */
export function useCommandsBadge({ sessionId, team = null }: { sessionId: string; team?: string | null }): CommandsBadge {
  const { processes } = useChatProcessRuns(sessionId, { team });
  return useMemo(
    () => ({
      running: [...processes].sort(startedFirst).map((run) => runTitle(run)),
      unresolved: processes.filter((run) => run.status === "unresolved").length,
    }),
    [processes],
  );
}

const startedFirst = (a: ProcessRun, b: ProcessRun) => b.startedAt.localeCompare(a.startedAt) || a.runId.localeCompare(b.runId);

/** How a command stands, in a few words, for assistive technology. */
function statusWords(run: ProcessRun, stopping: boolean): string {
  if (run.status === "unresolved") return stopping ? "stopping" : "stop unconfirmed";
  if (isRunActive(run)) return stopping ? "stopping" : run.status === "starting" ? "starting" : "running";
  return runEnding(run).text;
}

function StatusIcon({ run, stopping }: { run: ProcessRun; stopping: boolean }) {
  const className = "mt-px size-4 shrink-0";
  if (run.status === "unresolved" && !stopping) return <TriangleAlert aria-hidden="true" className={cn(className, "text-amber-500")} />;
  if (isRunActive(run)) return <LoaderCircle aria-hidden="true" className={cn(className, "animate-spin", stopping ? TONE.bad : TONE.live)} />;
  if (run.status === "cancelled") return <CircleStop aria-hidden="true" className={cn(className, "text-muted-foreground")} />;
  return runEnding(run).failed ? <CircleX aria-hidden="true" className={cn(className, TONE.bad)} /> : <CircleCheck aria-hidden="true" className={cn(className, "text-green-500")} />;
}

function CommandRow({
  run: listed,
  agentName,
  selected,
  tabbable,
  compact,
  output,
  stopping,
  now,
  itemRef,
  buttonRef,
  onSelect,
  onKeyDown,
  onStop,
  onExpand,
}: {
  run: ProcessRun;
  /** The sub-agent that started it, when it is not this chat. */
  agentName: string | null;
  selected: boolean;
  tabbable: boolean;
  /** A finished command in its list: one line, until it is selected. */
  compact: boolean;
  /** The selected command's output. */
  output: ProcessOutputState | null;
  stopping: boolean;
  now: number;
  itemRef: Ref<HTMLLIElement>;
  buttonRef: Ref<HTMLButtonElement>;
  onSelect: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  /** Asks to stop it; null for a command that no longer runs. */
  onStop: (() => void) | null;
  onExpand: () => void;
}) {
  const run = effectiveRun(listed, output);
  const active = isRunActive(run);
  const title = runTitle(run);
  const ending = active ? null : runEnding(run);
  const oneLine = compact && !selected;
  const stop = onStop && active ? onStop : null;
  const outputId = `command-output-${run.runId}`;
  const label = `${title.text}: ${statusWords(run, stopping)}${agentName ? `, sub-agent ${agentName}` : ""}`;
  const status = run.status === "unresolved" && !stopping ? (
    <span key="status" className="text-amber-700 dark:text-amber-400" title={run.error}>Stop unconfirmed</span>
  ) : active && stopping ? (
    <span key="status" className={TONE.badText}>Stopping…</span>
  ) : ending ? (
    <span key="status" className={cn(ending.failed && "font-medium text-red-700 dark:text-red-400")}>{ending.text}</span>
  ) : null;
  const endedAt = runEndedAt(run);
  return (
    <li ref={itemRef} className={cn("rounded-lg", selected ? "bg-muted/75 ring-1 ring-border ring-inset" : "hover:bg-muted/50")}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start">
        <button
          ref={buttonRef}
          type="button"
          tabIndex={tabbable ? 0 : -1}
          aria-expanded={selected}
          aria-controls={selected ? outputId : undefined}
          aria-label={label}
          onClick={onSelect}
          onKeyDown={onKeyDown}
          className={cn(
            "grid min-w-0 cursor-pointer grid-cols-[16px_minmax(0,1fr)] gap-x-2 gap-y-px rounded-lg pr-1.5 pl-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            oneLine ? "items-center py-1.5" : "py-2",
            !selected && !stop && "col-span-2",
          )}
        >
          <span className={cn(!oneLine && (selected && output && !title.isCommand ? "row-span-2" : "row-span-3"))}>
            <StatusIcon run={run} stopping={stopping} />
          </span>
          {oneLine ? (
            <span className="flex min-w-0 items-baseline gap-2 text-xs">
              <span className={cn("min-w-0 truncate", TONE.t2, title.isCommand && "font-mono text-[11px]")}>{title.text}</span>
              <span className="ml-auto flex shrink-0 items-baseline gap-[5px] text-[11px] text-muted-foreground tabular-nums">
                <Dotted>
                  {[
                    status,
                    endedAt ? <span key="took">{formatProcessDuration((Date.parse(endedAt) - Date.parse(run.startedAt)) / 1000)}</span> : null,
                    endedAt ? <span key="age">{formatAge(endedAt, now)}</span> : null,
                  ]}
                </Dotted>
              </span>
            </span>
          ) : (
            <>
              <span className={cn("min-w-0 truncate text-[12.5px] leading-[17px] font-medium text-foreground", title.isCommand && "font-mono text-[12px]")}>{title.text}</span>
              {/* The terminal under a selected command shows its command line whole. */}
              {!title.isCommand && !(selected && output) ? <span className="min-w-0 truncate font-mono text-[11px] leading-4 text-muted-foreground">{run.command}</span> : null}
              <span className="flex min-w-0 items-center gap-[5px] overflow-hidden text-[11px] leading-4 whitespace-nowrap text-muted-foreground">
                <Dotted>
                  {[
                    agentName ? (
                      <span key="agent" className={cn("flex min-w-0 items-center gap-[3px]", TONE.ask)}>
                        <Bot aria-hidden="true" className="size-3 shrink-0" />
                        <span className="truncate">{agentName}</span>
                      </span>
                    ) : null,
                    <span key="worker" className="min-w-0 truncate">{run.workerLabel}</span>,
                    status,
                    <ProcessElapsed key="elapsed" startedAt={run.startedAt} active={active} endedAt={endedAt} />,
                  ]}
                </Dotted>
              </span>
            </>
          )}
        </button>
        {selected || stop ? (
          <span className="flex items-start gap-0.5 pt-1.5 pr-1.5">
            {selected && output ? <TerminalCopyMenu run={run} output={output} /> : null}
            {selected ? (
              <Button type="button" variant="ghost" size="icon-xs" onClick={onExpand} aria-label={`Open ${title.text} in its own tab`} title="Open in its own tab" className="cursor-pointer text-muted-foreground">
                <Maximize2 />
              </Button>
            ) : null}
            {stop ? (
              <ProcessStopButton
                compact
                stopping={stopping}
                onClick={stop}
                className={cn("[&_svg:not(.animate-spin)]:fill-current", run.status === "unresolved" && !stopping && "ring-1 ring-destructive/35 ring-inset")}
              />
            ) : null}
          </span>
        ) : null}
      </div>
      {selected && output ? (
        <div id={outputId} className="pr-2 pb-2 pl-8">
          <ProcessTerminal run={run} output={output} variant="tail" label={title.text} />
        </div>
      ) : null}
    </li>
  );
}
