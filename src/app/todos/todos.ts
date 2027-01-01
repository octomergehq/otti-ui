/**
 * The user's to-dos in the app: what Needs you lists (NeedsYou.tsx), the circles and clocks on their chats' rows, and the lines
 * over a chat's message box (ChatTodos.tsx) are all of one answer, which the change feed refreshes. What the user does to one
 * shows at once, with an Undo; a reply to one (TodoReply.tsx) is a message of theirs in its chat.
 *
 * Ticking one off tells its agent only where the agent waits to go on after it. The server then sends the message a moment
 * later, so that an Undo comes in time, and refuses the tick where the agent can't be told: the to-do is back, and the toast says
 * why. What a chat asks by itself is only taken off the list: the question stays open in the chat.
 */
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { sidebarLayout } from "@/app/components/use-sidebar-layout";
import { markedChatNow } from "@/app/sidebar/sidebar-page";
import { toast } from "@/components/ui/toast";
import { serverNow } from "@/platform-lib/server-clock";
import { markdownPlainText } from "../../../shared/markdown-text";
import { placeOf, todoOfMessage, type TodoEntry } from "../../../shared/user-todos";
import { sessionExecutionOf, type IndicatorOptions, type SessionExecutionWire } from "../../../shared/session-execution";
import { selectTodo } from "./details";
import { markUnseen } from "./seen";
import { backWords } from "./times";

const TODOS_KEY = ["getTodos"];
type TodosAnswer = { status: 200; payload: { entries: TodoEntry[]; count: number } };

const NONE: readonly TodoEntry[] = [];
/** The order of what there is to do in a chat: as its agent added it, or put it. */
export const byPlace = (left: TodoEntry, right: TodoEntry) => placeOf(left).localeCompare(placeOf(right));
/** What the user has to do: the due entries, then the snoozed ones, and how many are due; null until the server has answered. */
export function useTodos(enabled = true): { entries: readonly TodoEntry[]; count: number | null } {
  const query = api.getTodos.useQuery({ queryKey: TODOS_KEY, queryData: {}, enabled });
  const payload = query.data?.status === 200 ? query.data.payload : undefined;
  return { entries: payload?.entries ?? NONE, count: payload?.count ?? null };
}

/** The to-dos of one chat. */
export type ChatTodos = { due: TodoEntry[]; snoozed: TodoEntry[] };
/** With what its agents ask by themselves: whether something of it is due, and what is snoozed. */
type ChatEntries = ChatTodos & { asks: { due: boolean; snoozed: TodoEntry[] } };
const byChat = new WeakMap<readonly TodoEntry[], ReadonlyMap<string, ChatEntries>>();
function entriesByChat(entries: readonly TodoEntry[]): ReadonlyMap<string, ChatEntries> {
  const known = byChat.get(entries);
  if (known) return known;
  const chats = new Map<string, ChatEntries>();
  for (const entry of entries) {
    const chat = chats.get(entry.chatId) ?? { due: [], snoozed: [], asks: { due: false, snoozed: [] } };
    if (entry.snoozedUntil) (entry.kind === "todo" ? chat : chat.asks).snoozed.push(entry);
    else if (entry.kind === "todo") chat.due.push(entry);
    else chat.asks.due = true;
    chats.set(entry.chatId, chat);
  }
  for (const chat of chats.values()) chat.due.sort(byPlace);
  byChat.set(entries, chats);
  return chats;
}
/** Those of a chat, by its main session; undefined for one without any. */
export function useChatTodos(chatId: string | undefined, enabled = true): ChatTodos | undefined {
  const { entries } = useTodos(enabled);
  const chat = chatId === undefined ? undefined : entriesByChat(entries).get(chatId);
  return chat && (chat.due.length || chat.snoozed.length) ? chat : undefined;
}

/** What comes back from a snooze, and when. */
type Snoozed = { snoozedUntil: string; text: string };
/** What the row of a session says of what there is to do in it, once its agent is at rest: what is due or, while all of it is
 * snoozed, what is back first (`next`). */
export type RowTodos = { status: Pick<IndicatorOptions, "todo" | "snoozed">; next?: Snoozed };
/** A main chat's to-dos and what it asks, by any of its agents; of a sub-agent what it asks itself, which its row has. */
export function useRowTodos(session: { id: string; execution?: SessionExecutionWire | null; asks?: { text: string } } | undefined): RowTodos | undefined {
  const { entries } = useTodos();
  if (!session) return undefined;
  const chat = entriesByChat(entries).get(session.id);
  const [first, ...more] = chat?.due ?? [];
  if (first) {
    const words = markdownPlainText(first.text);
    return { status: { todo: more.length ? `${words} (and ${more.length} more)` : words } };
  }
  // What the chat asks now is said by its agents' status, and nothing is only snoozed then.
  if (chat?.asks.due) return undefined;
  const until = sessionExecutionOf(session).aside?.until;
  const snoozed = [...(chat?.snoozed ?? []), ...(chat?.asks.snoozed ?? []), until ? { snoozedUntil: until, text: session.asks?.text ?? "" } : undefined].filter((one): one is Snoozed => !!one?.snoozedUntil);
  if (!snoozed.length) return undefined;
  const next = snoozed.reduce((left, right) => (right.snoozedUntil < left.snoozedUntil ? right : left));
  return { status: { snoozed: backWords(next.snoozedUntil) }, next };
}

