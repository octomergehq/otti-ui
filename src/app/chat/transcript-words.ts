/** Times and one-line previews in the transcript. */

/**
 * Formatters, created once: `toLocaleString` with options builds one per
 * call (tens of microseconds), and rows format on every render.
 */
let timeOfDay: Intl.DateTimeFormat | undefined;
let wholeNumber: Intl.NumberFormat | undefined;

/** "1,234". */
export function formatCount(n: number): string {
  wholeNumber ??= new Intl.NumberFormat("en-US");
  return wholeNumber.format(n);
}

/** A text's first non-empty line without Markdown markers, for one-line previews: "**Planning**" reads "Planning". */
export function plainLine(text: string): string | undefined {
  const line = text.split("\n").find((candidate) => candidate.trim())?.trim();
  if (!line) return undefined;
  const plain = line
    .replace(/^#{1,6}\s+/, "")
    .replace(/^(?:[-*+]|\d+\.)\s+/, "")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|[^*\w])[*_]([^*_\s][^*_]*?)[*_](?=$|[^*\w])/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
  return plain || undefined;
}

/** "1m 28s", "41s", "2h 5m" between two times; null when either is missing or they are out of order. */
export function elapsedLabel(from: string | number | undefined, to: string | number | undefined): string | null {
  const start = typeof from === "number" ? from : from ? Date.parse(from) : NaN;
  const end = typeof to === "number" ? to : to ? Date.parse(to) : NaN;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  const seconds = Math.floor((end - start) / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** A part's time of day: "11:39:31 AM". */
export function clockTime(value: string | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  timeOfDay ??= new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" });
  return timeOfDay.format(date);
}

/** A segment's range: "11:39:02–11:41:05 AM" (the day only when it differs). */
export function clockRange(from: string | undefined, to: string | undefined): string | null {
  const start = clockTime(from);
  const end = clockTime(to);
  if (!start || !end) return null;
  return start === end ? start : `${start}–${end}`;
}
