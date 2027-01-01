/**
 * The user's to-dos: what the agents of their chats need them for, in Needs you.
 *
 * An entry is one thing for them to do: a to-do that an agent put on their list, or a chat itself, while it asks them something,
 * waits for them to go on or failed. A person ticks it off, snoozes it until later or, a to-do, deletes it.
 */
import type { WorkerFileOrigin } from "./worker-file-reference";

/** The longest a to-do is: what the user has to do, in a line. */
export const TODO_MAX_LENGTH = 120;
/** The longest its details are: what the user needs at hand to do it. */
export const TODO_DETAILS_MAX_LENGTH = 1000;
/** The most to-dos a chat has open at once, and one call of the agent's tool adds. */
export const TODOS_PER_CHAT_MAX = 20;
export const TODOS_PER_CALL_MAX = 10;

/** What an entry is: a to-do, or what its chat needs the user for by itself: a question, environment values, an MCP server's
 * request, a recovery that waits for them, or an agent that failed. */
export const TODO_ENTRY_KINDS = ["todo", "question", "credentials", "mcp_elicitation", "paused", "failed"] as const;
export type TodoEntryKind = (typeof TODO_ENTRY_KINDS)[number];

export type TodoEntry = {
  /** The to-do's ID, or for a chat's own entry `chatEntryId`. */
  id: string;
  kind: TodoEntryKind;
  /** What the user has to do. */
  text: string;
  /** A to-do's: what they need at hand for it, as its agent wrote it (Markdown). */
  details?: string;
  /** The step that wrote them, by which the files they link are read. */
  fileOrigin?: WorkerFileOrigin;
  /** Since when it is on the list. */
  at: string;
  /** Where an agent put it among the others (`placeOf`). */
  place?: string;
  /** Its chat, by its main session, with its name (null while it has none), its project and its branch (null for a workspace chat). */
  chatId: string;
  name: string | null;
  projectId: string | null;
  branchName: string | null;
  /** The session to open for it, where it is: the one that asks, which can be a sub-agent's. */
  opens: { sessionId: string; projectId: string | null; branchName: string | null };
  /** The agent waits to go on after it: ticking it off tells the agent. */
  continues?: true;
  /** Its chat's agent is at work. */
  working?: true;
  /** The pull request whose merge or close ticks it off. */
  reviewUrl?: string;
  /** It is snoozed until then. */
  snoozedUntil?: string;
};

/** Where an entry stands: as if it had been added then. In a chat the earliest is first, and the chat with the latest is the first of
 * the list. */
export const placeOf = (entry: Pick<TodoEntry, "at" | "place">) => entry.place ?? entry.at;

const saysOf = (text: string) => text.replace(/[.!\s]+$/, "").toLocaleLowerCase();
/** Whether two to-dos say the same, in other case or with a full stop. */
export const sameTodo = (left: string, right: string) => saysOf(left) === saysOf(right);

/** The ID of an entry that a chat has by itself: its main session, and a key of the one thing it asks (hex digits), so that a link
 * can hold it as it is. What a person does to the entry they see is done to that alone, whatever else the chat asks by then. */
export const chatEntryId = (chatId: string, asked: string) => `chat_${chatId}_${asked}`;
/** The chat a chat's own entry is of, by its main session; null for a to-do. */
export const chatOfEntry = (id: string): string | null => /^chat_(.+)_[0-9a-f]+$/.exec(id)?.[1] ?? null;

/** The furthest a to-do is snoozed, in days from now. */
export const SNOOZE_MAX_DAYS = 365;

/** How long the message that tells the agent waits for an Undo before the agent gets it. */
export const TELL_HOLD_MS = 6_000;
/** The ID of the message that tells an agent that a to-do is done starts with this. */
export const TODO_MESSAGE_PREFIX = "todo-done:";
/** Whether a message is one that ticking off a to-do sent, by its ID. */
export const isTodoMessage = (id: string) => id.startsWith(TODO_MESSAGE_PREFIX);
/** The to-do whose end such a message tells. */
export const todoOfMessage = (id: string) => id.slice(TODO_MESSAGE_PREFIX.length).split(":")[0]!;

/** After how many quiet days a chat goes to Done by itself, as the Sidebar page offers it. None does until someone chooses. */
export const DONE_DAYS = [1, 3, 7, 14, 30] as const;
export const DONE_DAYS_MAX = 365;
