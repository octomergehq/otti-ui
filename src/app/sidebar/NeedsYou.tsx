/**
 * How many things the user has to do (src/app/todos): the count of the to-do list that Needs you shows. Every place that says
 * how many reads it: the button over the list, or in its head on a phone, which puts the to-do list in the chats' place, the
 * hidden sidebar's, the phone's Chats tab, and beside the phone's way back those that aren't of the chat it leaves
 * (`useNeedsYou`).
 */
import { cn } from "@/lib/utils";
import { useTodos } from "@/app/todos/todos";

/** How many; null until the server has answered. */
export type NeedsYouTotal = number | null;

/** How many there are, and how many of them (`others`) are not of the chat `openChatId`, by the session open in it. */
export function useNeedsYou({ openChatId, enabled = true }: { openChatId?: string; enabled?: boolean } = {}): { count: NeedsYouTotal; others: number } {
  const { entries, count } = useTodos(enabled);
  const here = openChatId ? entries.filter((entry) => !entry.snoozedUntil && (entry.chatId === openChatId || entry.opens.sessionId === openChatId)).length : 0;
  return { count, others: Math.max(0, (count ?? 0) - here) };
}

export const NEEDS_YOU_TITLE = "What your agents need you for";
export const needsYouLabel = (count: NeedsYouTotal) => (count === null ? "Needs you" : `Needs you, ${count} to do`);

export const shownCount = (count: number) => (count > 99 ? "99+" : String(count));
/** White on the darker cyan in light, dark on the lighter one in dark: 4.5:1 in both. */
export const NEEDS_YOU_TONE = "bg-cyan-700 font-semibold text-white dark:bg-cyan-400 dark:text-cyan-950";

/** How many, at the end of the button: filled while there are any, quiet at none. */
export function NeedsYouCount({ count }: { count: NeedsYouTotal }) {
  if (count === null) return null;
  return <span className={cn("flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] tabular-nums", count > 0 ? NEEDS_YOU_TONE : "font-normal text-muted-foreground")}>{shownCount(count)}</span>;
}

/** How many, on a corner of an icon; nothing at none. */
export function NeedsYouBadge({ count, className }: { count: NeedsYouTotal; className?: string }) {
  if (!count) return null;
  return (
    <span aria-hidden="true" className={cn("pointer-events-none absolute flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-none tabular-nums ring-2 ring-background", NEEDS_YOU_TONE, className)}>
      {shownCount(count)}
    </span>
  );
}

/** Its button on a phone, beside the name of the Chats tab (`PhoneSidebarHead`), whose bar has no room for the number on the
 * narrowest phones: the tab says it too. */
export function PhoneNeedsYou({ on = false, onToggle }: { on?: boolean; onToggle: () => void }) {
  const { count } = useNeedsYou();
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={needsYouLabel(count)}
      title={NEEDS_YOU_TITLE}
      onClick={onToggle}
      className={cn(
        "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border pr-1.5 pl-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 @max-[19.5rem]/head:pr-3",
        on ? "border-cyan-600/50 bg-cyan-600/10 dark:border-cyan-400/50 dark:bg-cyan-400/10" : "border-border hover:bg-muted",
      )}
    >
      Needs you
      <span className="@max-[19.5rem]/head:hidden">
        <NeedsYouCount count={count} />
      </span>
    </button>
  );
}
