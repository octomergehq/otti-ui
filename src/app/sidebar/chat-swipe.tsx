/**
 * A chat swiped to the left on a phone (row-swipe.tsx): its row uncovers what there is to do with it. One that is flagged has Unflag,
 * which a longer swipe does as the finger lets go, and Snooze, and one that asks something Snooze; a snoozed one has Bring back. Any
 * other has Archive, which always takes a tap: it makes a chat read-only.
 */
import { useState, type RefObject } from "react";
import { useSessionArchive } from "@/app/archive/session-archive";
import { bringBack, snoozeChats, unflagChats, useNeedsYouChats, type NamedChat } from "@/app/needs-you/needs-you";
import { SnoozeMenu } from "@/app/needs-you/SnoozeMenu";
import { sessionDisplayName, type ListSession } from "./list-data";
import { RowSwipe, type SwipeAction } from "./row-swipe";
import { archivedForMe, toggleArchiveForMe } from "./TeammateSessionMenu";

/** `list`: the element that scrolls. `rows`: what it shows, another one whenever that changes. `chatOf`: the chat of a row's key; none
 * for a sub-agent's, which goes where its chat goes, and for what is no chat. */
export function ChatSwipe({ list, rows, chatOf }: { list: RefObject<HTMLElement | null>; rows: unknown; chatOf: (key: string) => ListSession | undefined }) {
  const archive = useSessionArchive();
  const { chats: needs } = useNeedsYouChats();
  // The one whose times to snooze until show, and the one before while they slide away.
  const [snoozing, setSnoozing] = useState<{ chat: NamedChat; open: boolean } | null>(null);
  const actionsOf = (key: string): SwipeAction[] => {
    const session = chatOf(key);
    if (!session) return [];
    const name = sessionDisplayName(session);
    if (session.kind === "teammate") {
      const away = archivedForMe(session);
      return [{ label: away ? "Unarchive for me" : "Archive for me", width: away ? 132 : 116, far: false, run: () => toggleArchiveForMe(session, name) }];
    }
    if (session.archive) return [{ label: "Unarchive", width: 92, far: false, run: () => archive.unarchive([session.id]) }];
    const chat: NamedChat = { id: session.id, name, target: session.target }, need = needs.get(session.id);
    if (!need) return [{ label: "Archive", width: 80, far: false, run: () => archive.archive([session.id]) }];
    if (need.snoozedUntil) return [{ label: "Bring back", width: 92, far: true, run: () => bringBack([chat]) }];
    return [
      ...(need.flagged ? [{ label: "Unflag", width: 74, far: true, run: () => unflagChats([chat]) }] : []),
      { label: "Snooze", width: 80, far: false, run: () => setSnoozing({ chat, open: true }) },
    ];
  };
  return (
    <>
      <RowSwipe list={list} rows={rows} actionsOf={actionsOf} label="Chat actions" />
      {snoozing ? (
        <SnoozeMenu
          open={snoozing.open}
          onOpenChange={(open) => setSnoozing({ ...snoozing, open })}
          onSnooze={(until) => void snoozeChats([snoozing.chat], until)}
          // It is a sheet on a phone, which hangs on nothing.
          trigger={<button type="button" hidden />}
        />
      ) : null}
    </>
  );
}
