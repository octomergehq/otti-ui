/**
 * What the user has to do in a chat, however many messages came after the one that asked for it: each with its circle, its clock
 * and its menu, as on their list (NeedsYouList.tsx), and with its details, which fold. The snoozed ones stand under the others,
 * dimmed, with when they are back. They stand over the chat's message box or, on a large desktop, in the To-dos tab of the chat's
 * sidebar instead (chat-sidebar/todos-tab.tsx), as its plan does.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { WorkerFileOriginContext } from "@/components/ui/worker-file-link-context";
import { useOptionalChatSidePanel } from "@/app/chat/chat-side-panel";
import type { TodoEntry } from "../../../shared/user-todos";
import { selectedShown, unfold, useSelectedTodo, useUnfolded } from "./details";
import { useKeyboardStays } from "./keyboard";
import { markSeen, SEEN_AFTER_MS } from "./seen";
import { SnoozeButton } from "./SnoozeMenu";
import { backShort } from "./times";
import { TodoDetails } from "./TodoDetails";
import { dropDoubleClick, ENTRY_BUTTON, MarkedText, TodoCircle, TodoMenuButton } from "./TodoParts";
import { useChatTodos, useTodos, type ChatTodos as Todos } from "./todos";

const NONE: readonly TodoEntry[] = [];
/** The IDs of these, as one value that changes only with them. */
const useIds = (entries: readonly TodoEntry[]) => {
  const key = entries.map((entry) => entry.id).join(" ");
  return useMemo(() => (key ? key.split(" ") : []), [key]);
};

/** Over the message box. It tells the chat's sidebar what there is too, before it is painted, and that it has gone as it goes. */
export function ChatTodos({ sessionId }: { sessionId: string }) {
  const todos = useChatTodos(sessionId);
  const known = useTodos().count !== null;
  const panels = useOptionalChatSidePanel();
  const { reportTodos, openPanel } = panels ?? {};
  const due = useIds(todos?.due ?? NONE), snoozed = useIds(todos?.snoozed ?? NONE);
  useLayoutEffect(() => reportTodos?.(known ? { due, snoozed } : null), [due, known, reportTodos, snoozed]);
  useLayoutEffect(() => () => reportTodos?.(null), [reportTodos]);

  // One selected in Needs you is shown where the to-dos are.
  const inSidebar = !!panels?.sidebar;
  const selected = useSelectedTodo();
  const here = !!todos && [...todos.due, ...todos.snoozed].some((entry) => entry.id === selected);
  useEffect(() => {
    if (here && inSidebar) openPanel?.("todos", undefined, { visit: true });
  }, [here, inSidebar, openPanel]);

  if (!todos || inSidebar) return null;
  return <TodoList todos={todos} className="mb-2 max-h-40 min-w-0 overflow-y-auto rounded-lg border border-border bg-background text-xs has-[[data-details]]:max-h-[min(22rem,45dvh)]" />;
}

/** `unfolded`: their details show until somebody folds them. */
export function TodoList({ todos, unfolded = false, className }: { todos: Todos; unfolded?: boolean; className?: string }) {
  const list = useRef<HTMLUListElement>(null);
  const onFocus = useKeyboardStays(list, todos);
  // What was on screen for a moment is seen: in the sidebar the agent's questions can take its place at once. A browser tab in the
  // background shows nothing.
  const due = useIds(todos.due);
  useEffect(() => {
    if (!due.length) return;
    let timer = 0;
    const look = () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") timer = window.setTimeout(() => markSeen(due), SEEN_AFTER_MS);
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [due]);
  return (
    <ul ref={list} aria-label="To do" onClickCapture={dropDoubleClick} onFocus={onFocus} className={cn("divide-y divide-border", className)}>
      {/* One that is snoozed is another row, under the others: the keyboard stays where it was. */}
      {[...todos.due, ...todos.snoozed].map((entry) => (
        <Todo key={entry.snoozedUntil ? `${entry.id} snoozed` : entry.id} entry={entry} unfolded={unfolded} />
      ))}
    </ul>
  );
}

/** What somebody does to look elsewhere. */
const LOOKING_ELSEWHERE = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
/** Scrolls a to-do into view, and again as the ones above it grow: a picture there has its size only once it is read. */
function bringIntoView(row: HTMLElement) {
  const show = () => row.scrollIntoView({ block: "nearest" });
  const sizes = new ResizeObserver(show);
  for (const other of row.parentElement?.children ?? []) sizes.observe(other);
  const stop = () => {
    sizes.disconnect();
    clearTimeout(timer);
    for (const type of LOOKING_ELSEWHERE) window.removeEventListener(type, stop, true);
  };
  const timer = setTimeout(stop, 10_000);
  for (const type of LOOKING_ELSEWHERE) window.addEventListener(type, stop, { capture: true, passive: true });
  show();
}

function Todo({ entry, unfolded }: { entry: TodoEntry; unfolded: boolean }) {
  const row = useRef<HTMLLIElement>(null), id = useId();
  const until = entry.snoozedUntil, { details } = entry;
  const words = cn("min-w-0 py-1 [overflow-wrap:anywhere] touch:py-2.5", until && "text-muted-foreground");
  const open = useUnfolded(entry.id, unfolded) && !!details;
  const selected = useSelectedTodo() === entry.id;
  useEffect(() => {
    if (!selected || !row.current) return;
    bringIntoView(row.current);
    selectedShown(entry.id);
  }, [entry.id, selected]);
  return (
    <li ref={row} data-row="todo" tabIndex={-1} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-1.5 py-1 pr-1.5 pl-2 outline-none touch:pl-0.5">
      <TodoCircle entry={entry} className="mt-0.5 touch:mt-0" />
      {details ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => unfold(entry.id, !open)}
          className={cn(words, "w-full cursor-pointer rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60")}
        >
          <MarkedText text={entry.text} mark={<ChevronRight aria-hidden="true" className={cn("inline-block size-3.5 align-[-0.2em] text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-90")} />} />
        </button>
      ) : (
        <p className={words}>{entry.text}</p>
      )}
      <span className="flex items-start">
        {until ? <span className="shrink-0 py-1 pr-1.5 text-[11px] text-muted-foreground tabular-nums touch:py-2.5">{backShort(until)}</span> : null}
        <SnoozeButton entry={entry} row={row} className={ENTRY_BUTTON} />
        <TodoMenuButton entry={entry} row={row} />
      </span>
      {open ? (
        <div id={id} data-details="" className="col-span-2 col-start-2 min-w-0 pr-1.5 pb-1.5 touch:pr-3 touch:pb-3">
          <WorkerFileOriginContext.Provider value={entry.fileOrigin ?? null}>
            <TodoDetails text={details} />
          </WorkerFileOriginContext.Provider>
        </div>
      ) : null}
    </li>
  );
}
