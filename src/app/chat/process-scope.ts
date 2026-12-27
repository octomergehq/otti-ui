import type { ActiveProcessRun } from "./running-processes-banner";

/** The name of the subagent that started a process of a chat's list, when
 * that is not the chat open there: its name, else its ID. The list holds the
 * chat's processes and its subagents'. */
export function processAgentName(process: Pick<ActiveProcessRun, "sessionId" | "sessionName">, chatSessionId: string | undefined): string | null {
  if (!chatSessionId || !process.sessionId || process.sessionId === chatSessionId) return null;
  return process.sessionName?.trim() || process.sessionId;
}

/** Where a process of a chat's list runs, when that is not the chat open
 * there: the subagent that started it. */
export function processAgentLabel(process: ActiveProcessRun, chatSessionId: string | undefined): string | null {
  const name = processAgentName(process, chatSessionId);
  return name === null ? null : `Sub-agent: ${name}`;
}

/** "in this chat", or "in this chat and its sub-agents" once a subagent's
 * process is among them. */
export function processScopeText(processes: ActiveProcessRun[], chatSessionId: string | undefined): string {
  return processes.some((process) => processAgentLabel(process, chatSessionId)) ? "in this chat and its sub-agents" : "in this chat";
}
