/**
 * How many chats need the user (src/app/needs-you). Every place that says how many reads it: the button over the list, or in its
 * head on a phone, which shows those chats in the list's place, the hidden sidebar's, the phone's Chats tab, and beside the
 * phone's way back the other ones than the chat it leaves (`useNeedsYou`).
 */
import { countChats } from "@/app/chat-counts";
import { isDue, useNeedsYouChats } from "@/app/needs-you/needs-you";
import { cn } from "@/lib/utils";

/** How many; null until the server has answered. */
export type NeedsYouTotal = number | null;

/** How many there are, and how many of them (`others`) besides the chat `openChatId`, by its main session. */
export function useNeedsYou({ openChatId, enabled = true }: { openChatId?: string; enabled?: boolean } = {}): { count: NeedsYouTotal; others: number } {
  const { chats, count } = useNeedsYouChats(enabled);
  return { count, others: Math.max(0, (count ?? 0) - (openChatId && isDue(chats.get(openChatId)) ? 1 : 0)) };
}

export const NEEDS_YOU_TITLE = "Flagged chats and questions";
export const needsYouLabel = (count: NeedsYouTotal) => (count === null ? "Needs you" : `Needs you, ${countChats(count)}`);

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

/** Its button on a phone, in the title bar of the Chats tab (`PhoneSidebarHead`), which has no room for the number on the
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
