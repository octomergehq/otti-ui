/** What an entry of the user's to-do list is made of wherever it shows: the circle that ticks it off, and its menu. */
import type { MouseEvent, ReactNode, RefObject } from "react";
import { BellRing, Circle, CircleCheck, GitPullRequest, MessageCircleOff, MoreHorizontal } from "lucide-react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { MenuItem, RowMenu, useRowMenu } from "@/app/sidebar/menu";
import { TONE } from "@/app/sidebar/tones";
import { cn } from "@/lib/utils";
import type { TodoEntry } from "../../../shared/user-todos";
import { bringTodoBack, finishTodo } from "./todos";

/** A small button of an entry, above the link that covers its row. */
export const ENTRY_BUTTON =
  "relative z-10 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-foreground/[0.08] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 data-[state=open]:bg-foreground/[0.08] data-[state=open]:text-foreground dark:text-slate-300 dark:hover:bg-foreground/[0.12] touch:size-9 [&_svg]:size-3.5 touch:[&_svg]:size-4";

/** An entry's words with a mark after them, which stands on the line of the last word: alone on the next it would say nothing. A long
 * last word may break itself, and has the mark where it ends. */
export function MarkedText({ text, mark }: { text: string; mark: ReactNode }) {
  const last = text.lastIndexOf(" ") + 1, tied = text.length - last <= 18;
  return (
    <>
      {tied ? text.slice(0, last) : text}
      <span className="whitespace-nowrap">
        {tied ? text.slice(last) : null}
        {"\u00a0"}
        {mark}
      </span>
    </>
  );
}

/** A second click this soon, and this near the first, is a double-click's: the entry has gone, and what slid under the pointer in
 * its place wasn't meant. */
const DOUBLE_CLICK_MS = 500;
const DOUBLE_CLICK_PX = 12;
let ticked = { at: -Infinity, x: 0, y: 0 };
/** Drops that second click, over a list of entries: its `onClickCapture`. */
export function dropDoubleClick(event: MouseEvent) {
  // A click by a key (`detail` 0) is on what has the focus.
  if (event.detail === 0 || performance.now() - ticked.at >= DOUBLE_CLICK_MS || Math.hypot(event.clientX - ticked.x, event.clientY - ticked.y) >= DOUBLE_CLICK_PX) return;
  event.preventDefault();
  event.stopPropagation();
}

/** What ticking an entry off is called: what a chat asks by itself is only taken off the list, and stays open in the chat. */
const tickWords = (entry: TodoEntry) => (entry.kind === "todo" ? "Mark as done" : "Take off your list");

/** The circle that ticks an entry off. */
export function TodoCircle({ entry, className }: { entry: TodoEntry; className?: string }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        if (event.detail > 0) ticked = { at: performance.now(), x: event.clientX, y: event.clientY };
        finishTodo(entry);
      }}
      // A key held down ticks one off, not all.
      onKeyDown={(event) => event.repeat && event.preventDefault()}
      aria-label={`${tickWords(entry)}: ${entry.text}`}
      title={entry.continues ? "Mark as done and tell the agent" : tickWords(entry)}
      className={cn("group/tick relative z-10 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 touch:size-9", entry.snoozedUntil ? TONE.dim : TONE.ask, className)}
    >
      <Circle aria-hidden="true" className="size-4 stroke-[1.75] group-hover/tick:hidden group-focus-visible/tick:hidden" />
      <CircleCheck aria-hidden="true" className="hidden size-4 stroke-[1.75] group-hover/tick:block group-focus-visible/tick:block" />
    </button>
  );
}

/** What there is to do with an entry, in words. `row`: what takes the focus back once the menu closes. */
export function TodoMenuButton({ entry, row }: { entry: TodoEntry; row: RefObject<HTMLElement | null> }) {
  const menu = useRowMenu(row);
  const label = `More for “${entry.text}”`;
  const button = (
    <button type="button" aria-label={label} aria-haspopup="menu" title="More" onClick={menu.mounted ? undefined : () => menu.onOpenChange(true)} className={ENTRY_BUTTON}>
      <MoreHorizontal />
    </button>
  );
  if (!menu.mounted) return button;
  return (
    <RowMenu open={menu.open} onOpenChange={menu.onOpenChange} label={label} contentClassName="w-60" trigger={button}>
      <MenuItem icon={<CircleCheck />} onSelect={() => finishTodo(entry)}>
        {tickWords(entry)}
      </MenuItem>
      {entry.continues ? (
        <MenuItem icon={<MessageCircleOff />} onSelect={() => finishTodo(entry, false)}>
          Mark as done without telling the agent
        </MenuItem>
      ) : null}
      {entry.snoozedUntil ? (
        <MenuItem icon={<BellRing />} onSelect={() => bringTodoBack(entry)}>
          Bring back now
        </MenuItem>
      ) : null}
      {entry.reviewUrl ? (
        <MenuItem icon={<GitPullRequest />} href={entry.reviewUrl} external>
          Open pull request
        </MenuItem>
      ) : null}
    </RowMenu>
  );
}

/** A session's page, for an entry's links: its chat's, or that of the one that asks. */
export function sessionDestination({ sessionId, projectId, branchName }: TodoEntry["opens"]) {
  return projectId !== null && branchName !== null
    ? ({ to: APP_ROUTE_PATHS.branchChat, params: { projectId, branchName, sessionId } } as const)
    : ({ to: APP_ROUTE_PATHS.workspaceChat, params: { sessionId } } as const);
}
