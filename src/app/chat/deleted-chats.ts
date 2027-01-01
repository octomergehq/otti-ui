/**
 * The chats this tab knows are gone, and the deletions it has in flight.
 *
 * A chat is gone once this tab deleted it, or once the server answered the chat's own read (its transport's poll) that
 * it doesn't exist: deleted in another tab, on another device, by an agent or with its branch or project. Nothing in
 * the tab asks for a gone chat again. The API client and the chat's transports hold back every read that names it
 * (`chatReadable`), and what showed it says so instead: its page (`ChatSessionBoundary`) and its header. While this tab
 * deletes a chat (`deleteChat`, or its branch: `holdChatReads`), the reads of it wait for the outcome: they go out once
 * the deletion failed, and never once it succeeded.
 *
 * A chat that this tab deleted never comes back. One that the server only said isn't there can: a team's own chat isn't
 * for whoever left the team, until they are in it again. A list read since then that names it brings it back
 * (`chatsListed`).
 */
import { useSyncExternalStore } from "react";
import { ErrorResponse, isErrorResponse } from "@richie-rpc/client";

/** When each gone chat was answered for as not there, or null for one this tab deleted. */
const gone = new Map<string, number | null>();
/** The chats whose reads wait, for work in flight that may delete them: each settles once the gone record holds what
 * the work deleted. */
const holds = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

/** Told of the chats that a newly read list names. */
type ListedListener = (sessionIds: readonly string[]) => void;
const listedListeners = new Set<ListedListener>();

export function subscribeListedChats(listener: ListedListener): () => void {
  listedListeners.add(listener);
  return () => {
    listedListeners.delete(listener);
  };
}

/** Told whenever a chat becomes gone, or is back. */
export function subscribeGoneChats(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether this tab knows the chat is gone. */
export function isChatGone(sessionId: string): boolean {
  return gone.has(sessionId);
}

/** Whether this tab deleted the chat itself. */
export function isChatDeletedHere(sessionId: string): boolean {
  return gone.get(sessionId) === null;
}

/** Whether this tab knows the chat is gone, as a component reads it: it renders again when the chat goes or is back. */
export function useChatGone(sessionId: string): boolean {
  return useSyncExternalStore(
    subscribeGoneChats,
    () => gone.has(sessionId),
    () => false,
  );
}

/** The chat is gone: nothing in this tab asks for it again, and what shows it says so. `answered`: the server said that it
 * isn't there; this tab didn't delete it. */
export function markChatGone(sessionId: string, { answered = false }: { answered?: boolean } = {}) {
  if (gone.has(sessionId)) return;
  gone.set(sessionId, answered ? Date.now() : null);
  for (const listener of [...listeners]) listener();
}

/** A list read at `at` names these chats: one that the server said before then isn't there is back. */
export function chatsListed(sessionIds: readonly string[], at: number) {
  for (const listener of [...listedListeners]) listener(sessionIds);
  if (!gone.size) return;
  const back = sessionIds.filter((sessionId) => (gone.get(sessionId) ?? Infinity) < at);
  for (const sessionId of back) gone.delete(sessionId);
  if (back.length) for (const listener of [...listeners]) listener();
}

/**
 * Runs `work`, which may delete the chats `sessionIds` names (a branch's deletion deletes its chats), with their reads
 * held back until it settles. What it marked gone (`markChatGone`) is then never asked for; the others are read as
 * before.
 */
export async function holdChatReads<T>(sessionIds: readonly string[], work: () => Promise<T>): Promise<T> {
  let settle!: () => void;
  const settled = new Promise<void>((resolve) => {
    settle = resolve;
  });
  for (const sessionId of sessionIds) holds.set(sessionId, settled);
  try {
    return await work();
  } finally {
    for (const sessionId of sessionIds) if (holds.get(sessionId) === settled) holds.delete(sessionId);
    settle();
  }
}

/**
 * Deletes a chat with `send`, the request that deletes it, and returns or throws its outcome as it is. The chat's reads
 * wait meanwhile. Once the server deleted it, or answered that it doesn't exist (404), it is gone for this tab before
 * any of them goes on.
 */
export function deleteChat<T>(sessionId: string, send: () => Promise<T>): Promise<T> {
  return holdChatReads([sessionId], async () => {
    try {
      const result = await send();
      markChatGone(sessionId);
      return result;
    } catch (error) {
      if (isErrorResponse(error) && error.status === 404) markChatGone(sessionId, { answered: true });
      throw error;
    }
  });
}

/** Whether a read of the chat is held back now: work that may delete it is in flight, or it is gone. */
export function chatReadsHeld(sessionId: string): boolean {
  return gone.has(sessionId) || holds.has(sessionId);
}

/** Whether a read of the chat may go to the server: at once while nothing holds it back; while this tab deletes the
 * chat, once the deletion failed; never once the chat is gone. */
export async function chatReadable(sessionId: string): Promise<boolean> {
  for (let hold = holds.get(sessionId); hold; hold = holds.get(sessionId)) await hold;
  return !gone.has(sessionId);
}

/** What a read of a gone chat gets instead of an answer: the server's not found, without asking it. */
export function goneChatError(): ErrorResponse {
  return new ErrorResponse(404, { error: "This chat was deleted." });
}
