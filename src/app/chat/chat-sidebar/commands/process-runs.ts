import { api, queryClient } from "@/api/client";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { ActiveProcessRun } from "../../running-processes-banner";
import { isActiveProcessStatus, type ProcessOutputState } from "../../use-process-run-output";
import { isPublicReadTeam } from "../../../../../shared/public-sessions";

/** A command as the lists read it: a running one (`ActiveProcessRun`), or one that ended, with how and when. */
export type ProcessRun = ActiveProcessRun & {
  updatedAt?: string;
  completedAt?: string;
  /** 128 + the signal for a run a signal ended; absent when unknown. */
  exitCode?: number;
  signal?: string;
};

/** How many finished commands Commands lists: the last 10 of the chat and its sub-agents. */
export const FINISHED_COMMANDS = 10;

const NO_RUNS: ProcessRun[] = [];

/** The query key of a shared session's commands as a teammate reads them (`getTeamSessionProcessRuns`), or a published
 * conversation's as anyone does (`PUBLIC_READ_TEAM`: `getPublicSessionProcessRuns`). */
export const teamProcessRunsKey = (team: string, sessionId: string, state: "running" | "ended") => ["getTeamSessionProcessRuns", team, sessionId, state] as const;

/**
 * The running commands of a chat and its sub-agents. The composer's banner reads the same query under the same
 * key (prompt.tsx), so the banner, Commands and its badge share one cache and one poll. A teammate (`team`) reads the
 * shared session's through the team ("A teammate's sidebar"): its agent's and its readable sub-agents'
 * commands, under a key of its own. `listed`: the list was read, so an empty one means nothing runs.
 */
export function useChatProcessRuns(sessionId: string, { team = null, enabled = true }: { team?: string | null; enabled?: boolean } = {}) {
  const own = api.getActiveProcessRuns.useQuery({
    queryKey: ["getActiveProcessRuns", "chat", sessionId],
    queryData: { query: { sessionId, includeSubagents: "true" as const } },
    enabled: enabled && team === null,
    refetchInterval: 3000,
  });
  const publicRead = isPublicReadTeam(team);
  const shared = api.getTeamSessionProcessRuns.useQuery({
    queryKey: [...teamProcessRunsKey(team ?? "", sessionId, "running")],
    queryData: { params: { team: team ?? "", sessionId }, query: { state: "running" as const } },
    enabled: enabled && team !== null && !publicRead,
    refetchInterval: 3000,
    retry: false,
  });
  const published = api.getPublicSessionProcessRuns.useQuery({
    queryKey: [...teamProcessRunsKey(team ?? "", sessionId, "running")],
    queryData: { params: { sessionId }, query: { state: "running" as const } },
    enabled: enabled && publicRead,
    refetchInterval: 3000,
    retry: false,
  });
  const query = team === null ? own : publicRead ? published : shared;
  const listed = query.data?.status === 200 ? query.data.payload : null;
  return { query, listed: listed !== null, processes: listed ? (listed.processes as ProcessRun[]) : NO_RUNS };
}

/**
 * The last finished commands of a chat and its sub-agents, the last one first. The change feed refreshes them when a
 * run ends, and so does a command leaving the running list (`running`), which means it has just ended; a slow poll
 * covers the rest, as the running list's own poll does. A teammate's (`team`), whom the owner's change feed doesn't
 * reach, follow the running list and the poll.
 */
export function useRecentProcessRuns(sessionId: string, { team = null, enabled = true, running }: { team?: string | null; enabled?: boolean; running: readonly ProcessRun[] | null }) {
  const own = api.getRecentProcessRuns.useQuery({
    queryKey: ["getRecentProcessRuns", sessionId],
    queryData: { query: { sessionId, includeSubagents: "true" as const, limit: FINISHED_COMMANDS } },
    enabled: enabled && team === null,
    refetchInterval: 30_000,
  });
  const publicRead = isPublicReadTeam(team);
  const shared = api.getTeamSessionProcessRuns.useQuery({
    queryKey: [...teamProcessRunsKey(team ?? "", sessionId, "ended")],
    queryData: { params: { team: team ?? "", sessionId }, query: { state: "ended" as const, limit: FINISHED_COMMANDS } },
    enabled: enabled && team !== null && !publicRead,
    refetchInterval: 30_000,
    retry: false,
  });
  const published = api.getPublicSessionProcessRuns.useQuery({
    queryKey: [...teamProcessRunsKey(team ?? "", sessionId, "ended")],
    queryData: { params: { sessionId }, query: { state: "ended" as const, limit: FINISHED_COMMANDS } },
    enabled: enabled && publicRead,
    refetchInterval: 30_000,
    retry: false,
  });
  const before = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    if (!running) return;
    const now = new Set(running.map((run) => run.runId));
    const ended = before.current ? [...before.current].some((runId) => !now.has(runId)) : false;
    before.current = now;
    if (ended) void queryClient.invalidateQueries({ queryKey: team === null ? ["getRecentProcessRuns", sessionId] : [...teamProcessRunsKey(team, sessionId, "ended")] });
  }, [running, sessionId, team]);
  const query = team === null ? own : publicRead ? published : shared;
  const listed = query.data?.status === 200 ? query.data.payload : null;
  return { query, listed: listed !== null, processes: listed ? (listed.processes as ProcessRun[]) : NO_RUNS };
}

