/**
 * The user's to-dos in the app: what Needs you lists (NeedsYou.tsx), the circles and clocks on their chats' rows, and the lines
 * over a chat's message box (ChatTodos.tsx) are all of one answer, which the change feed refreshes. What the user does to one
 * shows at once, with an Undo.
 *
 * Ticking one off tells its agent only where the agent waits to go on after it. The server then sends the message a moment
 * later, so that an Undo comes in time, and refuses the tick where the agent can't be told: the to-do is back, and the toast says
 * why. What a chat asks by itself is only taken off the list: the question stays open in the chat.
 */
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { toast } from "@/components/ui/toast";
import { markdownPlainText } from "../../../shared/markdown-text";
import { todoOfMessage, type TodoEntry } from "../../../shared/user-todos";
import type { IndicatorOptions } from "../../../shared/session-execution";
import { selectTodo } from "./details";
import { markUnseen } from "./seen";
import { backWords } from "./times";

const TODOS_KEY = ["getTodos"];
type TodosAnswer = { status: 200; payload: { entries: TodoEntry[]; count: number } };

const NONE: readonly TodoEntry[] = [];
/** What the user has to do: the due entries, then the snoozed ones, and how many are due; null until the server has answered. */
export function useTodos(enabled = true): { entries: readonly TodoEntry[]; count: number | null } {
  const query = api.getTodos.useQuery({ queryKey: TODOS_KEY, queryData: {}, enabled });
  const payload = query.data?.status === 200 ? query.data.payload : undefined;
  return { entries: payload?.entries ?? NONE, count: payload?.count ?? null };
}

/** The to-dos of one chat, and how its rows say them. */
export type ChatTodos = { due: TodoEntry[]; snoozed: TodoEntry[]; status: Pick<IndicatorOptions, "todo" | "snoozed"> };
const byChat = new WeakMap<readonly TodoEntry[], ReadonlyMap<string, ChatTodos>>();
function todosByChat(entries: readonly TodoEntry[]): ReadonlyMap<string, ChatTodos> {
  const known = byChat.get(entries);
  if (known) return known;
  const chats = new Map<string, ChatTodos>();
  for (const entry of entries) {
    // What a chat asks by itself is its agent's status already.
    if (entry.kind !== "todo") continue;
    const chat = chats.get(entry.chatId) ?? { due: [], snoozed: [], status: {} };
    (entry.snoozedUntil ? chat.snoozed : chat.due).push(entry);
    chats.set(entry.chatId, chat);
  }
  for (const chat of chats.values()) {
    // In the order the agent added them.
    chat.due.sort((left, right) => left.at.localeCompare(right.at));
    const [first, ...more] = chat.due;
    const words = first && markdownPlainText(first.text);
    chat.status = words !== undefined ? { todo: more.length ? `${words} (and ${more.length} more)` : words } : { snoozed: backWords(chat.snoozed[0]!.snoozedUntil!) };
  }
  byChat.set(entries, chats);
  return chats;
}
/** Those of a chat, by its main session; undefined for one without any. */
export function useChatTodos(chatId: string | undefined, enabled = true): ChatTodos | undefined {
  const { entries } = useTodos(enabled);
  return chatId === undefined ? undefined : todosByChat(entries).get(chatId);
}

/* ------------------------------------------------------------ what the user does to them */

const refresh = () => queryClient.invalidateQueries({ queryKey: TODOS_KEY });
/** Shows the entries changed until they are read again. */
async function patch(change: (entries: TodoEntry[]) => TodoEntry[]) {
  await queryClient.cancelQueries({ queryKey: TODOS_KEY });
  queryClient.setQueryData<TodosAnswer>(TODOS_KEY, (answer) => {
    if (answer?.status !== 200) return answer;
    const entries = change(answer.payload.entries);
    return { ...answer, payload: { entries, count: entries.filter((entry) => !entry.snoozedUntil).length } };
  });
}
/** Takes the entries of chats away, until they are read again: they were moved to Done. */
export const hideTodosOf = (chatIds: ReadonlySet<string>) => patch((entries) => entries.filter((entry) => !chatIds.has(entry.chatId)));

/** A session's page, for an entry's links: its chat's, or that of the one that asks. */
export function sessionDestination({ sessionId, projectId, branchName }: TodoEntry["opens"]) {
  return projectId !== null && branchName !== null
    ? ({ to: APP_ROUTE_PATHS.branchChat, params: { projectId, branchName, sessionId } } as const)
    : ({ to: APP_ROUTE_PATHS.workspaceChat, params: { sessionId } } as const);
}

