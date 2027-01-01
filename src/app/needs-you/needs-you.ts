/**
 * The chats that need the user, in the app. The dot and the clock of their rows, Needs you (NeedsYouList.tsx) and its number, and
 * the buttons over a flagged chat's message box (ChatFlag.tsx) are all of one answer, which the change feed refreshes.
 *
 * What the user does to a chat here shows at once, in its row, its number and its buttons, and no message says it: only what
 * failed has one. It moves the chat nowhere in their lists, and no agent is told.
 */
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { clearToasts, toast } from "@/components/ui/toast";
import type { NeedsYouChat } from "../../../shared/chat-flags";

const KEY = ["getNeedsYou"];
type Answer = { status: 200; payload: { count: number; chats: NeedsYouChat[] } };

/** By their main sessions. */
export type NeedsYouChats = ReadonlyMap<string, NeedsYouChat>;
const NONE: NeedsYouChats = new Map();
const byId = new WeakMap<readonly NeedsYouChat[], NeedsYouChats>();
function chatsOf(chats: readonly NeedsYouChat[]): NeedsYouChats {
  const known = byId.get(chats) ?? new Map(chats.map((chat) => [chat.id, chat]));
  byId.set(chats, known);
  return known;
}

/** Those that need the user and those that are snoozed, and how many of them need them now: null until the server has answered. */
export function useNeedsYouChats(enabled = true): { chats: NeedsYouChats; count: number | null } {
  const query = api.getNeedsYou.useQuery({ queryKey: KEY, queryData: {}, enabled });
  const payload = query.data?.status === 200 ? query.data.payload : undefined;
  return { chats: payload ? chatsOf(payload.chats) : NONE, count: payload?.count ?? null };
}
/** Whether a chat needs the user now. */
export const isDue = (chat: NeedsYouChat | undefined) => !!chat && (chat.flagged || chat.asks);

/* ------------------------------------------------------------ what the user does to them */

/** A chat, by its main session. */
export type MarkedChat = { id: string };

/** Reads again what says which chats need the user, and the lists that are laid out or marked by it. */
const refresh = () =>
  Promise.all([KEY, ["getRecentChats"], ["getProjects"], ["getProject"], ["getProjectChats"], ["getWorkspaceSessions"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })));

/** Shows chats changed until they are read again. */
async function patch(ids: readonly string[], change: (chat: NeedsYouChat) => NeedsYouChat) {
  await queryClient.cancelQueries({ queryKey: KEY });
  queryClient.setQueryData<Answer>(KEY, (answer) => {
    if (answer?.status !== 200) return answer;
    const chats = new Map(answer.payload.chats.map((chat) => [chat.id, chat]));
    for (const id of ids) chats.set(id, change(chats.get(id) ?? { id, flagged: false, asks: false, snoozedUntil: null }));
    const shown = [...chats.values()].filter((chat) => isDue(chat) || chat.snoozedUntil !== null);
    const count = answer.payload.count + shown.filter(isDue).length - answer.payload.chats.filter(isDue).length;
    return { ...answer, payload: { count: Math.max(0, count), chats: shown } };
  });
}

/** Does something to chats: shows it, asks the server for it, and says what went wrong, until the next try with the same chats. */
async function act(chats: readonly MarkedChat[], failed: string, change: (chat: NeedsYouChat) => NeedsYouChat, ask: (ids: string[]) => Promise<unknown>): Promise<void> {
  const ids = chats.map(({ id }) => id), topic = `needs-you:${[...ids].sort().join(",")}`;
  clearToasts(topic);
  await patch(ids, change);
  try {
    await ask(ids);
  } catch (cause) {
    toast.error(failed, apiErrorMessage(cause, "Please try again."), topic);
  } finally {
    void refresh();
  }
}
const put = (to: "flagged" | "unflagged") => (sessionIds: string[]) => client.flagChats({ body: { sessionIds, to } });
const snooze = (until: string | null) => (sessionIds: string[]) => client.snoozeChats({ body: { sessionIds, until } });

export const flagChats = (chats: readonly MarkedChat[]) => act(chats, "Could not flag the chat", (chat) => ({ ...chat, flagged: true, snoozedUntil: null }), put("flagged"));
/** Takes the flags of chats off. */
export const unflagChats = (chats: readonly MarkedChat[]) => act(chats, "Could not unflag the chat", (chat) => ({ ...chat, flagged: false }), put("unflagged"));

/** Whether chats are all flagged: then Unflag is what there is to do with them. */
export const allFlagged = (chats: readonly MarkedChat[], needs: NeedsYouChats) => chats.length > 0 && chats.every((chat) => needs.get(chat.id)?.flagged);
/** Flags those of several that aren't, or takes their flags off where every one is. */
export const flagOrUnflag = (chats: readonly MarkedChat[], needs: NeedsYouChats) => (allFlagged(chats, needs) ? unflagChats(chats) : flagChats(chats.filter((chat) => !needs.get(chat.id)?.flagged)));

/** Snoozes all that chats need the user for. */
export const snoozeChats = (chats: readonly MarkedChat[], until: Date) =>
  act(chats, "Could not snooze the chat", (chat) => ({ ...chat, flagged: false, asks: false, snoozedUntil: until.toISOString() }), snooze(until.toISOString()));
/** Brings back now what chats are snoozed for. What that is, a flag or a question, the server says. */
export const bringBack = (chats: readonly MarkedChat[]) => act(chats, "Could not bring the chat back", (chat) => chat, snooze(null));

/** The user wrote in a chat, which takes its flag off: it shows at once. */
export const flagAnswered = (chatId: string) => void patch([chatId], (chat) => ({ ...chat, flagged: false }));
