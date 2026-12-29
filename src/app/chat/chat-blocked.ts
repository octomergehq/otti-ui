import { createContext, useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import type { AgentStatus } from "../../../shared/chat-session";

/**
 * Whether a chat takes no message now, only a Stop: its interrupted agent goes on by itself, or waits for Reconcile and
 * resume. A message sent then is refused (`isBlockedRefusal`).
 */
export function isBlockedStatus(status: AgentStatus): boolean {
  return status.status === "paused";
}

/** Whether the open chat does, for what sends to it from its page without knowing its status: message editors and the
 * panels that answer the agent's requests. */
export const ChatBlockedContext = createContext(false);

/**
 * Ends a failure that only said that the chat takes no message (`blocked`) once it takes them again, because its agent
 * has continued or was stopped, or its owner's account is enabled again: until then it is true, and afterwards it would
 * keep people from sending. Any other failure stays.
 */
export function useBlockedFailureEnds<Failure extends { blocked?: true }>(blocked: boolean, setFailure: Dispatch<SetStateAction<Failure | null>>): void {
  const before = useRef(blocked);
  useEffect(() => {
    if (before.current && !blocked) setFailure((shown) => (shown?.blocked ? null : shown));
    before.current = blocked;
  }, [blocked, setFailure]);
}
