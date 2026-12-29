/**
 * Prompt history. In an empty composer, ArrowUp recalls the previous
 * message; while the recalled text is unedited, ArrowUp and ArrowDown move
 * through earlier and later messages, and ArrowDown past the newest returns to
 * the empty composer. Any edit keeps the text as an ordinary draft and leaves
 * history. Attachments are never recalled.
 *
 * The history merges two sources, newest first:
 * - the user's messages in the loaded part of the conversation, which
 *   includes messages sent from another device;
 * - the messages this browser sent, in a small bounded local record, so a long
 *   agent turn that pushed the last prompt out of the loaded window, or
 *   a New Chat composer without a conversation, still recalls it.
 */
import type { Conversation, ResponseNode } from "../../../shared/conversation";

const STORAGE_KEY = "chat-prompt-history:v1";
/** One record for all composers keeps the storage bounded however many chats there are. */
const MAX_ENTRIES = 200;
const MAX_TOTAL_CHARS = 200_000;
/** Longer messages are still recalled while they are loaded in their conversation. */
const MAX_STORED_MESSAGE_CHARS = 20_000;

/** Whose history a stored message belongs to: a conversation id, or New Chat's own history of first messages. */
export type PromptHistoryKey = string;
export const NEW_CHAT_PROMPT_HISTORY: PromptHistoryKey = "new-chat";

type StoredPrompt = { owner: PromptHistoryKey; id: string; message: string; at: string };

function readStoredPrompts(): StoredPrompt[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is StoredPrompt =>
        !!entry &&
        typeof entry === "object" &&
        typeof entry.owner === "string" &&
        typeof entry.id === "string" &&
        typeof entry.message === "string" &&
        typeof entry.at === "string",
    );
  } catch {
    return [];
  }
}

function writeStoredPrompts(entries: StoredPrompt[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // History is a convenience: a full or unavailable storage only shortens it.
  }
}

/** Remember a message this composer sent, under the id its conversation item will have. */
export function recordSentPrompt(key: PromptHistoryKey, prompt: { id: string; message: string }): void {
  if (!prompt.message.trim() || prompt.message.length > MAX_STORED_MESSAGE_CHARS) return;
  const entries = readStoredPrompts().filter((entry) => !(entry.owner === key && entry.id === prompt.id));
  entries.push({ owner: key, id: prompt.id, message: prompt.message, at: new Date().toISOString() });
  let total = entries.reduce((sum, entry) => sum + entry.message.length, 0);
  while (entries.length > MAX_ENTRIES || (total > MAX_TOTAL_CHARS && entries.length > 1)) total -= entries.shift()!.message.length;
  writeStoredPrompts(entries);
}

/** Forget a message that was deleted from its chat, by its item's id: no composer of this browser recalls it again. */
export function forgetSentPrompt(id: string): void {
  const entries = readStoredPrompts();
  const kept = entries.filter((entry) => entry.id !== id);
  if (kept.length < entries.length) writeStoredPrompts(kept);
}

/** A message the user wrote: not a platform notice, another agent's prompt or an attachment-only message. */
function isUserPrompt(node: ResponseNode): node is Extract<ResponseNode, { type: "user_message" }> {
  return (
    node.type === "user_message" &&
    typeof node.content === "string" &&
    node.content.trim() !== "" &&
    !node.freshContext &&
    !node.subagentFinished &&
    !node.providerUnavailable &&
    !node.modelFailure &&
    !node.sender &&
    (node.origin === undefined || node.origin.kind === "user")
  );
}

function timestampKey(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value ?? "");
}

/** The composer's history, newest first, with repeated consecutive messages shown once. */
export function promptHistory(key: PromptHistoryKey | null, conversation?: Conversation | null): string[] {
  const byId = new Map<string, { message: string; at: string }>();
  for (const node of Object.values(conversation?.responses ?? {})) {
    if (isUserPrompt(node)) byId.set(node.id, { message: node.content, at: timestampKey(node.timestamp) });
  }
  if (key) {
    for (const entry of readStoredPrompts()) {
      if (entry.owner === key && !byId.has(entry.id)) byId.set(entry.id, { message: entry.message, at: entry.at });
    }
  }
  const history: string[] = [];
  for (const { message } of [...byId.values()].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))) {
    if (history.at(-1) !== message) history.push(message);
  }
  return history;
}

/** Browsing state: the history captured when browsing began, the recalled entry, and the text it replaced. */
export type PromptRecall = { entries: readonly string[]; index: number; base: string };

/**
 * The browsing state after ArrowUp or ArrowDown: a recall to show, null to
 * leave history and restore `base`, or undefined when the key keeps its
 * ordinary caret movement (the composer has text the user wrote).
 */
export function stepPromptRecall(
  recall: PromptRecall | null,
  key: "ArrowUp" | "ArrowDown",
  input: string,
  history: () => string[],
): PromptRecall | null | undefined {
  if (!recall) {
    if (key !== "ArrowUp" || input.trim() !== "") return undefined;
    const entries = history();
    return entries.length ? { entries, index: 0, base: input } : undefined;
  }
  if (key === "ArrowUp") return { ...recall, index: Math.min(recall.index + 1, recall.entries.length - 1) };
  return recall.index === 0 ? null : { ...recall, index: recall.index - 1 };
}
