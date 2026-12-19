/**
 * Live file transfers of one chat. One poller per mounted chat
 * (`TransferProgressProvider`, around the transcript and the composer)
 * reads the session's durable transfer records. Each transfer has one live
 * view in the transcript: the row and result part of the call that started
 * it (the record's `toolCallId`). Polls, cancels and other calls show what
 * they recorded. While a transfer runs, the composer's banner shows it too
 * (`TransfersBanner`).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { TransferProgress } from "../../../shared/artifact-transfer-progress";
import { isToolRecord } from "../../../shared/tool-display-data";
import type { ArtifactTransferFinishedSignal } from "../../../shared/conversation";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useChatAccess, useNamesWorkers } from "./chat-access";
import { checkChatAfterNotFound } from "./chat-session-registry";
import { chatReadable } from "./deleted-chats";
import { displayText, isTransferProgress, transferFraction, transferProgressText } from "./transfer-display";

type TransferContextValue = {
  transfers: TransferProgress[];
  /** Request cancellation; rejects with `definite: true` when the server refused it. */
  cancel?: (operationId: string) => Promise<void>;
  /** Poll now, for a call whose recorded result says a transfer started that the list does not hold yet. */
  refresh?: () => void;
};

const TransferContext = createContext<TransferContextValue>({ transfers: [] });

/** A single durable-status poller for the entire mounted chat, including virtualized rows and the composer. It waits
 * while this tab deletes the chat and stops once the chat is gone (deleted-chats.ts). */
