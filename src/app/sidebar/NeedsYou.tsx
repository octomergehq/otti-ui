/**
 * Needs you: the user's chats that ask them something, have a result they haven't seen, or wait for them to go on. The
 * sidebar's list counts them (`useReportNeedsYou`), and every place that says how many reads that one count: the button
 * over the list, or in its head on a phone, which narrows the list to them, the hidden sidebar's, the phone's Chats tab,
 * and beside the phone's way back the ones that aren't the chat it leaves (`useNeedsYou`).
 */
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** How many chats need the user; null until the list has answered. */
export type NeedsYouTotal = number | null;
type NeedsYouCounts = { count: NeedsYouTotal; /** All but the open one. */ others: number };

const NONE: NeedsYouCounts = { count: null, others: 0 };
const CountsContext = createContext<NeedsYouCounts>(NONE);
const ReportContext = createContext<(counts: NeedsYouCounts | null) => void>(() => {});

/** Round everything that says how many chats need the user, and the list that counts them. */
export function NeedsYouProvider({ children }: { children: ReactNode }) {
  const [counts, setCounts] = useState(NONE);
  const report = useCallback((next: NeedsYouCounts | null) => setCounts((previous) => (next === null ? NONE : previous.count === next.count && previous.others === next.others ? previous : next)), []);
  return (
    <ReportContext.Provider value={report}>
      <CountsContext.Provider value={counts}>{children}</CountsContext.Provider>
    </ReportContext.Provider>
  );
}

export const useNeedsYou = () => useContext(CountsContext);
/** The list's: its count, or null as it goes. Keeps its identity. */
export const useReportNeedsYou = () => useContext(ReportContext);

export const NEEDS_YOU_TITLE = "Chats that ask you something, have a result you haven't seen, or wait for you to resume them";
export const needsYouLabel = (count: NeedsYouTotal) => (count === null ? "Needs you" : `Needs you, ${count} ${count === 1 ? "chat" : "chats"}`);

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