/** When a run ended: its completion as the lists say it, else as the read of its output does (it may see the end before
 * they do), else its last update (a record from before `completedAt`). */
export function runEndedAt(run: Pick<ProcessRun, "completedAt" | "updatedAt">, output?: Pick<ProcessOutputState, "endedAt"> | null): string | undefined {
  return run.completedAt ?? output?.endedAt ?? run.updatedAt;
}

/** What a command is called in a list: the description its agent gave it, else its command line. */
export function runTitle(run: Pick<ProcessRun, "description" | "command">): { text: string; isCommand: boolean } {
  const description = run.description?.trim();
  return description ? { text: description, isCommand: false } : { text: run.command || "Shell command", isCommand: !!run.command };
}

/** A run that ended, as its exit code says it: `exit 0`, `exit 1`, or that it was stopped. */
export function runEnding(run: Pick<ProcessRun, "status" | "exitCode" | "signal">): { text: string; failed: boolean } {
  if (run.status === "cancelled") return { text: run.signal ? `stopped (${run.signal})` : "stopped", failed: false };
  if (run.exitCode !== undefined) return { text: `exit ${run.exitCode}`, failed: run.exitCode !== 0 };
  return { text: run.status === "failed" ? "failed" : "ended", failed: run.status === "failed" };
}

export const isRunActive = (run: Pick<ProcessRun, "status">) => isActiveProcessStatus(run.status);

/** A command as its own output says it: a command whose output was read may have ended before the lists say so. */
export function effectiveRun(run: ProcessRun, output: ProcessOutputState | null): ProcessRun {
  if (!output || output.isLoading || isActiveProcessStatus(output.status) || !isRunActive(run)) return run;
  return { ...run, status: output.status, exitCode: output.exitCode ?? run.exitCode, signal: output.signal ?? run.signal };
}

/**
 * Commands whose stop this page sent, until they leave the running list: a stop waits for its command to end, which
 * can take its whole shutdown grace period, and several can be stopping at once. Commands and the Command tab
 * share them, so a command stopped in one reads "Stopping…" in the other.
 */
let stoppingRunIds: ReadonlySet<string> = new Set();
const stopListeners = new Set<() => void>();
function setStoppingRunIds(next: ReadonlySet<string>) {
  if (next === stoppingRunIds) return;
  stoppingRunIds = next;
  for (const listener of stopListeners) listener();
}
const subscribeStops = (listener: () => void) => {
  stopListeners.add(listener);
  return () => {
    stopListeners.delete(listener);
  };
};
const currentStops = () => stoppingRunIds;

/**
 * Stops commands of the chat (`stop`) and says which read as stopping (`isStopping`): those whose stop was sent and
 * those whose worker got it (`cancelRequested`). `listed`: the running list as last read; a stop of a command that
 * left it is over.
 */
export function useProcessStops(listed: readonly ProcessRun[] | null) {
  const stopping = useSyncExternalStore(subscribeStops, currentStops, currentStops);
  const { mutateAsync } = api.cancelActiveProcessRun.useMutation();
  useEffect(() => {
    if (!listed) return;
    const ids = new Set(listed.map((run) => run.runId));
    const kept = new Set([...stoppingRunIds].filter((runId) => ids.has(runId)));
    if (kept.size !== stoppingRunIds.size) setStoppingRunIds(kept);
  }, [listed]);
  const stop = useCallback(
    (runIds: string[]) => {
      setStoppingRunIds(new Set([...stoppingRunIds, ...runIds]));
      for (const runId of runIds)
        void mutateAsync({ params: { runId }, body: {} })
          .catch(() => {
            // The stop was not delivered: offer it again.
            setStoppingRunIds(new Set([...stoppingRunIds].filter((id) => id !== runId)));
          })
          .finally(() => {
            void queryClient.invalidateQueries({ queryKey: ["getActiveProcessRuns"] });
            void queryClient.invalidateQueries({ queryKey: ["getRecentProcessRuns"] });
          });
    },
    [mutateAsync],
  );
  const isStopping = useCallback((run: Pick<ProcessRun, "runId" | "cancelRequested">) => stopping.has(run.runId) || run.cancelRequested, [stopping]);
  return { stop, isStopping };
}
