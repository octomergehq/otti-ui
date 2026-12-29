import { Terminal } from "lucide-react";
import { Fragment, useRef, useState } from "react";
import type { SessionTarget } from "../../../shared/session-target";
import { useOptionalChatSidePanel } from "./chat-side-panel";
import { useChatProcessRuns, useProcessStops } from "./chat-sidebar/commands/process-runs";
import { openableShell, useOpenShell } from "./open-shell";
import { ProcessStopButton, ProcessStopConfirmation, RunningProcessesDialog, useProcessStopRequest } from "./running-processes-dialog";
import { processAgentLabel, processScopeText } from "./process-scope";
import { isStaleRun, LastReported, staleRunsText, staleStopHint } from "./stale-run";
import type { ProcessReader } from "./use-process-run-output";

/** `unresolved`: its worker could not confirm that it stopped; it
 * still counts as running, keeps its slot and can be stopped again. */
export type ProcessRunStatus = "starting" | "running" | "unresolved" | "exited" | "cancelled" | "failed";

export type ActiveProcessRun = {
  runId: string;
  /** The worker it runs on, which whoever reads a published chat isn't told. */
  workerLabel?: string;
  command: string;
  description?: string;
  cwd?: string;
  /** The directory as its terminal's prompt says it: `<slug>/<branch>/…` in a checkout, `$OTTI_ROOT/…` elsewhere in the
   * workspace. Told as its worker is. */
  cwdLabel?: string;
  status: ProcessRunStatus;
  startedAt: string;
  cancelRequested: boolean;
  /** Its worker isn't reporting now: the command is as it was when it last did, at `observedAt` (stale-run.tsx). */
  stale?: boolean;
  observedAt?: string | null;
  /** Why an unresolved one is unresolved, and what to do. */
  error?: string;
  /** The chat that started it: this one, or one of its subagents. */
  sessionId?: string;
  sessionName?: string;
  /** Where that chat works; absent for a teammate. */
  target?: SessionTarget;
  /** A shell its person opened, not a command (open-shell.ts). */
  shell?: { terminalId?: string };
};

/**
 * What a chat and its sub-agents run, above its composer where no sidebar lists it, with Stop, as Stop reaches its
 * agents. A teammate (`reader`) reads a shared session's through the team, without Stop. It reads the commands itself:
 * they report all the time, and neither the composer nor the page around it shows anything of them.
 */
export function RunningProcessesBanner({
  sessionId,
  reader = null,
}: {
  /** The chat open here; the list also holds its subagents' processes. */
  sessionId: string;
  /** A teammate reads the shared session's commands through the team. */
  reader?: ProcessReader | null;
}) {
  const runs = useChatProcessRuns(sessionId, { team: reader?.team ?? null });
  const processes = runs.processes;
  // Stops remain pending through the process's shutdown grace period.
  const { stop, isStopping: stopping } = useProcessStops(runs.listed ? processes : null);
  const onCancel = reader ? undefined : stop;
  const [dialog, setDialog] = useState<{ initialProcess: ActiveProcessRun | null } | null>(null);
  // The stop confirmation, as the sidebar's Commands and Command tabs ask it on a large desktop.
  const { request: requestStop, confirmation } = useProcessStopRequest();
  const bannerRef = useRef<HTMLButtonElement>(null);
  const panels = useOptionalChatSidePanel();
  const openShell = useOpenShell();
  const singleProcess = processes.length === 1 ? processes[0] : undefined;
  const singleShell = !!singleProcess && openableShell(singleProcess) !== null;
  // What runs, apart from the processes whose worker isn't reporting: those may have ended since.
  const current = processes.filter((process) => !isStaleRun(process));
  const stale = staleRunsText(processes);
  // Processes whose stop their worker could not confirm.
  const unresolved = current.filter((process) => process.status === "unresolved").length;

  return (
    <>
      {processes.length > 0 && (
        <div className="flex min-w-0 items-center gap-1 rounded-lg border border-border bg-background text-xs text-foreground">
          <button
            ref={bannerRef}
            type="button"
            aria-haspopup={singleShell ? undefined : "dialog"}
            aria-expanded={singleShell ? undefined : dialog !== null}
            onClick={() => {
              if (singleProcess && singleShell) openShell(singleProcess);
              // On a phone they are the chat's modal's: the one command, or the list.
              else if (!panels?.modal) setDialog({ initialProcess: singleProcess ?? null });
              else if (singleProcess) panels.openPanel("command", { run: singleProcess.runId });
              else panels.openPanel("commands");
            }}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <Terminal className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">
              {singleProcess ? (
                <>
                  <span className="block truncate font-medium">{singleProcess.description ?? "Shell command"}</span>
                  <ProcessFacts process={singleProcess} agentLabel={processAgentLabel(singleProcess, sessionId)} />
                </>
              ) : (
                <span>
                  {current.length === 0 ? "No process known to run" : current.length === 1 ? "1 process running" : `${current.length} processes running`}{" "}
                  {processScopeText(processes, sessionId)}
                  {unresolved > 0 && <span className="text-amber-700 dark:text-amber-300"> · {unresolved} stop unconfirmed</span>}
                  {stale && <span className="text-amber-700 dark:text-amber-300"> · {stale}</span>}
                </span>
              )}
            </span>
          </button>
          {singleProcess && onCancel && (
            <div className="pr-2">
              <ProcessStopButton compact stopping={stopping(singleProcess)} unavailable={staleStopHint(singleProcess)} onClick={() => requestStop([singleProcess])} />
            </div>
          )}
        </div>
      )}
      {dialog && (
        <RunningProcessesDialog
          processes={processes}
          initialProcess={dialog.initialProcess}
          sessionId={sessionId}
          stopping={stopping}
          onRequestStop={onCancel ? requestStop : undefined}
          reader={reader}
          onClose={() => setDialog(null)}
          onCloseAutoFocus={(event) => {
            if (bannerRef.current) {
              event.preventDefault();
              bannerRef.current.focus();
            }
          }}
        />
      )}
      {onCancel ? <ProcessStopConfirmation confirmation={confirmation} processes={processes} stopping={stopping} onStop={onCancel} /> : null}
    </>
  );
}

/** Under the one process's name: when its worker last reported it, or that its stop is unconfirmed, the sub-agent that runs
 * it, and its command line, but a shell's, which only names the program. */
function ProcessFacts({ process, agentLabel }: { process: ActiveProcessRun; agentLabel: string | null }) {
  const facts = [
    isStaleRun(process) ? (
      <LastReported run={process} className="font-sans" />
    ) : process.status === "unresolved" ? (
      <span className="font-sans text-amber-700 dark:text-amber-300" title={process.error}>
        Stop unconfirmed
      </span>
    ) : null,
    agentLabel,
    process.shell ? null : process.command,
  ].filter(Boolean);
  if (!facts.length) return null;
  return (
    <span className="block truncate font-mono text-[11px] text-muted-foreground">
      {facts.map((fact, index) => (
        <Fragment key={index}>
          {index ? " · " : null}
          {fact}
        </Fragment>
      ))}
    </span>
  );
}
