/** When a snoozed chat is back: the times the app offers, and how it says them. */
import { formatDay } from "@/app/archive/archive-model";

const DAY_MS = 86_400_000;
/** The hour a day starts with, and the one its evening does. */
const MORNING = 8;
const EVENING = 18;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
/** The hour on the day that many days from `date`'s. */
const at = (date: Date, days: number, hour: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, hour);
const daysUntil = (date: Date, now: Date) => Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / DAY_MS);

export const clockTime = (date: Date) => date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
const weekday = (date: Date) => date.toLocaleDateString("en-US", { weekday: "long" });

export type SnoozeTime = { label: string; at: Date };
/** The times to snooze something until: this evening, tomorrow and Monday, each where it is still to come and none is said twice. */
export function snoozeTimes(now: Date): SnoozeTime[] {
  const night = now.getHours() < 5;
  const toMonday = (8 - now.getDay()) % 7 || 7;
  return [
    night ? { label: "This morning", at: at(now, 0, MORNING) } : null,
    !night && now.getHours() < EVENING - 1 ? { label: "This evening", at: at(now, 0, EVENING) } : null,
    { label: "Tomorrow", at: at(now, 1, MORNING) },
    toMonday > 1 ? { label: "Monday", at: at(now, toMonday, MORNING) } : null,
  ].filter((time): time is SnoozeTime => time !== null);
}

/** When it is back, as short as the age that stands at a row's end: "18:00", "Mon", "11 Jan". */
export function backShort(until: string, now = new Date()): string {
  const date = new Date(until), days = daysUntil(date, now);
  return days <= 0 ? clockTime(date) : days < 7 ? date.toLocaleDateString("en-US", { weekday: "short" }) : formatDay(until);
}
/** The same in words, with its hour: "until 18:00", "until tomorrow, 08:00", "until Monday, 08:00". */
export function backWords(until: string, now = new Date()): string {
  const date = new Date(until), days = daysUntil(date, now);
  return days <= 0 ? `until ${clockTime(date)}` : `until ${days === 1 ? "tomorrow" : days < 7 ? weekday(date) : formatDay(until)}, ${clockTime(date)}`;
}
/** A moment as `<input type="datetime-local">` has it. */
export const localInput = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
