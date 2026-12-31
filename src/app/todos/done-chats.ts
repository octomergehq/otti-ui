/**
 * Moving chats to Done from the app's controls, and bringing them back: a row's menu and its D key, a swipe on a phone, the
 * chat's own menu, and several at once. A chat that is done stands with the others at the foot of the list until something new
 * reaches it. It goes there by itself once its agent finished, nothing in it is unread and none of its to-dos is open; by hand
 * its to-dos are ticked off with it. That stops nothing: one at work stays, and the toast says so. It shows at once in the list
 * at hand, with an Undo.
 */
import { client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { countChats } from "@/app/chat-counts";
import { getChatSessionHref } from "@/app/chat/session-navigation";
import { hideUnseen } from "@/app/components/chat-attention";
import { moveToDoneInLists } from "@/app/folders/folders";
import { markedChatNow } from "@/app/sidebar/sidebar-page";
import { toast } from "@/components/ui/toast";
import type { SessionTarget } from "../../../shared/session-target";
import { hideTodosOf } from "./todos";

/** A chat to move, by its main session; `target`: where it works, for a toast about it alone to open it. */
export type MovingChat = { id: string; name: string; target?: SessionTarget };

/** Everything that says which chats are done or need the user. The change feed refreshes it too, a moment later. */
const refresh = () => Promise.all([["getRecentChats"], ["getUnseenChats"], ["getTodos"], ["getProjects"], ["getProject"], ["getProjectChats"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })));

/** At most this many sessions a request names. */
const PART = 1000;
async function send(ids: readonly string[], to: "done" | "listed" | "undo") {
  const results = [];
  for (let from = 0; from < ids.length; from += PART) results.push(...(await client.moveChats({ body: { sessionIds: ids.slice(from, from + PART), to } })).payload.results);
  return results;
}

/** What a toast is about: what is said next of the same chats takes its place. */
const topicOf = (ids: readonly string[]) => `done:${[...ids].sort().join(",")}`;
const named = (chats: readonly MovingChat[], count = chats.length) => (count === 1 && chats.length === 1 ? chats[0]!.name : countChats(count));
/** The chat a toast about one of them opens. */
const chatOf = (chats: readonly MovingChat[], ids: readonly string[]) => {
  const target = ids.length === 1 ? chats.find((chat) => chat.id === ids[0])?.target : undefined;
  return target && { href: getChatSessionHref(target, ids[0]!) };
};
const failed = (what: string, ids: readonly string[], cause: unknown) => {
  void refresh();
  toast.error(what, apiErrorMessage(cause, "Please try again."), topicOf(ids));
};

async function undo(ids: readonly string[]) {
  try {
    await send(ids, "undo");
    await refresh();
  } catch (cause) {
    failed(ids.length === 1 ? "Could not bring the chat back" : "Could not bring the chats back", ids, cause);
  }
}

async function move(chats: readonly MovingChat[]) {
  const ids = chats.map((chat) => chat.id), all = new Set(ids);
  try {
    await Promise.all([moveToDoneInLists(all, markedChatNow()), hideUnseen(ids), hideTodosOf(all)]);
    const results = await send(ids, "done");
    void refresh();
    const done = results.filter((result) => result.status === "done").map((result) => result.sessionId);
    const atWork = results.filter((result) => result.status === "at_work");
    const refused = results.find((result) => result.status === "refused");
    const one = atWork.length === 1;
    if (done.length)
      toast(`${named(chats, done.length)} moved to Done`, {
        description: atWork.length ? `${countChats(atWork.length)} ${one ? "is" : "are"} still at work and ${one ? "stays" : "stay"}.` : undefined,
        actions: [{ label: "Undo", onClick: () => void undo(done) }],
        topic: topicOf(done),
        chat: chatOf(chats, done),
      });
    else if (atWork.length)
      toast(one ? `${chats.find((chat) => chat.id === atWork[0]!.sessionId)?.name ?? "The chat"} is still at work` : `${countChats(atWork.length)} are still at work`, { tone: "info", description: `Move ${one ? "it" : "them"} once ${one ? "its" : "their"} agents have finished.`, chat: chatOf(chats, atWork.map((result) => result.sessionId)) });
    if (refused) toast.error("A chat was not moved", refused.error);
  } catch (cause) {
    failed(`Could not move ${named(chats)} to Done`, ids, cause);
  }
}

async function bringBack(chats: readonly MovingChat[]) {
  const ids = chats.map((chat) => chat.id);
  try {
    await send(ids, "listed");
    await refresh();
    toast(`${named(chats)} ${chats.length === 1 ? "is" : "are"} back in your list`, { topic: topicOf(ids), chat: chatOf(chats, ids) });
  } catch (cause) {
    failed(`Could not bring ${named(chats)} back`, ids, cause);
  }
}

/** Moves chats to Done, and says so with Undo. The open one keeps its place in the list while it is open. */
export const moveChatsToDone = (chats: readonly MovingChat[]) => move(chats);
/** Brings chats back into the list, where only news moves them again. */
export const bringChatsBack = (chats: readonly MovingChat[]) => bringBack(chats);
/** Whether several are all done: then Bring back is what there is to do with them. */
export const allDone = (chats: ReadonlyArray<{ done?: boolean }>) => chats.length > 0 && chats.every((chat) => chat.done);
/** Moves those of several that aren't done, or brings them all back where every one is. */
export const moveOrBringBack = (chats: ReadonlyArray<MovingChat & { done?: boolean }>) => (allDone(chats) ? bringChatsBack(chats) : moveChatsToDone(chats.filter((chat) => !chat.done)));
