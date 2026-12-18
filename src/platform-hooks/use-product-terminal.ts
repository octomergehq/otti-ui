import { routeWorkspaceSessionId } from "../platform-lib/workspace-request-context";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ProductTerminal, type TerminalMessage } from "../platform-lib/product-terminal";
const terminals = new Map<string, ProductTerminal>();

/**
 * A branch's terminal transport, one per address, worker and chat in this tab, so that a view that comes back (the
 * chat's panel opened again, the Shell page after a route change) attaches the shell it ran. `sessionId` is the chat
 * whose workbench the shell runs in: by default the chat whose page shows (`routeWorkspaceSessionId`); the Shell page
 * passes the chat a link named, to attach that chat's shell.
 */
export function useProductTerminal({
  projectId,
  branchName,
  workerLabel,
  sessionId: givenSessionId,
  onMessage,
}: {
  projectId: string;
  branchName: string;
  workerLabel?: string;
  sessionId?: string;
  onMessage: (message: TerminalMessage) => void;
}) {
  const [state, setState] = useState<"connecting" | "connected">("connecting");
  const callback = useRef(onMessage);
  callback.current = onMessage;
  const sessionId = givenSessionId ?? routeWorkspaceSessionId();
  const terminal = useMemo(() => {
    const url = `/api/product/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branchName)}/terminal${
      workerLabel ? `?workerLabel=${encodeURIComponent(workerLabel)}` : ""
    }`;
    const key = JSON.stringify([url, sessionId]);
    let value = terminals.get(key);
    if (!value) { value = new ProductTerminal(url, fetch, undefined, sessionId); terminals.set(key, value); }
    return value;
  }, [projectId, branchName, sessionId, workerLabel]);
  useEffect(() => terminal.attach({ message: message => callback.current(message), connection: setState }), [terminal]);
  const send = useCallback((message: Parameters<ProductTerminal["send"]>[0]) => terminal.send(message), [terminal]);
  const lastExit = useCallback(() => terminal.lastExit, [terminal]);
  const forgetExit = useCallback(() => terminal.forgetExit(), [terminal]);
  return { send, state, isConnected: state === "connected", lastExit, forgetExit };
}
