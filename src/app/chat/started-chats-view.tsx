/**
 * Under New Chat's composer: the chats the user started, on whichever device, newest first. The newest
 * STARTED_CHATS_SHOWN, without those the user dismissed; Show all lists every one, dismissed ones too.
 *
 * The messages of this browser's queue that aren't sent yet are on top of them, with all that this browser knows of them;
 * on another device their chats are rows that say how far they are. A message that is sent is shown from the queue until
 * the server's list is read again, and from that list then, also when that says that the chat was dismissed or deleted on
 * another device meanwhile.
 *
 * Dismissing a chat brings no older one into its place, so a click on × after the other clears the short list.
 */
import { useId, useState, useSyncExternalStore } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { STARTED_CHATS_MAX, STARTED_CHATS_SHOWN } from "../../../shared/started-chats";
import { newChatQueueSnapshot, subscribeNewChatQueue } from "./new-chat-queue";
import { dismissChat, StartedRows, startedChatOf, type MoveToDrafts } from "./new-chat-queue-view";
import { useStartedChats } from "./started-chats";

/** How many chats Show all lists first. Show more lists four times as many. */
const ALL_FIRST = 50;

export function StartedChats({ onMoveToDrafts }: { onMoveToDrafts: MoveToDrafts }) {
  const heading = useId();
  const { entries } = useSyncExternalStore(subscribeNewChatQueue, newChatQueueSnapshot, newChatQueueSnapshot);
  // How many chats Show all lists now; null while the short list shows.
  const [all, setAll] = useState<number | null>(null);
  const query = useStartedChats(all ?? STARTED_CHATS_SHOWN);
  const listed = query.data;
  const failed = query.isError && !listed;
  // Until the first answer nothing says which of the messages sent before are still listed. When there is none, all are.
  const askedAt = listed?.askedAt ?? (failed ? 0 : Infinity);
  const own = entries.filter((entry) => entry.status !== "done" || Date.parse(entry.finishedAt ?? entry.createdAt) >= askedAt);
  const ids = new Set(own.map((entry) => entry.id));
  // A chat sent here keeps its place in the list: the server creates it a little later than it was sent.
  const sentAt = new Map(entries.map((entry) => [entry.id, entry.createdAt]));
  const shown = (all === null ? listed?.chats.slice(0, STARTED_CHATS_SHOWN).filter((chat) => !chat.dismissed) : listed?.chats) ?? [];
  const chats = [
    ...own.filter((entry) => entry.status === "done").map(startedChatOf),
    ...shown.filter((chat) => !ids.has(chat.id)).map((chat) => ({ ...chat, createdAt: sentAt.get(chat.id) ?? chat.createdAt })),
  ];
  const others = !!listed && (listed.more || listed.chats.length > STARTED_CHATS_SHOWN || listed.chats.some((chat) => chat.dismissed));
  if (!own.length && !chats.length && !others && !failed) return null;
  return (
    <section aria-labelledby={heading} className="@container/chats space-y-2">
      <div className="flex min-h-7 items-center justify-between gap-3 px-1">
        <h2 id={heading} className="text-xs font-medium text-muted-foreground">
          Chats you started
        </h2>
        {others ? (
          <Button type="button" variant="ghost" size="sm" className="h-7 cursor-pointer px-2 text-xs text-muted-foreground" onClick={() => setAll(all === null ? ALL_FIRST : null)}>
            {all === null ? "Show all" : "Show fewer"}
          </Button>
        ) : null}
      </div>
      {own.length || chats.length ? (
        <StartedRows entries={own.filter((entry) => entry.status !== "done")} chats={chats} onDismiss={all === null ? dismissChat : undefined} onMoveToDrafts={onMoveToDrafts} />
      ) : null}
      {failed ? (
        <p role="alert" className="px-1 text-sm text-destructive">
          Could not load the chats you started.{" "}
          <button type="button" className="cursor-pointer underline" onClick={() => void query.refetch()}>
            Retry
          </button>
        </p>
      ) : null}
      {all !== null && listed && (listed.more || query.isPlaceholderData) && all < STARTED_CHATS_MAX ? (
        <Button type="button" variant="ghost" size="sm" className="w-full cursor-pointer text-muted-foreground" disabled={query.isPlaceholderData} onClick={() => setAll(Math.min(all * 4, STARTED_CHATS_MAX))}>
          {query.isPlaceholderData ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          Show more
        </Button>
      ) : null}
    </section>
  );
}
