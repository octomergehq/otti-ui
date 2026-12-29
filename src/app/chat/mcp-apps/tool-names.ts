import { isMcpToolOutput, MCP_CALL_TOOL, mcpCallTarget, mcpToolOutputResourceUri, type McpToolOutput } from "../../../../shared/mcp-apps";
import { isToolRecord, toolEntries } from "../../../../shared/tool-display-data";
import type { MessageGroup } from "../chat-state";

/** Whether a call is an MCP call (`call_mcp`): a call of one of the
 * conversation's MCP servers' tools, which may have a view or ask the user. */
export function isMcpCallName(name: unknown): name is typeof MCP_CALL_TOOL {
  return name === MCP_CALL_TOOL;
}

/**
 * The server and tool names a person reads for an MCP call: the server's
 * display name and the tool's title from the recorded output, or the server
 * and tool the call's input names while it has no output yet.
 */
export function mcpCallNames(input: unknown, output?: unknown): { server: string; tool: string } | null {
  if (isMcpToolOutput(output)) return { server: output.serverName, tool: output.title?.trim() || output.tool };
  return mcpCallTarget(input);
}

export function mcpCallLabel(input: unknown, output?: unknown): string {
  const names = mcpCallNames(input, output);
  return names ? `${names.server} · ${names.tool}` : "MCP tool";
}

/** Whether a recorded output (or a call without one yet) may have a view. */
export function mayHaveView(output: unknown): boolean {
  if (output === undefined) return true;
  return isMcpToolOutput(output) && mcpToolOutputResourceUri(output) !== null;
}

export function viewResourceUri(output: unknown): string | null {
  return isMcpToolOutput(output) ? mcpToolOutputResourceUri(output) : null;
}

export type { McpToolOutput };

/**
 * The one MCP call whose view mounts without the user asking: the latest
 * view-capable MCP call of the run in progress. Transcript reload therefore
 * never restarts a finished run's views, and within a run only the newest
 * view starts on its own. `items` is the displayed path, whose items may not
 * be loaded: the scan stops at one, because the run's first message may be
 * there.
 */
export function autoMountToolCallId(
  items: { length: number; at: (depth: number) => { group?: MessageGroup } | undefined },
  outputs: Readonly<Record<string, unknown>>,
  errors: Readonly<Record<string, string>>,
  agentRunning: boolean,
): string | null {
  if (!agentRunning) return null;
  const calls: string[] = [];
  for (let depth = items.length - 1; depth >= 0; depth--) {
    const group = items.at(depth)?.group;
    if (!group) break;
    const ids: string[] = [];
    let runStart = false;
    for (const message of group.messages) {
      if (message.type !== "message") continue;
      if (message.role === "user" && typeof message.content === "string" && message.content.trim()) runStart = true;
      // Persisted calls are untrusted display data: malformed entries are skipped.
      if (message.role === "assistant")
        for (const call of toolEntries(message.toolCalls)) if (isToolRecord(call) && typeof call.id === "string" && isMcpCallName(call.name)) ids.push(call.id);
    }
    calls.unshift(...ids);
    if (runStart) break;
  }
  for (let index = calls.length - 1; index >= 0; index--) {
    const id = calls[index]!;
    if (errors[id]) continue;
    if (mayHaveView(outputs[id])) return id;
  }
  return null;
}
