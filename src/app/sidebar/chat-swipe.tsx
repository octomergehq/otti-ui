/**
 * A chat swiped to the left on a phone (row-swipe.tsx): its row uncovers what D and E do on it (SessionRow.tsx), Move to Done, or
 * Bring back, and Archive. Archiving always takes a tap: it makes a chat read-only.
 */
import type { RefObject } from "react";
import { useSessionArchive } from "@/app/archive/session-archive";
import type { SessionFamilies } from "@/app/components/session-family";
import { doneNow } from "@/app/folders/folders";
import { bringChatsBack, moveChatsToDone } from "@/app/todos/done-chats";
import { sessionDisplayName, type OwnListSession } from "./list-data";
import type { RowEntry } from "./list-model";
import { RowSwipe, type SwipeAction } from "./row-swipe";
import { atWork } from "./subagent-tree";
import { archivedForMe, toggleArchiveForMe } from "./TeammateSessionMenu";

/** `list`: the element that scrolls. */
export function ChatSwipe({ list, rows, families }: { list: RefObject<HTMLElement | null>; rows: ReadonlyMap<string, RowEntry>; families: SessionFamilies<OwnListSession> }) {
  const archive = useSessionArchive();
  /** A sub-agent's row has nothing: it goes where its chat goes. */
  const actionsOf = (key: string): SwipeAction[] => {
    const row = rows.get(key);
    if (row?.kind !== "session" || row.nested || row.session.parentSessionId) return [];
    const { session } = row, name = sessionDisplayName(session);
    if (session.kind === "teammate") {
      const away = archivedForMe(session);
      return [{ label: away ? "Unarchive for me" : "Archive for me", width: away ? 132 : 116, far: false, run: () => toggleArchiveForMe(session, name) }];
    }
    if (session.archive) return [{ label: "Unarchive", width: 92, far: false, run: () => archive.unarchive([session.id]) }];
    const chat = [{ id: session.id, name, target: session.target }], done = session.done || doneNow(session.id);
    // One at work stays in the list whatever is chosen, as a whole.
    const works = [session, ...families.descendantsOf(session.id)].some(atWork);
    return [
      ...(done ? [{ label: "Bring back", width: 92, far: true, run: () => bringChatsBack(chat) }] : works ? [] : [{ label: "Move to Done", width: 104, far: true, run: () => moveChatsToDone(chat) }]),
      { label: "Archive", width: 72, far: false, run: () => archive.archive([session.id]) },
    ];
  };
  return <RowSwipe list={list} rows={rows} actionsOf={actionsOf} label="Chat actions" />;
}
