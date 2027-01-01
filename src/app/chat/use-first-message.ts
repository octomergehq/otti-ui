/**
 * A chat's first message while this browser still brings it (new-chat-queue.ts), as the chat and its row in the sidebar
 * read it. Every other browser reads how far the message is from the server (`arriving`, shared/session-draft.ts).
 */
import { useSyncExternalStore } from "react";
import { newChatQueueSnapshot, subscribeNewChatQueue, uploadPercent, type NewChatQueueEntry } from "./new-chat-queue";

/** The entry that brings the chat's first message, or failed to; undefined for every other chat. */
export function useFirstMessageHere(sessionId: string | undefined): NewChatQueueEntry | undefined {
  return useSyncExternalStore(
    subscribeNewChatQueue,
    () => (sessionId === undefined ? undefined : newChatQueueSnapshot().entries.find((entry) => entry.id === sessionId && entry.status !== "done")),
    () => undefined,
  );
}

/** How much of the message's files this tab has uploaded, in percent; null for every other chat. */
export function useFirstMessageUploaded(sessionId: string): string | null {
  return useSyncExternalStore(
    subscribeNewChatQueue,
    () => uploadPercent(newChatQueueSnapshot().live.get(sessionId)),
    () => null,
  );
}
