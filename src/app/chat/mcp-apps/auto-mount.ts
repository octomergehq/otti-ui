import { useEffect, useState } from "react";
import { fetchMcpAppToolCall, McpAppsApiError } from "./api";
import type { McpAppsStore } from "./store";
import { viewResourceUri } from "./tool-names";

const PROBE_INTERVAL_MS = 1500;
const PROBE_ATTEMPTS = 40;

/** The call whose view mounts by itself (see `autoMountToolCallId`), with what the transcript knows about it. */
export interface McpAppAutoMount {
  toolCallId: string;
  label: string;
  /** The recorded output; undefined while the call is still running. */
  output: unknown;
}

/**
 * Mount the current run's latest view, independently of whether its
 * transcript row is rendered (a virtualized row may be far off screen). A
 * call that is still running has no output yet, so the server is asked
 * whether its tool has a view, retrying until the call is admitted. A view
 * the user closed stays closed.
 */
export function useAutoMount(store: McpAppsStore, sessionId: string, enabled: boolean, autoMount: McpAppAutoMount | null) {
  const toolCallId = autoMount?.toolCallId ?? null;
  const running = autoMount !== null && autoMount.output === undefined;
  const outputUri = autoMount && !running ? viewResourceUri(autoMount.output) : null;
  const [probed, setProbed] = useState<{ toolCallId: string; resourceUri: string | null } | null>(null);
  const probedUri = probed && probed.toolCallId === toolCallId ? probed.resourceUri : undefined;

  useEffect(() => {
    if (!enabled || !toolCallId || !running || probedUri !== undefined) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const probe = async (attempt: number) => {
      try {
        const call = await fetchMcpAppToolCall(sessionId, toolCallId, abort.signal);
        if (!abort.signal.aborted) setProbed({ toolCallId, resourceUri: call.resourceUri });
      } catch (error) {
        if (abort.signal.aborted) return;
        // The call may not be admitted yet: keep asking for a while.
        if (error instanceof McpAppsApiError && error.status === 404 && attempt < PROBE_ATTEMPTS) timer = setTimeout(() => void probe(attempt + 1), PROBE_INTERVAL_MS);
        else setProbed({ toolCallId, resourceUri: null });
      }
    };
    void probe(0);
    return () => {
      abort.abort();
      if (timer) clearTimeout(timer);
    };
  }, [enabled, probedUri, running, sessionId, toolCallId]);

  const hasView = running ? Boolean(probedUri) : outputUri !== null;
  const label = autoMount?.label ?? "";
  useEffect(() => {
    if (!enabled || !toolCallId || !hasView) return;
    if (store.getSnapshot().has(toolCallId)) {
      store.setLabel(toolCallId, label);
      return;
    }
    if (store.wasDismissed(toolCallId)) return;
    store.activate(toolCallId, "auto", label);
  }, [enabled, hasView, label, store, toolCallId]);
}
