/**
 * Messages pinned in a chat, so that people find them again: the transcript marks a pinned message, and the chat's Pinned
 * list leads to each one. Everyone who reads the chat reads its pins; whoever works in it pins and unpins, from the
 * message's menu.
 *
 * A pin names its message by the message's ID in the transcript, as a link to it does (`?item=`, transcript-link.ts),
 * and holds none of its words: the list reads them from the chat.
 */
import type { MessageOrigin } from "./message-origin";

/** The most messages one chat holds pinned. */
export const CHAT_PINS_MAX = 100;

/** A pinned message, as a chat's own data names it. */
export type ChatPin = {
  itemId: string;
  /** The chat went on from an earlier message (Continue from here, an edited message), so this one is no longer part of
   * what its agent reads. It still exists, on the branch the chat left. */
  detached?: true;
};

/** A pinned message as the Pinned list shows it: who wrote it, when, and the start of what it says, as written. */
export type ChatPinnedMessage = {
  itemId: string;
  role: "user" | "assistant";
  /** When it was sent (ISO). */
  time: string;
  /** Its text's start, in Markdown. */
  text: string;
  /** Of a message to the agent: who sent it. */
  origin?: MessageOrigin;
  sender?: string;
};

/** What the Pinned list reads: the chat's pinned messages, the newest first. */
export type ChatPinnedMessages = { messages: ChatPinnedMessage[] };

/** What pinning and unpinning answer: the chat's pins from then on. */
export type ChatPins = { pins: ChatPin[] };

export const isPinned = (pins: readonly ChatPin[] | undefined, itemId: string) => !!pins?.some((pin) => pin.itemId === itemId);
