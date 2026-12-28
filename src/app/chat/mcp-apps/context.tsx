import { createContext, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { inDesktop } from "@/app/desktop/bridge";
import { fetchMcpAppsConfig } from "./api";
import { useAutoMount, type McpAppAutoMount } from "./auto-mount";
import { McpAppsStore, type McpAppViewEntry } from "./store";
import type { PromptTarget } from "../prompt-target";

/** How the transcript currently shows a tool call; a call without an entry is still running. */
export interface McpAppsToolState {
  state: "completed" | "error";
  error?: string;
}

export interface McpAppsContextValue {
  store: McpAppsStore;
  sessionId: string;
  /** Views render only when the server has a sandbox origin and an MCP client. */
  enabled: boolean;
  toolStates: Readonly<Record<string, McpAppsToolState>>;
  /** Sends a confirmed `ui/message` into the conversation as the user's message, on the model and worker its confirmation shows. */
  sendAppMessage?: (text: string, target: PromptTarget | null) => Promise<void>;
  /** Whether the conversation's agent is running (a running MCP call may ask the user). */
  agentRunning?: boolean;
}

const McpAppsContext = createContext<McpAppsContextValue | null>(null);

export const MCP_APPS_CONFIG_QUERY_KEY = ["mcpAppsConfig"] as const;

export function McpAppsProvider({
  sessionId,
  active,
  autoMount,
  toolStates,
  sendAppMessage,
  agentRunning,
  children,
}: Omit<McpAppsContextValue, "store" | "enabled"> & {
  /** Whether the transcript has MCP tool calls; only then is the server asked whether views are enabled. */
  active: boolean;
  /** The one call whose view mounts without the user asking. */
  autoMount: McpAppAutoMount | null;
  children: ReactNode;
}) {
  // One store per mounted chat (the chat page remounts its transcript per session).
  const [store] = useState(() => new McpAppsStore());
  // Views take a browser session: inside the desktop app the server isn't asked, and tool results show without them.
  const config = useQuery({ queryKey: MCP_APPS_CONFIG_QUERY_KEY, queryFn: fetchMcpAppsConfig, staleTime: 5 * 60_000, retry: 1, enabled: active && !inDesktop });
  const enabled = active && config.data?.enabled === true;
  useAutoMount(store, sessionId, enabled, autoMount);
  const value = useMemo(() => ({ store, sessionId, enabled, toolStates, sendAppMessage, agentRunning }), [store, sessionId, enabled, toolStates, sendAppMessage, agentRunning]);
  return <McpAppsContext.Provider value={value}>{children}</McpAppsContext.Provider>;
}

export function useMcpApps(): McpAppsContextValue | null {
  return useContext(McpAppsContext);
}

const emptyEntries: ReadonlyMap<string, McpAppViewEntry> = new Map();
const noStore = { subscribe: () => () => {}, getSnapshot: () => emptyEntries };

export function useMcpAppEntries(store: McpAppsStore | null | undefined): ReadonlyMap<string, McpAppViewEntry> {
  const source = store ?? noStore;
  return useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
}
