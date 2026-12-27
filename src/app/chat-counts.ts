/**
 * Numbers of chats and sub-agents in words, the same everywhere. A chat is one with whatever its sub-agents do, as the
 * sidebar's list counts it. A sub-agent, a session another one started, counts where it works, which can be on another
 * branch or in another project than its chat, so what a branch, a project or a table holds is said with both words.
 */
const number = (count: number) => count.toLocaleString();

/** "1 chat", "12 chats". */
export const countChats = (count: number) => `${number(count)} ${count === 1 ? "chat" : "chats"}`;

/** "1 sub-agent", "30 sub-agents". */
export const countSubagents = (count: number) => `${number(count)} ${count === 1 ? "sub-agent" : "sub-agents"}`;

/** Each with its own number: "12 chats and 30 sub-agents", or only the one there is; "0 chats" where there is neither. */
export function countChatsAndSubagents(chats: number, subagents: number): string {
  if (!subagents) return countChats(chats);
  return chats ? `${countChats(chats)} and ${countSubagents(subagents)}` : countSubagents(subagents);
}

/** One number of both, where how many of them are chats isn't known: "42 chats and sub-agents". */
export const countTogether = (count: number) => (count === 1 ? "1 chat or sub-agent" : `${number(count)} chats and sub-agents`);

/** What a dialog that deletes them is called: "Delete chat", "Delete 3 sub-agents", "Delete 2 chats and 1 sub-agent". */
export function deleteTitle(chats: number, subagents: number): string {
  if (chats + subagents === 1) return subagents ? "Delete sub-agent" : "Delete chat";
  return `Delete ${countChatsAndSubagents(chats, subagents)}`;
}

/** Its button: the title, without the numbers where there are both, which a phone's button has no room for. */
export const deleteLabel = (chats: number, subagents: number) => (chats && subagents ? "Delete chats and sub-agents" : deleteTitle(chats, subagents));
