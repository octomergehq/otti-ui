/**
 * When a chat was last active, as its row says it: `now`, `12m`, `2h`, `3d`, `5w`, `4mo`, `2y`. At most four characters,
 * so that every row's age ends its line in one narrow column.
 */
import { useEffect, useState } from "react";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

const STEPS: ReadonlyArray<readonly [below: number, unit: number, short: string, word: string]> = [
  [HOUR, MINUTE, "m", "minute"],
  [DAY, HOUR, "h", "hour"],
  [WEEK, DAY, "d", "day"],
  [9 * WEEK, WEEK, "w", "week"],
  [YEAR, MONTH, "mo", "month"],
  [Number.POSITIVE_INFINITY, YEAR, "y", "year"],
];

function ageOf(at: string | null | undefined, now: Date): { count: number; short: string; word: string } | "now" | null {
  const time = at ? Date.parse(at) : Number.NaN;
  if (Number.isNaN(time)) return null;
  const age = Math.max(0, now.getTime() - time);
  if (age < MINUTE) return "now";
  const [, unit, short, word] = STEPS.find(([below]) => age < below)!;
  return { count: Math.floor(age / unit), short, word };
}

/** The age a row shows; empty for a time that can't be read. */
export function rowAge(at: string | null | undefined, now: Date): string {
  const age = ageOf(at, now);
  return age === null ? "" : age === "now" ? "now" : `${age.count}${age.short}`;
}

/** The same in words, for assistive technology: "active 2 hours ago". */
export function rowAgeWords(at: string | null | undefined, now: Date, what: "active" | "created" | "added" = "active"): string {
  const age = ageOf(at, now);
  return age === null ? "" : age === "now" ? `${what} just now` : `${what} ${age.count} ${age.word}${age.count === 1 ? "" : "s"} ago`;
}

/** The time ages are told against: now, again every minute while `active`. */
export function useMinuteClock(active: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), MINUTE);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}
