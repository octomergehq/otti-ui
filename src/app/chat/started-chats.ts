/**
 * The chats the user started, as New Chat lists them under its composer: read from the server (`getStartedChats`), so
 * the list is the same on each of their devices. The newest ones, or with Show all every one of them.
 *
 * - The query is keyed under the sidebar's list, as the table of chats is, so whatever refreshes that list refreshes this
 *   one: a chat that was started, renamed, deleted or dismissed, on any device.
 * - Each answer settles what this browser's queue still shows of messages sent before (`settleSentNewChats`).
 * - × dismisses a chat from the short list, on every device (`dismissStartedChat`). Its row goes at once, and comes back
 *   when the server didn't take it. Show all still lists it.
 */
import { isErrorResponse } from "@richie-rpc/client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { toast } from "@/components/ui/toast";
import type { StartedChat } from "../../../contract";
import { newChatQueueSnapshot, settleNewChat, settleSentNewChats } from "./new-chat-queue";

/** `askedAt`: when the answer was asked for. What this browser did since may be missing from it. */
type StartedChats = { chats: StartedChat[]; more: boolean; askedAt: number };

const KEY = ["getRecentChats", "seen", "list", "started"] as const;

/** The chats dismissed on this page. An answer that was on its way meanwhile doesn't know of it. */
const dismissedHere = new Set<string>();
const withDismissed = <Answer extends { chats: StartedChat[] }>(answer: Answer): Answer => ({
  ...answer,
  chats: answer.chats.map((chat) => (dismissedHere.has(chat.id) ? { ...chat, dismissed: true } : chat)),
});

/** The newest `limit` chats the user started. While another limit loads, the ones there were stay. */
export function useStartedChats(limit: number, enabled = true) {
  return useQuery({
    queryKey: [...KEY, limit],
    queryFn: async ({ signal }): Promise<StartedChats> => {
      const askedAt = Date.now();
      const { payload } = await client.getStartedChats({ query: { limit }, abortSignal: signal });
      const answer = withDismissed({ ...payload, askedAt });
      settleSentNewChats(new Map(answer.chats.filter((chat) => !chat.dismissed).map((chat) => [chat.id, chat.title])), askedAt);
      // One that failed here was sent or changed on another device since.
      const failed = new Set(newChatQueueSnapshot().entries.filter((entry) => entry.status === "failed").map((entry) => entry.id));
      for (const chat of answer.chats) if (!chat.arriving && failed.has(chat.id)) void settleNewChat(chat.id);
      return answer;
    },
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** Forget the answers kept while New Chat isn't open: a message was deleted that one of them may still have the line of. */
export const forgetStartedChats = () => queryClient.removeQueries({ queryKey: KEY, type: "inactive" });

/** Dismiss a chat from the short list, on every device. */
export async function dismissStartedChat(id: string): Promise<void> {
  dismissedHere.add(id);
  queryClient.setQueriesData<StartedChats>({ queryKey: KEY }, (answer) => answer && withDismissed(answer));
  try {
    await client.dismissStartedChats({ body: { sessionIds: [id] } });
  } catch (error) {
    // A chat deleted meanwhile has left the list by itself.
    if (isErrorResponse(error) && error.status === 404) return;
    dismissedHere.delete(id);
    void queryClient.invalidateQueries({ queryKey: KEY });
    toast.error("The chat could not be dismissed", apiErrorMessage(error, "Try again."));
  }
}