/* ------------------------------------------------------------ what the user does to them */

const readAgain = (keys: ReadonlyArray<readonly string[]>) => Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
/** Everything that says which chats need the user or are done. The change feed refreshes it too, a moment later. */
export const refreshChats = () => readAgain([["getRecentChats"], ["getUnseenChats"], TODOS_KEY, ["getProjects"], ["getProject"], ["getProjectChats"]]);
/** After a change to an entry. The lists of chats have a to-do from here, and what a chat asks by itself in their own answers. */
const refresh = (entry: TodoEntry) => (entry.kind === "todo" ? readAgain([TODOS_KEY]) : refreshChats());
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
  void refresh(entry);
  refused(what, entry, apiErrorMessage(cause, "Please try again."));
};

/** What stays as it is where the user only took a chat's own entry off their list. */
const STAYS: Partial<Record<TodoEntry["kind"], string>> = {
  question: "The question stays open in the chat.",
  credentials: "The request stays open in the chat.",
  mcp_elicitation: "The request stays open in the chat.",
  paused: "The chat stays paused.",
};

/** Says of an entry that it had left the list already, on another device or by an agent: nothing was done with it now. */
const sayGone = (entry: TodoEntry) => toast("It is no longer on your list", { tone: "info", preview: entry.text, topic: topicOf(entry), chat: chatOf(entry) });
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
    void refresh(entry);
    if (outcome?.status === "refused") {
      toast("The agent could not be told", { tone: "error", description: outcome.error, topic: topicOf(entry), chat: chatOf(entry), actions: [{ label: "Mark as done", onClick: () => void finish(entry, false) }] });
      return;
    }
    if (outcome?.status === "gone") return sayGone(entry);
    const tells = entry.kind === "todo" && entry.continues && tell;
    if (tells) told.set(entry.id, entry);
    sayDone(entry, tells ? "The agent goes on in a few seconds." : STAYS[entry.kind]);
  } catch (cause) {
    failed("Could not mark it as done", entry, cause);
  }
}

async function remove(entry: TodoEntry) {
  try {
    await patch((entries) => entries.filter((other) => other.id !== entry.id));
    const [outcome] = (await client.deleteTodos({ body: { ids: [entry.id] } })).payload.results;
    void refresh(entry);
    if (outcome?.status === "gone") return sayGone(entry);
    toast("Deleted", { preview: entry.text, description: entry.continues ? "The agent isn't told and doesn't go on." : undefined, actions: [{ label: "Undo", onClick: () => void reopen(entry) }], topic: topicOf(entry), chat: chatOf(entry) });
  } catch (cause) {
    failed("Could not delete it", entry, cause);
  }
}

async function reopen(entry: TodoEntry) {
  // A to-do is still snoozed as it was. What a chat asks by itself is snoozed again.
  if (entry.kind !== "todo" && entry.snoozedUntil && Date.parse(entry.snoozedUntil) > serverNow()) return snooze(entry, new Date(entry.snoozedUntil), true);
  try {
    const [outcome] = (await client.reopenTodos({ body: { ids: [entry.id] } })).payload.results;
    if (outcome?.status === "refused") refused("Could not be undone", entry, outcome.error);
    await refresh(entry);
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
    const [outcome] = (await client.snoozeTodos({ body: { ids: [entry.id], until: back ?? null } })).payload.results;
    void refresh(entry);
    if (outcome?.status === "gone") return sayGone(entry);
    if (back) markUnseen(entry.id);
    if (!undo) toast(back ? `Snoozed ${backWords(back)}` : "Back on your list", { preview: entry.text, actions: [{ label: "Undo", onClick: () => void snooze(changed, before ? new Date(before) : null, true) }], topic: topicOf(entry), chat: chatOf(entry) });
  } catch (cause) {
    failed(undo ? "Could not be undone" : back ? "Could not snooze it" : "Could not bring it back", entry, cause);
  }
}

/** Ticks an entry off. `tell`: false to tell its agent nothing, also where it waits for it. */
export const finishTodo = (entry: TodoEntry, tell = true) => void finish(entry, tell);
/** Takes a to-do off the list that the user won't do. */
export const deleteTodo = (entry: TodoEntry) => void remove(entry);
/** Sends the agent of a to-do what the user writes to it, and says whether it got it. The same `requestId` again is the same
 * message. */
export async function replyToTodo(entry: TodoEntry, message: string, requestId: string): Promise<boolean> {
  try {
    const { result } = (await client.replyToTodo({ body: { id: entry.id, message, requestId } })).payload;
    void refresh(entry);
    if (result.status !== "sent") {
      refused("Could not be sent", entry, result.error ?? "The to-do is no longer on your list.");
      return false;
    }
    // In the chat that is open the message shows by itself; a phone shows the list over it.
    if (markedChatNow() !== entry.chatId || sidebarLayout() === "phone") toast("Sent to the agent", { preview: message, topic: topicOf(entry), chat: chatOf(entry) });
    return true;
  } catch (cause) {
    failed("Could not be sent", entry, cause);
    return false;
  }
}
/** Puts an entry away until then. */
export const snoozeTodo = (entry: TodoEntry, until: Date) => void snooze(entry, until);
/** Brings a snoozed entry back now. */
export const bringTodoBack = (entry: TodoEntry) => void snooze(entry, null);
