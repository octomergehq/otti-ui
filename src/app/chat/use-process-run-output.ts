import { apiErrorMessage } from "@/api/api-error";
import { client } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { useEffect, useRef, useState } from "react";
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
  /** The output is its owner's only: it may hold a secret that can't be recognized any more. */
  withheld: boolean;
  status: ProcessRunStatus;
  exitCode: number | undefined;
  signal: string | undefined;
  /** When the run ended, as its worker says; else, for one that ended while it was read, when this read saw it end. */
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
  withheld: false,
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
 * Mounted once per command whose output shows, shared by its terminal and its copy menu. It reads the output from its
 * beginning, or with `start: "end"` its last 32 KB in the order written: a live tail (Commands') need not read a long
 * output whole before it shows its end. The server answers both streams in the order the process wrote them
 * (`chunks`) when the worker recorded that order; otherwise each read's stdout comes before its stderr. Another run
 * starts from nothing: what was read of the one before never shows under it. `enabled: false` reads nothing, for a
 * command folded away. `pollMs` is how often a running command is read again: the dialog and the Command tab, which
 * someone opened to read, every 750 ms; Commands' tails, which a large desktop's sidebar shows for as long as the chat
 * is open, less often, and with `quietPollMs` less often still while a command writes nothing: each read that brings
 * nothing doubles the wait, up to `quietPollMs`, and output brings it back to `pollMs`. A page in a hidden browser tab
 * reads nothing until it shows again, and neither does a read that is `paused` (a terminal scrolled out of view) until
 * it resumes: it keeps its place, and its first read is made all the same. `listedStatus` is the run's status as its
 * list says it: what the read starts from, and when the list says the run ended while the read waits for its next
 * poll, it reads at once, so that a terminal that stays open as its command ends shows how it ended. A teammate
 * (`reader`) reads it through the team.
 */
export function useProcessRunOutput(
  runId: string,
  listedStatus: ProcessRunStatus,
  {
    start = "beginning",
    enabled = true,
    paused = false,
    pollMs = 750,
    quietPollMs = pollMs,
    reader = null,
  }: { start?: "beginning" | "end"; enabled?: boolean; paused?: boolean; pollMs?: number; quietPollMs?: number; reader?: ProcessReader | null } = {},
): ProcessOutputState {
  const [output, setOutput] = useState<RunOutput>(() => nothingRead(runId, listedStatus));
  const { client: ownClient } = useAccount();
  const readerTeam = reader?.team ?? null;
  const readerSession = reader?.sessionId ?? null;
  // Pausing keeps the read where it is (its cursor), so it is not a dependency of the read: the read checks it before
  // each poll, and resuming makes the poll it held back.
  const pausedNow = useRef(paused);
  const resume = useRef<() => void>(() => {});
  // Reads at once what a poll would read next (the list says the run ended).
  const readNow = useRef<() => void>(() => {});
  useEffect(() => {
    pausedNow.current = paused;
    // What a read failed with before the pause says nothing once it goes on.
    if (paused) setOutput((current) => (current.pollingError === undefined ? current : { ...current, pollingError: undefined }));
    else resume.current();
  }, [paused]);

  useEffect(() => {
    if (!enabled) return;
    const epoch = ++reads;
    let disposed = false;
    let cursor: string | undefined;
    let timeoutId: number | undefined;
    // A poll is scheduled (not yet made).
    let scheduled = false;
    let waitingToShow = false;
    // Reads in a row that brought nothing new from a running command.
    let quiet = 0;
    // What this read has gathered: until its first answer the state holds an earlier read's, of this run (shown
    // meanwhile) or of another.
    const ofThisRead = (current: RunOutput) => (current.runId === runId && current.epoch === epoch ? current : nothingRead(runId, listedStatus, epoch));

    // While the browser tab is hidden, or the read is paused, nothing is read: the next read waits until both allow it.
    const held = () => document.visibilityState === "hidden" || pausedNow.current;
    const onAllowed = () => {
      if (disposed || !waitingToShow || held()) return;
      waitingToShow = false;
      void poll();
    };
    resume.current = onAllowed;
    readNow.current = () => {
      if (disposed || !scheduled) return;
      window.clearTimeout(timeoutId);
      scheduled = false;
      if (held()) waitingToShow = true;
      else void poll();
    };
    const schedulePoll = (delay: number) => {
      scheduled = true;
      timeoutId = window.setTimeout(() => {
        scheduled = false;
        if (held()) {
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
            : await ownClient.getProcessRunOutput({ params: { runId }, query });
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
            withheld: snapshot.withheld === true,
            status: snapshot.status,
            exitCode: snapshot.exitCode,
            signal: snapshot.signal,
            endedAt: snapshot.completedAt ?? (ended ? new Date().toISOString() : current.endedAt),
            processError: snapshot.error,
            pollingError: undefined,
            isLoading: false,
          };
        });
        if (snapshot.truncated.stdoutHasMore || snapshot.truncated.stderrHasMore) {
          void poll();
        } else if (isActiveProcessStatus(snapshot.status)) {
          quiet = first || chunks.some((chunk) => chunk.text !== "") ? 0 : quiet + 1;
          schedulePoll(Math.min(pollMs * 2 ** quiet, Math.max(pollMs, quietPollMs)));
        }
      } catch (error) {
        if (disposed) return;
        // The first read is made while paused too: of a worker that isn't reporting it fails, which nobody needs to see
        // once it is back.
        const pollingError = pausedNow.current ? undefined : apiErrorMessage(error, "Failed to load process output");
        setOutput((current) => ({ ...ofThisRead(current), pollingError, isLoading: false }));
        schedulePoll(1_500);
      }
    };
    void poll();
    document.addEventListener("visibilitychange", onAllowed);
    return () => {
      disposed = true;
      resume.current = () => {};
      readNow.current = () => {};
      document.removeEventListener("visibilitychange", onAllowed);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
    // The status a run starts from matters only until its first answer (an ending is read below); another run, start,
    // reader or enabling reads anew.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, start, enabled, pollMs, quietPollMs, readerTeam, readerSession, ownClient]);
  const listedEnded = !isActiveProcessStatus(listedStatus);
  useEffect(() => {
    if (listedEnded) readNow.current();
  }, [listedEnded]);
  // Until this run's first answer: nothing read (a new read of the same run shows what the last one read meanwhile).
  return output.runId === runId ? output : nothingRead(runId, listedStatus);
}
