import { useMemo } from "react";
import { latestSessionList } from "@/app/sidebar/list-cache";
import { useChatJob } from "./chat-job";

/**
 * The rows of a chat's conversation, the chat's own among them: its name and its status as the header shows them
 * (SessionChatHeader), its tab (chat-tab-title.ts) and its sidebar's Files (chat-sidebar-tabs.tsx), the chat that started
 * it and its sub-agents, in other projects too (chat-job.ts). The change feed keeps them current. Until they have come,
 * the sidebar's list stands in for them: a chat opened from there has its name at once. With `enabled` false (signed
 * out) nothing is asked for.
 */
export function useOwnChatRows(sessionId: string, enabled = true) {
  const job = useChatJob(sessionId, enabled);
  return useMemo(() => job?.sessions ?? (enabled ? latestSessionList()?.sessions : undefined) ?? [], [job, enabled]);
}
