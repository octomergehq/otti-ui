import { routeWorkspaceSessionId } from "../platform-lib/workspace-request-context";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ProductTerminal, type TerminalLink, type TerminalMessage } from "../platform-lib/product-terminal";
const terminals = new Map<string, ProductTerminal>();

/** The branch, the worker and the chat whose shell a view shows. */
export type TerminalTarget = { projectId: string; branchName: string; workerLabel?: string; sessionId?: string };

function terminalOf({ projectId, branchName, workerLabel, sessionId }: TerminalTarget): ProductTerminal {
  const url = `/api/product/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branchName)}/terminal${
    workerLabel ? `?workerLabel=${encodeURIComponent(workerLabel)}` : ""
  }`;
  const key = JSON.stringify([url, sessionId]);
  let value = terminals.get(key);
  if (!value) { value = new ProductTerminal(url, fetch, undefined, sessionId); terminals.set(key, value); }
  return value;
}

/** The terminal a view of `target` shows from now on, in place of the one it opened in this tab: a shell chosen among a
 * chat's commands. The view attaches it when it mounts. */
export function showTerminal(target: TerminalTarget, terminalId: string) {
  terminalOf({ ...target, sessionId: target.sessionId ?? routeWorkspaceSessionId() }).show(terminalId, target.workerLabel);
}

/**
 * A branch's terminal transport, one per address, worker and chat in this tab, so that a view that comes back (the
 * chat's panel opened again, the Shell page after a route change) attaches the shell it ran. `sessionId` is the chat
 * whose workbench the shell runs in: by default the chat whose page shows (`routeWorkspaceSessionId`); the Shell page
 * passes the chat a link named, to attach that chat's shell. `link` says whether the shell answers, and what it waits
 * for while it doesn't.
 */
export function useProductTerminal({
  projectId,
  branchName,
  workerLabel,
  sessionId: givenSessionId,
  awaySince,
  onMessage,
}: TerminalTarget & {
  /** When the worker last checked in, while the account's list says that it is away; null while it is connected. */
  awaySince: number | null;
  onMessage: (message: TerminalMessage) => void;
}) {
  const [link, setLink] = useState<TerminalLink>({ state: "connecting", wait: null, keysWait: true });
  const callback = useRef(onMessage);
  callback.current = onMessage;
  const sessionId = givenSessionId ?? routeWorkspaceSessionId();
  const terminal = useMemo(() => terminalOf({ projectId, branchName, workerLabel, sessionId }), [projectId, branchName, sessionId, workerLabel]);
  useEffect(
    () =>
      terminal.attach({
        message: (message) => callback.current(message),
        connection: (next) => setLink((current) => (current.state === next.state && current.wait === next.wait && current.keysWait === next.keysWait ? current : next)),
      }),
    [terminal],
  );
  useEffect(() => {
    terminal.workerAway(awaySince);
    return () => terminal.workerAway(null);
  }, [terminal, awaySince]);
  const send = useCallback((message: Parameters<ProductTerminal["send"]>[0]) => terminal.send(message), [terminal]);
  const lastExit = useCallback(() => terminal.lastExit, [terminal]);
  const forgetExit = useCallback(() => terminal.forgetExit(), [terminal]);
  return { send, link, lastExit, forgetExit };
}
