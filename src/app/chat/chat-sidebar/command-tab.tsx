/**
 * A command's whole output in a closable tab of the sidebar, opened by Expand on a command in Commands: its
 * head names it, with how long it has run (or how it ended), Wrap, Copy, Stop while it runs and Close;
 * its body is the command's terminal (process-terminal.tsx), with a line naming the sub-agent that started it, if one
 * did. The terminal follows the output's end while it runs. A teammate (`team`) reads it through the team, without Stop.
 */
import { api, isErrorResponse } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { TONE } from "@/app/sidebar/tones";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Bot, LoaderCircle, Terminal, X } from "lucide-react";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { processAgentName } from "../process-scope";
import { ProcessTerminal, TerminalCopyMenu, TerminalWrapToggle, useTerminalWrap } from "../process-terminal";
import { ProcessElapsed, ProcessStopButton, ProcessStopConfirmation, useProcessStopRequest } from "../running-processes-dialog";
import { isStaleRun, LastReported, staleStopHint } from "../stale-run";
import { useProcessRunOutput } from "../use-process-run-output";
import { effectiveRun, isRunActive, runEndedAt, runEnding, runTitle, useChatProcessRuns, useProcessStops, type ProcessRun } from "./commands/process-runs";
import { ChatSidebarBody, ChatSidebarDialogContext, ChatSidebarHead, ChatSidebarPlaceholder, Dotted } from "./chat-sidebar-head";
import { isPublicReadTeam } from "../../../../shared/public-sessions";

export type CommandTabProps = {
  /** The chat open here; the command may be one of its sub-agents'. */
  sessionId: string;
  /** A teammate reads the shared session's command through `team`: read-only, without Stop. Null or absent for the owner. */
  team?: string | null;
  runId: string;
  /** The tab's ×: the sidebar returns to the tab it showed before. */
  onClose: () => void;
};