/** What a toast is about: what is said next of the same entry takes its place. */
const topicOf = (entry: TodoEntry) => `todo:${entry.id}`;
/** A click on an entry's toast opens what its row does. */
const chatOf = (entry: TodoEntry) => {
  const { to, params } = sessionDestination(entry.opens);
  return { href: resolveRoutePath(to, params)!, onOpen: () => selectTodo(entry.id) };
};
const refused = (what: string, entry: TodoEntry, why?: string) => toast(what, { tone: "error", description: why, topic: topicOf(entry), chat: chatOf(entry) });
const failed = (what: string, entry: TodoEntry, cause: unknown) => {
  void refresh();
  refused(what, entry, apiErrorMessage(cause, "Please try again."));
};

/** What stays as it is where the user only took a chat's own entry off their list. */
const STAYS: Partial<Record<TodoEntry["kind"], string>> = {
  question: "The question stays open in the chat.",
  credentials: "The request stays open in the chat.",
  mcp_elicitation: "The request stays open in the chat.",
  paused: "The chat stays paused.",
};

/** Says that an entry was ticked off, with an Undo. */
const sayDone = (entry: TodoEntry, description?: string) =>
  toast(entry.kind === "todo" ? "Done" : "Taken off your list", { preview: entry.kind === "todo" ? entry.text : undefined, description, actions: [{ label: "Undo", onClick: () => void reopen(entry) }], topic: topicOf(entry), chat: chatOf(entry) });
/** The to-dos ticked off here whose agents are told, by their IDs. */
const told = new Map<string, TodoEntry>();
/** The message that was to tell an agent of a tick was taken out of its chat's queue: the to-do stays done. */
export function notTold(messageId: string) {
  const entry = told.get(todoOfMessage(messageId));
  if (entry) sayDone(entry, "The agent isn't told.");
}

async function finish(entry: TodoEntry, tell: boolean) {
  try {
    await patch((entries) => entries.filter((other) => other.id !== entry.id));
    const [outcome] = (await client.finishTodos({ body: { ids: [entry.id], ...(tell ? {} : { tell }) } })).payload.results;
    void refresh();
    if (outcome?.status === "refused") {
      toast("The agent could not be told", { tone: "error", description: outcome.error, topic: topicOf(entry), chat: chatOf(entry), actions: [{ label: "Mark as done", onClick: () => void finish(entry, false) }] });
      return;
    }
    const tells = entry.kind === "todo" && entry.continues && tell;
    if (tells) told.set(entry.id, entry);
    sayDone(entry, tells ? "The agent goes on in a few seconds." : STAYS[entry.kind]);
  } catch (cause) {
    failed("Could not mark it as done", entry, cause);
  }
}

async function reopen(entry: TodoEntry) {
  try {
    const [outcome] = (await client.reopenTodos({ body: { ids: [entry.id] } })).payload.results;
    if (outcome?.status === "refused") refused("Could not be undone", entry, outcome.error);
    await refresh();
  } catch (cause) {
    failed("Could not be undone", entry, cause);
  }
}

/** Puts an entry away until then, or brings it back (null). `undo`: takes such a change back, which says nothing more. */
async function snooze(entry: TodoEntry, until: Date | null, undo = false) {
  const { snoozedUntil: before, ...due } = entry, back = until?.toISOString();
  const changed: TodoEntry = back ? { ...due, snoozedUntil: back } : due;
  try {
    await patch((entries) => {
      const all = entries.map((other) => (other.id === entry.id ? changed : other));
      return [...all.filter((other) => !other.snoozedUntil), ...all.filter((other) => other.snoozedUntil).sort((left, right) => left.snoozedUntil!.localeCompare(right.snoozedUntil!))];
    });
    await client.snoozeTodos({ body: { ids: [entry.id], until: back ?? null } });
    if (back) markUnseen(entry.id);
    void refresh();
    if (!undo) toast(back ? `Snoozed ${backWords(back)}` : "Back on your list", { preview: entry.text, actions: [{ label: "Undo", onClick: () => void snooze(changed, before ? new Date(before) : null, true) }], topic: topicOf(entry), chat: chatOf(entry) });
  } catch (cause) {
    failed(back ? "Could not snooze it" : "Could not bring it back", entry, cause);
  }
}

/** Ticks an entry off. `tell`: false to tell its agent nothing, also where it waits for it. */
export const finishTodo = (entry: TodoEntry, tell = true) => void finish(entry, tell);
/** Puts an entry away until then. */
export const snoozeTodo = (entry: TodoEntry, until: Date) => void snooze(entry, until);
/** Brings a snoozed entry back now. */
export const bringTodoBack = (entry: TodoEntry) => void snooze(entry, null);
