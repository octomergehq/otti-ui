/**
 * A to-do of Needs you swiped to the left on a phone (row-swipe.tsx): its row uncovers what its circle and its clock do, Done and
 * Snooze. Swiped on, it is ticked off as the finger lets go. Done has the speech bubble of its circle where the tick tells the agent
 * (`TodoCircle`). What a chat asks by itself is only taken off the list, and a snoozed one has Bring back in Snooze's place.
 */
import type { RefObject } from "react";
import { MessageCircleCheck } from "lucide-react";
import { RowSwipe, type SwipeAction } from "@/app/sidebar/row-swipe";
import type { TodoEntry } from "../../../shared/user-todos";
import { openSnooze } from "./SnoozeMenu";
import { tickedAt } from "./TodoParts";
import { bringTodoBack, finishTodo } from "./todos";

/** `list`: the element that scrolls. */
export function TodoSwipe({ list, entries }: { list: RefObject<HTMLElement | null>; entries: readonly TodoEntry[] }) {
  const actionsOf = (id: string, row: HTMLElement): SwipeAction[] => {
    const entry = entries.find((entry) => entry.id === id);
    if (!entry) return [];
    const asks = entry.kind !== "todo";
    return [
      {
        label: asks ? "Take off list" : "Done",
        icon: entry.continues ? <MessageCircleCheck aria-label="Tells the agent" /> : undefined,
        width: asks ? 104 : entry.continues ? 92 : 72,
        far: true,
        run: (tap) => {
          if (tap) tickedAt(tap);
          return finishTodo(entry);
        },
      },
      entry.snoozedUntil ? { label: "Bring back", width: 92, far: false, run: () => bringTodoBack(entry) } : { label: "Snooze", width: 80, far: false, run: () => openSnooze(row) },
    ];
  };
  return <RowSwipe list={list} rows={entries} actionsOf={actionsOf} label="To-do actions" />;
}
