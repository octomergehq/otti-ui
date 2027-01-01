/** What an entry of the user's to-do list is made of wherever it shows: the circle that ticks it off, and its menu. */
import type { MouseEvent, RefObject } from "react";
import { BellRing, Circle, CircleCheck, GitPullRequest, MessageCircleCheck, MessageCircleMore, MessageCircleOff, MoreHorizontal, Trash2 } from "lucide-react";
import { MenuItem, MenuSeparator, RowMenu, useRowMenu } from "@/app/sidebar/menu";
import { TONE } from "@/app/sidebar/tones";
import { cn } from "@/lib/utils";
import { markdownPlainText } from "../../../shared/markdown-text";
import type { TodoEntry } from "../../../shared/user-todos";
import { bringTodoBack, deleteTodo, finishTodo } from "./todos";

/** A small button of an entry, above the link that covers its row. */
export const ENTRY_BUTTON =
  "relative z-10 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-foreground/[0.08] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 data-[state=open]:bg-foreground/[0.08] data-[state=open]:text-foreground dark:text-slate-300 dark:hover:bg-foreground/[0.12] touch:size-9 [&_svg]:size-3.5 touch:[&_svg]:size-4";

/** A second click this soon, and this near the first, is a double-click's: the entry has gone, and what slid under the pointer in
 * its place wasn't meant. */
const DOUBLE_CLICK_MS = 500;
const DOUBLE_CLICK_PX = 12;
let ticked = { at: -Infinity, x: 0, y: 0 };
/** Remembers the click that ticked an entry off. One by a key has no place. */
export const tickedAt = (event: MouseEvent) => {
  if (event.detail > 0) ticked = { at: performance.now(), x: event.clientX, y: event.clientY };
};
/** Drops that second click, over a list of entries: its `onClickCapture`. */
export function dropDoubleClick(event: MouseEvent) {
  // A click by a key (`detail` 0) is on what has the focus.
  if (event.detail === 0 || performance.now() - ticked.at >= DOUBLE_CLICK_MS || Math.hypot(event.clientX - ticked.x, event.clientY - ticked.y) >= DOUBLE_CLICK_PX) return;
  event.preventDefault();
  event.stopPropagation();
}

/** What ticking an entry off is called: what a chat asks by itself is only taken off the list, and stays open in the chat. */
const tickWords = (entry: TodoEntry) => (entry.kind !== "todo" ? "Take off your list" : entry.continues ? "Mark as done and tell the agent" : "Mark as done");

/** The circle that ticks an entry off. Where that tells the agent, which then goes on, it is a speech bubble. */
export function TodoCircle({ entry, className }: { entry: TodoEntry; className?: string }) {
  const [Open, Ticked] = entry.continues ? [MessageCircleMore, MessageCircleCheck] : [Circle, CircleCheck];
  return (
    <button
      type="button"
      onClick={(event) => {
        tickedAt(event);
        void finishTodo(entry);
      }}
      // A key held down ticks one off, not all.
      onKeyDown={(event) => event.repeat && event.preventDefault()}
      aria-label={`${tickWords(entry)}: ${markdownPlainText(entry.text)}`}
      title={tickWords(entry)}
      className={cn("group/tick relative z-10 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 touch:size-9", entry.snoozedUntil ? TONE.dim : TONE.ask, className)}
    >
      <Open aria-hidden="true" className="size-4 stroke-[1.75] group-hover/tick:hidden group-focus-visible/tick:hidden" />
      <Ticked aria-hidden="true" className="hidden size-4 stroke-[1.75] group-hover/tick:block group-focus-visible/tick:block" />
    </button>
  );
}

/** What there is to do with an entry, in words. `row`: what takes the focus back once the menu closes. */
export function TodoMenuButton({ entry, row }: { entry: TodoEntry; row: RefObject<HTMLElement | null> }) {
  const menu = useRowMenu(row);
  const label = `More for “${markdownPlainText(entry.text)}”`;
  const button = (
    <button type="button" aria-label={label} aria-haspopup="menu" title="More" onClick={menu.mounted ? undefined : () => menu.onOpenChange(true)} className={ENTRY_BUTTON}>
      <MoreHorizontal />
    </button>
  );
  if (!menu.mounted) return button;
  return (
    <RowMenu open={menu.open} onOpenChange={menu.onOpenChange} label={label} contentClassName="w-60" trigger={button}>
      <MenuItem icon={entry.continues ? <MessageCircleCheck /> : <CircleCheck />} onSelect={() => void finishTodo(entry)}>
        {tickWords(entry)}
      </MenuItem>
      {entry.continues ? (
        <MenuItem icon={<MessageCircleOff />} onSelect={() => void finishTodo(entry, false)}>
          Mark as done without telling the agent
        </MenuItem>
      ) : null}
      {entry.snoozedUntil ? (
        <MenuItem icon={<BellRing />} onSelect={() => void bringTodoBack(entry)}>
          Bring back now
        </MenuItem>
      ) : null}
      {entry.reviewUrl ? (
        <MenuItem icon={<GitPullRequest />} href={entry.reviewUrl} external>
          Open pull request
        </MenuItem>
      ) : null}
      {entry.kind === "todo" ? (
        <>
          <MenuSeparator />
          <MenuItem icon={<Trash2 />} destructive onSelect={() => deleteTodo(entry)}>
            Delete
          </MenuItem>
        </>
      ) : null}
    </RowMenu>
  );
}
