/**
 * Deleting several chats (the session table's selection): one at a time, a chat already gone (404) counting as
 * deleted. The deleted chats are forgotten (their transports stop and nothing asks for them again), pins of deleted
 * project chats dropped, New Chat's slots of their first messages marked deleted, `onDeleted` told (a deleted open chat
 * is left) and the chat lists refreshed before it returns. What wasn't deleted is kept for a retry, with the first
 * reason.
 */
import { client, isErrorResponse, queryClient } from "@/api/client";
import { forgetDeletedChat } from "@/app/chat/chat-session-registry";
import { markNewChatsDeleted } from "@/app/chat/new-chat-queue";
import type { SidebarPins } from "./sidebar-pins";

export type ChatToDelete = { sessionId: string; projectId: string | null };

export async function deleteChatsInOrder<T extends ChatToDelete>(
  items: readonly T[],
  {
    pins,
    onProgress,
    onDeleted,
  }: { pins: SidebarPins | null; onProgress?: (completed: number, total: number) => void; onDeleted?: (deleted: ReadonlySet<string>) => void },
): Promise<{ deleted: ReadonlySet<string>; failed: T[]; error: unknown }> {
  const deleted = new Set<string>();
  const failed: T[] = [];
  let error: unknown = null;
  for (const [index, item] of items.entries()) {
    onProgress?.(index, items.length);
    try {
      await client.deleteProjectSession({ params: { sessionId: item.sessionId } });
      deleted.add(item.sessionId);
    } catch (reason) {
      if (isErrorResponse(reason) && reason.status === 404) deleted.add(item.sessionId);
      else {
        failed.push(item);
        error ??= reason;
      }
    }
  }
  onProgress?.(items.length, items.length);
  for (const sessionId of deleted) forgetDeletedChat(sessionId);
  markNewChatsDeleted({ sessionIds: deleted });
  const unpin = items.flatMap((item) => (item.projectId && deleted.has(item.sessionId) && pins?.isSessionPinned(item.sessionId) ? [{ sessionId: item.sessionId, projectId: item.projectId }] : []));
  if (unpin.length) pins?.setSessionPins(unpin, false);
  onDeleted?.(deleted);
  const projectIds = new Set(items.flatMap((item) => (item.projectId && deleted.has(item.sessionId) ? [item.projectId] : [])));
  await Promise.all([
    ...[...projectIds].map((projectId) => queryClient.invalidateQueries({ queryKey: ["getProjectChats", projectId] })),
    queryClient.invalidateQueries({ queryKey: ["getWorkspaceSessions"] }),
    queryClient.invalidateQueries({ queryKey: ["getRecentChats"] }),
    queryClient.invalidateQueries({ queryKey: ["getUnseenChats"] }),
    queryClient.invalidateQueries({ queryKey: ["getChatTags"] }),
  ]);
  return { deleted, failed, error };
}
