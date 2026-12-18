import { client } from "@/api/client";
import { useEffect, useState } from "react";
import { appendProcessOutput, createProcessOutputBuffer, type ProcessOutputBuffer, type ProcessOutputChunk } from "./process-output-buffer";
import type { ProcessRunStatus } from "./running-processes-banner";
import { isPublicReadTeam } from "../../../shared/public-sessions";

/** Still there: running, starting, or unresolved, which may settle
 * at any moment and can be stopped again. */
export function isActiveProcessStatus(status: ProcessRunStatus): boolean {
  return status === "starting" || status === "running" || status === "unresolved";
}

export type ProcessOutputState = {
  /** Both streams in the order the process wrote them. */
  output: ProcessOutputBuffer;
  /** Bytes before the first byte read: a read from the end leaves out what came before. */
  skippedBytes: number;
  status: ProcessRunStatus;
  exitCode: number | undefined;
  signal: string | undefined;
  /** When this read saw the run end, for a run that ended while it was read; else undefined. */
  endedAt: string | undefined;
  processError: string | undefined;
  pollingError: string | undefined;
  isLoading: boolean;
};

/** The output read so far, the run it belongs to, and the read that gathered it (`epoch`). */
type RunOutput = ProcessOutputState & { runId: string; epoch: number };

const nothingRead = (runId: string, status: ProcessRunStatus, epoch = 0): RunOutput => ({
  runId,
  epoch,
  output: createProcessOutputBuffer(),
  skippedBytes: 0,
  status,
  exitCode: undefined,
  signal: undefined,
  endedAt: undefined,
  processError: undefined,
  pollingError: undefined,
  isLoading: true,
});

/** Each read of a run's output: a new one (another run, or the same one read again) starts its buffers anew. */
let reads = 0;

/** Where a teammate reads a shared session's commands: through the team, for
 * the session open on the page (the command may be one of its sub-agents'). */
export type ProcessReader = { team: string; sessionId: string };

/**
 * Mounted once per selected command, shared by its terminal and its copy menu. It reads the output from its
 * beginning, or with `start: "end"` its last 32 KB in the order written: a live tail (Commands') need not read a long
 * output whole before it shows its end. The server answers both streams in the order the process wrote them
 * (`chunks`) when the worker recorded that order; otherwise each read's stdout comes before its stderr. Another run
 * starts from nothing: what was read of the one before never shows under it. `enabled: false` reads nothing, for a
 * list whose selection is folded away. `pollMs` is how often a running command is read again: the dialog and the
 * Command tab, which someone opened to read, every 750 ms; Commands' tail, which a large desktop's sidebar shows for
 * as long as the chat is open, less often. A page in a hidden browser tab reads nothing until it shows again. A
 * teammate (`reader`) reads it through the team.
 */
export function useProcessRunOutput(
  runId: string,
  initialStatus: ProcessRunStatus,
  { start = "beginning", enabled = true, pollMs = 750, reader = null }: { start?: "beginning" | "end"; enabled?: boolean; pollMs?: number; reader?: ProcessReader | null } = {},
): ProcessOutputState {
  const [output, setOutput] = useState<RunOutput>(() => nothingRead(runId, initialStatus));
  const readerTeam = reader?.team ?? null;
  const readerSession = reader?.sessionId ?? null;

  useEffect(() => {
    if (!enabled) return;
    const epoch = ++reads;
    let disposed = false;
    let cursor: string | undefined;
    let timeoutId: number | undefined;
    let waitingToShow = false;
    // What this read has gathered: until its first answer the state holds an earlier read's, of this run (shown
    // meanwhile) or of another.
    const ofThisRead = (current: RunOutput) => (current.runId === runId && current.epoch === epoch ? current : nothingRead(runId, initialStatus, epoch));

    // While the browser tab is hidden nothing is read: the next read waits until the page shows again.
    const onVisible = () => {
      if (document.visibilityState !== "visible" || !waitingToShow) return;
      waitingToShow = false;
      void poll();
    };
    const schedulePoll = (delay: number) => {
      timeoutId = window.setTimeout(() => {
        if (document.visibilityState === "hidden") {
          waitingToShow = true;
          return;
        }
        void poll();
      }, delay);
    };
    const poll = async () => {
      try {
        const first = cursor === undefined;
        const query = { maxBytes: 64_000, ...(cursor ? { cursor } : start === "beginning" ? { from: "beginning" as const } : {}) };
        // A teammate reads it through the team, anyone a published conversation's through its public route.
        const response =
          readerTeam !== null && readerSession !== null
            ? isPublicReadTeam(readerTeam)
              ? await client.getPublicSessionProcessRunOutput({ params: { sessionId: readerSession, runId }, query })
              : await client.getTeamSessionProcessRunOutput({ params: { team: readerTeam, sessionId: readerSession, runId }, query })
            : await client.getProcessRunOutput({ params: { runId }, query });
        if (disposed) return;
        if (response.status !== 200) {
          setOutput((current) => ({ ...ofThisRead(current), pollingError: response.payload.error, isLoading: false }));
          if (response.status !== 404) schedulePoll(1_500);
          return;
        }

        const snapshot = response.payload;
        cursor = snapshot.nextCursor;
        const chunks: ProcessOutputChunk[] = snapshot.chunks ?? [
          { stream: "stdout", text: snapshot.stdoutChunk },
          { stream: "stderr", text: snapshot.stderrChunk },
        ];
        setOutput((previous) => {
          const current = ofThisRead(previous);
          const ended = isActiveProcessStatus(current.status) && !current.isLoading && !isActiveProcessStatus(snapshot.status);
          return {
            runId,
            epoch,
            output: appendProcessOutput(current.output, chunks),
            skippedBytes: first ? (snapshot.truncated.stdoutBytesSkipped ?? 0) + (snapshot.truncated.stderrBytesSkipped ?? 0) : current.skippedBytes,
            status: snapshot.status,
            exitCode: snapshot.exitCode,
            signal: snapshot.signal,
            endedAt: ended ? new Date().toISOString() : current.endedAt,
            processError: snapshot.error,
            pollingError: undefined,
            isLoading: false,
          };
        });
        if (snapshot.truncated.stdoutHasMore || snapshot.truncated.stderrHasMore) {
          void poll();
        } else if (isActiveProcessStatus(snapshot.status)) {
          schedulePoll(pollMs);
        }
      } catch (error) {
        if (disposed) return;
        setOutput((current) => ({
          ...ofThisRead(current),
          pollingError: error instanceof Error ? error.message : "Failed to load process output",
          isLoading: false,
        }));
        schedulePoll(1_500);
      }
    };
    void poll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
    // The status a run starts from matters only until its first answer; another run, start, reader or enabling reads anew.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, start, enabled, pollMs, readerTeam, readerSession]);
  // Until this run's first answer: nothing read (a new read of the same run shows what the last one read meanwhile).
  return output.runId === runId ? output : nothingRead(runId, initialStatus);
}