export function CommandTab({ sessionId, team = null, runId, onClose }: CommandTabProps) {
  // A running command is read from the chat's running list (Commands' and the composer's); one that ended, or one this
  // tab shows from the address, by its id, for as long as its worker keeps it.
  const runs = useChatProcessRuns(sessionId, { team });
  const listed = runs.processes.find((run) => run.runId === runId) ?? null;
  const [known, setKnown] = useState<ProcessRun | null>(null);
  useEffect(() => {
    if (listed) setKnown(listed);
  }, [listed]);
  const account = useAccount();
  const ownLookup = account.api.getProcessRun.useQuery({
    queryKey: account.key(["getProcessRun", runId]),
    queryData: { params: { runId } },
    enabled: team === null && (runs.listed || runs.query.isError) && !listed,
    retry: false,
  });
  const publicRead = isPublicReadTeam(team);
  const sharedLookup = api.getTeamSessionProcessRun.useQuery({
    queryKey: ["getTeamSessionProcessRun", team, sessionId, runId],
    queryData: { params: { team: team ?? "", sessionId, runId } },
    enabled: team !== null && !publicRead && (runs.listed || runs.query.isError) && !listed,
    retry: false,
  });
  const publishedLookup = api.getPublicSessionProcessRun.useQuery({
    queryKey: ["getPublicSessionProcessRun", sessionId, runId],
    queryData: { params: { sessionId, runId } },
    enabled: publicRead && (runs.listed || runs.query.isError) && !listed,
    retry: false,
  });
  const lookup = team === null ? ownLookup : publicRead ? publishedLookup : sharedLookup;
  const found = lookup.data?.status === 200 ? (lookup.data.payload as ProcessRun) : null;
  const run = listed ?? (found?.runId === runId ? found : null) ?? (known?.runId === runId ? known : null);
  const stops = useProcessStops(runs.listed ? runs.processes : null);
  const { request, confirmation } = useProcessStopRequest();
  const reader = useMemo(() => (team === null ? null : { team, sessionId }), [team, sessionId]);
  // Nothing to read while its worker isn't reporting: the read goes on once it is.
  const output = useProcessRunOutput(runId, run?.status ?? "running", { enabled: run !== null, reader, paused: run !== null && isStaleRun(run) });
  const [wrap, setWrap] = useTerminalWrap();
  const current = run ? effectiveRun(run, output) : null;
  const active = current ? isRunActive(current) : false;
  const stale = current ? isStaleRun(current) : false;
  const stopping = current ? stops.isStopping(current) : false;
  const title = current ? runTitle(current) : null;
  const closeButton = useRef<HTMLButtonElement>(null);
  // In a dialog (the chat's modal on a phone) the head has Close already.
  const framed = useContext(ChatSidebarDialogContext) !== null;
  const close = framed ? null : (
    <Button ref={closeButton} type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close" title="Close" className="size-7 cursor-pointer text-muted-foreground">
      <X className="size-[15px]" />
    </Button>
  );

  if (!current || !title) {
    // Its worker no longer keeps it or it was deleted from the chat (404), or the command could not be read now (a worker
    // not reporting, the network).
    const gone = isErrorResponse(lookup.error) && lookup.error.status === 404;
    const failed = lookup.isError && !gone;
    const reason = isErrorResponse(lookup.error) ? (lookup.error.payload as { error?: unknown } | null)?.error : lookup.error?.message;
    return (
      <>
        <ChatSidebarHead title={<><Terminal aria-hidden="true" className="size-[15px] shrink-0 text-muted-foreground" />Command</>} actions={close} />
        <ChatSidebarBody>
          {gone ? (
            <ChatSidebarPlaceholder>This command is no longer listed.</ChatSidebarPlaceholder>
          ) : failed ? (
            <p role="alert" className="px-4 py-6 text-sm text-destructive">
              The command could not be read{typeof reason === "string" && reason ? `: ${reason}` : ". Try again in a moment."}
            </p>
          ) : (
            <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground">
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              Loading the command…
            </p>
          )}
        </ChatSidebarBody>
      </>
    );
  }

  const agentName = processAgentName(current, sessionId);
  const ending = active ? null : runEnding(current);
  const endedAt = runEndedAt(current, output);
  return (
    <>
      <ChatSidebarHead
        title={
          <>
            <Terminal aria-hidden="true" className={cn("size-[15px] shrink-0", stale ? TONE.warn : active ? TONE.liveText : "text-muted-foreground")} />
            <span className={cn("min-w-0 truncate", title.isCommand && "font-mono text-[12.5px] font-medium")} title={title.text}>{title.text}</span>
          </>
        }
        // The name takes the room that the time and the exit code leave; they give way only once it is down to its first words.
        titleClassName="max-w-max shrink-0 grow basis-20"
        meta={
          stale ? (
            <LastReported run={current} short className="min-w-0 truncate" />
          ) : active ? (
            <>
              <LoaderCircle aria-hidden="true" className={cn("size-3 shrink-0 animate-spin", stopping ? TONE.bad : TONE.live)} />
              <ProcessElapsed startedAt={current.startedAt} active />
            </>
          ) : (
            <Dotted>
              {[
                ending ? <span key="ending">{ending}</span> : null,
                <ProcessElapsed key="took" startedAt={current.startedAt} active={false} endedAt={endedAt} />,
              ]}
            </Dotted>
          )
        }
        actions={
          <>
            <TerminalWrapToggle wrap={wrap} onChange={setWrap} className="size-7" />
            <TerminalCopyMenu run={current} output={output} className="size-7" />
            {active && listed && team === null ? (
              <ProcessStopButton
                stopping={stopping}
                unavailable={staleStopHint(current)}
                onClick={() => request([listed], closeButton.current)}
                className="ml-1 h-7 gap-1 px-2 text-xs ring-1 ring-destructive/35 ring-inset [&_svg]:size-3 [&_svg:not(.animate-spin)]:fill-current"
              />
            ) : null}
            {close}
          </>
        }
      />
      <ChatSidebarBody className="overflow-hidden">
        {agentName ? (
          <div className={cn("flex shrink-0 items-center gap-[3px] border-b border-border/60 px-3.5 py-2 text-xs", TONE.ask)}>
            <Bot aria-hidden="true" className="size-3 shrink-0" />
            <span className="min-w-0 truncate">{agentName}</span>
          </div>
        ) : null}
        <ProcessTerminal run={current} output={output} variant="full" label={title.text} wrap={wrap} />
      </ChatSidebarBody>
      <ProcessStopConfirmation confirmation={confirmation} processes={listed ? [listed] : []} stopping={stops.isStopping} onStop={stops.stop} />
    </>
  );
}