export function TransferProgressProvider({ sessionId, children }: { sessionId: string; children: ReactNode }) {
  const [transfers, setTransfers] = useState<TransferProgress[]>([]);
  const pollRef = useRef<() => void>(() => {});
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setTransfers([]);
    let polling = false;
    let gone = false;
    const poll = async () => {
      if (polling || gone || controller.signal.aborted) return;
      clearTimeout(timer);
      polling = true;
      let delay = 10000;
      try {
        if (!(await chatReadable(sessionId))) {
          gone = true;
          return;
        }
        if (controller.signal.aborted) return;
        const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/transfers`, { signal: controller.signal });
        // The chat may have been deleted elsewhere: its transport checks at once, and its page then says so.
        if (response.status === 404) checkChatAfterNotFound(sessionId);
        if (!response.ok) throw new Error("Transfer status unavailable");
        const value: unknown = await response.json();
        if (controller.signal.aborted) return;
        // Untrusted display data: records that do not validate are left out; the rows keep their recorded results.
        const valid = isToolRecord(value) && Array.isArray(value.transfers) ? value.transfers.filter(isTransferProgress) : [];
        setTransfers(valid);
        if (valid.some((transfer) => transfer.state === "running")) delay = 1000;
      } catch {
        // Keep the last known records; the next poll retries.
        if (!controller.signal.aborted) delay = 5000;
      } finally {
        polling = false;
        if (!controller.signal.aborted && !gone) timer = setTimeout(poll, delay);
      }
    };
    pollRef.current = () => void poll();
    void poll();
    window.addEventListener("focus", poll);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener("focus", poll);
      pollRef.current = () => {};
    };
  }, [sessionId]);
  const cancel = useCallback(
    async (operationId: string) => {
      const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/transfers/${encodeURIComponent(operationId)}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (!response.ok)
        throw Object.assign(new Error("Could not request cancellation. Check transfer status before retrying."), {
          definite: response.status >= 400 && response.status < 500,
        });
      pollRef.current();
    },
    [sessionId],
  );
  const refresh = useCallback(() => pollRef.current(), []);
  const value = useMemo(() => ({ transfers, cancel, refresh }), [transfers, cancel, refresh]);
  return <TransferContext.Provider value={value}>{children}</TransferContext.Provider>;
}

/** Every transfer record of the chat, running ones first. */
export function useTransfers(): TransferProgress[] {
  return useContext(TransferContext).transfers;
}

/**
 * The live record of the transfer a call started, if any: the record whose
 * `toolCallId` is the call's id. Only this call's row and result follow it.
 * `recorded` is the call's recorded result; a running transfer it reports
 * that the list does not hold yet asks the poller to look again.
 */
export function useStartedTransfer(toolCallId: string | undefined, recorded?: unknown): TransferProgress | undefined {
  const { transfers, refresh } = useContext(TransferContext);
  const transfer = toolCallId ? transfers.find((candidate) => candidate.toolCallId === toolCallId) : undefined;
  const missing = !!toolCallId && !transfer && isTransferProgress(recorded) && recorded.state === "running" && recorded.toolCallId === toolCallId;
  useEffect(() => {
    if (missing) refresh?.();
  }, [missing, refresh]);
  return transfer;
}

/** A transfer's fraction as a bar: `primary` on `muted`, 2 px on rows and 4 px in the result part. Null without a known size. */
export function TransferBar({ transfer, height = 4, className }: { transfer: TransferProgress; height?: 2 | 4; className?: string }) {
  const fraction = transferFraction(transfer);
  if (fraction === null) return null;
  return (
    <div
      role="progressbar"
      aria-label={`Transfer of ${transfer.filename}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fraction * 100)}
      className={cn("w-full overflow-hidden rounded-full bg-muted", height === 2 ? "h-0.5" : "h-1", className)}
    >
      <div className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${fraction * 100}%` }} />
    </div>
  );
}

/** Cancel transfer, with the request's outcome. Hidden from read-only team members. */
export function useTransferCancel(transfer: TransferProgress) {
  const { cancel } = useContext(TransferContext);
  const readOnly = useChatAccess().readOnly;
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState<string>();
  const available = !!cancel && !readOnly && transfer.state === "running";
  const request = async () => {
    if (!cancel) return;
    setRequesting(true);
    setError(undefined);
    try {
      await cancel(transfer.operationId);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Cancellation request failed");
      if (isToolRecord(failure) && failure.definite === true) setRequesting(false);
    }
  };
  const requested = requesting || transfer.cancelRequested === true;
  return { available, requested, error, request };
}

/**
 * The live card of a running transfer, in its starting call's result part:
 * a 4 px bar, "25.2 of 79.9 MB · 1.7 MB/s · 32s left", source → destination
 * (not in a teammate's read, which names no worker) and Cancel transfer.
 */
export function TransferLiveCard({ transfer }: { transfer: TransferProgress }) {
  const cancel = useTransferCancel(transfer);
  const namesWorkers = useNamesWorkers();
  return (
    <div className="min-w-0 space-y-1.5">
      <TransferBar transfer={transfer} />
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="text-xs tabular-nums text-muted-foreground">{transferProgressText(transfer, { speed: true })}</div>
          {namesWorkers ? (
            <div className="font-mono text-xs text-slate-700 [overflow-wrap:anywhere] dark:text-slate-200">
              {transfer.source} → {transfer.destination}
            </div>
          ) : null}
        </div>
        {cancel.available ? (
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={cancel.requested && !cancel.error} onClick={() => void cancel.request()}>
            {cancel.error ? "Cancellation unconfirmed" : cancel.requested ? "Cancellation requested" : "Cancel transfer"}
          </Button>
        ) : transfer.cancelRequested ? (
          <span className="text-xs text-muted-foreground">Cancellation requested</span>
        ) : null}
      </div>
      {cancel.error ? (
        <div role="alert" className="text-xs text-red-600 dark:text-red-400">
          {cancel.error}
        </div>
      ) : null}
    </div>
  );
}

export type TransferNoticeSummary = {
  /** "Transfer completed", "Transfer failed" or "Transfer cancelled". */
  verb: string;
  /** The file the transfer names, shown as code; absent when neither the notice nor the live record names one. */
  text?: string;
  /** `failure` for a failed transfer (red-600, dark red-400). */
  tone: "muted" | "failure";
  /** The transfer's end, as its notice says. */
  state: ArtifactTransferFinishedSignal["state"];
  /** The transfer the notice names. */
  operationId: string;
  /** A completed transfer's result, from its live record: the files the notice offers to preview are read from it (and from the transfer's call). */
  result?: unknown;
  /** Which way the files went, from the live record: `browser-to-worker`, `worker-to-browser` or `worker-to-worker`. */
  direction?: string;
};

function isTransferFinishedSignal(value: unknown): value is ArtifactTransferFinishedSignal {
  return isToolRecord(value) && !!displayText(value.operationId) && ["completed", "failed", "cancelled"].includes(value.state as string)
    && (value.filename === undefined || typeof value.filename === "string");
}

/**
 * The completion notice of a transfer as one notice row: "Transfer
 * completed" (failed, cancelled) and the file it names, from the notice's
 * `artifactTransferFinished`; the file falls back to the live record by
 * operation id, whose result names the files a completed transfer saved or
 * sent. Null for notices without the field (older notices show their text).
 */
export function useTransferNoticeSummary(signal: unknown): TransferNoticeSummary | null {
  const transfers = useTransfers();
  if (!isTransferFinishedSignal(signal)) return null;
  const live = transfers.find((transfer) => transfer.operationId === signal.operationId);
  const filename = displayText(signal.filename) ?? (live ? displayText(live.filename) : undefined);
  return {
    verb: signal.state === "completed" ? "Transfer completed" : signal.state === "failed" ? "Transfer failed" : "Transfer cancelled",
    ...(filename ? { text: filename } : {}),
    tone: signal.state === "failed" ? "failure" : "muted",
    state: signal.state,
    operationId: signal.operationId,
    ...(signal.state === "completed" && live?.state === "completed" ? { result: live.result } : {}),
    ...(live ? { direction: live.direction } : {}),
  };
}
