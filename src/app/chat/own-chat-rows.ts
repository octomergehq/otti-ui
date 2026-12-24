import { useMemo } from "react";
import { api, queryClient } from "@/api/client";
import type { SessionListResponse } from "../../../contract";

/** The sessions of the sidebar's list, as this tab last read it (sidebar/list-data.ts): any grouping, filter or page of it. */
function sidebarRows(): SessionListResponse["sessions"] {
  const lists = queryClient.getQueryCache().findAll({ queryKey: ["getRecentChats", "seen", "list"] });
  const latest = lists.reduce<(typeof lists)[number] | undefined>((last, list) => (list.state.data && list.state.dataUpdatedAt >= (last?.state.dataUpdatedAt ?? 0) ? list : last), undefined);
  return (latest?.state.data as { payload?: SessionListResponse } | undefined)?.payload?.sessions ?? [];
}

/**
 * The owner's lists that know a chat by its row: its name and its status, as the header shows them (SessionChatHeader)
 * and its tab too (chat-tab-title.ts). They are its project's chats, or the workspace's for a chat without a project
 * (`projectId` undefined), then recent conversations, which carry whole families, cross-project subagents included.
 * The change feed keeps them current. Until the project's chats have arrived, the sidebar's list stands in for them: a
 * chat opened from there has its name at once. With `enabled` false (signed out) nothing is asked for.
 */
export function useOwnChatRows(projectId: string | undefined, enabled = true) {
  const projectChatsQuery = api.getProjectChats.useQuery({
    queryKey: ["getProjectChats", projectId ?? ""],
    queryData: { params: { id: projectId ?? "" } },
    enabled: enabled && !!projectId,
  });
  const workspaceChatsQuery = api.getWorkspaceSessions.useQuery({ queryKey: ["getWorkspaceSessions"], queryData: {}, enabled: enabled && !projectId });
  const recentChatsQuery = api.getRecentChats.useQuery({ queryKey: ["getRecentChats", 50], queryData: { query: { limit: 50 } }, enabled });
  const listed = projectId ? projectChatsQuery.data?.payload : workspaceChatsQuery.data?.payload;
  const recent = recentChatsQuery.data?.payload;
  return useMemo(() => [...(listed ?? (enabled ? sidebarRows() : [])), ...(recent ?? [])], [listed, recent, enabled]);
}
