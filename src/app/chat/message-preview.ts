/**
 * A message in a few words, for the places that name one without showing it: the rail's card at the chat's edge and the
 * Pinned list. Who wrote it is said as the transcript says it, and its text reads as the transcript shows it: its
 * Markdown as plain text, one line per block.
 */
import { describeMessageOrigin, describeMessageOriginParts, isHumanMessageOrigin, messageSentBy, type MessageOrigin } from "../../../shared/message-origin";
import { markdownPlainLines } from "../../../shared/markdown-text";
import { ownerMessageLabel, teammateMessageLabel, type ChatAccess } from "./chat-access";
import { linkArtifactReferences } from "./user-message-content";

/** Who the agent's own text is by. */
export const AGENT_LABEL = "Agent";

/** The start of a message that a preview reads: a few lines show far less, and reading a long one whole would hold up what shows it. */
const PREVIEW_SOURCE = 4000;
export function previewSource(markdown: string): string {
  if (markdown.length <= PREVIEW_SOURCE) return markdown;
  const end = markdown.lastIndexOf("\n", PREVIEW_SOURCE);
  return markdown.slice(0, end > 0 ? end : PREVIEW_SOURCE);
}

/**
 * Who sent the agent a message: "You" for the reader's own, the name of a teammate who wrote with the owner's prompt
 * access, the owner's name for anyone else who reads the chat, and the agent or shell another message came from. A
 * reader who isn't the owner reads no worker's name.
 */
export function messageSenderLabel(message: { origin?: MessageOrigin; sender?: string }, access: ChatAccess): string {
  const { origin, sender } = message;
  const ownerName = access.readOnly ? access.ownerName : null;
  const sentBy = messageSentBy({ origin });
  if (sentBy) return teammateMessageLabel(sentBy, access, { origin, sender });
  if (ownerName && isHumanMessageOrigin({ origin, sender })) return ownerMessageLabel(ownerName, { origin, sender });
  return sender || (origin && origin.kind !== "user") ? describeMessageOrigin({ origin, sender }, { workers: !access.readOnly }).label : "You";
}

/**
 * Who sent the agent a message, by name alone: for a row that says who, when and what in little room. Another agent goes
 * by its conversation's name (`agent`, for the row's icon), without its ID and worker, and a title its sender gave the
 * message isn't who sent it.
 */
export function messageWriter(message: { origin?: MessageOrigin; sender?: string }, access: ChatAccess): { name: string; agent: boolean } {
  const { name } = describeMessageOriginParts(message);
  if (name) return { name, agent: true };
  return { name: messageSenderLabel(message.origin ? { origin: message.origin } : message, access), agent: false };
}

/** The text of a message to the agent. The person's messages keep their single line breaks, as the chat renders them, and
 * their references to the conversation's files read as the files' names, as their chips do. */
export const sentMessageText = (content: string, sessionId: string | undefined) => markdownPlainLines(linkArtifactReferences(previewSource(content), sessionId), { breaks: true });

/** The agent's own text. */
export const agentMessageText = (content: string) => markdownPlainLines(previewSource(content));
