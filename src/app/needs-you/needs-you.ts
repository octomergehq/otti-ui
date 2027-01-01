/**
 * The chats that need the user, in the app. The dot and the clock of their rows, Needs you (NeedsYouList.tsx) and its number, and
 * the buttons over a flagged chat's message box (ChatFlag.tsx) are all of one answer, which the change feed refreshes.
 *
 * What the user does to a chat here shows at once, with an Undo. It moves the chat nowhere in their lists, and no agent is told.
 */
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { countChats } from "@/app/chat-counts";
import { getChatSessionHref } from "@/app/chat/session-navigation";
import { toast } from "@/components/ui/toast";
import type { NeedsYouChat } from "../../../shared/chat-flags";
import type { SessionTarget } from "../../../shared/session-target";
import { backWords } from "./times";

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

/** A chat, by its main session, with its name, but where it is the one on the page; `target`: where it works, for what is said about
 * it alone to open it. */
export type NamedChat = { id: string; name?: string; target?: SessionTarget };

/** Reads again what says which chats need the user, and the lists that are laid out or marked by it. */
const refresh = () =>
  Promise.all([KEY, ["getRecentChats"], ["getProjects"], ["getProject"], ["getProjectChats"], ["getWorkspaceSessions"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })));

/** Shows chats changed until they are read again, and answers how they were. */
async function patch(ids: readonly string[], change: (chat: NeedsYouChat) => NeedsYouChat): Promise<NeedsYouChats> {
  await queryClient.cancelQueries({ queryKey: KEY });
  const before = new Map<string, NeedsYouChat>();
  queryClient.setQueryData<Answer>(KEY, (answer) => {
    if (answer?.status !== 200) return answer;
    const chats = new Map(answer.payload.chats.map((chat) => [chat.id, chat]));
    for (const id of ids) {
      const chat = chats.get(id) ?? { id, flagged: false, asks: false, snoozedUntil: null };
      before.set(id, chat);
      chats.set(id, change(chat));
    }
    const shown = [...chats.values()].filter((chat) => isDue(chat) || chat.snoozedUntil !== null);
    const count = answer.payload.count + shown.filter(isDue).length - answer.payload.chats.filter(isDue).length;
    return { ...answer, payload: { count: Math.max(0, count), chats: shown } };
  });
  return before;
}

/** What a message says of chats: the name of one, or how many they are; a click on one about a single chat opens it. What is said
 * next of the same chats takes its place. */
const about = (chats: readonly NamedChat[]) => {
  const [one, ...others] = chats, alone = one && !others.length ? one : null;
  return {
    description: alone ? alone.name : countChats(chats.length),
    topic: `needs-you:${chats.map(({ id }) => id).sort().join(",")}`,
    chat: alone?.target ? { href: getChatSessionHref(alone.target, alone.id) } : undefined,
  };
};

/** Does something to chats: shows it, asks the server for it, and says what went wrong. Answers how they were, or null. */
async function act(chats: readonly NamedChat[], what: string, change: (chat: NeedsYouChat) => NeedsYouChat, ask: (ids: string[]) => Promise<unknown>): Promise<NeedsYouChats | null> {
  const ids = chats.map(({ id }) => id);
  const before = await patch(ids, change);
  try {
    await ask(ids);
    return before;
  } catch (cause) {
    toast(what, { ...about(chats), tone: "error", description: apiErrorMessage(cause, "Please try again.") });
    return null;
  } finally {
    void refresh();
  }
}
const put = (to: "flagged" | "unflagged" | "undo") => (sessionIds: string[]) => client.flagChats({ body: { sessionIds, to } });
const snooze = (until: string | null) => (sessionIds: string[]) => client.snoozeChats({ body: { sessionIds, until } });

export const flagChats = (chats: readonly NamedChat[]) => act(chats, "Could not flag the chat", (chat) => ({ ...chat, flagged: true, snoozedUntil: null }), put("flagged"));

/** Takes the flags of chats off. */
export async function unflagChats(chats: readonly NamedChat[]) {
  const before = await act(chats, "Could not unflag the chat", (chat) => ({ ...chat, flagged: false }), put("unflagged"));
  if (!before) return;
  const undo = () => act(chats, "Could not flag the chat again", (chat) => before.get(chat.id) ?? chat, put("undo"));
  toast("Unflagged", { ...about(chats), actions: [{ label: "Undo", onClick: () => void undo() }] });
}

/** Whether chats are all flagged: then Unflag is what there is to do with them. */
export const allFlagged = (chats: readonly NamedChat[], needs: NeedsYouChats) => chats.length > 0 && chats.every((chat) => needs.get(chat.id)?.flagged);
/** Flags those of several that aren't, or takes their flags off where every one is. */
export const flagOrUnflag = (chats: readonly NamedChat[], needs: NeedsYouChats) => (allFlagged(chats, needs) ? unflagChats(chats) : flagChats(chats.filter((chat) => !needs.get(chat.id)?.flagged)));

/** Snoozes all that chats need the user for. */
export async function snoozeChats(chats: readonly NamedChat[], until: Date) {
  const back = until.toISOString();
  const before = await act(chats, "Could not snooze the chat", (chat) => ({ ...chat, flagged: false, asks: false, snoozedUntil: back }), snooze(back));
  if (!before) return;
  const undo = () => act(chats, "Could not bring the chat back", (chat) => before.get(chat.id) ?? chat, snooze(null));
  toast(`Snoozed ${backWords(back)}`, { ...about(chats), actions: [{ label: "Undo", onClick: () => void undo() }] });
}

/** Brings back now what chats are snoozed for. What that is, a flag or a question, the server says. */
export async function bringBack(chats: readonly NamedChat[]) {
  const before = await act(chats, "Could not bring the chat back", (chat) => chat, snooze(null));
  if (!before) return;
  // Each until the time it had.
  const undo = () => {
    for (const until of new Set([...before.values()].map((chat) => chat.snoozedUntil)))
      if (until) void act(chats.filter((chat) => before.get(chat.id)?.snoozedUntil === until), "Could not snooze the chat", (chat) => before.get(chat.id) ?? chat, snooze(until));
  };
  toast("Brought back", { ...about(chats), actions: [{ label: "Undo", onClick: undo }] });
}

/** The user wrote in a chat, which takes its flag off: it shows at once. */
export const flagAnswered = (chatId: string) => void patch([chatId], (chat) => ({ ...chat, flagged: false }));
